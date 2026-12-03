import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'als-github-vault-'))
process.env.ALS_DATA_DIR=dir
const {createVault}=await import('../src/vault/index.js')
const {createServer}=await import('../src/server.js')
const records=new Map(),calls=[]
const secret='github_pat_fake_306'
const clientFactory=()=>({async connect(){},async close(){},db(){return {async command(){},collection(){return {async findOne(q){return records.get(q._id)},async updateOne(q,u){records.set(q._id,{_id:q._id,...u.$set})}}}}}})
let code=200
const fetcher=async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify([{full_name:'owner/app',private:true,archived:false,default_branch:'main',secret:'must-not-leak'},{full_name:'bad/../../path'}]),{status:code})}
const vault=createVault({clientFactory,driverReady:()=>true,fetcher})
test('listagem GitHub usa token do cofre, URL fixa e paginação; filtra dados privados extras',async()=>{
 await vault.configure({uri:'mongodb://localhost:27017'});await assert.rejects(vault.githubRepos('1'),/Cadastre/)
 await vault.save({provider:'github',secret});assert.ok(!JSON.stringify(records.get('github')).includes(secret))
 const result=await vault.githubRepos('2');assert.equal(result.page,2);assert.equal(result.repositories.length,1);assert.equal(result.repositories[0].private,true);assert.equal(result.hasNext,false);assert.equal(result.repositories[0].repo,'owner/app');assert.ok(!JSON.stringify(result).includes('must-not-leak'));assert.ok(!JSON.stringify(result).includes(secret));assert.equal(calls[0].url,'https://api.github.com/user/repos?per_page=50&page=2&sort=updated&direction=desc');assert.equal(calls[0].options.headers.Authorization,'Bearer '+secret);assert.equal(calls[0].options.redirect,'error')
 await assert.rejects(vault.githubRepos('https://evil.invalid'),/Página inválida/);assert.equal(calls.length,1)
 code=401;await assert.rejects(vault.githubRepos('1'),/inválido ou expirado/);code=200
})
test('GitHub e instalação do driver exigem sessão, CSRF e corpo fixo',async()=>{
 const token='a'.repeat(64),csrf='b'.repeat(64),hash=crypto.createHash('sha256').update(token).digest('hex');fs.writeFileSync(path.join(dir,'sessions.json'),JSON.stringify({[hash]:{csrf,expires:Date.now()+60000}}))
 const tasks=[];const s=createServer({vault:{...vault,status:()=>({driver:false})},taskRunner:async t=>{tasks.push(t);return {ok:true}}});await new Promise(r=>s.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${s.address().port}`;const headers={Cookie:`als_session=${token}`,'X-CSRF-Token':csrf,Origin:'http://localhost:8181','Content-Type':'application/json'}
 try{assert.equal((await fetch(base+'/api/vault/github/repos')).status,401);const repos=await fetch(base+'/api/vault/github/repos',{headers});assert.equal(repos.status,200);assert.ok(!(await repos.text()).includes(secret));assert.equal((await fetch(base+'/api/vault/driver',{method:'POST',headers:{...headers,'X-CSRF-Token':'wrong'},body:'{}'})).status,403);assert.equal((await fetch(base+'/api/vault/driver',{method:'POST',headers,body:'{"package":"evil"}'})).status,400);assert.equal((await fetch(base+'/api/vault/driver',{method:'POST',headers,body:'{}'})).status,202);assert.deepEqual(tasks,[{action:'mongo_driver_install'}])}finally{await new Promise(r=>s.close(r));fs.rmSync(dir,{recursive:true,force:true})}
})
