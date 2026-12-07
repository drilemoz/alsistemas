import {parseBrowserPasswords,planBrowserImport} from './browser-passwords.js'
import {parseEnvText,isDuplicateEnv} from './env-import.js'
import {auditPasswords} from './password-audit.js'
import {validateBackupItems} from './portable-backup.js'
export const simpleProviders={github:'GitHub',gemini:'Gemini',openai:'OpenAI',groq:'Groq',anthropic:'Anthropic',cloudflare:'Cloudflare',vercel:'Vercel',openrouter:'OpenRouter',deepseek:'DeepSeek',mistral:'Mistral',huggingface:'Hugging Face',supabase:'Supabase',telegram:'Telegram',resend:'Resend'}
export function parseImport(kind,text){
 if(kind==='csv'){const r=parseBrowserPasswords(text);return {rows:r.rows,ignored:r.ignored,projectHint:''}}
 if(kind==='env'){const r=parseEnvText(text);return {rows:r.entries,ignored:r.skippedLines+r.duplicateNames,projectHint:r.projectHint}}
 throw Error('Formato inválido.')
}
export function buildImport(kind,rows,existing,project=''){
 if(kind==='csv'){const plan=planBrowserImport(rows,existing,false);const items=[...existing,...plan.operations.map(op=>op.item)];validateBackupItems(items);return {items,created:plan.created,skipped:plan.skipped}}
 if(kind!=='env'||project.length>60)throw Error('Importação ou projeto inválido.')
 const items=[...existing];let skipped=0
 for(const row of rows){if(isDuplicateEnv(row.name,project,items)){skipped++;continue}if(row.name.length>120||row.value.length>8000)throw Error('Variável excede o limite do cofre.');items.push({id:crypto.randomUUID(),title:row.name,category:row.category,service:row.service,account:'',project,secret:row.value,url:'',notes:'',updatedAt:new Date().toISOString()})}
 validateBackupItems(items);return {items,created:items.length-existing.length,skipped}
}
export function auditSummary(items){
 const audit=auditPasswords(items), describe=i=>({id:i.id,title:i.title,service:i.service||'',account:i.loginUsername||i.email||i.accountName||i.account||''})
 const logins=items.filter(i=>i.category==='login');const weak=logins.filter(i=>i.secret.length<12||/^(?:password|senha|qwerty|123456|admin|letmein|abc123|111111|000000)/i.test(i.secret)||/^(.)\1+$/.test(i.secret))
 return {total:audit.total,weak:weak.map(describe),duplicates:audit.duplicateGroups.map(g=>({kind:g.kind,entries:g.entries.map(describe)})),reused:audit.reusedGroups.map(g=>g.map(describe))}
}
