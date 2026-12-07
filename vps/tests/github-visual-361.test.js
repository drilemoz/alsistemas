import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import vm from 'node:vm'
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'als-favs-'));process.env.ALS_DATA_DIR=dir
const {listGithubFavorites,saveGithubFavorite}=await import('../src/catalog/github-favorites.js')
const {createServer}=await import('../src/server.js')
test('favoritos persistidos com normalização, atualização por item, limite e validação',()=>{
 assert.deepEqual(listGithubFavorites(),[]);saveGithubFavorite({repo:'Owner/App',favorite:true});saveGithubFavorite({repo:'owner/APP',favorite:true});saveGithubFavorite({repo:'owner/other',favorite:true});assert.deepEqual(listGithubFavorites(),['owner/app','owner/other']);assert.equal(fs.statSync(path.join(dir,'github-favorites.json')).mode&0o777,0o600)
 assert.throws(()=>saveGithubFavorite({repo:'../x',favorite:true}),/inválido/);assert.throws(()=>saveGithubFavorite({repo:'a/b',favorite:true,token:'bad'}),/inválido/);saveGithubFavorite({repo:'owner/app',favorite:false});assert.deepEqual(listGithubFavorites(),['owner/other']);fs.writeFileSync(path.join(dir,'github-favorites.json'),JSON.stringify(Array.from({length:200},(_,i)=>'owner/a'+i)));assert.throws(()=>saveGithubFavorite({repo:'owner/new',favorite:true}),/Limite/);fs.unlinkSync(path.join(dir,'github-favorites.json'))
})
test('rotas de favoritos privadas e escrita exige CSRF',async()=>{
 const token='a'.repeat(64),csrf='b'.repeat(64),hash=crypto.createHash('sha256').update(token).digest('hex');fs.writeFileSync(path.join(dir,'sessions.json'),JSON.stringify({[hash]:{csrf,expires:Date.now()+60000}}));const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}/api/development/github-favorites`;const headers={Cookie:`als_session=${token}`,'X-CSRF-Token':csrf,Origin:'http://localhost:8181','Content-Type':'application/json'};const put=h=>fetch(url,{method:'PUT',headers:h,body:JSON.stringify({repo:'owner/app',favorite:true})});try{assert.equal((await fetch(url)).status,401);assert.equal((await put({...headers,'X-CSRF-Token':'wrong'})).status,403);assert.equal((await put(headers)).status,200);assert.deepEqual(await (await fetch(url,{headers})).json(),{favorites:['owner/app']})}finally{await new Promise(r=>server.close(r));fs.rmSync(dir,{recursive:true,force:true})}
})
test('filtro de arquivos e cópia apenas de URLs previstas',()=>{const app=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8'),ctx=vm.createContext({URL});vm.runInContext(app.slice(app.indexOf('const githubAbiOrder='),app.indexOf('function githubGroupedAssets('))+app.slice(app.indexOf('function githubCopyUrl('),app.indexOf('async function githubCopyAsset(')),ctx);assert.equal(vm.runInContext("githubFilterAssets([{name:'a-x86_64.apk'},{name:'a-x86.apk'}],'x86').length",ctx),1);assert.equal(vm.runInContext("githubCopyUrl('/api/github/download?repo=a%2Fb&kind=asset&id=1','https://panel.example')",ctx),'https://panel.example/api/github/download?repo=a%2Fb&kind=asset&id=1');for(const url of ['https://evil.invalid/x','https://github.com/a/b/releases/download/v/a.apk?token=secret','/api/github/download?token=secret'])assert.equal(vm.runInContext(`githubCopyUrl(${JSON.stringify(url)},'https://panel.example')`,ctx),null)})
