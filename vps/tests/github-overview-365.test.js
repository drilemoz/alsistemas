import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import vm from 'node:vm'
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'als-github365-'));process.env.ALS_DATA_DIR=dir
const {createGithubManager}=await import('../src/vault/github-manager.js')
const sha='a'.repeat(40)
test('metadados e commits projetados, paginação e branch validadas, sem email/token',async()=>{
 const calls=[];const m=createGithubManager({token:async()=>'private-fake-token',fetcher:async(url,opts)=>{calls.push([new URL(url),opts]);if(url.includes('/commits?'))return Response.json([{sha,commit:{message:'A'.repeat(700),author:{name:'Ana',email:'hidden@example.com'},committer:{date:'2026-12-01T12:00:00Z'}},extra:'secret'},{sha:'bad'}]);if(url.includes('/branches?'))return Response.json([{name:'main',protected:true,commit:{sha}}]);return Response.json({description:'Projeto',language:'Kotlin',default_branch:'main',updated_at:'2026-12-02T12:00:00Z',pushed_at:'invalid',private:true})}})
 const info=await m.info('owner/app','2');assert.equal(info.language,'Kotlin');assert.equal(info.pushedAt,null);assert.equal(info.branches[0].protected,true)
 const r=await m.commits('owner/app','feature/test','3');assert.equal(r.items.length,1);assert.equal(r.items[0].message.length,500);assert.equal(r.items[0].author,'Ana');assert.equal(r.items[0].date,'2026-12-01T12:00:00.000Z');assert.equal(r.hasNext,false);assert.doesNotMatch(JSON.stringify(r),/hidden@example|private-fake-token|extra/)
 const [url,opts]=calls.at(-1);assert.equal(url.origin,'https://api.github.com');assert.equal(url.searchParams.get('sha'),'feature/test');assert.equal(url.searchParams.get('page'),'3');assert.equal(url.searchParams.get('per_page'),'20');assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');const n=calls.length
 for(const [repo,branch,page] of [['owner/app','../main','1'],['owner/app','main','101'],['https://evil.invalid','main','1'],['owner/app','main&foo=1','1']])await assert.rejects(m.commits(repo,branch,page));assert.equal(calls.length,n)
})
test('rota de commits exige sessão, é somente GET e não permite cache',async()=>{
 const {createServer}=await import('../src/server.js');const token='a'.repeat(64),csrf='b'.repeat(64),key=crypto.createHash('sha256').update(token).digest('hex');fs.writeFileSync(path.join(dir,'sessions.json'),JSON.stringify({[key]:{csrf,expires:Date.now()+60000}}));let count=0;const server=createServer({vault:{github:{async commits(repo,branch,page){count++;assert.equal(repo,'owner/app');assert.equal(branch,'main');assert.equal(page,'2');return {items:[],hasNext:false}}}}});await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}/api/github/commits?repo=owner%2Fapp&branch=main&page=2`,headers={Cookie:`als_session=${token}`,'X-CSRF-Token':csrf,Origin:'http://localhost:8181'};try{assert.equal((await fetch(url)).status,401);const r=await fetch(url,{headers});assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);assert.equal((await fetch(url,{method:'POST',headers})).status,405);assert.equal(count,1)}finally{await new Promise(r=>server.close(r));fs.rmSync(dir,{recursive:true,force:true})}
})
test('visão geral usa catálogo por nome, preserva quatro abas e verifica respostas antigas',()=>{
 const app=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8'),html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');const ctx=vm.createContext({});vm.runInContext(app.slice(app.indexOf('function githubOverviewDate('),app.indexOf('function renderGithubRepoHome(')),ctx);assert.equal(vm.runInContext("githubOverviewProject({repo:'OWNER/App'},[{repo:'owner/app',installed:'1.2'}]).installed",ctx),'1.2');assert.equal(vm.runInContext("githubOverviewProject({repo:'owner/other'},[{repo:'owner/app'}])",ctx),null);assert.match(html,/id="github-repo-overview"[^>]*aria-label="Visão geral do repositório"/);assert.match(app,/gen!==commitGen\|\|branch.value!==selected/);assert.match(app,/Tag diferente da versão registrada/);assert.match(app,/githubBase\(catalog\|\|repo\)/)
})
