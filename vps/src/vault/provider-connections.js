import {advancedProviders,normalizeAdvanced,probeAdvanced} from './advanced-connections.js'
// Administrative, non-generative authentication probes. Fixed destinations only.
const ownError=Symbol('connectionError')
export const connectionError=(message,status=400)=>Object.assign(new Error(message),{status,[ownError]:true})
export const providerVariables={github:'GITHUB_TOKEN',gemini:'GEMINI_API_KEY',openai:'OPENAI_API_KEY',groq:'GROQ_API_KEY',anthropic:'ANTHROPIC_API_KEY',cloudflare:'CLOUDFLARE_API_TOKEN',vercel:'VERCEL_TOKEN',openrouter:'OPENROUTER_API_KEY',deepseek:'DEEPSEEK_API_KEY',mistral:'MISTRAL_API_KEY',huggingface:'HF_TOKEN',supabase:'SUPABASE_ACCESS_TOKEN',telegram:'TELEGRAM_BOT_TOKEN',resend:'RESEND_API_KEY',googledrive:'GOOGLE_DRIVE_CREDENTIALS_JSON',firebase:'FIREBASE_SERVICE_ACCOUNT_JSON',aws:'AWS_CREDENTIALS_JSON'}
export const structuredProviders=['spaceship','cloudinary']
const aliases={AWS_ACCESS_KEY_ID:'awsId',AWS_SECRET_ACCESS_KEY:'awsSecret',AWS_SESSION_TOKEN:'awsSession',AWS_REGION:'awsRegion',AWS_DEFAULT_REGION:'awsRegion',GOOGLE_DRIVE_CLIENT_ID:'driveId',GOOGLE_DRIVE_CLIENT_SECRET:'driveSecret',GOOGLE_DRIVE_REFRESH_TOKEN:'driveRefresh',CLOUDINARY_URL:'cloudinaryUrl',CLOUDINARY_CLOUD_NAME:'cloudinaryName',CLOUDINARY_API_KEY:'cloudinaryKey',CLOUDINARY_API_SECRET:'cloudinarySecret',SUPABASE_MANAGEMENT_API_TOKEN:'supabase',SUPABASE_PAT:'supabase',TELEGRAM_TOKEN:'telegram',MONGODB_URI:'mongo',MONGO_URI:'mongo',MONGO_URL:'mongo',MONGODB_URL:'mongo',DATABASE_URL:'mongo',HUGGINGFACE_API_KEY:'huggingface',HUGGINGFACEHUB_API_TOKEN:'huggingface',HUGGINGFACE_TOKEN:'huggingface',GH_TOKEN:'github',GITHUB_PAT:'github',GITHUB_API_TOKEN:'github',GOOGLE_API_KEY:'gemini',GOOGLE_GEMINI_API_KEY:'gemini',GOOGLE_GENERATIVE_AI_API_KEY:'gemini',CF_API_TOKEN:'cloudflare',VERCEL_API_TOKEN:'vercel',VERCEL_ACCESS_TOKEN:'vercel',SPACESHIP_API_KEY:'spaceshipKey',SPACESHIP_API_SECRET:'spaceshipSecret',...Object.fromEntries(Object.entries(providerVariables).map(([p,k])=>[k,p]))}
export function validateSecret(secret,max=4096){if(typeof secret!=='string'||!secret.length||secret.length>max||/[\x00-\x20\x7f]/.test(secret)||/^<[^>]+>$/.test(secret)||/^\$\{.*\}$/.test(secret))throw connectionError('Credencial inválida ou incompleta.');return secret}
export function cloudinaryCredentials(input){
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).sort().join(',')!=='apiKey,apiSecret,cloudName')throw connectionError('Informe Cloud Name, API Key e API Secret do Cloudinary.')
  const {cloudName,apiKey,apiSecret}=input
  if(typeof cloudName!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(cloudName))throw connectionError('Cloud Name inválido.')
  validateSecret(apiKey,512);validateSecret(apiSecret,512)
  if(apiKey.includes(':'))throw connectionError('API Key Cloudinary inválida.')
  return {cloudName,apiKey,apiSecret}
}
function cloudinaryUrl(value){
  try{const u=new URL(value);if(u.protocol!=='cloudinary:'||u.port||u.search||u.hash||!['','/'].includes(u.pathname))throw Error();return cloudinaryCredentials({cloudName:u.hostname,apiKey:decodeURIComponent(u.username),apiSecret:decodeURIComponent(u.password)})}catch{throw connectionError('CLOUDINARY_URL inválida.')}
}
// No shell evaluation, variable substitution, or arbitrary variable persistence.
export function parseEnv(text){
  if(typeof text!=='string'||Buffer.byteLength(text)>65536)throw connectionError('O conteúdo .env excede 64 KiB ou é inválido.')
  const entries=Object.create(null);let ignored=0;const invalid=new Set()
  for(const line of text.replace(/^\uFEFF/,'').split(/\r?\n/)){
    if(!line.trim()||/^\s*#/.test(line))continue
    const m=line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);if(!m){ignored++;continue}
    const provider=Object.hasOwn(aliases,m[1])?aliases[m[1]]:null;if(!provider){ignored++;continue}
    let value=m[2];if(value.startsWith('"')||value.startsWith("'")){
      const q=value[0],match=q==='"'?value.match(/^"((?:[^"\\]|\\.)*)"\s*(?:#.*)?$/):value.match(/^'([^']*)'\s*(?:#.*)?$/);if(!match){invalid.add(provider);continue}value=match[1];if(q==='"')value=value.replace(/\\(["\\])/g,'$1')
    }else value=value.replace(/\s+#.*$/,'').trim()
    if(provider==='mongo'&&!/^mongodb(?:\+srv)?:\/\//.test(value)){ignored++;continue}
    try{if(provider==='mongo'){if(value.length>4096||/[\x00-\x1f\x7f]/.test(value))throw Error()}else if(advancedProviders.includes(provider))value=normalizeAdvanced(provider,value);else validateSecret(value,provider.startsWith('spaceship')?512:4096)}catch{invalid.add(provider);continue}
    if(Object.hasOwn(entries,provider)&&entries[provider]!==value)invalid.add(provider);else entries[provider]=value
  }
  if(invalid.has('spaceshipKey')||invalid.has('spaceshipSecret')||Boolean(entries.spaceshipKey)!==Boolean(entries.spaceshipSecret))invalid.add('spaceship')
  if(entries.spaceshipKey&&entries.spaceshipSecret&&!invalid.has('spaceship'))entries.spaceship={apiKey:entries.spaceshipKey,apiSecret:entries.spaceshipSecret}
  delete entries.spaceshipKey;delete entries.spaceshipSecret
  const cloudFields=['cloudinaryName','cloudinaryKey','cloudinarySecret'], cloudParts=[...cloudFields,'cloudinaryUrl'];
  if(cloudParts.some(p=>Object.hasOwn(entries,p)||invalid.has(p))){
    try{
      if(cloudParts.some(p=>invalid.has(p)))throw Error()
      const fromUrl=entries.cloudinaryUrl?cloudinaryUrl(entries.cloudinaryUrl):null
      const hasParts=cloudFields.some(p=>Object.hasOwn(entries,p));let fromFields=null
      if(hasParts){fromFields=cloudinaryCredentials({cloudName:entries.cloudinaryName,apiKey:entries.cloudinaryKey,apiSecret:entries.cloudinarySecret})}
      if(fromUrl&&fromFields&&JSON.stringify(fromUrl)!==JSON.stringify(fromFields))throw Error()
      entries.cloudinary=fromUrl||fromFields
      if(!entries.cloudinary)throw Error()
    }catch{invalid.add('cloudinary')}
  }
  for(const p of cloudParts)delete entries[p]
  for(const [provider,parts,build] of [
    ['aws',['awsId','awsSecret','awsSession','awsRegion'],()=>({accessKeyId:entries.awsId,secretAccessKey:entries.awsSecret,sessionToken:entries.awsSession,region:entries.awsRegion})],
    ['googledrive',['driveId','driveSecret','driveRefresh'],()=>({type:'authorized_user',client_id:entries.driveId,client_secret:entries.driveSecret,refresh_token:entries.driveRefresh})]
  ]){
    // A standalone AWS region is not a credential.
    const present=parts.filter(p=>p!=='awsRegion').some(p=>Object.hasOwn(entries,p)||invalid.has(p));
    if(present){try{if(parts.some(p=>invalid.has(p)))throw Error();const value=normalizeAdvanced(provider,JSON.stringify(build()));if(entries[provider]&&entries[provider]!==value)throw Error();entries[provider]=value}catch{invalid.add(provider)}}
    for(const p of parts){delete entries[p];invalid.delete(p)}
  }
  for(const p of invalid)delete entries[p]
  return {entries,ignored,invalid:[...new Set([...invalid].map(p=>p.startsWith('spaceship')?'spaceship':p.startsWith('cloudinary')?'cloudinary':p))]}
}
export function envLine(name,value){return `${name}="${value.replace(/\\/g,'\\\\').replace(/"/g,'\\"')}"`}
export async function probeProvider(provider,secret,fetcher=fetch){
  if(advancedProviders.includes(provider)){try{return await probeAdvanced(provider,secret,fetcher,connectionError)}catch(e){if(e[ownError])throw e;throw connectionError('Falha de comunicação ou resposta inválida do provedor.',502)}}
  const bearer=s=>({Authorization:`Bearer ${s}`});let url,headers
  if(provider==='spaceship'){
    if(!secret||typeof secret!=='object')throw connectionError('Informe API Key e API Secret da Spaceship.')
    headers={'X-API-Key':validateSecret(secret.apiKey,512),'X-API-Secret':validateSecret(secret.apiSecret,512)};url='https://spaceship.dev/api/v1/domains?take=1&skip=0'
  }else if(provider==='cloudinary'){
    const c=cloudinaryCredentials(secret);url=`https://api.cloudinary.com/v1_1/${c.cloudName}/ping`;headers={Authorization:'Basic '+Buffer.from(c.apiKey+':'+c.apiSecret).toString('base64')}
  }else if(provider==='telegram'){
    validateSecret(secret,512);if(!/^[0-9]{1,20}:[A-Za-z0-9_-]{15,200}$/.test(secret))throw connectionError('Token de bot Telegram inválido.')
    url=`https://api.telegram.org/bot${secret}/getMe`;headers={}
  }else{
    validateSecret(secret)
    const config={supabase:['https://api.supabase.com/v1/projects',bearer(secret)],resend:['https://api.resend.com/domains',bearer(secret)],openrouter:['https://openrouter.ai/api/v1/key',bearer(secret)],deepseek:['https://api.deepseek.com/models',bearer(secret)],mistral:['https://api.mistral.ai/v1/models',bearer(secret)],huggingface:['https://huggingface.co/api/whoami-v2',bearer(secret)],github:['https://api.github.com/user',{...bearer(secret),'X-GitHub-Api-Version':'2022-11-28'}],gemini:['https://generativelanguage.googleapis.com/v1beta/models?pageSize=1',{'x-goog-api-key':secret}],openai:['https://api.openai.com/v1/models',bearer(secret)],groq:['https://api.groq.com/openai/v1/models',bearer(secret)],anthropic:['https://api.anthropic.com/v1/models?limit=1',{'x-api-key':secret,'anthropic-version':'2023-06-01'}],vercel:['https://api.vercel.com/v2/user',bearer(secret)],cloudflare:['https://api.cloudflare.com/client/v4/user/tokens/verify',bearer(secret)]}
    if(!Object.hasOwn(config,provider))throw connectionError('Provedor inválido.')
    ;[url,headers]=config[provider]
  }
  const start=performance.now();let response
  try{
    response=await fetcher(url,{method:'GET',headers:{...headers,Accept:'application/json','User-Agent':'AL-Sistemas'},redirect:'error',signal:AbortSignal.timeout(10000)})
    if(!response.ok){const s=response.status;throw connectionError(s===401||s===403?'Credencial recusada ou permissão insuficiente.':s===429?'Limite do provedor atingido.':`Provedor retornou HTTP ${s}.`,s===429?429:s===401||s===403?422:502)}
    if(provider==='cloudflare'){const result=await response.json();if(result.success!==true||result.result?.status!=='active')throw connectionError('Token Cloudflare inativo ou inválido.',422)}
    if(provider==='telegram'){const result=await response.json();if(result.ok!==true||result.result?.is_bot!==true)throw connectionError('Telegram não confirmou a autenticação do bot.',422)}
    if(provider==='cloudinary'){const result=await response.json();if(result.status!=='ok')throw connectionError('Cloudinary não confirmou a conexão.',422)}
    return {connected:true,latencyMs:Math.round(performance.now()-start),checkedAt:new Date().toISOString()}
  }catch(e){if(e[ownError])throw e;throw connectionError('Falha de comunicação com o provedor. Confira rede e disponibilidade.',502)}finally{try{await response?.body?.cancel()}catch{}}
}
