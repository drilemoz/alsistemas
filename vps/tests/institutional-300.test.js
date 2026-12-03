import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
const temp = fs.mkdtempSync(path.join(os.tmpdir(),'als-portal-'))
process.env.ALS_DATA_DIR=temp
const {createPortalServer,validateContent,getContent}=await import('../src/portal/index.js')
const {createServer}=await import('../src/server.js')
const token='a'.repeat(64),csrf='b'.repeat(64)
const hash=crypto.createHash('sha256').update(token).digest('hex')
fs.writeFileSync(path.join(temp,'sessions.json'),JSON.stringify({[hash]:{csrf,expires:Date.now()+60000}}))
const content={headline:'<script>alert(1)</script>',description:'Descrição pública',contact:'contato@example.org',projects:[{name:'Projeto',description:'Descrição',url:'https://example.org/'}]}
async function listen(s){await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));return `http://127.0.0.1:${s.address().port}`}
test('portal e painel em listeners separados, autenticação e CSRF no editor',async()=>{
 const tasks=[];const panel=createServer({taskRunner:async t=>{tasks.push(t);return {ok:true}}});const portal=createPortalServer();const p=await listen(panel),u=await listen(portal)
 const headers={Cookie:`als_session=${token}`,'X-CSRF-Token':csrf,Origin:'http://localhost:8181','Content-Type':'application/json'}
 try{
  assert.equal((await fetch(u+'/')).status,200)
  assert.equal((await fetch(u+'/api/content')).status,200)
  for(const route of ['/api/vault/status','/api/vault/credentials','/api/status','/api/session','/api/projects','/api/institutional/content','/api/updates','/app.js','/tutorial-instalacao.html','/constructor','/../store.js'])assert.equal((await fetch(u+route,{headers})).status,404,route)
  assert.equal((await fetch(u+'/api/content',{method:'POST',headers,body:JSON.stringify(content)})).status,405)
  assert.equal((await fetch(p+'/api/institutional/content')).status,401)
  assert.equal((await fetch(p+'/api/institutional/content',{method:'POST',headers:{...headers,'X-CSRF-Token':'wrong'},body:JSON.stringify(content)})).status,403)
  assert.equal((await fetch(p+'/api/institutional/content',{method:'POST',headers,body:JSON.stringify(content)})).status,200)
  const publicResponse=await fetch(u+'/api/content');assert.deepEqual(await publicResponse.json(),content);assert.match(publicResponse.headers.get('content-security-policy'),/default-src 'none'/)
  assert.deepEqual(getContent(),content)
  assert.equal((await fetch(p+'/api/institutional/publication',{headers})).status,200)
  assert.deepEqual(tasks,[{action:'institutional_portal',operation:'status'}])
  assert.equal((await fetch(p+'/api/institutional/publication',{method:'POST',headers,body:JSON.stringify({operation:'delete'})})).status,400)
 }finally{await Promise.all([panel,portal].map(s=>new Promise(r=>s.close(r))));fs.rmSync(temp,{recursive:true,force:true})}
})
test('validação de conteúdo público não aceita propriedades privadas ou links executáveis',()=>{
 for(const c of [{...content,secret:'private'},{...content,contact:'a@b.com\nBcc:x'},{...content,projects:[{...content.projects[0],url:'javascript:alert(1)'}]},{...content,projects:[{...content.projects[0],url:'https://user:secret@example.org'}]}])assert.throws(()=>validateContent(c))
 assert.deepEqual(validateContent(content),content)
})
