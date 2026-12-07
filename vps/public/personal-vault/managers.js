import { normalizeCatalog, emailOptions } from './email-catalog.js'
import { normalizeSecurityAccounts, validatedRecoveryCodes } from './security-records.js'
import { validateOnlineSettings } from './crypto-client.js'

export const managedFields = ['accountName','favorite','securityQuestion','securityAccountEmails','recoveryCodes']
export function applyManagedFields(item, fields) {
  const next = {...item}
  for (const key of managedFields) delete next[key]
  if (fields.accountName.trim()) next.accountName = fields.accountName.trim()
  if (fields.favorite) next.favorite = true
  if (next.category === 'security_question') {
    const question = fields.question.trim()
    if (!question || question.length > 250 || !next.secret) throw Error('Preencha a pergunta e a resposta.')
    const emails = normalizeSecurityAccounts(fields.accounts)
    next.securityQuestion = question
    if (emails.length) { next.securityAccountEmails = emails; next.email = emails[0] }
    else delete next.email
  }
  if (next.category === 'recovery') {
    if (!validatedRecoveryCodes(fields.codes) || fields.codes.some(c=>!c.value.trim() || c.value.trim().length<4)) throw Error('Informe códigos válidos (4 a 128 caracteres).')
    next.recoveryCodes = fields.codes.map(c=>({...c}))
  }
  return next
}
export function saveCatalog(settings, kind, index, value) {
  if (!['emails','projects'].includes(kind)) throw Error('Catálogo inválido.')
  const list = [...(settings[kind] || [])]
  if (!Number.isInteger(index) || index < -1 || index >= list.length) throw Error('Entrada não encontrada.')
  if (value === null) { if(index===-1) throw Error('Entrada não encontrada.'); list.splice(index,1) }
  else if(index===-1) list.push(value)
  else list[index]=value
  return validateOnlineSettings({...settings,[kind]:kind==='emails'?normalizeCatalog(list):list})
}
export function suggestions(content) {
  return {emails:emailOptions(content.settings.emails||[],content.items.flatMap(i=>[i.email,...(i.securityAccountEmails||[])])),projects:[...new Set([...(content.settings.projects||[]),...content.items.map(i=>i.project).filter(Boolean)])].sort((a,b)=>a.localeCompare(b,'pt-BR'))}
}
export function matchesRecord(item, query, category, favorites=false) {
  return (!category || item.category===category) && (!favorites || item.favorite===true) && [item.title,item.service,item.account,item.accountName,item.email,item.project,item.loginUsername,...(item.securityAccountEmails||[])].some(v=>String(v||'').toLocaleLowerCase('pt-BR').includes(query.trim().toLocaleLowerCase('pt-BR')))
}
