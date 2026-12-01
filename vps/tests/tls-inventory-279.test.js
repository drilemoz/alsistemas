import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {EventEmitter} from 'node:events'
import {createHash} from 'node:crypto'
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'als-tls-'))
process.env.ALS_DATA_DIR=dir
const {nginxHostInventory,indexSiteDomains}=await import('../src/project_inspector.js')
const {certificateSummary,probeLocalCertificate,createTlsInventory}=await import('../src/tls_inventory.js')
const {createServer}=await import('../src/server.js')
const {writeJson,dataPath}=await import('../src/store.js')
test.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
const host='painel.example.com', peer={subject:{CN:host},subjectaltname:'DNS:'+host,issuer:{CN:'Teste'},valid_from:'Jan 1 00:00:00 2026 GMT',valid_to:'Jan 1 00:00:00 2027 GMT'}
const time=Date.parse('2026-10-01T00:00:00Z')
test('inventário inclui proxy sem root e distingue HTTP habilitado de HTTPS desabilitado',()=>{
 const available=path.join(dir,'available'),enabled=path.join(dir,'enabled');fs.mkdirSync(available);fs.mkdirSync(enabled)
 fs.writeFileSync(path.join(available,'proxy'),`server { listen 443 ssl; server_name ${host}; location / { proxy_pass http://127.0.0.1:8181; } }`)
 fs.writeFileSync(path.join(available,'plain'),'server { listen 80; server_name site.example.com; root /srv/site; }')
 fs.writeFileSync(path.join(available,'disabled'),'server { listen 443 ssl; server_name site.example.com; root /srv/site; }')
 fs.symlinkSync('../available/proxy',path.join(enabled,'proxy'));fs.symlinkSync('../available/plain',path.join(enabled,'plain'));fs.symlinkSync('/etc/passwd',path.join(enabled,'unsafe'))
 const result=nginxHostInventory({available,enabled});assert.equal(result.total,2)
 assert.deepEqual(result.items.find(x=>x.host===host),{host,enabled:true,http:false,https:true,configs:['proxy']})
 assert.equal(result.items.find(x=>x.host==='site.example.com').https,false)
 assert.equal(indexSiteDomains({available,enabled})('/srv/site')[0].https,false)
})
test('certificado classifica validade, expiração, nome e confiança',()=>{
 assert.equal(certificateSummary(host,peer,true,time).state,'valid')
 assert.equal(certificateSummary(host,peer,true,Date.parse('2026-12-15')).state,'expiring')
 assert.equal(certificateSummary(host,peer,false,Date.parse('2027-01-01')).state,'expired')
 assert.equal(certificateSummary(host,peer,false,Date.parse('2025-12-01')).state,'not_yet_valid')
 assert.equal(certificateSummary('other.example.com',peer,false,time).state,'name_mismatch')
 assert.equal(certificateSummary(host,peer,false,time).state,'untrusted')
 assert.equal(certificateSummary(host,{},false,time).state,'unavailable')
})
test('sondagem fixa loopback e SNI, encerra socket sem enviar HTTP',async()=>{
 let closed=0
 const result=await probeLocalCertificate(host,{now:()=>time,connect:options=>{
 assert.deepEqual(options,{host:'127.0.0.1',port:443,servername:host,rejectUnauthorized:false})
 const sock=new EventEmitter();sock.authorized=true;sock.getPeerCertificate=()=>peer;sock.destroy=()=>{closed++};queueMicrotask(()=>sock.emit('secureConnect'));return sock
 }})
 assert.equal(result.state,'valid');assert.equal(closed,1)
})
test('timeout da sondagem encerra socket',async()=>{
 let closed=0;const result=await probeLocalCertificate(host,{timeout:10,connect:()=>{const sock=new EventEmitter();sock.destroy=()=>closed++;return sock}})
 assert.equal(result.state,'unavailable');assert.equal(closed,1)
})
test('somente hosts locais habilitados e com HTTPS, máximo duas sondagens',async()=>{
 let finish;const pending=new Promise(r=>finish=r)
 const inventory=createTlsInventory({list:()=>({items:[{host,enabled:true,https:true},{host:'plain.example.com',enabled:true,https:false}]}),probe:()=>pending})
 await assert.rejects(inventory.check('unknown.example.com'),{status:404});await assert.rejects(inventory.check('plain.example.com'),{status:409})
 const a=inventory.check(host),b=inventory.check(host);await assert.rejects(inventory.check(host),{status:429});finish({state:'valid'});await Promise.all([a,b]);assert.equal((await inventory.check(host)).certificate.state,'valid')
})
test('API autenticada, somente GET e parâmetros estritos',async()=>{
 const token='c'.repeat(64),csrf='d'.repeat(64);assert.equal(dataPath('sessions.json'),path.join(dir,'sessions.json'));writeJson('sessions.json',{[createHash('sha256').update(token).digest('hex')]:{csrf,expires:Date.now()+60000}})
 const calls=[];const inventory=createTlsInventory({list:()=>({items:[{host,enabled:true,https:true}]}),probe:async h=>{calls.push(h);return {state:'valid'}}})
 const server=createServer({tlsInventory:inventory});await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}/api/web/`,headers={Cookie:`als_session=${token}`,'X-CSRF-Token':csrf,Origin:'http://localhost:8181'}
 try{
 assert.equal((await fetch(base+'inventory')).status,401)
 assert.equal((await fetch(base+'inventory',{headers})).status,200)
 assert.equal((await fetch(base+'certificate?host='+host+'&port=80',{headers})).status,400)
 assert.equal((await fetch(base+'certificate?host=unknown.example.com',{headers})).status,404)
 assert.equal((await fetch(base+'certificate?host='+host,{headers,method:'POST'})).status,405)
 assert.equal((await fetch(base+'certificate?host='+host,{headers})).status,200);assert.deepEqual(calls,[host])
 }finally{await new Promise(r=>server.close(r))}
})
