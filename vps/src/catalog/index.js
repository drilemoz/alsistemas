import crypto from 'node:crypto'
import { readJson, writeJson } from '../store.js'
import { validateRepo, readReleaseBytes } from '../updates.js'
const FILE = 'development-catalog.json'
const MAX = 100
const types = ['android','web','service','other']
const invalid = (message='Confira os campos do projeto.') => Object.assign(new Error(message),{status:400})
const conflict = message => Object.assign(new Error(message),{status:409})
const missing = () => Object.assign(new Error('Projeto não cadastrado.'),{status:404})
const idOk = id => typeof id === 'string' && /^[a-f0-9]{24}$/.test(id)
function field(value,max,required=false){
  if(typeof value!=='string'||value.length>max||/[\u0000-\u001f\u007f]/.test(value)||(required&&!value.trim()))throw invalid()
  return value.trim()
}
export function validateProject(input){
  if(!input||Object.keys(input).sort().join(',')!=='channel,installed,name,packageId,repo,type')throw invalid()
  const name=field(input.name,80,true),repo=field(input.repo,140,true),packageId=field(input.packageId,150),installed=field(input.installed,100)
  if(!validateRepo(repo)||!types.includes(input.type)||!['stable','preview'].includes(input.channel))throw invalid('Repositório, tipo ou canal inválido.')
  if(packageId&&(!/^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/.test(packageId)||input.type!=='android'))throw invalid('Identificador de pacote Android inválido.')
  return {name,repo,type:input.type,packageId,installed,channel:input.channel}
}
export function listProjects(){
  const data=readJson(FILE)
  if(data===null)return []
  if(!Array.isArray(data)||data.length>MAX)throw new Error('Catálogo persistente inválido.')
  const ids=new Set(),repos=new Set()
  return data.map(({id,...input})=>{const p=validateProject(input);if(!idOk(id)||ids.has(id)||repos.has(p.repo.toLowerCase()))throw new Error('Catálogo persistente inválido.');ids.add(id);repos.add(p.repo.toLowerCase());return {id,...p}})
}
export function getProject(id){if(!idOk(id))throw invalid();const p=listProjects().find(p=>p.id===id);if(!p)throw missing();return p}
export function saveProject(input,id=null){
  const p=validateProject(input),all=listProjects()
  if(id!==null&&(!idOk(id)||!all.some(p=>p.id===id)))throw missing()
  if(all.some(x=>x.id!==id&&x.repo.toLowerCase()===p.repo.toLowerCase()))throw conflict('Repositório já cadastrado.')
  if(id===null&&all.length>=MAX)throw conflict('Limite de 100 projetos atingido.')
  const saved={id:id??crypto.randomBytes(12).toString('hex'),...p}
  writeJson(FILE,id===null?[...all,saved]:all.map(x=>x.id===id?saved:x));return saved
}
export function removeProject(id){if(!idOk(id))throw invalid();const all=listProjects();if(!all.some(p=>p.id===id))throw missing();writeJson(FILE,all.filter(p=>p.id!==id))}
const safeTag = s => typeof s==='string'&&s.length<=100&&/^[A-Za-z0-9][A-Za-z0-9._+-]*$/.test(s)&&!s.includes('..')
const safeAsset = s => typeof s==='string'&&s.length<=200&&/^[A-Za-z0-9][A-Za-z0-9._+-]*$/.test(s)&&!s.includes('..')
export async function lookupCatalogRelease(project,fetcher=fetch){
  const {repo,channel,installed}=validateProject(Object.fromEntries(['name','repo','type','packageId','installed','channel'].map(k=>[k,project[k]])))
  const url=`https://api.github.com/repos/${repo}/releases${channel==='stable'?'/latest':'?per_page=10'}`
  const res=await fetcher(url,{headers:{Accept:'application/vnd.github+json','User-Agent':'AL-Sistemas'},redirect:'error',signal:AbortSignal.timeout(10000)})
  if(res.status===404)return {status:'unavailable',message:'Sem Release pública acessível, repositório privado ou inexistente.'}
  if([403,429].includes(res.status))throw Object.assign(new Error('GitHub recusou a consulta ou atingiu o limite de requisições.'),{status:429})
  if(!res.ok)throw Object.assign(new Error(`GitHub: HTTP ${res.status}.`),{status:502})
  const data=JSON.parse((await readReleaseBytes(res,1024*1024)).toString('utf8'))
  const candidates=channel==='stable'?[data]:data
  if(!Array.isArray(candidates))throw Object.assign(new Error('Resposta GitHub inválida.'),{status:502})
  const valid=candidates.filter(r=>r&&r.draft===false&&typeof r.prerelease==='boolean'&&(channel==='preview'||!r.prerelease)&&safeTag(r.tag_name)&&typeof r.published_at==='string'&&Number.isFinite(Date.parse(r.published_at)))
  valid.sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at))
  const r=valid[0]
  if(!r)return {status:'unavailable',message:'Nenhuma Release publicada compatível com o canal na consulta.'}
  const base=`https://github.com/${repo}/releases`,tag=encodeURIComponent(r.tag_name)
  const assets=(Array.isArray(r.assets)?r.assets:[]).filter(a=>a&&safeAsset(a.name)&&Number.isSafeInteger(a.size)&&a.size>=0&&a.state==='uploaded').slice(0,60).map(a=>({name:a.name,bytes:a.size,apk:/\.apk$/i.test(a.name),url:`${base}/download/${tag}/${encodeURIComponent(a.name)}`}))
  const normalized=s=>s.replace(/^v(?=\d)/i,'')
  return {status:'published',tag:r.tag_name,prerelease:r.prerelease,publishedAt:r.published_at,url:`${base}/tag/${tag}`,assets,comparison:!installed?'unknown':normalized(installed)===normalized(r.tag_name)?'same':'different',checkedAt:new Date().toISOString()}
}
