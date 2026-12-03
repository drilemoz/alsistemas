import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'als-atlas-'))
process.env.ALS_DATA_DIR=dir
const {createVault}=await import('../src/vault/index.js')
let seen, shouldFail=false
const vault=createVault({clientFactory:uri=>{seen=uri;return {async connect(){if(shouldFail)throw Error('simulated')},async close(){},db(name){assert.equal(name,'alsistemas');return {async command(){},collection(){return {async findOne(){return null}}}}}}},driverReady:()=>true})
test('Atlas guided configuration encodes credentials and preserves allowed template options',async()=>{
 try{
  await vault.configure({cluster:'mongodb+srv://<db_username>:<db_password>@cluster0.example.mongodb.net/?retryWrites=true&w=majority&appName=AL',username:'user@x',password:'p@:/?#% +'});
  assert.equal(seen,'mongodb+srv://user%40x:p%40%3A%2F%3F%23%25%20%2B@cluster0.example.mongodb.net/?retryWrites=true&w=majority&appName=AL');
  const saved=fs.readFileSync(path.join(dir,'api-vault-mongo.json'),'utf8');assert.ok(!saved.includes('user%40x'));assert.ok(!saved.includes('p%40'));
  shouldFail=true;await assert.rejects(vault.configure({cluster:'other.mongodb.net',username:'x',password:'wrong'}),/MongoDB indisponível/);assert.equal(fs.readFileSync(path.join(dir,'api-vault-mongo.json'),'utf8'),saved);shouldFail=false;
  await vault.configure({cluster:'cluster0.example.mongodb.net',username:'user',password:'secret'});assert.equal(seen,'mongodb+srv://user:secret@cluster0.example.mongodb.net/?retryWrites=true&w=majority');
  await vault.configure({cluster:'mongodb+srv://example:<db_password>@cluster0.example.mongodb.net/?appName=Test',username:'actual',password:'x'});assert.equal(seen,'mongodb+srv://actual:x@cluster0.example.mongodb.net/?appName=Test');
  for(const cluster of ['attacker.example','mongodb+srv://user:secret@cluster.mongodb.net/','cluster.mongodb.net/?tls=false','cluster.mongodb.net/?tlsAllowInvalidCertificates=true','cluster.mongodb.net@attacker.example'])await assert.rejects(vault.configure({cluster,username:'user',password:'x'}));
  await assert.rejects(vault.configure({cluster:'cluster.mongodb.net',username:'',password:'x'}));await assert.rejects(vault.configure({cluster:'cluster.mongodb.net',username:'x',password:'x',uri:'mongodb://localhost'}));
  await vault.configure({uri:'mongodb://localhost:27017/'});assert.equal(seen,'mongodb://localhost:27017/');
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
})
