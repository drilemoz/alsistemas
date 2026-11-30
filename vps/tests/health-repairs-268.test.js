import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'als-health-api-'))
process.env.ALS_DATA_DIR=dir
process.env.ALS_ORIGIN='https://panel.example.test'
const {createServer}=await import('../src/server.js')
const {hashPassword,base32,totp}=await import('../src/security.js')
const secret=base32(crypto.randomBytes(20)), password='TesteDeDiagnostico#2026'
fs.writeFileSync(path.join(dir,'admin.json'),JSON.stringify({passwordHash:hashPassword(password),totpSecret:secret}))
test('saúde e novos reparos exigem sessão, origem, CSRF e lista fixa',async()=>{
 const calls=[]
 const server=createServer({taskRunner:async task=>{calls.push(task);return {ok:true,checks:[],suggestions:[],submitted:true}}})
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const root=`http://127.0.0.1:${server.address().port}`
 const call=async(url,method='GET',value,cookie,csrf,origin='https://panel.example.test')=>{
  const res=await fetch(root+url,{method,headers:{Origin:origin,...(value!==undefined?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{}),...(csrf?{'X-CSRF-Token':csrf}:{})},...(value!==undefined?{body:JSON.stringify(value)}:{})});return {status:res.status,body:await res.json(),headers:res.headers}
 }
 const route='/api/projects/iguatamaonline/diagnostics'
 try{
  assert.equal((await call(route+'?group=health')).status,401)
  const login=await call('/api/login','POST',{password,otp:totp(secret)});assert.equal(login.status,200)
  const cookie=login.headers.get('set-cookie').split(';')[0],csrf=login.body.csrf
  assert.equal((await call(route+'?group=health','GET',undefined,cookie)).status,200)
  assert.deepEqual(calls.pop(),{action:'project_diagnostics',name:'iguatamaonline',group:'health'})
  assert.equal((await call(route+'/repair','POST',{repair:'nginx-reload'},cookie)).status,403)
  assert.equal((await call(route+'/repair','POST',{repair:'nginx-reload'},cookie,csrf,'https://other.example')).status,403)
  for(const payload of [{repair:'ssh-reload'},{repair:'nginx-reload',unit:'ssh.service'},{repair:['nginx-reload']}]) assert.equal((await call(route+'/repair','POST',payload,cookie,csrf)).status,400)
  assert.equal(calls.length,0)
  for(const repair of ['nginx-reload','php-reload','inbox-start']){
   assert.equal((await call(route+'/repair','POST',{repair},cookie,csrf)).status,200)
   assert.deepEqual(calls.pop(),{action:'project_diagnostic_repair',name:'iguatamaonline',repair})
  }
 }finally{await new Promise(r=>server.close(r));fs.rmSync(dir,{recursive:true,force:true})}
})
