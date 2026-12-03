// Shared by the private browser UI and the server. Never evaluate an env file.
const invalid=()=>new Error('Não foi possível identificar a conexão Atlas. Confira o formato ou preencha os campos manualmente.')
const placeholder=v=>/^<(?:db_)?(?:username|password)>$/i.test(v)
function decoded(v){try{return decodeURIComponent(v)}catch{return v}}
export function splitAtlasUri(value){
  if(typeof value!=='string'||value.length>4096||/[\x00-\x1f\x7f]/.test(value))throw invalid()
  // Greedy password deliberately accepts unescaped @, $, /, ? and # before the Atlas host.
  const m=value.trim().match(/^mongodb\+srv:\/\/([^:@/?#\s]+):(.+)@([a-z0-9.-]+\.mongodb\.net(?:\/[^?#@<>\s]*)?(?:\?[^#@<>\s]*)?)$/i)
  if(!m)throw invalid()
  const username=placeholder(m[1])?'':decoded(m[1]),password=placeholder(m[2])?'':decoded(m[2])
  if(username.length>256||password.length>1024||m[3].length>1024||/[\x00-\x1f\x7f]/.test(username+password))throw invalid()
  return {cluster:m[3],username,password}
}
export function importAtlasText(text){
  if(typeof text!=='string'||text.length>65536)throw invalid()
  text=text.replace(/^\uFEFF/,'').trim()
  if(/^mongodb\+srv:\/\//i.test(text))return splitAtlasUri(text)
  const candidates=[]
  for(const line of text.split(/\r?\n/)){
    const m=line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/)
    if(!m)continue
    let value=m[2]
    if(value[0]==='"'||value[0]==="'"){
      const q=value[0],end=value.lastIndexOf(q)
      if(end===0||!/^\s*(?:#.*)?$/.test(value.slice(end+1)))continue
      value=value.slice(1,end)
    }else value=value.replace(/\s+#.*$/,'').trim()
    if(/^mongodb\+srv:\/\//i.test(value))candidates.push(value)
  }
  const unique=[...new Set(candidates)]
  if(unique.length!==1)throw new Error(unique.length?'O arquivo contém várias conexões Atlas. Cole somente a URI desejada.':'Nenhuma URI mongodb+srv:// encontrada no arquivo.')
  return splitAtlasUri(unique[0])
}
