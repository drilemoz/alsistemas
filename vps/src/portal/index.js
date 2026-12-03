import fs from 'node:fs'
import http from 'node:http'
import { readJson, writeJson } from '../store.js'

export const PORTAL_HOST = 'alsistemas.iguatama.online'
export const PORTAL_PORT = 8182
const defaults = Object.freeze({ headline: 'Tecnologia e desenvolvimento independente', description: 'AL Sistemas reúne projetos de software, aplicativos e soluções digitais.', contact: '', projects: [] })
const key = 'institutional-content.json'
const invalid = () => Object.assign(new Error('Conteúdo institucional inválido. Confira os campos e os limites.'), {status:400})
function text(value, max, required = false) {
  if (typeof value !== 'string' || value.length > max || /[\u0000-\u001f\u007f]/.test(value) || (required && !value.trim())) throw invalid()
  return value.trim()
}
export function validateContent(input) {
  if (!input || Object.keys(input).sort().join(',') !== 'contact,description,headline,projects' || !Array.isArray(input.projects) || input.projects.length > 20) throw invalid()
  const contact = text(input.contact, 254)
  if (contact && !/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}$/.test(contact)) throw invalid()
  if (Buffer.byteLength(JSON.stringify(input)) > 60 * 1024) throw invalid()
  return {headline:text(input.headline,120,true), description:text(input.description,600,true), contact,
    projects:input.projects.map(p => {
      if (!p || Object.keys(p).sort().join(',') !== 'description,name,url') throw invalid()
      const url = text(p.url,500)
      if (url) { try { const parsed = new URL(url); if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw invalid() } catch { throw invalid() } }
      return {name:text(p.name,80,true),description:text(p.description,300,true),url}
    })}
}
export function getContent() { const saved = readJson(key); return saved === null ? {...defaults,projects:[]} : validateContent(saved) }
export function saveContent(input) { const content = validateContent(input); writeJson(key,content); return content }
const assets = {'/':['index.html','text/html; charset=utf-8'],'/portal.css':['portal.css','text/css; charset=utf-8'],'/portal.js':['portal.js','text/javascript; charset=utf-8']}
export function createPortalServer() {
  return http.createServer((req,res) => {
    res.setHeader('content-security-policy', "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
    res.setHeader('x-content-type-options','nosniff'); res.setHeader('x-frame-options','DENY'); res.setHeader('referrer-policy','no-referrer'); res.setHeader('cache-control','no-store')
    const send = (status,type,body) => {res.writeHead(status,{'content-type':type});res.end(req.method==='HEAD'?undefined:body)}
    if (!['GET','HEAD'].includes(req.method)) return send(405,'text/plain; charset=utf-8','Método não permitido')
    try {
      const pathname = new URL(req.url,'http://localhost').pathname
      if (pathname === '/api/portal-health') return send(200,'application/json; charset=utf-8',JSON.stringify({service:'al-sistemas-institutional-v1',ok:true}))
      if (pathname === '/api/content') return send(200,'application/json; charset=utf-8',JSON.stringify(getContent()))
      if (!Object.hasOwn(assets,pathname)) return send(404,'text/plain; charset=utf-8','Não encontrado')
      const [file,type] = assets[pathname]; return send(200,type,fs.readFileSync(new URL(file,import.meta.url)))
    } catch { return send(503,'text/plain; charset=utf-8','Portal temporariamente indisponível') }
  })
}
