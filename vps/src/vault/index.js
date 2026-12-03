import fs from 'node:fs'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'
import { dataPath, readJson, writeJson } from '../store.js'
import { validateRepo, readReleaseBytes } from '../updates.js'

const CONFIG='api-vault-mongo.json', KEY='api-vault.key', DB='alsistemas'
const providers=['gemini','github','openai','groq','anthropic','cloudflare','spaceship']
const requireDriver=createRequire('/opt/alsistemas-mongo-driver/package.json')
const error=(message,status=422)=>Object.assign(new Error(message),{status})
function driver(){try{return requireDriver('/opt/alsistemas-mongo-driver/node_modules/mongodb').MongoClient}catch{throw error('Driver MongoDB opcional indisponível. Consulte a instalação na documentação.',503)}}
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
  if(fields==='uri')return uriCheck(input.uri)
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
  async function use(uri,fn){if(busy)throw error('Outra operação do cofre está em andamento.',409);busy=true;let client;try{client=clientFactory(uri);await client.connect();return await fn(client.db(DB))}catch(e){if(e.status)throw e;throw error('MongoDB indisponível ou sem permissão. Confira a URI, rede e usuário.',503)}finally{try{await client?.close()}catch{}busy=false}}
  function current(){const c=readJson(CONFIG);if(!c)throw error('Configure o MongoDB primeiro.',409);return open(c,'mongo-bootstrap')}
  return {
    status(){return {configured:!!readJson(CONFIG),driver:driverReady(),database:DB,providers}},
    async configure(input){const uri=connectionUri(input);return use(uri,async db=>{await db.command({ping:1});await db.collection('api_credentials').findOne({}, {projection:{_id:1}});writeJson(CONFIG,seal(uri,'mongo-bootstrap',true));return {configured:true,connected:true}})},
    async githubRepos(page='1') {
      if(typeof page!=='string'||!/^([1-9]|[1-9][0-9]|100)$/.test(page))throw error('Página inválida.',400)
      const token=await use(current(),async db=>{const doc=await db.collection('api_credentials').findOne({_id:'github'});if(!doc?.encrypted)throw error('Cadastre o token GitHub na Central de APIs.',409);return open(doc.encrypted,'provider:github')})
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
