import fs from 'node:fs'
import { splitAtlasUri } from '../../public/atlas-import.js'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'
import { dataPath, readJson, writeJson } from '../store.js'
import { validateRepo, readReleaseBytes } from '../updates.js'
import { mongoCollections, inspectMongo, mutateMongo, mongoDatabases } from './mongo-browser.js'
import { createGithubManager } from './github-manager.js'
import { lookupCatalogRelease } from '../catalog/index.js'

const CONFIG='api-vault-mongo.json', KEY='api-vault.key', DB='alsistemas'
const providers=['gemini','github','openai','groq','anthropic','cloudflare','spaceship']
const requireDriver=createRequire(import.meta.url)
const legacyDriver=createRequire('/opt/alsistemas-mongo-driver/package.json')
const HISTORY='api-vault-mongo-history.json'
const error=(message,status=422)=>Object.assign(new Error(message),{status})
function mongoDriver(){try{return requireDriver('mongodb')}catch{try{return legacyDriver('mongodb')}catch{throw error('Driver MongoDB indisponível. Verifique a instalação do AL Sistemas.',503)}}}
function driver(){return mongoDriver().MongoClient}
function driverVersion(){try{return requireDriver('mongodb/package.json').version}catch{try{return legacyDriver('mongodb/package.json').version}catch{return null}}}
function connectionInfo(uri){const authority=uri.match(/^mongodb(?:\+srv)?:\/\/([^/?#]+)/i)?.[1]||'';const at=authority.lastIndexOf('@'),cluster=authority.slice(at+1);if(!/^(?:[a-z0-9.-]+\.mongodb\.net|localhost|127\.0\.0\.1)(?::\d{1,5})?$/i.test(cluster))return {};let username='';try{if(at>=0&&authority.slice(0,at).includes(':'))username=decodeURIComponent(authority.slice(0,at).split(':')[0]).replace(/[\x00-\x1f\x7f]/g,'').slice(0,256)}catch{}return {cluster,username}}
function history(){try{const rows=readJson(HISTORY);return Array.isArray(rows)?rows.slice(0,20):[]}catch{return []}}
function recordCheck(row){try{writeJson(HISTORY,[row,...history()].slice(0,20))}catch{/* diagnóstico não invalida conexão */}}
function safeNumber(n){return typeof n==='number'&&Number.isFinite(n)&&n>=0?n:null}
function master(create=false){
  try{const p=dataPath(KEY), st=fs.lstatSync(p);if(!st.isFile()||(st.mode&0o077)||st.uid!==process.getuid())throw error('Chave mestra sem proteção adequada.',503);const key=fs.readFileSync(p);if(key.length!==32)throw error('Chave mestra inválida.',503);return key}
  catch(e){if(e.code!=='ENOENT')throw e;if(!create||readJson(CONFIG))throw error('Chave mestra ausente. Restaure o backup.',503);fs.mkdirSync(dataPath('.'),{recursive:true,mode:0o700});try{fs.writeFileSync(dataPath(KEY),crypto.randomBytes(32),{flag:'wx',mode:0o600})}catch(e){if(e.code!=='EEXIST')throw e}return master()}
}
function seal(value,context,create=false){const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',master(create),iv);cipher.setAAD(Buffer.from(context));return {v:1,iv:iv.toString('base64'),data:Buffer.concat([cipher.update(value,'utf8'),cipher.final()]).toString('base64'),tag:cipher.getAuthTag().toString('base64')}}
function open(value,context){try{if(value.v!==1)throw Error();const decipher=crypto.createDecipheriv('aes-256-gcm',master(),Buffer.from(value.iv,'base64'));decipher.setAAD(Buffer.from(context));decipher.setAuthTag(Buffer.from(value.tag,'base64'));return Buffer.concat([decipher.update(Buffer.from(value.data,'base64')),decipher.final()]).toString('utf8')}catch{throw error('Não foi possível abrir a configuração criptografada.',503)}}
function uriCheck(uri){
  if(typeof uri!=='string'||uri.length>2048||/[\x00-\x20]/.test(uri)||!/^mongodb(?:\+srv)?:\/\//.test(uri))throw error('Informe uma URI MongoDB válida.',400)
  // Nesta fase, aceitar Atlas/SRV ou localhost; não expor um conector de rede genérico.
  const u=uri.match(/^mongodb(\+srv)?:\/\/(?:[^/?#@]+@)?([^/?#]+)(?:\/[^?#]*)?(?:\?([^#]*))?$/i)
  if(!u||(!u[1]&&!/^(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/.test(u[2]))||(u[1]&&!/^[a-z0-9.-]+\.mongodb\.net$/i.test(u[2])))throw error('Use MongoDB local ou uma URI SRV do Atlas.',400)
  const opts=new URLSearchParams(u[3]||'');for(const [k,v] of opts){const key=k.toLowerCase();if(!['tls','ssl','authsource','replicaset','retrywrites','w','appname','readpreference','directconnection'].includes(key)||(['tls','ssl'].includes(key)&&v.toLowerCase()!=='true'))throw error('Opção MongoDB não permitida.',400)}
  return uri
}
// Atlas guided setup: accept a cluster hostname or the Drivers template, never log credentials.
function connectionUri(input){
  if(!input||typeof input!=='object'||Array.isArray(input))throw error('Campos inválidos.',400)
  const fields=Object.keys(input).sort().join(',')
  if(fields==='uri'){
    // Preserve valid existing URIs; normalize raw Atlas credentials only when necessary.
    if(typeof input.uri==='string'&&/^mongodb\+srv:\/\//i.test(input.uri)&&input.uri.includes('@')){
      let parsed;try{parsed=splitAtlasUri(input.uri)}catch{throw error('URI Atlas inválida. Confira o endereço e as credenciais.',400)}
      return connectionUri(parsed)
    }
    return uriCheck(input.uri)
  }
  if(fields!=='cluster,password,username')throw error('Campos inválidos.',400)
  const {cluster,username,password}=input
  if(typeof cluster!=='string'||cluster.length>1024||typeof username!=='string'||!username.length||username.length>256||typeof password!=='string'||!password.length||password.length>1024||/[\x00-\x1f\x7f]/.test(username+password))throw error('Informe o cluster Atlas, usuário do banco e senha.',400)
  let address=cluster.trim()
  if(/^mongodb\+srv:\/\//i.test(address)){
    address=address.replace(/^mongodb\+srv:\/\//i,'')
    // The Atlas Drivers template may include a username and a password placeholder.
    const prefix=address.match(/^(?:<db_username>|<username>|[^:@/?#<>]+):(?:<db_password>|<password>)@/)
    if(prefix)address=address.slice(prefix[0].length)
  }
  if(!/^[a-z0-9.-]+\.mongodb\.net(?:\/[^?#@<>\s]*)?(?:\?[^#@<>\s]*)?$/i.test(address))throw error('Informe o hostname do Atlas ou o modelo Drivers com senha em branco (placeholder). Para uma URI pronta, use a opção URI completa.',400)
  if(!/[/?]/.test(address))address+='/?retryWrites=true&w=majority'
  else if(!address.includes('/')&&address.includes('?'))address=address.replace('?','/?')
  let auth
  try{auth=encodeURIComponent(username)+':'+encodeURIComponent(password)}catch{throw error('Usuário ou senha inválidos.',400)}
  return uriCheck('mongodb+srv://'+auth+'@'+address)
}
export function createVault({fetcher=fetch,clientFactory=(uri)=>new (driver())(uri,{serverSelectionTimeoutMS:5000,connectTimeoutMS:5000,socketTimeoutMS:5000,maxPoolSize:1,retryWrites:false}) ,driverReady=()=>{try{return !!driver()}catch{return false}}}={}){
  let busy=false
  async function use(uri,fn){if(busy)throw error('Outra operação do cofre está em andamento.',409);busy=true;let client;try{client=clientFactory(uri);await client.connect();return await fn(client.db(DB),client)}catch(e){if(e.status)throw e;const code=e.code??e.cause?.code;const detail=code===18||code===8000?' Autenticação recusada: confira usuário e senha do banco.':code===13?' Permissão insuficiente: confira o acesso ao banco alsistemas.':['ENOTFOUND','ENODATA','EAI_AGAIN','ESERVFAIL'].includes(code)?' Falha DNS: confira o hostname e a resolução SRV na VPS.':e.name==='MongoServerSelectionError'||['ETIMEDOUT','ECONNREFUSED','ECONNRESET'].includes(code)?' Confira a lista de IPs permitidos no Atlas, a rede e se o cluster está ativo.':' Confira a URI, rede e usuário.';throw error('MongoDB indisponível ou sem permissão.'+detail,503)}finally{try{await client?.close()}catch{}busy=false}}
  function current(){const c=readJson(CONFIG);if(!c)throw error('Configure o MongoDB primeiro.',409);return open(c,'mongo-bootstrap')}
  async function githubToken(){return use(current(),async db=>{const doc=await db.collection('api_credentials').findOne({_id:'github'});if(!doc?.encrypted)throw error('Cadastre o token GitHub na Central de APIs.',409);return open(doc.encrypted,'provider:github')})}
  async function githubRequest(token, endpoint, payload){
    try{
      const response=await fetcher('https://api.github.com'+endpoint,{method:payload?'POST':'GET',headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','User-Agent':'AL-Sistemas','X-GitHub-Api-Version':'2022-11-28',...(payload?{'Content-Type':'application/json'}:{})},...(payload?{body:JSON.stringify(payload)}:{}),redirect:'error',signal:AbortSignal.timeout(10000)})
      if(response.status===401)throw error('Token GitHub inválido ou expirado.',422)
      if(response.status===403)throw error('GitHub recusou a operação. Confira as permissões Actions e os limites.',403)
      if(response.status===404)throw error('Repositório ou workflow inacessível. Confira as permissões do token.',404)
      if(response.status===422)throw error('GitHub rejeitou a solicitação. Confira a branch, os parâmetros obrigatórios e workflow_dispatch.',422)
      if(response.status===429)throw error('Limite de consultas GitHub atingido.',429)
      if(!response.ok)throw error(`GitHub: HTTP ${response.status}.`,502)
      if(payload){try{await response.body?.cancel()}catch{};return {accepted:true}}
      return JSON.parse((await readReleaseBytes(response,1024*1024)).toString('utf8'))
    }catch(e){if(e.status)throw e;throw error(payload?'Não foi possível confirmar o disparo. Confira as execuções no GitHub antes de tentar novamente.':'Falha na consulta autenticada ao GitHub.',502)}
  }
  const validId=id=>Number.isSafeInteger(id)&&id>0
  const safeText=(v,max=160)=>typeof v==='string'?v.slice(0,max):''
  function repoPath(repo){if(!validateRepo(repo)||repo.split('/')[1]==='.')throw error('Repositório inválido.',400);return '/repos/'+repo}
  function resultList(data,key){if(!Array.isArray(data?.[key])||data[key].length>30)throw error('Resposta GitHub inválida.',502);return data[key]}
  const github=createGithubManager({token:githubToken,fetcher})
  async function selected(client,db,name){if(!name||name===DB)return db;const names=await mongoDatabases(client);if(!names.includes(name))throw error('Banco não autorizado.',403);return client.db(name)}
  return {
    github,
    async mongoDatabases(){return use(current(),(_,client)=>mongoDatabases(client))},
    async mongoCollections(name){return use(current(),async(db,client)=>mongoCollections(await selected(client,db,name),name||DB))},
    async mongoInspect(params){if(params.getAll('database').length>1)throw error('Banco duplicado.',400);const name=params.get('database');const query=new URLSearchParams(params);query.delete('database');return use(current(),async(db,client)=>inspectMongo(await selected(client,db,name),query))},
    async mongoMutate(input){return use(current(),async(db,client)=>mutateMongo(await selected(client,db,input.database),input,value=>new (mongoDriver().ObjectId)(value)))},
    async githubCancel(repo,input){const base=repoPath(repo);if(!input||Object.keys(input).join(',')!=='runId'||!validId(input.runId))throw error('Execução inválida.',400);return githubRequest(await githubToken(),base+'/actions/runs/'+input.runId+'/cancel',{})},
    async githubActions(repo){
      const base=repoPath(repo),token=await githubToken()
      const [workflows,runs]=await Promise.all([githubRequest(token,base+'/actions/workflows?per_page=30'),githubRequest(token,base+'/actions/runs?per_page=20')])
      return {workflows:resultList(workflows,'workflows').filter(w=>w&&validId(w.id)).map(w=>({id:w.id,name:safeText(w.name),state:safeText(w.state,40)})),runs:resultList(runs,'workflow_runs').filter(r=>r&&validId(r.id)).map(r=>({id:r.id,name:safeText(r.name),branch:safeText(r.head_branch),status:safeText(r.status,40),conclusion:safeText(r.conclusion,40),createdAt:safeText(r.created_at,40),url:`https://github.com/${repo}/actions/runs/${r.id}`}))}
    },
    async githubDispatch(repo,input){
      const base=repoPath(repo)
      if(!input||Object.keys(input).sort().join(',')!=='ref,workflowId'||!validId(input.workflowId)||typeof input.ref!=='string'||input.ref.length>150||! /^[A-Za-z0-9_][A-Za-z0-9_./-]*$/.test(input.ref)||input.ref.includes('..')||input.ref.includes('//')||input.ref.endsWith('/'))throw error('Workflow ou branch inválidos.',400)
      const token=await githubToken()
      return githubRequest(token,base+'/actions/workflows/'+input.workflowId+'/dispatches',{ref:input.ref})
    },
    async githubRelease(project){
      repoPath(project.repo)
      const token=await githubToken()
      return lookupCatalogRelease(project,(url,options)=>fetcher(url,{...options,headers:{...options.headers,Authorization:`Bearer ${token}`,'X-GitHub-Api-Version':'2022-11-28'}}))
    },
    status(){return {configured:!!readJson(CONFIG),driver:driverReady(),database:DB,providers}},
    overview(){const configured=!!readJson(CONFIG);let info={};if(configured){try{info=connectionInfo(current())}catch{}}return {configured,driver:driverReady(),driverVersion:driverVersion(),database:DB,...info,history:history()}},
    async check(){
      if(busy)throw error('Outra operação do cofre está em andamento.',409)
      if(!readJson(CONFIG))throw error('Configure o MongoDB primeiro.',409)
      let result={time:new Date().toISOString(),connected:false,latencyMs:null,permission:'unknown',stats:null,message:''}
      try{if(!driverReady())throw error('Driver MongoDB indisponível. Verifique a instalação do AL Sistemas.',503);await use(current(),async db=>{
        const start=performance.now();await db.command({ping:1,maxTimeMS:3000});result.latencyMs=Math.round(performance.now()-start);result.connected=true;
        try{await db.collection('api_credentials').findOne({}, {projection:{_id:1},maxTimeMS:3000});result.permission='read-ok'}catch{result.permission='read-failed';result.message='Conectado, mas não foi possível ler o cofre. Confira as permissões.'}
        try{const r=await db.command({dbStats:1,scale:1,maxTimeMS:3000});result.stats={collections:safeNumber(r.collections),documents:safeNumber(r.objects),storageBytes:safeNumber(r.storageSize),dataBytes:safeNumber(r.dataSize),indexBytes:safeNumber(r.indexSize)}}catch{if(!result.message)result.message='Conectado; estatísticas do banco indisponíveis.'}
        if(!result.message)result.message='Conexão verificada com sucesso.'
      })}catch(e){result.message=e.status?e.message:'Falha ao verificar a conexão.'}
      recordCheck(result);return {...result,history:history()}
    },
    disconnect(input){if(busy)throw error('Outra operação do cofre está em andamento.',409);if(!input||Object.keys(input).join(',')!=='confirm'||input.confirm!=='DESCONECTAR')throw error('Confirmação inválida.',400);if(readJson(CONFIG))fs.unlinkSync(dataPath(CONFIG));try{writeJson(HISTORY,[])}catch{}return {configured:false}},
    async configure(input){const uri=connectionUri(input);if(!driverReady())throw error('Driver MongoDB indisponível. Verifique a instalação do AL Sistemas.',503);return use(uri,async db=>{await db.command({ping:1});await db.collection('api_credentials').findOne({}, {projection:{_id:1}});writeJson(CONFIG,seal(uri,'mongo-bootstrap',true));try{writeJson(HISTORY,[])}catch{}return {configured:true,connected:true}})},
    async githubRepos(page='1') {
      if(typeof page!=='string'||!/^([1-9]|[1-9][0-9]|100)$/.test(page))throw error('Página inválida.',400)
      const token=await githubToken()
      // Never follow redirects or expose provider response bodies/authorization headers.
      let response, repos
      try{response=await fetcher(`https://api.github.com/user/repos?per_page=50&page=${page}&sort=updated&direction=desc`,{headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','User-Agent':'AL-Sistemas','X-GitHub-Api-Version':'2022-11-28'},redirect:'error',signal:AbortSignal.timeout(10000)})
        if(response.status===401)throw error('Token GitHub inválido ou expirado.',401)
        if([403,429].includes(response.status))throw error('Permissão GitHub insuficiente ou limite de consultas atingido.',429)
        if(!response.ok)throw error(`GitHub: HTTP ${response.status}.`,502)
        repos=JSON.parse((await readReleaseBytes(response,1024*1024)).toString('utf8'))
        if(!Array.isArray(repos)||repos.length>50)throw error('Resposta GitHub inválida.',502)
      }catch(e){if(e.status)throw e;throw error('Falha na consulta autenticada ao GitHub.',502)}
      return {page:Number(page),hasNext:Number(page)<100&&repos.length===50,repositories:repos.filter(r=>r&&validateRepo(r.full_name)).map(r=>({repo:r.full_name,private:r.private===true,archived:r.archived===true,defaultBranch:typeof r.default_branch==='string'?r.default_branch.slice(0,100):'',url:'https://github.com/'+r.full_name}))}
    },
    async list(){return use(current(),async db=>{const docs=await db.collection('api_credentials').find({_id:{$in:providers}},{projection:{_id:1,updatedAt:1}}).limit(providers.length).toArray();return docs.filter(d=>providers.includes(d._id)).map(d=>({provider:d._id,updatedAt:d.updatedAt}))})},
    async save(input){if(!input||Object.keys(input).sort().join(',')!=='provider,secret'||!providers.includes(input.provider)||typeof input.secret!=='string'||input.secret.length<1||input.secret.length>4096||/[\x00-\x1f]/.test(input.secret))throw error('Credencial inválida.',400);const {provider,secret}=input;return use(current(),async db=>{await db.collection('api_credentials').updateOne({_id:provider},{$set:{encrypted:seal(secret,'provider:'+provider),updatedAt:new Date().toISOString()}},{upsert:true});return {provider,saved:true}})}
  }
}
