import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const app=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8')
const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8')
const ctx=vm.createContext({})
vm.runInContext(app.slice(app.indexOf('function githubFavoriteKey('),app.indexOf('function githubFavoriteButton(')),ctx)
test('favoritos ordenam e filtram somente os repositórios carregados, sem modificar entrada',()=>{
 assert.equal(vm.runInContext(`(()=>{const items=[{repo:'a/a'},{repo:'A/B'},{repo:'a/c'}];const favorites=new Set(['a/b','a/d']);return [githubFilterFavorites(items,favorites,false).map(x=>x.repo).join(','),githubFilterFavorites(items,favorites,true).map(x=>x.repo).join(','),items[0].repo].join('|')})()`,ctx),'A/B,a/a,a/c|A/B|a/a')
})
test('atividades deduplicadas por repositório e execução, limitadas a 50',()=>{
 assert.equal(vm.runInContext(`(()=>{let a=[];for(let i=0;i<55;i++)a=githubAddActivity(a,{repo:'A/B',id:i});a=githubAddActivity(a,{repo:'a/b',id:54});a=githubAddActivity(a,{repo:'a/c',id:54});return [a.length,a[0].repo,a[1].id,a.at(-1).id,a.every(e=>!e.read)].join('|')})()`,ctx),'50|a/c|54|6|true')
})
test('sino, filtro acessível e limpeza em ambas as saídas autenticadas',()=>{
 for(const id of ['github-activity-open','github-activity-dialog','github-activity-count','github-activity-clear','github-favorites-filter'])assert.match(html,new RegExp(`id="${id}"`))
 assert.match(app,/githubRecordFinished\(project.repo,r\)/);assert.equal((app.match(/stopGithubWatch\(\);githubResetSession\(\)/g)||[]).length,2)
 assert.match(app,/githubActivity=githubActivity.map\(a=>\(\{\.\.\.a,read:true\}\)\)/)
})
