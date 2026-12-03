import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {importAtlasText,splitAtlasUri} from '../public/atlas-import.js'
const cluster='test.example.mongodb.net/'
const raw=`mongodb+srv://test_user:@fake@123$@${cluster}`
test('imports raw Atlas URI with multiple @ and dollar; percent encoded credentials decode once',()=>{
 assert.deepEqual(importAtlasText(raw),{cluster,username:'test_user',password:'@fake@123$'})
 assert.deepEqual(importAtlasText(`mongodb+srv://test_user:%40fake%40123%24@${cluster}`),importAtlasText(raw))
 assert.equal(splitAtlasUri(`mongodb+srv://user:p%2540@${cluster}`).password,'p%40')
 assert.equal(splitAtlasUri(`mongodb+srv://user:p:/?#@${cluster}`).password,'p:/?#')
})
test('imports dotenv locally, comments, CRLF, quoted URI, arbitrary variable name, placeholder; rejects ambiguity',()=>{
 assert.deepEqual(importAtlasText(`\uFEFF# Example\r\nOTHER=hello\r\nexport MONGODB_URI="${raw}" # atlas\r\n`),importAtlasText(raw))
 assert.deepEqual(importAtlasText(`DATABASE_URL='${raw}'`),importAtlasText(raw))
 assert.deepEqual(importAtlasText(`mongodb+srv://test_user:<db_password>@${cluster}`),{cluster,username:'test_user',password:''})
 assert.throws(()=>importAtlasText(`A=${raw}\nB=mongodb+srv://a:b@other.mongodb.net/`),/várias/)
 assert.throws(()=>importAtlasText('MONGO_URI=$(whoami)'),/Nenhuma/)
 assert.throws(()=>importAtlasText('mongodb+srv://u:p@evil.example/'))
 assert.throws(()=>importAtlasText('x'.repeat(65537)))
})
test('direct URI validates server side and stores normalized URI without exposing password',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'als-atlas-import-'));process.env.ALS_DATA_DIR=dir
 const {createVault}=await import('../src/vault/index.js');let seen
 const vault=createVault({clientFactory:uri=>{seen=uri;return {async connect(){},async close(){},db(){return {async command(){},collection(){return {async findOne(){}}}}}}},driverReady:()=>true})
 try{assert.deepEqual(await vault.configure({uri:raw}),{configured:true,connected:true});assert.equal(seen,`mongodb+srv://test_user:%40fake%40123%24@${cluster}`);assert.ok(!fs.readFileSync(path.join(dir,'api-vault-mongo.json'),'utf8').includes('fake@123'));await assert.rejects(vault.configure({uri:raw+'?tls=false'}),/não permitida/);assert.ok(!JSON.stringify(vault.status()).includes('fake'))}finally{fs.rmSync(dir,{recursive:true,force:true})}
})
test('import and password buttons do not submit form; save button explicit',()=>{
 const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');for(const id of ['vault-import-paste','vault-import-file-button','vault-import-apply','vault-password-paste','vault-password-copy'])assert.match(html,new RegExp(`<button type="button"[^>]*id="${id}"`));assert.match(html,/id="vault-save-connection" type="submit"/)
})
