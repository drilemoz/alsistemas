import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import http from 'node:http'
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'als-personal-'));process.env.ALS_DATA_DIR=dir
const {createServer}=await import('../src/server.js')
const {PORTAL_HOST}=await import('../src/portal/index.js')
const {encryptPortableBackup,readBackupFile}=await import('../public/personal-vault/portable-backup.js')
const {defaultOnlineSettings}=await import('../public/personal-vault/crypto-client.js')
test('cofre pessoal: sessão, CSRF, formato cifrado, revisão, persistência e separação',async()=>{
 const token='a'.repeat(64),csrf='b'.repeat(64),hash=crypto.createHash('sha256').update(token).digest('hex');fs.writeFileSync(path.join(dir,'sessions.json'),JSON.stringify({[hash]:{csrf,expires:Date.now()+60000}}))
 const s=createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${s.address().port}`,url=base+'/api/personal-vault',headers={Cookie:`als_session=${token}`,'X-CSRF-Token':csrf,Origin:'http://localhost:8181','Content-Type':'application/json'}
 const secret='SENHA_FICTICIA_PARA_TESTE',password='senha de teste exclusiva 123';const item={id:crypto.randomUUID(),title:'Teste',category:'login',account:'',secret,url:'',notes:'',updatedAt:new Date().toISOString()};const backup=await encryptPortableBackup({version:2,exportedAt:new Date().toISOString(),items:[item],settings:defaultOnlineSettings,brand:{vaultName:'Meu Cofre',vaultDescription:'Teste',accentColor:'#137461'}},password)
 const post=(data,h=headers)=>fetch(url,{method:'POST',headers:h,body:JSON.stringify(data)})
 try{assert.equal((await fetch(url)).status,401);assert.deepEqual(await (await fetch(url,{headers})).json(),{revision:null,backup:null});assert.equal((await post({revision:null,backup},{...headers,'X-CSRF-Token':'wrong'})).status,403);assert.equal((await post({revision:null,backup:{...backup,secret}})).status,400);const r=await post({revision:null,backup});assert.equal(r.status,200);const {revision}=await r.json();assert.equal((await post({revision:null,backup})).status,409);const stored=await (await fetch(url,{headers})).json();assert.equal(stored.revision,revision);assert.equal((await readBackupFile(stored.backup,password)).items[0].secret,secret);const file=path.join(dir,'personal-vault.json');assert.equal(fs.statSync(file).mode&0o777,0o600);assert.ok(!fs.readFileSync(file,'utf8').includes(secret));assert.ok(!fs.readFileSync(file,'utf8').includes(password));assert.equal((await post({revision,backup})).status,200);assert.equal((await fetch(base+'/personal-vault.html')).status,200);assert.equal((await fetch(base+'/personal-vault/portable-backup.js')).status,200);assert.equal(await new Promise((resolve,reject)=>{http.get(base+'/personal-vault.html',{headers:{Host:PORTAL_HOST}},r=>{r.resume();resolve(r.statusCode)}).on('error',reject)}),404)}finally{await new Promise(r=>s.close(r));fs.rmSync(dir,{recursive:true,force:true})}
})
