import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'als-development-'))
process.env.ALS_DATA_DIR=temp
const {validateProject,lookupCatalogRelease,listProjects}=await import('../src/catalog/index.js')
const {createServer}=await import('../src/server.js')
const {createPortalServer}=await import('../src/portal/index.js')
const project={name:'Teste',repo:'owner/repo',type:'android',packageId:'alsistemas.teste',installed:'0.1.0-alpha.1',channel:'preview'}
const release={tag_name:'v0.1.0-alpha.1',draft:false,prerelease:true,published_at:'2026-12-01T12:00:00Z',assets:[{name:'app.apk',size:100,state:'uploaded'},{name:'../bad.apk',size:1,state:'uploaded'},{name:'not-ready.apk',size:0,state:'new'}]}
const response=(v,status=200)=>new Response(JSON.stringify(v),{status})
test('valida catálogo sem credenciais e identificadores inválidos',()=>{
 assert.deepEqual(validateProject(project),project)
 for(const p of [{...project,token:'secret'},{...project,repo:'https://example.com'},{...project,repo:'owner/..'},{...project,packageId:'bad-id'},{...project,type:'web'}])assert.throws(()=>validateProject(p))
})
test('consulta pré-Releases e APKs, sem confiar em URLs externas',async()=>{
 const r=await lookupCatalogRelease(project,async(url,opts)=>{assert.equal(url,'https://api.github.com/repos/owner/repo/releases?per_page=10');assert.equal(opts.redirect,'error');return response([{...release,tag_name:'draft',draft:true},release,{...release,tag_name:'older',published_at:'2026-11-01T00:00:00Z'}])})
 assert.equal(r.comparison,'same');assert.equal(r.prerelease,true);assert.deepEqual(r.assets,[{name:'app.apk',bytes:100,apk:true,url:'https://github.com/owner/repo/releases/download/v0.1.0-alpha.1/app.apk'}])
 const stable=await lookupCatalogRelease({...project,channel:'stable'},async(url)=>{assert.ok(url.endsWith('/latest'));return response({...release,prerelease:false,tag_name:'v1.0.0'})});assert.equal(stable.comparison,'different')
 assert.equal((await lookupCatalogRelease(project,async()=>response({},404))).status,'unavailable')
 await assert.rejects(lookupCatalogRelease(project,async()=>response({},429)),{status:429})
 await assert.rejects(lookupCatalogRelease(project,async()=>new Response('x'.repeat(1024*1024+1))),/grande demais/)
})
test('CRUD privado, CSRF, duplicação, persistência e isolamento público',async()=>{
 const token='a'.repeat(64),csrf='b'.repeat(64),hash=crypto.createHash('sha256').update(token).digest('hex')
 fs.writeFileSync(path.join(temp,'sessions.json'),JSON.stringify({[hash]:{csrf,expires:Date.now()+60000}}))
 const seen=[];const panel=createServer({catalogReleaseLookup:async p=>{seen.push(p);return {status:'unavailable'}}}),portal=createPortalServer()
 const listen=async s=>{await new Promise(r=>s.listen(0,'127.0.0.1',r));return `http://127.0.0.1:${s.address().port}`}
 const base=await listen(panel),pub=await listen(portal),route='/api/development/projects'
 const headers={Cookie:`als_session=${token}`,'X-CSRF-Token':csrf,Origin:'http://localhost:8181','Content-Type':'application/json'}
 const call=(suffix='',method='GET',payload,auth=headers)=>fetch(base+route+suffix,{method,headers:auth,...(payload?{body:JSON.stringify(payload)}:{})})
 try{
  assert.equal((await call('','GET',null,{})).status,401)
  assert.equal((await fetch(pub+route,{headers})).status,404)
  assert.equal((await call('','POST',project,{...headers,'X-CSRF-Token':'bad'})).status,403)
  const created=await call('','POST',project);assert.equal(created.status,201);const p=await created.json();assert.equal(listProjects()[0].id,p.id)
  assert.equal((await call('','POST',{...project,repo:'OWNER/REPO'})).status,409)
  assert.equal((await call('/'+p.id,'PUT',{...project,installed:'1.0.0'})).status,200)
  assert.equal((await call('/'+p.id+'/release')).status,200);assert.equal(seen[0].installed,'1.0.0')
  assert.equal((await call('/'+p.id,'DELETE')).status,200);assert.deepEqual(await (await call()).json(),[])
  assert.equal((await call('/'+p.id+'/release')).status,404)
  assert.equal(fs.statSync(path.join(temp,'development-catalog.json')).mode&0o777,0o600)
 }finally{await Promise.all([panel,portal].map(s=>new Promise(r=>s.close(r))));fs.rmSync(temp,{recursive:true,force:true})}
})
