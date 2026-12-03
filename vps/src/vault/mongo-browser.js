// Administrative, bounded, read-only browser for the configured database.
const fail=(message,status=400)=>Object.assign(new Error(message),{status})
export function visibleCollection(name){return typeof name==='string'&&/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,119}$/.test(name)&&!/(?:^|[._-])(?:api|vault|credential[s]?|secret[s]?|token[s]?|session[s]?|password[s]?|auth)(?:$|[._-])/i.test(name)&&!/^system(?:\.|$)/i.test(name)}
const plainNumber=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0?n:null
export async function mongoCollections(db){
  const list=await db.listCollections({type:'collection'},{nameOnly:true,authorizedCollections:true}).toArray();return {database:'alsistemas',collections:list.map(x=>x.name).filter(visibleCollection).sort().slice(0,200)}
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
