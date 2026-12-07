import crypto from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { readReleaseBytes, validateRepo } from '../updates.js'
const exec=promisify(execFile), parser=fileURLToPath(new URL('./github_zip.py',import.meta.url))
const err=(message,status=400)=>Object.assign(new Error(message),{status})
const shaOk=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s)
const idOk=n=>Number.isSafeInteger(n)&&n>0
const branchOk=s=>typeof s==='string'&&s.length<=150&&/^[A-Za-z0-9_][A-Za-z0-9_./-]*$/.test(s)&&!s.includes('..')&&!s.includes('//')&&!s.endsWith('/')&&!s.endsWith('.')&&s.split('/').every(p=>!p.startsWith('.')&&!p.endsWith('.lock'))
const text=(s,max=200)=>typeof s==='string'?s.slice(0,max):''
const date=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))?new Date(s).toISOString():null
const hash=b=>crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex')
const repoBase=r=>{if(!validateRepo(r)||r.split('/').some(p=>p==='.'||p==='..'))throw err('Repositório inválido.');return '/repos/'+r}
const encodedBranch=s=>s.split('/').map(encodeURIComponent).join('/')
const list=(v,max=100)=>{if(!Array.isArray(v)||v.length>max)throw err('Resposta GitHub inválida.',502);return v}
const validPage=p=>{if(!/^(?:[1-9]|[1-9][0-9]|100)$/.test(p))throw err('Página inválida.');return p}
function metadata(files){
  const values={version:new Set(),versionCode:new Set(),packageId:new Set()}
  for(const f of files){if(!/(?:^|\/)(?:build\.gradle(?:\.kts)?|VERSION|pubspec\.yaml|app_identity\.json|github-manager\.json)$/.test(f.path)||f.data.length>400000)continue
    const s=Buffer.from(f.data,'base64').toString('utf8');const add=(key,v)=>{if(v&&v.length<=150)values[key].add(v)}
    if(/(?:^|\/)VERSION$/.test(f.path)){if(/^[\w.+-]+$/.test(s.trim()))add('version',s.trim());continue}
    if(/\.json$/.test(f.path)){try{const j=JSON.parse(s);add('version',typeof j.version==='string'?j.version:null);add('versionCode',Number.isSafeInteger(j.versionCode)?String(j.versionCode):null);add('packageId',typeof j.packageId==='string'?j.packageId:null)}catch{}continue}
    if(f.path.endsWith('pubspec.yaml')){const m=s.match(/^version:\s*([\w.-]+)(?:\+(\d+))?/m);if(m){add('version',m[1]);add('versionCode',m[2])}continue}
    for(const m of s.matchAll(/\b(versionName|versionCode|applicationId)\s*(?:=\s*)?(?:["']([^"'\r\n]+)["']|(\d+)(?![\w.]))/g))add({versionName:'version',versionCode:'versionCode',applicationId:'packageId'}[m[1]],m[2]||m[3])
  }
  return Object.fromEntries(Object.entries(values).map(([k,v])=>[k,[...v].slice(0,10)]))
}
export function createGithubManager({token,fetcher=fetch,parse=async(file,strip)=>{try{const {stdout}=await exec('python3',[parser,file,strip?'1':'0'],{maxBuffer:50*1024*1024,timeout:20000});return JSON.parse(stdout)}catch{throw err('ZIP inválido, com arquivos sensíveis ou acima dos limites (32 MiB descompactados).',422)}}}){
  let active=null,busy=false
  const ttl=15*60*1000
  function clear(){if(active?.timer)clearTimeout(active.timer);active=null}
  function expire(job){clearTimeout(job.timer);job.timer=setTimeout(()=>{if(active===job&&job.state!=='running')clear()},ttl);job.timer.unref?.()}
  async function request(t,endpoint,method='GET',data,download=false){
    let r;try{r=await fetcher('https://api.github.com'+endpoint,{method,headers:{Authorization:'Bearer '+t,Accept:download?'application/octet-stream':'application/vnd.github+json','User-Agent':'AL-Sistemas','X-GitHub-Api-Version':'2022-11-28',...(data===undefined?{}:{'Content-Type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)}),redirect:download?'manual':'error',signal:AbortSignal.timeout(download?120000:20000)})}catch{throw err('Falha de comunicação com GitHub. Verifique o estado antes de repetir uma alteração.',502)}
    if(download&&[301,302,303,307,308].includes(r.status)){const location=r.headers.get('location');let u;try{u=new URL(location)}catch{throw err('Redirecionamento inválido.',502)}if(u.protocol!=='https:'||u.username||u.password||u.port||!(/(?:^|\.)githubusercontent\.com$|(?:^|\.)github\.com$|(?:^|\.)blob\.core\.windows\.net$|(?:^|\.)amazonaws\.com$/.test(u.hostname)))throw err('Destino de download não autorizado.',502);await r.body?.cancel();return {location:u.href}}
    if(!r.ok){await r.body?.cancel();throw err(`GitHub HTTP ${r.status}. Confira permissões, proteção da branch e limites.`,[401,403,404,409,422,429].includes(r.status)?r.status:502)}
    if(download){if(/application\/(?:vnd\.github\+)?json/i.test(r.headers.get('content-type')||'')){await r.body?.cancel();throw err('GitHub não devolveu um arquivo para download.',502)}return {response:r}}
    if(r.status===204)return {accepted:true}
    try{return JSON.parse((await readReleaseBytes(r,8*1024*1024)).toString('utf8'))}catch{throw err('Resposta GitHub inválida ou grande demais.',502)}
  }
  async function head(t,b,branch){const r=await request(t,b+'/git/ref/heads/'+encodedBranch(branch));if(!shaOk(r.object?.sha)||r.object.type!=='commit')throw err('Branch sem commit válido.',422);return r.object.sha}
  function jobFor(repo,session,id){if(!active||active.repo!==repo||active.session!==session||active.id!==id)throw err('Prévia expirada ou inexistente.',404);return active}
  const summary=j=>({id:j.id,state:j.state,branch:j.branch,base:j.head,changes:j.changes,ignored:j.ignored,metadata:j.metadata,bytes:j.bytes,unchanged:j.unchanged,progress:j.progress||0,commit:j.commit||null,error:j.error||null})
  async function commit(job,message){
    try{const t=await token(),b=repoBase(job.repo);if(await head(t,b,job.branch)!==job.head)throw err('Branch mudou após a prévia. Gere outra prévia.',409)
      const entries=[];let done=0;const deadline=Date.now()+300000;for(const f of job.files){if(Date.now()>deadline)throw err('Tempo limite de publicação. Gere outra prévia.',408);const buffer=Buffer.from(f.data,'base64');const decoded=buffer.toString('utf8');if(!buffer.includes(0)&&Buffer.from(decoded).equals(buffer)){entries.push({path:f.path,mode:f.mode,type:'blob',content:decoded})}else{const blob=await request(t,b+'/git/blobs','POST',{content:f.data,encoding:'base64'});if(blob.sha!==hash(buffer))throw err('GitHub retornou hash de blob inesperado.',502);entries.push({path:f.path,mode:f.mode,type:'blob',sha:blob.sha})}job.progress=Math.floor(++done/job.files.length*75)}
      const tree=await request(t,b+'/git/trees','POST',{base_tree:job.tree,tree:entries});if(!shaOk(tree.sha))throw err('Árvore inválida.',502)
      const c=await request(t,b+'/git/commits','POST',{message,tree:tree.sha,parents:[job.head]});if(!shaOk(c.sha))throw err('Commit inválido.',502);job.progress=90
      if(await head(t,b,job.branch)!==job.head)throw err('Branch mudou durante a publicação. Nenhuma referência foi atualizada.',409)
      const ref=await request(t,b+'/git/refs/heads/'+encodedBranch(job.branch),'PATCH',{sha:c.sha,force:false});if(ref.object?.sha!==c.sha)throw err('Não foi possível confirmar o commit na branch. Confira o GitHub.',502)
      job.commit=c.sha;job.progress=100;job.state='completed'
    }catch(e){job.error=e.status?e.message:'Falha na publicação. Confira a branch no GitHub.';job.state='failed'}finally{job.files=[];expire(job)}
  }
  // Read immutable Git objects, never follow URLs or execute repository content.
  async function readBlob(repo,sha){
    const b=repoBase(repo);if(!shaOk(sha))throw err('Hash inválido.');
    const t=await token(),v=await request(t,b+'/git/blobs/'+sha);
    if(!Number.isSafeInteger(v.size)||v.size<0||v.size>1048576)throw err('Arquivo acima do limite de 1 MiB.',413);
    if(v.encoding!=='base64'||typeof v.content!=='string')throw err('Conteúdo GitHub inválido.',502);
    const encoded=v.content.replace(/\s/g,'');
    if(!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded))throw err('Conteúdo GitHub inválido.',502);
    const bytes=Buffer.from(encoded,'base64');if(bytes.length!==v.size||hash(bytes)!==sha)throw err('Integridade do arquivo não confirmada.',502);
    return bytes;
  }
  return {
    async tree(repo,branch,treeSha=null){
      const b=repoBase(repo);if(treeSha!==null?!shaOk(treeSha):!branchOk(branch))throw err('Branch ou árvore inválida.');
      const t=await token();let sha=treeSha,commit=null;
      if(sha===null){commit=await head(t,b,branch);const c=await request(t,b+'/git/commits/'+commit);sha=c.tree?.sha;if(!shaOk(sha))throw err('Árvore inválida.',502)}
      const v=await request(t,b+'/git/trees/'+sha);if(!Array.isArray(v.tree))throw err('Árvore inválida.',502);
      const items=v.tree.filter(x=>typeof x.path==='string'&&x.path.length>0&&x.path.length<=255&&!/[\x00-\x1f\x7f/]/.test(x.path)&&x.path!=='.'&&x.path!=='..'&&shaOk(x.sha)).map(x=>({name:x.path,sha:x.sha,type:x.type==='tree'&&x.mode==='040000'?'dir':x.type==='blob'&&['100644','100755'].includes(x.mode)?'file':'special',size:Number.isSafeInteger(x.size)&&x.size>=0?x.size:null}));
      items.sort((a,b)=>(a.type==='dir'?0:1)-(b.type==='dir'?0:1)||a.name.localeCompare(b.name));
      return {sha,commit,items:items.slice(0,1000),truncated:v.truncated!==false||items.length!==v.tree.length||items.length>1000};
    },
    async file(repo,sha){const bytes=await readBlob(repo,sha);let content=null;if(bytes.length<=262144&&!bytes.includes(0)){try{content=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{}}return {size:bytes.length,content}},
    async fileDownload(repo,sha){return readBlob(repo,sha)},
    async preview(repo,session,branch,file,strip){const b=repoBase(repo);if(!branchOk(branch))throw err('Branch inválida.');if(busy||active?.state==='running')throw err('Outra publicação em andamento.',409);busy=true;try{const t=await token(),h=await head(t,b,branch),c=await request(t,b+'/git/commits/'+h);if(!shaOk(c.tree?.sha))throw err('Árvore inválida.',502);const tree=await request(t,b+'/git/trees/'+c.tree.sha+'?recursive=1');if(tree.truncated!==false)throw err('Árvore GitHub truncada; não é seguro comparar.',422);const old=new Map(list(tree.tree,50000).map(x=>[x.path,x]));const source=await parse(file,strip),changes=[],files=[];let unchanged=0
      for(const f of source.files){const existing=old.get(f.path);if(existing&&existing.type!=='blob')throw err('Conflito arquivo/pasta: '+f.path,409);if(existing&& !['100644','100755'].includes(existing.mode))throw err('Conflito com link ou arquivo especial: '+f.path,409);const parts=f.path.split('/');for(let i=1;i<parts.length;i++){const p=old.get(parts.slice(0,i).join('/'));if(p&&p.type!=='tree')throw err('Conflito de caminho: '+f.path,409)}const sha=hash(Buffer.from(f.data,'base64'));if(existing?.sha===sha&&existing.mode===f.mode){unchanged++;continue}changes.push({path:f.path,operation:existing?'modified':'added'});files.push(f)}
      clear();active={id:crypto.randomBytes(24).toString('hex'),repo,session,branch,head:h,tree:c.tree.sha,changes,files,ignored:source.ignored,bytes:source.bytes,metadata:metadata(source.files),unchanged,state:'preview'};expire(active);return summary(active)
    }finally{busy=false}},
    start(repo,session,input){if(busy)throw err('Outra prévia em andamento.',409);const j=jobFor(repo,session,input.id);if(j.state!=='preview'||!j.files.length||typeof input.message!=='string'||!input.message.trim()||input.message.length>250||input.confirm!==j.branch)throw err('Confirme a branch e informe a mensagem de commit.');j.state='running';clearTimeout(j.timer);void commit(j,input.message.trim());return summary(j)},
    status(repo,session,id){return summary(jobFor(repo,session,id))},
    async info(repo,page='1'){const t=await token(),b=repoBase(repo),p=validPage(page);const [r,branches]=await Promise.all([request(t,b),request(t,b+'/branches?per_page=30&page='+p)]);return {description:text(r.description,500),language:text(r.language,80),updatedAt:date(r.updated_at),pushedAt:date(r.pushed_at),defaultBranch:text(r.default_branch),archived:r.archived===true,private:r.private===true,branches:list(branches,30).filter(x=>branchOk(x.name)).map(x=>({name:x.name,protected:x.protected===true,sha:shaOk(x.commit?.sha)?x.commit.sha:null})),hasNext:branches.length===30}},
    async commits(repo,branch,page='1'){
      const b=repoBase(repo),p=validPage(page);if(!branchOk(branch))throw err('Branch inválida.');const t=await token();
      const rows=list(await request(t,b+'/commits?'+new URLSearchParams({sha:branch,per_page:'20',page:p})),20);
      return {items:rows.filter(x=>shaOk(x.sha)).map(x=>({sha:x.sha,message:text(x.commit?.message,500),author:text(x.commit?.author?.name,120),date:date(x.commit?.committer?.date)})),hasNext:rows.length===20};
    },
    async branch(repo,input){const b=repoBase(repo);if(!branchOk(input.name)||!branchOk(input.from))throw err('Nome ou branch de origem inválida.');const t=await token(),h=await head(t,b,input.from);const ref=await request(t,b+'/git/refs','POST',{ref:'refs/heads/'+input.name,sha:h});return {created:ref.ref==='refs/heads/'+input.name}},
    async releases(repo,page='1'){const t=await token(),b=repoBase(repo),p=validPage(page),rows=list(await request(t,b+'/releases?per_page=20&page='+p),20);return {releases:rows.filter(x=>idOk(x.id)).map(x=>({id:x.id,tag:text(x.tag_name),draft:x.draft===true,prerelease:x.prerelease===true,assets:list(x.assets||[],200).filter(a=>idOk(a.id)).map(a=>({id:a.id,name:text(a.name),bytes:Number.isSafeInteger(a.size)?a.size:0}))})),hasNext:rows.length===20}},
    async artifacts(repo,runId){if(!idOk(runId))throw err('Execução inválida.');const t=await token(),b=repoBase(repo),r=await request(t,b+'/actions/runs/'+runId+'/artifacts?per_page=100');return {artifacts:list(r.artifacts,100).filter(a=>idOk(a.id)).map(a=>({id:a.id,name:text(a.name),expired:a.expired===true,bytes:Number.isSafeInteger(a.size_in_bytes)?a.size_in_bytes:0}))}},
    async remove(repo,input){const routes={release:'/releases/',asset:'/releases/assets/',artifact:'/actions/artifacts/'};if(!Object.hasOwn(routes,input.kind)||!idOk(input.id)||input.confirm!==`${input.kind}:${input.id}`)throw err('Confirmação inválida.');const t=await token();return request(t,repoBase(repo)+routes[input.kind]+input.id,'DELETE')},
    async sourceDownload(repo,ref){if(typeof ref!=='string'||ref.length>150||!ref||/[\x00-\x20\x7f]/.test(ref)||ref.includes('..'))throw err('Referência inválida.');const t=await token();return request(t,repoBase(repo)+'/zipball/'+encodeURIComponent(ref),'GET',undefined,true)},
    async download(repo,kind,id){const routes={logs:['/actions/runs/','/logs'],artifact:['/actions/artifacts/','/zip'],asset:['/releases/assets/','']};if(!Object.hasOwn(routes,kind)||!idOk(id))throw err('Download inválido.');const t=await token();return request(t,repoBase(repo)+routes[kind][0]+id+routes[kind][1],'GET',undefined,true)}
  }
}
