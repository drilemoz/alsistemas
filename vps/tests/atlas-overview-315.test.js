import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'als315-'));process.env.ALS_DATA_DIR=dir
const {createVault}=await import('../src/vault/index.js')
const {createServer}=await import('../src/server.js')
let failConnect=false,failStats=false,failRead=false
const secret='fake-password-315';const input={cluster:'example.mongodb.net/',username:'user',password:secret}
const vault=createVault({driverReady:()=>true,clientFactory:()=>({async connect(){if(failConnect)throw Object.assign(Error(secret),{code:18})},async close(){},db(){return {async command(c){if(c.dbStats){if(failStats)throw Error(secret);return {collections:3,objects:45,storageSize:2048,dataSize:1024,indexSize:512}}return {}},collection(){return {async findOne(){if(failRead)throw Error(secret);return {}}}}}}})})
test('overview, diagnostics and bounded history never disclose credentials; failed edit preserves URI',async()=>{
 assert.equal(vault.overview().configured,false);await vault.configure(input)
 const initial=fs.readFileSync(path.join(dir,'api-vault-mongo.json'),'utf8');const info=vault.overview();assert.equal(info.cluster,'example.mongodb.net');assert.equal(info.username,'user');assert.ok(!JSON.stringify(info).includes(secret))
 const r=await vault.check();assert.equal(r.connected,true);assert.equal(r.permission,'read-ok');assert.equal(r.stats.documents,45);assert.ok(r.latencyMs>=0)
 failRead=true;failStats=true;const partial=await vault.check();assert.equal(partial.connected,true);assert.equal(partial.permission,'read-failed');assert.equal(partial.stats,null);assert.ok(!JSON.stringify(partial).includes(secret));failRead=false;failStats=false
 failConnect=true;await assert.rejects(vault.configure({...input,password:'different'}),/Autenticação/);assert.equal(fs.readFileSync(path.join(dir,'api-vault-mongo.json'),'utf8'),initial);const failed=await vault.check();assert.equal(failed.connected,false);assert.match(failed.message,/Autenticação/);assert.ok(!JSON.stringify(failed).includes(secret));failConnect=false
 for(let i=0;i<23;i++)await vault.check();assert.equal(vault.overview().history.length,20);assert.equal(fs.statSync(path.join(dir,'api-vault-mongo-history.json')).mode&0o777,0o600)
})
test('overview routes are private, checks and disconnect require CSRF; disconnect preserves master',async()=>{
 const token='a'.repeat(64),csrf='b'.repeat(64),hash=crypto.createHash('sha256').update(token).digest('hex');fs.writeFileSync(path.join(dir,'sessions.json'),JSON.stringify({[hash]:{csrf,expires:Date.now()+60000}}));const server=createServer({vault});await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}/api/vault/`;const headers={Cookie:`als_session=${token}`,'X-CSRF-Token':csrf,Origin:'http://localhost:8181','Content-Type':'application/json'};const post=(route,body,h=headers)=>fetch(base+route,{method:'POST',headers:h,body:JSON.stringify(body)})
 try{assert.equal((await fetch(base+'overview')).status,401);assert.equal((await fetch(base+'overview',{headers})).status,200);assert.equal((await post('check',{}, {...headers,'X-CSRF-Token':'wrong'})).status,403);assert.equal((await post('check',{})).status,200);assert.equal((await post('disconnect',{})).status,400);assert.equal((await post('disconnect',{confirm:'DESCONECTAR'})).status,200);assert.equal(vault.overview().configured,false);assert.ok(fs.existsSync(path.join(dir,'api-vault.key')));assert.equal(vault.overview().history.length,0);await vault.configure(input);assert.equal(vault.overview().configured,true)}finally{await new Promise(r=>server.close(r));fs.rmSync(dir,{recursive:true,force:true})}
})
