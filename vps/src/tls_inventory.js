import tls from 'node:tls'
import { nginxHostInventory } from './project_inspector.js'
import { domainHost, domainError } from './domains.js'

// Somente metadados do certificado apresentado pelo endpoint local; não lê chaves nem envia HTTP.
export function certificateSummary(host, peer, authorized, now = Date.now()) {
  if (!peer?.subject) return {state:'unavailable',message:'Nenhum certificado recebido.'}
  const start = Date.parse(peer.valid_from || ''), end = Date.parse(peer.valid_to || '')
  let hostnameValid = false
  try { hostnameValid = !tls.checkServerIdentity(host,peer) } catch {}
  const datesKnown = Number.isFinite(start) && Number.isFinite(end)
  const daysRemaining = Number.isFinite(end) ? Math.floor((end-now)/86400000) : null
  const state = !datesKnown ? 'unknown' : end <= now ? 'expired' : start > now ? 'not_yet_valid' : !hostnameValid ? 'name_mismatch' : !authorized ? 'untrusted' : daysRemaining < 30 ? 'expiring' : 'valid'
  return {state, hostnameValid, authorized:!!authorized,
    validFrom:Number.isFinite(start)?new Date(start).toISOString():null,
    expiresAt:Number.isFinite(end)?new Date(end).toISOString():null,daysRemaining,
    issuer:typeof peer.issuer?.CN==='string'?peer.issuer.CN.slice(0,160):null}
}
export function probeLocalCertificate(rawHost,{connect=tls.connect,timeout=2500,now=Date.now}={}) {
  const host=domainHost(rawHost)
  return new Promise(resolve=>{
    let socket, done=false
    const finish = result => { if(done)return; done=true;clearTimeout(timer);socket?.destroy();resolve(result) }
    const timer=setTimeout(()=>finish({state:'unavailable',message:'Tempo de espera esgotado.'}),timeout)
    try {
      // rejectUnauthorized:false exclusivamente para observar certificados inválidos. Nenhum dado de aplicação trafega.
      socket=connect({host:'127.0.0.1',port:443,servername:host,rejectUnauthorized:false})
      socket.once('secureConnect',()=>{
        try { finish(certificateSummary(host,socket.getPeerCertificate(),socket.authorized,now())) }
        catch { finish({state:'unavailable',message:'Certificado indisponível.'}) }
      })
      socket.on('error',()=>finish({state:'unavailable',message:'Conexão TLS local indisponível.'}))
      socket.once('close',()=>finish({state:'unavailable',message:'Conexão TLS encerrada.'}))
    } catch {finish({state:'unavailable',message:'Conexão TLS local indisponível.'})}
  })
}
export function createTlsInventory({list=nginxHostInventory,probe=probeLocalCertificate}={}) {
  let active=0
  return {
    list:()=>({...list(),source:'nginx-sites',checkedAt:new Date().toISOString()}),
    async check(rawHost) {
      const host=domainHost(rawHost)
      const item=list().items.find(row=>row.host===host)
      if(!item) throw domainError('Domínio não identificado nas configurações locais.',404)
      if(!item.enabled || !item.https) throw domainError('HTTPS não identificado em configuração habilitada.',409)
      if(active>=2) throw domainError('Aguarde as consultas TLS em andamento.',429)
      active++
      try {return {host,source:'loopback',checkedAt:new Date().toISOString(),certificate:await probe(host)}}
      finally {active--}
    }
  }
}
