import { createSync, SYNC_DB } from '../sync.js'
import {encryptRecovery,decryptRecovery,validateRecovery} from './recovery.js'
import {createPersonalAtlas} from './personal-atlas.js'
import {advancedProviders,normalizeAdvanced} from './advanced-connections.js'
import fs from 'node:fs'
import { splitAtlasUri } from '../../public/atlas-import.js'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'
import { dataPath, readJson, writeJson } from '../store.js'
import { validateRepo, readReleaseBytes } from '../updates.js'
import { mongoCollections, inspectMongo, mutateMongo, mongoDatabases } from './mongo-browser.js'
import { createVercelManager } from './vercel-manager.js'
import { createGithubManager } from './github-manager.js'
import { lookupCatalogRelease } from '../catalog/index.js'
import { readLegacySpaceship, spaceshipStatus } from '../integrations.js'
import { parseEnv, envLine, providerVariables, probeProvider, validateSecret, structuredProviders, cloudinaryCredentials } from './provider-connections.js'

const CONFIG='api-vault-mongo.json', KEY='api-vault.key', DB='alsistemas'
const providers=[...Object.keys(providerVariables),...structuredProviders]
const requireDriver=createRequire(import.meta.url)
const legacyDriver=createRequire('/opt/alsistemas-mongo-driver/package.json')
const HISTORY='api-vault-mongo-history.json', SHIP_CENTRAL='api-vault-spaceship-central.json'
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
function open(value,context,key){try{if(value.v!==1)throw Error();const decipher=crypto.createDecipheriv('aes-256-gcm',key??master(),Buffer.from(value.iv,'base64'));decipher.setAAD(Buffer.from(context));decipher.setAuthTag(Buffer.from(value.tag,'base64'));return Buffer.concat([decipher.update(Buffer.from(value.data,'base64')),decipher.final()]).toString('utf8')}catch{throw error('Não foi possível abrir a configuração criptografada.',503)}}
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
  async function selected(client,db,name){if(name===SYNC_DB)throw error('Banco reservado à Central de Sincronização.',403);if(!name||name===DB)return db;const names=await mongoDatabases(client);if(!names.includes(name))throw error('Banco não autorizado.',403);return client.db(name)}
  const activeProviders=[...Object.keys(providerVariables),...structuredProviders]
  function secretValue(provider,doc){if(!doc?.encrypted)return null;const value=open(doc.encrypted,'provider:'+provider);if(!structuredProviders.includes(provider))return value;try{const pair=JSON.parse(value);if(provider==='cloudinary')return cloudinaryCredentials(pair);if(pair&&typeof pair.apiKey==='string'&&typeof pair.apiSecret==='string')return pair}catch{}return null}
  async function stored(provider){return use(current(),async db=>secretValue(provider,await db.collection('api_credentials').findOne({_id:provider})))}
  async function spaceshipCredentials(){
    // Existing DNS integration remains usable if Atlas was never configured or no pair has migrated.
    const central=!!readJson(SHIP_CENTRAL);if(!readJson(CONFIG)){if(central)throw error('Reconecte o Atlas para usar a Spaceship central.',409);return readLegacySpaceship()}try{const pair=await stored('spaceship');if(pair)return pair;if(central)throw error('Cadastre novamente a Spaceship no cofre atual.',409);return readLegacySpaceship()}catch(e){if(central)throw e;const legacy=readLegacySpaceship();if(legacy)return legacy;throw e}
  }
  async function verifiedSave(provider,secret,createOnly=false){
    if(!activeProviders.includes(provider))throw error('Provedor inválido.',400)
    const uri=current()
    if(createOnly&&await use(uri,db=>db.collection('api_credentials').findOne({_id:provider})))throw error('Credencial já cadastrada. Gerencie a substituição na Central de APIs.',409)
    const result=await probeProvider(provider,secret,fetcher)
    if(current()!==uri)throw error('A conexão MongoDB mudou durante o teste. Tente novamente.',409)
    const value=provider==='spaceship'?JSON.stringify({apiKey:secret.apiKey,apiSecret:secret.apiSecret}):provider==='cloudinary'?JSON.stringify(cloudinaryCredentials(secret)):advancedProviders.includes(provider)?normalizeAdvanced(provider,secret):validateSecret(secret)
    await use(uri,async db=>{const collection=db.collection('api_credentials'),fields={encrypted:seal(value,'provider:'+provider),updatedAt:new Date().toISOString(),lastCheck:result,checkHistory:[result]};if(createOnly){try{await collection.insertOne({_id:provider,...fields})}catch(e){if(e.code===11000)throw error('Credencial cadastrada durante a operação. Nenhuma substituição realizada.',409);throw e}}else await collection.updateOne({_id:provider},{$set:fields},{upsert:true});if(provider==='spaceship')writeJson(SHIP_CENTRAL,{configured:true})})
    return {provider,saved:true,...result}
  }
  async function importPreview(text){const parsed=parseEnv(text);return {providers:Object.keys(parsed.entries),invalid:parsed.invalid,ignored:parsed.ignored,configured:!!readJson(CONFIG)}}
  return {
    sync:createSync({withDb:fn=>use(current(),(_,client)=>fn(client.db(SYNC_DB)))}),
    personalAtlas:createPersonalAtlas({use,current,clusterOf:uri=>connectionInfo(uri).cluster}),
    vercel:createVercelManager({token:()=>stored('vercel'),fetcher}),
    github,spaceshipCredentials,spaceshipCentral:()=>!!readJson(SHIP_CENTRAL),
    async personalTransfer(input){if(!input||Object.keys(input).sort().join(',')!=='confirm,provider,secret'||input.confirm!=='COPIAR'||!Object.hasOwn(providerVariables,input.provider)||advancedProviders.includes(input.provider))throw error('Seleção ou confirmação inválida.',400);validateSecret(input.secret);return verifiedSave(input.provider,input.secret,true)},
    async providerSave(input){if(!input||!activeProviders.includes(input.provider))throw error('Provedor inválido.',400);const {provider}=input;const fields=Object.keys(input).sort().join(',');if(provider==='spaceship'){if(fields!=='apiKey,apiSecret,provider')throw error('Informe as duas chaves da Spaceship.',400);return verifiedSave(provider,{apiKey:input.apiKey,apiSecret:input.apiSecret})}if(provider==='cloudinary'){if(fields!=='apiKey,apiSecret,cloudName,provider')throw error('Informe Cloud Name, API Key e API Secret.',400);return verifiedSave(provider,{cloudName:input.cloudName,apiKey:input.apiKey,apiSecret:input.apiSecret})}if(fields!=='provider,secret')throw error('Campos inválidos.',400);return verifiedSave(provider,input.secret)},
    async providerCheck(input){
      if(!input||Object.keys(input).join(',')!=='provider'||!activeProviders.includes(input.provider))throw error('Provedor inválido.',400)
      const p=input.provider,uri=current();const doc=await use(uri,db=>db.collection('api_credentials').findOne({_id:p}));const value=secretValue(p,doc)||(p==='spaceship'?await spaceshipCredentials():null);if(!value)throw error('Cadastre uma credencial primeiro.',409)
      let result;const start=performance.now();try{result=await probeProvider(p,value,fetcher)}catch(e){result={connected:false,latencyMs:Math.round(performance.now()-start),checkedAt:new Date().toISOString(),message:e.status?e.message:'Falha de comunicação.'}}
      // A check must never overwrite a credential changed or removed during the probe.
      if(doc?.encrypted&&secretValue(p,doc)){if(current()!==uri)throw error('A conexão MongoDB mudou durante o teste.',409);await use(uri,async db=>{const latest=await db.collection('api_credentials').findOne({_id:p});if(!latest?.encrypted||latest.encrypted.tag!==doc.encrypted.tag)throw error('Credencial alterada durante o teste. Tente novamente.',409);const updated=await db.collection('api_credentials').updateOne({_id:p,'encrypted.tag':doc.encrypted.tag},{$set:{lastCheck:result},$push:{checkHistory:{$each:[result],$position:0,$slice:20}}});if(updated?.matchedCount===0)throw error('Credencial alterada durante o teste. Tente novamente.',409)})}
      return {provider:p,...result}
    },
    async providerDisconnect(input){if(!input||Object.keys(input).sort().join(',')!=='confirm,provider'||!activeProviders.includes(input.provider)||input.confirm!=='DESCONECTAR')throw error('Confirmação inválida.',400);const p=input.provider;return use(current(),async db=>{const collection=db.collection('api_credentials');const doc=await collection.findOne({_id:p});if(!secretValue(p,doc))throw error('Não existe credencial central para desconectar. A integração DNS legada não é removida aqui.',409);if(p==='spaceship')writeJson(SHIP_CENTRAL,{configured:true});await collection.deleteOne({_id:p});return {provider:p,configured:false}})},
    async providerOverview(){const list=readJson(CONFIG)?await use(current(),async db=>{const docs=await db.collection('api_credentials').find({_id:{$in:providers}}).limit(providers.length).toArray();return docs.filter(d=>providers.includes(d._id)).map(d=>({provider:d._id,updatedAt:d.updatedAt,lastCheck:d.lastCheck||null,history:Array.isArray(d.checkHistory)?d.checkHistory.slice(0,20):d.lastCheck?[d.lastCheck]:[],configured:!structuredProviders.includes(d._id)||!!secretValue(d._id,d)}))}):[];if(!list.some(d=>d.provider==='spaceship'&&d.configured)&&!readJson(SHIP_CENTRAL)&&spaceshipStatus().configured){const old=list.find(d=>d.provider==='spaceship');if(old){old.configured=true;old.legacy=true}else list.push({provider:'spaceship',configured:true,legacy:true})}return list},
    importPreview,
    async importEnv(input){if(!input||Object.keys(input).sort().join(',')!=='selected,text'||!Array.isArray(input.selected)||input.selected.length<1||input.selected.length>activeProviders.length+1||new Set(input.selected).size!==input.selected.length)throw error('Seleção inválida.',400);const parsed=parseEnv(input.text);if(input.selected.some(p=>!Object.hasOwn(parsed.entries,p)))throw error('Seleção contém credenciais ausentes ou inválidas.',400);const results=[];const ordered=[...input.selected].sort((a,b)=>a==='mongo'?-1:b==='mongo'?1:0);for(const p of ordered){try{if(p==='mongo')await this.configure({uri:parsed.entries[p]});else await verifiedSave(p,parsed.entries[p]);results.push({provider:p,saved:true})}catch(e){results.push({provider:p,saved:false,message:e.status?e.message:'Falha na operação.'});if(p==='mongo'){for(const next of ordered.filter(x=>x!=='mongo'))results.push({provider:next,saved:false,message:'Importação interrompida: conexão MongoDB não confirmada.'});break}}}return {results}},
    async exportRecovery(password){
      if(busy)throw error('Outra operação do cofre está em andamento.',409)
      const uri=current(),key=master(),atlas=readJson('personal-vault-atlas.json'),spaceshipCentral=!!readJson(SHIP_CENTRAL)
      const payload={uri,key:key.toString('base64url'),atlas,spaceshipCentral};key.fill(0)
      const validated=validateRecovery(payload,uriCheck,u=>connectionInfo(u).cluster);validated.key.fill(0)
      return encryptRecovery(payload,password)
    },
    async restoreRecovery(file,password,preview=false){
      const payload=await decryptRecovery(file,password)
      const {key,uri,atlas,spaceshipCentral}=validateRecovery(payload,uriCheck,u=>connectionInfo(u).cluster)
      function checkLocal(){
        if(readJson(CONFIG))throw error('Já existe conexão MongoDB configurada. A recuperação não substitui uma instalação ativa.',409)
        if(fs.existsSync(dataPath(KEY))){const old=master();try{if(!crypto.timingSafeEqual(old,key))throw error('Esta instalação possui outra chave mestra. Use uma VPS limpa.',409)}finally{old.fill(0)}}
        const oldAtlas=readJson('personal-vault-atlas.json');if(oldAtlas&&(!atlas||oldAtlas.cluster!==atlas.cluster||oldAtlas.database!==atlas.database))throw error('Já existe outro vínculo do Meu Cofre. Use uma VPS limpa.',409)
        if(atlas&&readJson('personal-vault.json'))throw error('Existe um cofre local. Exporte-o antes e use uma instalação limpa.',409)
        if(readJson(SHIP_CENTRAL)&&!spaceshipCentral)throw error('Existe uma configuração Spaceship incompatível. Use uma VPS limpa.',409)
      }
      try{checkLocal();return await use(uri,async(db,client)=>{
        await db.command({ping:1});const docs=await db.collection('api_credentials').find({}).limit(101).toArray();if(docs.length>100)throw error('Quantidade de credenciais inesperada. Recuperação interrompida.',409)
        for(const doc of docs){if(!providers.includes(doc._id)||!doc.encrypted)throw error('Credencial desconhecida no Atlas. Recuperação interrompida.',409);try{open(doc.encrypted,'provider:'+doc._id,key)}catch{throw error('A chave do backup não corresponde às credenciais atuais do Atlas.',409)}}
        let remote=false;if(atlas){const vaultDb=client.db(atlas.database);const list=await vaultDb.listCollections({type:'collection'},{nameOnly:true,authorizedCollections:true}).toArray();if(!list.length)throw error('Banco do Meu Cofre indisponível ou vazio.',409);remote=!!(await vaultDb.collection('als_personal_vault').findOne({_id:'owner'},{projection:{_id:1}}))}
        checkLocal();const result={cluster:connectionInfo(uri).cluster||'',database:DB,providers:docs.map(d=>d._id),personalDatabase:atlas?.database||null,personalRemote:remote,restored:false};if(preview)return result
        // Write bootstrap last. If interrupted, the same backup can resume with the identical key and binding.
        fs.mkdirSync(dataPath('.'),{recursive:true,mode:0o700});if(!fs.existsSync(dataPath(KEY)))fs.writeFileSync(dataPath(KEY),key,{flag:'wx',mode:0o600})
        if(atlas)writeJson('personal-vault-atlas.json',atlas);if(spaceshipCentral)writeJson(SHIP_CENTRAL,{configured:true})
        writeJson(CONFIG,seal(uri,'mongo-bootstrap'));return {...result,restored:true}
      })}finally{key.fill(0)}
    },
    async exportEnv(){const lines=['# AL Sistemas — credenciais privadas. Não compartilhe nem envie ao GitHub.'];let count=0;if(readJson(CONFIG)){const uri=current();lines.push(envLine('MONGODB_URI',uri));count++;await use(uri,async db=>{const docs=await db.collection('api_credentials').find({_id:{$in:providers}}).limit(providers.length).toArray();for(const doc of docs){if(!providers.includes(doc._id)||!doc.encrypted)continue;const value=secretValue(doc._id,doc);if(doc._id==='spaceship'){if(value){lines.push(envLine('SPACESHIP_API_KEY',value.apiKey),envLine('SPACESHIP_API_SECRET',value.apiSecret));count+=2}else{lines.push(envLine('SPACESHIP_LEGACY_TOKEN',open(doc.encrypted,'provider:spaceship')));count++}}else if(doc._id==='cloudinary'){if(value){lines.push(envLine('CLOUDINARY_CLOUD_NAME',value.cloudName),envLine('CLOUDINARY_API_KEY',value.apiKey),envLine('CLOUDINARY_API_SECRET',value.apiSecret));count+=3}}else{lines.push(envLine(providerVariables[doc._id],value));count++}}})}const legacy=readLegacySpaceship();if(legacy){const hasPair=lines.some(l=>l.startsWith('SPACESHIP_API_KEY='));lines.push(envLine(hasPair?'SPACESHIP_LEGACY_API_KEY':'SPACESHIP_API_KEY',legacy.apiKey),envLine(hasPair?'SPACESHIP_LEGACY_API_SECRET':'SPACESHIP_API_SECRET',legacy.apiSecret));count+=2}if(!count)throw error('Nenhuma credencial cadastrada para exportar.',409);return lines.join('\n')+'\n'},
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
    async save(input){if(!input||Object.keys(input).sort().join(',')!=='provider,secret'||!providers.includes(input.provider)||(input.provider==='cloudinary'||advancedProviders.includes(input.provider))||typeof input.secret!=='string'||input.secret.length<1||input.secret.length>4096||/[\x00-\x1f]/.test(input.secret))throw error('Credencial inválida.',400);const {provider,secret}=input;return use(current(),async db=>{await db.collection('api_credentials').updateOne({_id:provider},{$set:{encrypted:seal(secret,'provider:'+provider),updatedAt:new Date().toISOString()}},{upsert:true});return {provider,saved:true}})}
  }
}
