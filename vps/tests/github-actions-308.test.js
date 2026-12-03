import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'als-actions-'))
process.env.ALS_DATA_DIR=dir
const {createVault}=await import('../src/vault/index.js')
const {createServer}=await import('../src/server.js')
const {saveProject}=await import('../src/catalog/index.js')
const records=new Map(), calls=[]
const secret='fake-token-308'
const clientFactory=()=>({async connect(){},async close(){},db(){return {async command(){},collection(){return {async findOne(q){return records.get(q._id)},async updateOne(q,u){records.set(q._id,{_id:q._id,...u.$set})}}}}}})
let failure=false
const fetcher=async(url,options)=>{calls.push({url,options});if(failure)return new Response('secret response',{status:403});if(url.endsWith('/dispatches')||url.endsWith('/cancel'))return new Response(null,{status:204});if(url.includes('/actions/workflows?'))return Response.json({workflows:[{id:5,name:'Gerar APK',state:'active',token:secret},{id:'bad'}]});if(url.includes('/actions/runs?'))return Response.json({workflow_runs:[{id:10,name:'Gerar APK',head_branch:'main',status:'completed',conclusion:'success',html_url:'https://evil.invalid',secret}]});return Response.json({tag_name:'v1.0.0',draft:false,prerelease:false,published_at:'2026-01-01T00:00:00Z',assets:[{name:'app.apk',size:42,state:'uploaded'}]})}
const vault=createVault({clientFactory,driverReady:()=>true,fetcher})
test('Actions e releases autenticados: somente repositório válido, token protegido, dispatch sem retry',async()=>{
 await vault.configure({uri:'mongodb://localhost:27017'});await vault.save({provider:'github',secret})
 const data=await vault.githubActions('owner/app');assert.equal(data.workflows.length,1);assert.equal(data.runs[0].url,'https://github.com/owner/app/actions/runs/10');assert.ok(!JSON.stringify(data).includes(secret));assert.ok(!JSON.stringify(data).includes('evil.invalid'))
 for(const bad of ['owner/.','owner/../bad','https://evil.invalid'])await assert.rejects(vault.githubActions(bad),/inválido/)
 await assert.rejects(vault.githubDispatch('owner/app',{workflowId:5,ref:'main',inputs:{}}),/inválidos/)
 await assert.rejects(vault.githubDispatch('owner/app',{workflowId:5,ref:'a/../b'}),/inválidos/)
 assert.deepEqual(await vault.githubDispatch('owner/app',{workflowId:5,ref:'main'}),{accepted:true});assert.equal(calls.at(-1).url,'https://api.github.com/repos/owner/app/actions/workflows/5/dispatches');assert.equal(calls.at(-1).options.body,'{"ref":"main"}');assert.equal(calls.at(-1).options.redirect,'error')
 const project={name:'App',repo:'owner/app',type:'android',packageId:'alsistemas.app',installed:'',channel:'stable'}
 const release=await vault.githubRelease(project);assert.equal(release.assets[0].name,'app.apk');assert.equal(calls.at(-1).options.headers.Authorization,'Bearer '+secret)
 assert.deepEqual(await vault.githubCancel('owner/app',{runId:10}),{accepted:true});assert.equal(calls.at(-1).url,'https://api.github.com/repos/owner/app/actions/runs/10/cancel');await assert.rejects(vault.githubCancel('owner/app',{runId:'10'}),/inválida/);failure=true;await assert.rejects(vault.githubDispatch('owner/app',{workflowId:5,ref:'main'}),e=>e.status===403&&!e.message.includes('secret response'));failure=false
})
test('rotas Actions restritas ao catálogo, sessão e CSRF',async()=>{
 const project=saveProject({name:'App',repo:'owner/app',type:'android',packageId:'alsistemas.app',installed:'',channel:'stable'})
 const token='a'.repeat(64),csrf='b'.repeat(64),hash=crypto.createHash('sha256').update(token).digest('hex');fs.writeFileSync(path.join(dir,'sessions.json'),JSON.stringify({[hash]:{csrf,expires:Date.now()+60000}}))
 const s=createServer({vault});await new Promise(r=>s.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${s.address().port}/api/vault/github/projects/${project.id}`;const headers={Cookie:`als_session=${token}`,'X-CSRF-Token':csrf,Origin:'http://localhost:8181','Content-Type':'application/json'}
 try{assert.equal((await fetch(base+'/actions')).status,401);assert.equal((await fetch(base+'/actions',{headers})).status,200);const payload={method:'POST',headers,body:JSON.stringify({workflowId:5,ref:'main'})};assert.equal((await fetch(base+'/dispatch',{...payload,headers:{...headers,'X-CSRF-Token':'wrong'}})).status,403);assert.equal((await fetch(base+'/dispatch',payload)).status,202);assert.equal((await fetch(base+'/release',{headers})).status,200);const direct=base.replace('/projects/'+project.id,'/repositories/owner/app');assert.equal((await fetch(direct+'/actions',{headers})).status,200);assert.equal((await fetch(direct+'/cancel',{...payload,body:JSON.stringify({runId:10})})).status,202);assert.equal((await fetch(direct+'/cancel',{...payload,headers:{...headers,'X-CSRF-Token':'wrong'},body:JSON.stringify({runId:10})})).status,403);assert.equal((await fetch(base.replace(project.id,'0'.repeat(24))+'/actions',{headers})).status,404)}finally{await new Promise(r=>s.close(r));fs.rmSync(dir,{recursive:true,force:true})}
})
test('GitHub e APIs são páginas independentes com configurações por provedor',()=>{const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');for(const id of ['page-modules','page-github','page-apis','page-mongo','vault-atlas-section','vault-credentials-section','development-edit-dialog'])assert.ok(html.includes(`id="${id}"`));assert.match(html,/data-api-provider="github"/);assert.match(html,/data-api-provider="mongo"/);assert.doesNotMatch(html,/id="development-dialog"/)})
