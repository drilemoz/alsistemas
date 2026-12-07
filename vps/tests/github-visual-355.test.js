import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const read=name=>fs.readFileSync(new URL('../public/'+name,import.meta.url),'utf8')
const html=read('index.html'),app=read('app.js'),css=read('style.css')
test('GitHub: pesquisa compartilhada, quatro seções e ações acessíveis',()=>{
 assert.match(html,/id="github-search-toggle"[^>]*aria-expanded="false"/)
 assert.match(app,/\$\('github-repo-filter'\)\.value=\$\('development-filter'\)\.value/)
 for(const id of ['actions','release','source','manage'])assert.match(html,new RegExp(`id="github-repo-${id}" aria-pressed="false"`))
 assert.match(css,/\.github-repo-nav\{display:grid;grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/)
 assert.match(app,/if\(!box\.isConnected\|\|githubRepo!==r/)
 assert.match(app,/confirmAction\(`Excluir/)
})
test('estado de build distingue fila, sucesso, falha e cancelamento',()=>{
 const ctx=vm.createContext({});vm.runInContext(app.slice(app.indexOf('const githubRunActive='),app.indexOf('function githubRepoMetaCard')),ctx)
 const state=(status,conclusion)=>vm.runInContext(`githubRunState(${JSON.stringify({status,conclusion})})[0]`,ctx)
 assert.equal(state('in_progress'),'Em andamento');assert.equal(state('queued'),'Na fila');assert.equal(state('completed','success'),'Sucesso');assert.equal(state('completed','failure'),'Falha');assert.equal(state('completed','cancelled'),'Cancelado');assert.equal(state('completed'),'Concluída');assert.equal(vm.runInContext("githubRunActive('completed')",ctx),false)
})
