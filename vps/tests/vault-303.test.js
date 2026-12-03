import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'als-vault-'))
process.env.ALS_DATA_DIR=dir
const {createVault}=await import('../src/vault/index.js')
const {createServer}=await import('../src/server.js')
const records=new Map();let uriSeen;const uri='mongodb+srv://admin:example-secret@cluster.mongodb.net/?retryWrites=true&w=majority'
const clientFactory=actual=>{uriSeen=actual;return {async connect(){},async close(){},db(name){assert.equal(name,'alsistemas');return {async command(){},collection(name){assert.equal(name,'api_credentials');return {async findOne(){},async updateOne(q,u){records.set(q._id,{_id:q._id,...u.$set})},find(){return {limit(){return {async toArray(){return [...records.values()]}}}}}}}}}}}
const vault=createVault({clientFactory,driverReady:()=>true})
test('cofre testa conexão, guarda URI criptografada, chave e AAD; nunca devolve segredo',async()=>{
 assert.equal(vault.status().configured,false)
 await assert.rejects(vault.configure({uri:'mongodb://example.com'}),/local/)
 await assert.rejects(vault.configure({uri:'mongodb+srv://cluster.mongodb.net/?tlsAllowInvalidCertificates=true'}),/não permitida/)
 await vault.configure({uri});assert.equal(uriSeen,uri);assert.ok(vault.status().configured)
 const bootstrap=fs.readFileSync(path.join(dir,'api-vault-mongo.json'),'utf8');assert.ok(!bootstrap.includes('example-secret'));assert.equal(fs.statSync(path.join(dir,'api-vault.key')).mode&0o777,0o600)
 await vault.save({provider:'github',secret:'ghp_example_fake_token'});const record=records.get('github');assert.ok(!JSON.stringify(record).includes('ghp_example_fake_token'))
 const key=fs.readFileSync(path.join(dir,'api-vault.key'));const d=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(record.encrypted.iv,'base64'));d.setAAD(Buffer.from('provider:github'));d.setAuthTag(Buffer.from(record.encrypted.tag,'base64'));assert.equal(Buffer.concat([d.update(Buffer.from(record.encrypted.data,'base64')),d.final()]).toString(),'ghp_example_fake_token')
 assert.deepEqual(await vault.list(),[{provider:'github',updatedAt:record.updatedAt}]);await assert.rejects(vault.save({provider:'unknown',secret:'x'}),/inválida/)
})
test('rotas do cofre exigem sessão e CSRF e não estão no portal',async()=>{
 const token='a'.repeat(64),csrf='b'.repeat(64),hash=crypto.createHash('sha256').update(token).digest('hex');fs.writeFileSync(path.join(dir,'sessions.json'),JSON.stringify({[hash]:{csrf,expires:Date.now()+60000}}))
 const s=createServer({vault});await new Promise(r=>s.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${s.address().port}`;const headers={Cookie:`als_session=${token}`,'X-CSRF-Token':csrf,Origin:'http://localhost:8181','Content-Type':'application/json'}
 try{assert.equal((await fetch(base+'/api/vault/status')).status,401);assert.equal((await fetch(base+'/api/vault/status',{headers})).status,200);assert.equal((await fetch(base+'/api/vault/credentials',{method:'POST',headers:{...headers,'X-CSRF-Token':'wrong'},body:JSON.stringify({provider:'github',secret:'x'})})).status,403);const response=await fetch(base+'/api/vault/credentials',{headers});assert.equal(response.status,200);assert.ok(!(await response.text()).includes('ghp_'))}finally{await new Promise(r=>s.close(r));fs.rmSync(dir,{recursive:true,force:true})}
})
