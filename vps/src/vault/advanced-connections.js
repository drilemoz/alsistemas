import {createPrivateKey,sign,createHash,createHmac} from 'node:crypto'
export const advancedProviders=['googledrive','firebase','aws']
const invalid=()=>{throw new Error('Credencial estruturada inválida ou incompleta.')}
const token=(v,max=4096)=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[\x00-\x20\x7f]/.test(v)?v:invalid()
export function normalizeAdvanced(provider,input){
  if(typeof input!=='string'||Buffer.byteLength(input)>12000)invalid()
  let c;try{c=JSON.parse(input)}catch{invalid()}
  if(!c||typeof c!=='object'||Array.isArray(c))invalid()
  if(provider==='aws'){
    const accessKeyId=token(c.accessKeyId,128),secretAccessKey=token(c.secretAccessKey,128),region=token(c.region||'us-east-1',32)
    if(!/^[A-Z0-9]{16,128}$/.test(accessKeyId)||!/^[a-z]{2}-[a-z]+(?:-[a-z]+)*-\d+$/.test(region)||/^(cn|us-gov|us-iso|eu-isoe|eusc)-/.test(region))invalid()
    const sessionToken=c.sessionToken?token(c.sessionToken,4096):undefined
    if(accessKeyId.startsWith('ASIA')&&!sessionToken)invalid()
    return JSON.stringify({accessKeyId,secretAccessKey,region,...(sessionToken?{sessionToken}:{})})
  }
  if(provider==='googledrive'&&(c.type==='authorized_user'||(!c.type&&c.refresh_token))){
    return JSON.stringify({type:'authorized_user',client_id:token(c.client_id,512),client_secret:token(c.client_secret,512),refresh_token:token(c.refresh_token,4096)})
  }
  if(!['googledrive','firebase'].includes(provider)||c.type!=='service_account')invalid()
  const project_id=token(c.project_id,128),client_email=token(c.client_email,320),private_key=c.private_key
  if(!/^[a-z0-9][a-z0-9-]{0,127}$/.test(project_id)||! /^[^@]+@[^@]+\.gserviceaccount\.com$/.test(client_email)||typeof private_key!=='string'||private_key.length>8192)invalid()
  try{const k=createPrivateKey(private_key);if(k.asymmetricKeyType!=='rsa'||(k.asymmetricKeyDetails?.modulusLength||0)<2048)invalid()}catch{invalid()}
  // Ignore supplied URLs and unrelated credential metadata; destinations are fixed.
  return JSON.stringify({type:'service_account',project_id,client_email,private_key})
}
const hash=x=>createHash('sha256').update(x).digest('hex')
const hmac=(k,x)=>createHmac('sha256',k).update(x).digest()
export function awsIdentityRequest(c,now=new Date()){
  const host=`sts.${c.region}.amazonaws.com`,date=now.toISOString().replace(/[:-]|\.\d{3}/g,''),day=date.slice(0,8),body='Action=GetCallerIdentity&Version=2011-06-15'
  const headers={'content-type':'application/x-www-form-urlencoded','host':host,'x-amz-date':date,...(c.sessionToken?{'x-amz-security-token':c.sessionToken}:{})}
  const keys=Object.keys(headers).sort(),signed=keys.join(';'),canonical=['POST','/','',keys.map(k=>`${k}:${headers[k]}\n`).join(''),signed,hash(body)].join('\n')
  const scope=`${day}/${c.region}/sts/aws4_request`,toSign=['AWS4-HMAC-SHA256',date,scope,hash(canonical)].join('\n')
  const key=hmac(hmac(hmac(hmac('AWS4'+c.secretAccessKey,day),c.region),'sts'),'aws4_request')
  headers.authorization=`AWS4-HMAC-SHA256 Credential=${c.accessKeyId}/${scope}, SignedHeaders=${signed}, Signature=${hmac(key,toSign).toString('hex')}`
  return {url:`https://${host}/`,method:'POST',headers,body}
}
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url')
async function request(fetcher,url,options,connectionError,parse){
  let r;try{r=await fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(10000)});if(!r.ok)throw connectionError([400,401,403].includes(r.status)?'Credencial recusada, expirada ou permissão insuficiente.':r.status===429?'Limite do provedor atingido.':`Provedor retornou HTTP ${r.status}.`,r.status===429?429:[400,401,403].includes(r.status)?422:502)
    if(parse){const reader=r.body?.getReader();if(!reader)throw Error();const chunks=[];let size=0;try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>65536)throw Error();chunks.push(value)}}finally{await reader.cancel().catch(()=>{})}return parse(Buffer.concat(chunks).toString('utf8'))}
  }finally{try{await r?.body?.cancel()}catch{}}
}
export async function probeAdvanced(provider,input,fetcher,connectionError){
  let c;try{c=JSON.parse(normalizeAdvanced(provider,input))}catch{throw connectionError('Credencial estruturada inválida ou incompleta.')}
  const start=performance.now()
  if(provider==='aws'){
    const {url,...options}=awsIdentityRequest(c)
    await request(fetcher,url,options,connectionError,text=>{if(!/<(?:\w+:)?GetCallerIdentityResult[\s>]/.test(text)||!/<(?:\w+:)?Account>\d{12}<\//.test(text))throw Error()})
  }else{
    const endpoint='https://oauth2.googleapis.com/token';let form
    if(c.type==='authorized_user')form=new URLSearchParams({grant_type:'refresh_token',client_id:c.client_id,client_secret:c.client_secret,refresh_token:c.refresh_token})
    else{
      const now=Math.floor(Date.now()/1000),scope=provider==='firebase'?'https://www.googleapis.com/auth/firebase.readonly':'https://www.googleapis.com/auth/drive.metadata.readonly'
      const payload=b64({alg:'RS256',typ:'JWT'})+'.'+b64({iss:c.client_email,scope,aud:endpoint,iat:now,exp:now+600})
      const assertion=payload+'.'+sign('RSA-SHA256',Buffer.from(payload),c.private_key).toString('base64url')
      form=new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})
    }
    const result=await request(fetcher,endpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:form.toString()},connectionError,JSON.parse)
    const access=token(result?.access_token);if(String(result?.token_type).toLowerCase()!=='bearer')throw Error()
    const url=provider==='firebase'?`https://firebase.googleapis.com/v1beta1/projects/${encodeURIComponent(c.project_id)}`:'https://www.googleapis.com/drive/v3/about?fields=user(permissionId)'
    await request(fetcher,url,{method:'GET',headers:{Authorization:'Bearer '+access,Accept:'application/json'}},connectionError,text=>{const data=JSON.parse(text);if(provider==='firebase'?data.projectId!==c.project_id:!data.user?.permissionId)throw Error()})
  }
  return {connected:true,latencyMs:Math.round(performance.now()-start),checkedAt:new Date().toISOString()}
}
