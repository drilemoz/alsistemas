import crypto from 'node:crypto'
import {readJson,writeJson} from '../store.js'
const FILE='personal-vault.json'
export const MAX_VAULT_BYTES=10_000_000
const invalid=(message,status=400)=>Object.assign(new Error(message),{status})
const exact=(obj,keys)=>obj && typeof obj==='object' && !Array.isArray(obj) && Object.keys(obj).sort().join(',')===keys
const b64=(s,len)=>typeof s==='string' && s.length===len && /^[A-Za-z0-9_-]+$/.test(s)
export function validatePersonalBackup(b){
 if(!exact(b,'cipher,format,kdf,version')||b.format!=='meu-cofre-portable-backup'||b.version!==2||!exact(b.kdf,'hash,iterations,name,salt')||b.kdf.name!=='PBKDF2'||b.kdf.hash!=='SHA-256'||b.kdf.iterations!==600000||!b64(b.kdf.salt,22)||!exact(b.cipher,'data,iv,name')||b.cipher.name!=='AES-256-GCM'||!b64(b.cipher.iv,16)||typeof b.cipher.data!=='string'||b.cipher.data.length<23||b.cipher.data.length>MAX_VAULT_BYTES||!/^[A-Za-z0-9_-]+$/.test(b.cipher.data)||Buffer.byteLength(JSON.stringify(b))>MAX_VAULT_BYTES)throw invalid('Formato criptografado inválido ou acima de 10 MB.')
 return b
}
export function getPersonalVault(){const current=readJson(FILE);return current??{revision:null,backup:null}}
export function savePersonalVault(input){
 if(!exact(input,'backup,revision')||!(input.revision===null||b64(input.revision,32)))throw invalid('Campos inválidos.')
 const backup=validatePersonalBackup(input.backup),current=getPersonalVault();if(input.revision!==current.revision)throw invalid('O cofre foi alterado em outra sessão. Bloqueie e abra novamente antes de salvar.',409)
 const result={revision:crypto.randomBytes(24).toString('base64url'),backup};writeJson(FILE,result);return {revision:result.revision}
}
