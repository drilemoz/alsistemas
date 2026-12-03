import { readReleaseBytes } from '../updates.js'
const fail=(message,status=400)=>Object.assign(new Error(message),{status})
const id=(value,prefix)=>{if(typeof value!=='string'||!new RegExp(`^${prefix}[A-Za-z0-9_-]{1,150}$`).test(value))throw fail('Identificador Vercel inválido.');return value}
const date=v=>typeof v==='number'&&Number.isFinite(v)?v:null
const page=(data,key,map)=>{if(!Array.isArray(data?.[key]))throw fail('Resposta Vercel inesperada.',502);return {items:data[key].slice(0,50).map(map),next:Number.isSafeInteger(data.pagination?.next)&&data.pagination.next>0?String(data.pagination.next):null}}
export function createVercelManager({token,fetcher=fetch}){
  return async function operate(op,query,input){
    const scope=query.get('teamId')||'',team=scope?id(scope,'team_'):null
    const cursor=query.get('until');if(cursor!==null&&(!/^\d{1,16}$/.test(cursor)||!Number.isSafeInteger(Number(cursor))))throw fail('Cursor inválido.')
    const project=()=>id(query.get('projectId'),'prj_'), deployment=()=>id(query.get('deploymentId'),'dpl_')
    const secret=await token();if(!secret)throw fail('Cadastre o token Vercel em Módulos → APIs.',409)
    const text=(v,max=300)=>typeof v==='string'?v.split(secret).join('[oculto]').slice(0,max):''
    const dep=d=>({id:text(d.uid||d.id),name:text(d.name),state:text(d.readyState||d.state),target:text(d.target)||'preview',createdAt:date(d.createdAt||d.created),url:text(d.url),projectId:text(d.projectId)})
    const proj=p=>({id:text(p.id),name:text(p.name),framework:text(p.framework),updatedAt:date(p.updatedAt),rootDirectory:text(p.rootDirectory),repository:text(p.link?.org&&p.link?.repo?`${p.link.org}/${p.link.repo}`:''),latest:Array.isArray(p.latestDeployments)?p.latestDeployments.slice(0,3).map(dep):[]})
    async function request(path,params={},method='GET',payload){
      const url=new URL('https://api.vercel.com'+path);for(const [k,v] of Object.entries({...params,...(team&&path!=='/v2/user'&&path!=='/v2/teams'?{teamId:team}:{})}))if(v!==null&&v!==undefined)url.searchParams.set(k,String(v))
      try{const r=await fetcher(url.toString(),{method,headers:{Authorization:`Bearer ${secret}`,Accept:'application/json','User-Agent':'AL-Sistemas',...(payload?{'Content-Type':'application/json'}:{})},...(payload?{body:JSON.stringify(payload)}:{}),redirect:'error',signal:AbortSignal.timeout(15000)})
        if(!r.ok){try{await r.body?.cancel()}catch{};throw fail(r.status===401||r.status===403?'Token ou permissão Vercel recusados.':r.status===404?'Recurso Vercel não encontrado ou inacessível.':r.status===429?'Limite Vercel atingido. Aguarde antes de repetir.':`Vercel HTTP ${r.status}.`,[401,403,404,429].includes(r.status)?r.status===401?422:r.status:502)}
        if(r.status===204)return {};return JSON.parse((await readReleaseBytes(r,2*1024*1024)).toString('utf8'))
      }catch(e){if(e.status)throw e;throw fail(method==='GET'?'Falha ao consultar a Vercel.':'Não foi possível confirmar a operação. Confira o estado antes de repetir.',502)}
    }
    switch(op){
      case 'account':{const {user}=await request('/v2/user');if(!user)throw fail('Conta Vercel indisponível.',502);return {username:text(user.username),name:text(user.name)}}
      case 'teams':return page(await request('/v2/teams',{limit:50,until:cursor}),'teams',t=>({id:text(t.id),name:text(t.name||t.slug)}))
      case 'projects':return page(await request('/v9/projects',{limit:30,until:cursor}),'projects',proj)
      case 'project':return proj(await request('/v9/projects/'+project()))
      case 'deployments':return page(await request('/v6/deployments',{limit:30,until:cursor,projectId:project()}),'deployments',dep)
      case 'deployment':return dep(await request('/v13/deployments/'+deployment()))
      case 'domains':return page(await request('/v9/projects/'+project()+'/domains',{limit:30,until:cursor}),'domains',d=>({name:text(d.name),verified:d.verified===true,gitBranch:text(d.gitBranch),redirect:text(d.redirect)}))
      case 'env':{const data=await request('/v9/projects/'+project()+'/env',{decrypt:'false'});if(!Array.isArray(data.envs))throw fail('Resposta de variáveis inesperada.',502);return {items:data.envs.slice(0,500).map(e=>({key:text(e.key),type:text(e.type),target:Array.isArray(e.target)?e.target.map(t=>text(t)):[],gitBranch:text(e.gitBranch)})),truncated:data.envs.length>500}}
      case 'events':{const data=await request('/v3/deployments/'+deployment()+'/events',{direction:'backward',limit:200,follow:0});if(!Array.isArray(data))throw fail('Resposta de logs inesperada.',502);return {items:data.slice(0,200).map(e=>({text:text(e.text||e.payload?.text,4000),type:text(e.type),createdAt:date(e.created||e.date)}))}}
      case 'cancel':case 'redeploy':{
        if(!input||Object.keys(input).join(',')!=='confirm'||input.confirm!==(op==='cancel'?'CANCELAR':'PREVIEW'))throw fail('Confirmação necessária.')
        const source=await request('/v13/deployments/'+deployment());if(source.projectId!==project())throw fail('Deploy não pertence ao projeto selecionado.',409)
        if(source.target&&source.target!=='preview'||source.customEnvironmentId)throw fail('Nesta versão, alterações são permitidas apenas em deploys Preview.',409)
        if(op==='cancel'){if(!['QUEUED','BUILDING','INITIALIZING'].includes(source.readyState||source.state))throw fail('Este deploy não está em execução.',409);await request('/v12/deployments/'+deployment()+'/cancel',{},'PATCH');return {accepted:true}}
        const result=await request('/v13/deployments',{},'POST',{deploymentId:deployment(),name:source.name,project:project()});return {accepted:true,id:text(result.id||result.uid)}
      }
      default:throw fail('Operação Vercel desconhecida.',404)
    }
  }
}
