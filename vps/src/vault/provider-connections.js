// Administrative, non-generative authentication probes. Fixed destinations only.
export const connectionError=(message,status=400)=>Object.assign(new Error(message),{status})
export const providerVariables={github:'GITHUB_TOKEN',gemini:'GEMINI_API_KEY',openai:'OPENAI_API_KEY',groq:'GROQ_API_KEY',anthropic:'ANTHROPIC_API_KEY',cloudflare:'CLOUDFLARE_API_TOKEN',vercel:'VERCEL_TOKEN',openrouter:'OPENROUTER_API_KEY',deepseek:'DEEPSEEK_API_KEY',mistral:'MISTRAL_API_KEY',huggingface:'HF_TOKEN'}
const aliases={MONGODB_URI:'mongo',MONGO_URI:'mongo',MONGO_URL:'mongo',MONGODB_URL:'mongo',DATABASE_URL:'mongo',HUGGINGFACE_API_KEY:'huggingface',HUGGINGFACEHUB_API_TOKEN:'huggingface',HUGGINGFACE_TOKEN:'huggingface',GH_TOKEN:'github',GITHUB_PAT:'github',GITHUB_API_TOKEN:'github',GOOGLE_API_KEY:'gemini',GOOGLE_GEMINI_API_KEY:'gemini',GOOGLE_GENERATIVE_AI_API_KEY:'gemini',CF_API_TOKEN:'cloudflare',VERCEL_API_TOKEN:'vercel',VERCEL_ACCESS_TOKEN:'vercel',SPACESHIP_API_KEY:'spaceshipKey',SPACESHIP_API_SECRET:'spaceshipSecret',...Object.fromEntries(Object.entries(providerVariables).map(([p,k])=>[k,p]))}
export function validateSecret(secret,max=4096){if(typeof secret!=='string'||!secret.length||secret.length>max||/[\x00-\x20\x7f]/.test(secret)||/^<[^>]+>$/.test(secret)||/^\$\{.*\}$/.test(secret))throw connectionError('Credencial inválida ou incompleta.');return secret}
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
    try{if(provider==='mongo'){if(value.length>4096||/[\x00-\x1f\x7f]/.test(value))throw Error()}else validateSecret(value,provider.startsWith('spaceship')?512:4096)}catch{invalid.add(provider);continue}
    if(Object.hasOwn(entries,provider)&&entries[provider]!==value)invalid.add(provider);else entries[provider]=value
  }
  if(invalid.has('spaceshipKey')||invalid.has('spaceshipSecret')||Boolean(entries.spaceshipKey)!==Boolean(entries.spaceshipSecret))invalid.add('spaceship')
  if(entries.spaceshipKey&&entries.spaceshipSecret&&!invalid.has('spaceship'))entries.spaceship={apiKey:entries.spaceshipKey,apiSecret:entries.spaceshipSecret}
  delete entries.spaceshipKey;delete entries.spaceshipSecret
  for(const p of invalid)delete entries[p]
  return {entries,ignored,invalid:[...new Set([...invalid].map(p=>p.startsWith('spaceship')?'spaceship':p))]}
}
export function envLine(name,value){return `${name}="${value.replace(/\\/g,'\\\\').replace(/"/g,'\\"')}"`}
export async function probeProvider(provider,secret,fetcher=fetch){
  const bearer=s=>({Authorization:`Bearer ${s}`});let url,headers
  if(provider==='spaceship'){
    if(!secret||typeof secret!=='object')throw connectionError('Informe API Key e API Secret da Spaceship.')
    headers={'X-API-Key':validateSecret(secret.apiKey,512),'X-API-Secret':validateSecret(secret.apiSecret,512)};url='https://spaceship.dev/api/v1/domains?take=1&skip=0'
  }else{
    validateSecret(secret)
    const config={openrouter:['https://openrouter.ai/api/v1/key',bearer(secret)],deepseek:['https://api.deepseek.com/models',bearer(secret)],mistral:['https://api.mistral.ai/v1/models',bearer(secret)],huggingface:['https://huggingface.co/api/whoami-v2',bearer(secret)],github:['https://api.github.com/user',{...bearer(secret),'X-GitHub-Api-Version':'2022-11-28'}],gemini:['https://generativelanguage.googleapis.com/v1beta/models?pageSize=1',{'x-goog-api-key':secret}],openai:['https://api.openai.com/v1/models',bearer(secret)],groq:['https://api.groq.com/openai/v1/models',bearer(secret)],anthropic:['https://api.anthropic.com/v1/models?limit=1',{'x-api-key':secret,'anthropic-version':'2023-06-01'}],vercel:['https://api.vercel.com/v2/user',bearer(secret)],cloudflare:['https://api.cloudflare.com/client/v4/user/tokens/verify',bearer(secret)]}
    if(!Object.hasOwn(config,provider))throw connectionError('Provedor inválido.')
    ;[url,headers]=config[provider]
  }
  const start=performance.now();let response
  try{
    response=await fetcher(url,{method:'GET',headers:{...headers,Accept:'application/json','User-Agent':'AL-Sistemas'},redirect:'error',signal:AbortSignal.timeout(10000)})
    if(!response.ok){const s=response.status;throw connectionError(s===401||s===403?'Credencial recusada ou permissão insuficiente.':s===429?'Limite do provedor atingido.':`Provedor retornou HTTP ${s}.`,s===429?429:s===401||s===403?422:502)}
    if(provider==='cloudflare'){const result=await response.json();if(result.success!==true||result.result?.status!=='active')throw connectionError('Token Cloudflare inativo ou inválido.',422)}
    return {connected:true,latencyMs:Math.round(performance.now()-start),checkedAt:new Date().toISOString()}
  }catch(e){if(e.status)throw e;throw connectionError('Falha de comunicação com o provedor. Confira rede e disponibilidade.',502)}finally{try{await response?.body?.cancel()}catch{}}
}
