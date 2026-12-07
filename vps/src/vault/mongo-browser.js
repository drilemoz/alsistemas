// Administrative, bounded, read-only browser for the configured database.
const fail=(message,status=400)=>Object.assign(new Error(message),{status})
export function visibleCollection(name){return typeof name==='string'&&!['users','entries','vault_settings','als_personal_vault'].includes(name.toLowerCase())&&/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,119}$/.test(name)&&!/(?:^|[._-])(?:api|vault|credential[s]?|secret[s]?|token[s]?|session[s]?|password[s]?|auth)(?:$|[._-])/i.test(name)&&!/^system(?:\.|$)/i.test(name)}
const plainNumber=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0?n:null
export async function mongoCollections(db,database='alsistemas'){
  const list=await db.listCollections({type:'collection'},{nameOnly:true,authorizedCollections:true}).toArray();return {database,collections:list.map(x=>x.name).filter(visibleCollection).sort().slice(0,200)}
}
export function mongoFilter(params){
  const field=params.get('field'),value=params.get('value');if(field===null&&value===null)return {};
  if(!field||!value||field.length>100||value.length>200||! /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/.test(field)||field.split('.').some(k=>['__proto__','constructor','prototype'].includes(k)))throw fail('Campo ou valor inválido.')
  let v;try{v=JSON.parse(value)}catch{throw fail('Informe um valor JSON simples, por exemplo "texto", 12 ou true.')}
  if(v!==null&&!['string','number','boolean'].includes(typeof v)||typeof v==='number'&&!Number.isFinite(v))throw fail('Somente valores JSON simples são permitidos.')
  return {[field]:{$eq:v}}
}
export async function inspectMongo(db,params){
  const keys=[...params.keys()];if(new Set(keys).size!==keys.length||keys.some(k=>!['collection','operation','page','field','value'].includes(k)))throw fail('Parâmetros inválidos.')
  const name=params.get('collection'),operation=params.get('operation'),page=params.get('page')||'1';if(!visibleCollection(name))throw fail('Coleção reservada ou inválida.',403)
  if(!['documents','indexes','stats'].includes(operation)||!/^([1-9]|[1-9][0-9]|100)$/.test(page))throw fail('Consulta inválida.')
  const existing=await db.listCollections({name,type:'collection'},{nameOnly:true,authorizedCollections:true}).toArray();if(!existing.some(x=>x.name===name))throw fail('Coleção inexistente ou não autorizada.',404)
  if(operation==='stats'){const r=await db.command({collStats:name,maxTimeMS:3000});return {result:{documents:plainNumber(r.count),dataBytes:plainNumber(r.size),storageBytes:plainNumber(r.storageSize),indexes:plainNumber(r.nindexes),indexBytes:plainNumber(r.totalIndexSize)}}}
  const collection=db.collection(name)
  if(operation==='indexes'){const cursor=collection.listIndexes({maxTimeMS:3000,batchSize:10});const result=[];try{for await(const item of cursor){if(result.length>=100)break;result.push({name:String(item.name||'').slice(0,200),key:Object.fromEntries(Object.entries(item.key||{}).slice(0,32).map(([k,v])=>[k.slice(0,100),typeof v==='number'||typeof v==='string'?v:null])),unique:item.unique===true})}}finally{await cursor.close()}return {result}}
  const filter=mongoFilter(params),n=Number(page),size=20,cursor=collection.find(filter,{maxTimeMS:3000,batchSize:1}).sort({_id:1}).skip((n-1)*size).limit(size+1);const result=[];let total=0,hasNext=false,truncated=false;
  try{for await(const d of cursor){if(result.length>=size){hasNext=n<100;break}const serialized=JSON.stringify(d);const bytes=Buffer.byteLength(serialized);if(bytes>32*1024||total+bytes>256*1024){truncated=true;result.push({_notice:'Documento acima do limite de visualização; conteúdo omitido.'});continue}total+=bytes;result.push(JSON.parse(serialized))}}finally{await cursor.close()}
  return {result,hasNext,truncated,page:n}
}

// Access only databases actually returned by Atlas for the configured user.
export async function mongoDatabases(client){
  try{const r=await client.db('admin').admin().listDatabases({nameOnly:true,authorizedDatabases:true});return [...new Set(['alsistemas',...r.databases.map(d=>d.name).filter(n=>typeof n==='string'&&/^[A-Za-z0-9_-]{1,63}$/.test(n)&&!['admin','local','config','alsistemas_sync'].includes(n.toLowerCase()))])].sort().slice(0,100)}catch{return ['alsistemas']}
}
function documentValue(v,depth=0){if(depth>12)throw fail('JSON profundo demais.');if(v===null||typeof v==='string'||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v))return v;if(Array.isArray(v)){if(v.length>500)throw fail('Array grande demais.');return v.map(x=>documentValue(x,depth+1))}if(!v||typeof v!=='object')throw fail('JSON inválido.');const entries=Object.entries(v);if(entries.length>200||entries.some(([k])=>!k||k.startsWith('$')||k.includes('.')||k.includes('\0')||['__proto__','constructor','prototype'].includes(k)))throw fail('Chaves de documento inválidas.');return Object.fromEntries(entries.map(([k,x])=>[k,documentValue(x,depth+1)]))}
function doc(v){if(!v||Array.isArray(v)||typeof v!=='object')throw fail('Informe um objeto JSON.');return documentValue(v)}
export async function mutateMongo(db,input,objectId){
  const {operation,collection:name,confirm}=input||{};if(!visibleCollection(name))throw fail('Coleção reservada ou inválida.',403)
  if(confirm!==`${operation}:${name}`)throw fail('Confirmação inválida.')
  const allowed=['createCollection','dropCollection','insert','replace','delete','createIndex','dropIndex'];if(!allowed.includes(operation))throw fail('Operação desconhecida.')
  const existing=await db.listCollections({name,type:'collection'},{nameOnly:true,authorizedCollections:true}).toArray();const found=existing.some(x=>x.name===name)
  if(operation==='createCollection'){if(found)throw fail('Coleção existente.',409);await db.createCollection(name);return {created:true}}
  if(!found)throw fail('Coleção inexistente ou não autorizada.',404)
  const c=db.collection(name)
  if(operation==='dropCollection')return {deleted:await c.drop()}
  if(operation==='insert'){const docs=Array.isArray(input.document)?input.document:[input.document];if(!docs.length||docs.length>50)throw fail('Limite de 50 documentos.');const values=docs.map(doc);const r=await c.insertMany(values,{ordered:true});return {inserted:r.insertedCount}}
  if(['replace','delete'].includes(operation)){let id=input.id;if(input.idType==='objectId'){if(typeof id!=='string'||! /^[a-f0-9]{24}$/i.test(id))throw fail('ObjectId inválido.');id=objectId(id)}else if(input.idType!=='json'||!(typeof id==='string'||typeof id==='number'&&Number.isFinite(id)||typeof id==='boolean'||id===null))throw fail('ID JSON simples inválido.');const filter={_id:{$eq:id}};if(operation==='delete')return {deleted:(await c.deleteOne(filter)).deletedCount};const replacement=doc(input.document);if(Object.hasOwn(replacement,'_id'))throw fail('Remova _id do documento de substituição.');const r=await c.replaceOne(filter,replacement,{upsert:false});return {matched:r.matchedCount,modified:r.modifiedCount}}
  if(operation==='createIndex'){const keys=input.keys;if(!keys||typeof keys!=='object'||Array.isArray(keys)||Object.keys(keys).length<1||Object.keys(keys).length>5||Object.entries(keys).some(([k,v])=>! /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/.test(k)||k.split('.').some(x=>['__proto__','constructor','prototype'].includes(x))||![1,-1].includes(v)))throw fail('Índice inválido. Use campos com 1 ou -1.');return {index:await c.createIndex(keys,{unique:input.unique===true,maxTimeMS:10000})}}
  if(typeof input.index!=='string'||!input.index||input.index.length>200||input.index==='_id_'||input.index.includes('\0'))throw fail('Índice inválido ou protegido.');await c.dropIndex(input.index);return {deleted:true}
}
