import crypto from 'node:crypto'
import {readJson,writeJson} from '../store.js'
import {getPersonalVault,validatePersonalBackup,MAX_VAULT_BYTES} from './personal.js'
export const COLLECTION='als_personal_vault'
const CONFIG='personal-vault-atlas.json', ID='owner'
const fail=(message,status=400)=>Object.assign(new Error(message),{status})
const b64=(s,n)=>typeof s==='string'&&s.length===n&&/^[A-Za-z0-9_-]+$/.test(s)
const nameValid=n=>typeof n==='string'&&/^[A-Za-z0-9_-]{1,63}$/.test(n)&&!['admin','local','config'].includes(n.toLowerCase())
const fields=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).sort().join(',')===keys
const wrapped=v=>v&&b64(v.salt,22)&&b64(v.iv,16)&&b64(v.data,64)
const sealed=v=>v&&b64(v.iv,16)&&typeof v.data==='string'&&v.data.length>=23&&v.data.length<=25000&&/^[A-Za-z0-9_-]+$/.test(v.data)
const projection={_id:1,iv:1,data:1}
async function inspect(db){
 const list=await db.listCollections({type:'collection'},{nameOnly:true,authorizedCollections:true}).toArray()
 if(!list.length)throw fail('Banco inexistente, vazio ou sem permissão de leitura. Confira MONGODB_DB.',404)
 const names=new Set(list.map(c=>c.name)), legacyNames=['users','entries','vault_settings'];
 const found=legacyNames.filter(n=>names.has(n));
 const doc=names.has(COLLECTION)?await db.collection(COLLECTION).findOne({_id:ID}):null
 if(doc){if(!b64(doc.revision,32))throw fail('Revisão do cofre Atlas inválida.',409);validatePersonalBackup(doc.backup);return {legacy:false,doc,collections:found,owner:null}}
 const owner=names.has('users')?await db.collection('users').findOne({_id:ID},{projection:{_id:1,envelope:1}}):null;
 const legacy=!!owner;
 if(legacy&&(!wrapped(owner.envelope?.password)||!wrapped(owner.envelope?.recovery)||owner.envelope.version!==1||!names.has('entries')))throw fail('Estrutura original do Vault incompleta ou incompatível. Nenhum dado alterado.',409)
 if(!legacy&&found.length)throw fail('Coleções legadas encontradas sem proprietário válido. Nenhum dado alterado.',409)
 if(names.has(COLLECTION)&&!doc&&await db.collection(COLLECTION).findOne({},{projection:{_id:1}}))throw fail('Coleção de destino ocupada por dados desconhecidos.',409)
 return {legacy,doc,collections:found,owner}
}
export function createPersonalAtlas({use,current,clusterOf,readConfig=()=>readJson(CONFIG),saveConfig=v=>writeJson(CONFIG,v),readLocal=getPersonalVault}){
 const config=()=>readConfig()
 function connection(){const uri=current(),cluster=clusterOf(uri)?.toLowerCase();if(!cluster||!/^mongodb\+srv:\/\//i.test(uri))throw fail('Configure uma conexão MongoDB Atlas na Central de APIs.',409);return {uri,cluster}}
 function dbName(n){if(!nameValid(n))throw fail('Informe o nome do banco MONGODB_DB existente.');return n}
 async function selected(fn){const cfg=config();if(!cfg)throw fail('Ative o armazenamento Atlas primeiro.',409);const {uri,cluster}=connection();if(cfg.cluster!==cluster)throw fail('O cluster da Central de APIs mudou. Reconecte o cluster original antes de acessar o cofre.',409);return use(uri,async(_,client)=>{const latest=config();if(latest?.database!==cfg.database||latest?.cluster!==cfg.cluster)throw fail('Configuração alterada. Reabra o cofre.',409);return fn(client.db(dbName(cfg.database)),cfg)})}
 const summarize=(info,cfg)=>({database:cfg.database,cluster:cfg.cluster,connected:true,legacy:info.legacy,remote:!!info.doc,local:!!readLocal().backup,collections:info.collections})
 return {
  enabled:()=>!!config(),
  settings:()=>({configured:!!config(),database:config()?.database||'',cluster:config()?.cluster||'',local:!!readLocal().backup}),
  async configure(input){if(!fields(input,'action,database')||!['test','activate'].includes(input.action))throw fail('Campos inválidos.');const database=dbName(input.database),{uri,cluster}=connection();return use(uri,async(_,client)=>{const info=await inspect(client.db(database)),cfg={database,cluster};if(input.action==='activate'){const old=config();if(old&&(old.database!==database||old.cluster!==cluster))throw fail('Já existe um banco vinculado. A troca não é permitida nesta versão para evitar perda de acesso.',409);saveConfig(cfg)}return summarize(info,cfg)})},
  async get(){return selected(async(db,cfg)=>{const info=await inspect(db);return {revision:info.doc?.revision??null,backup:info.doc?.backup??null,storage:'atlas',database:cfg.database,legacy:info.legacy,local:!!readLocal().backup}})},
  async source(kind){return selected(async db=>{const info=await inspect(db);if(info.doc)throw fail('O cofre Atlas já existe. Não será sobrescrito.',409);if(kind==='local'){const local=readLocal();if(!local.backup)throw fail('Cofre local não encontrado.',404);return {backup:validatePersonalBackup(local.backup)}}if(kind!=='legacy'||!info.legacy)throw fail('Cofre original não encontrado.',404);
    const rows=await db.collection('entries').find({ownerId:ID},{projection}).limit(501).toArray();if(rows.length>500)throw fail('O cofre original ultrapassa 500 registros. Use o backup manual.',409)
    const items=rows.map(v=>{if(typeof v._id!=='string'||!/^[0-9a-f-]{36}$/.test(v._id)||!sealed(v))throw fail('Registro original inválido.',409);return {id:v._id,iv:v.iv,data:v.data}})
    const settings=info.collections.includes('vault_settings')?await db.collection('vault_settings').findOne({_id:ID,ownerId:ID},{projection}):null;if(settings&&!sealed(settings))throw fail('Preferências originais inválidas.',409)
    const owner=await db.collection('users').findOne({_id:ID},{projection:{_id:0,vaultName:1,vaultDescription:1,accentColor:1,logoImage:1,iconImage:1}})
    const wrap=({salt,iv,data})=>({salt,iv,data});const {password,recovery}=info.owner.envelope;const snapshot={envelope:{version:1,password:wrap(password),recovery:wrap(recovery)},items,settings:settings?{iv:settings.iv,data:settings.data}:null,brand:owner?Object.fromEntries(['vaultName','vaultDescription','accentColor','logoImage','iconImage'].filter(k=>Object.hasOwn(owner,k)).map(k=>[k,owner[k]])):null};if(Buffer.byteLength(JSON.stringify(snapshot))>MAX_VAULT_BYTES)throw fail('Origem acima de 10 MB. Use backup manual.',413);return snapshot
  })},
  async save(input){if(!fields(input,'backup,revision')&&!fields(input,'backup,revision,source'))throw fail('Campos inválidos.');if(input.revision!==null&&!b64(input.revision,32))throw fail('Revisão inválida.');const backup=validatePersonalBackup(input.backup);return selected(async db=>{const info=await inspect(db),old=info.doc,collection=db.collection(COLLECTION),revision=crypto.randomBytes(24).toString('base64url');if((old?.revision??null)!==input.revision)throw fail('O cofre foi alterado em outra sessão. Reabra antes de salvar.',409);if(!old){const local=!!readLocal().backup;if((info.legacy||local)&&!['legacy','local','backup'].includes(input.source))throw fail('Já há dados existentes. Escolha uma origem para migração.',409);if(input.source==='legacy'&&!info.legacy||input.source==='local'&&!local)throw fail('Origem de migração indisponível.',409);try{await collection.insertOne({_id:ID,revision,backup,updatedAt:new Date()})}catch(e){if(e.code===11000)throw fail('O cofre já foi criado em outra sessão.',409);throw e}}else{if(input.source)throw fail('Migração não pode substituir um cofre Atlas.',409);const result=await collection.updateOne({_id:ID,revision:input.revision},{$set:{revision,backup,updatedAt:new Date()}});if(result.matchedCount!==1)throw fail('Conflito de revisão. Reabra o cofre.',409)}return {revision}})}
 }
}
