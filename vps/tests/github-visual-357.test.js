import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const app=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8')
const ctx=vm.createContext({})
vm.runInContext(app.slice(app.indexOf('const githubAbiOrder='),app.indexOf('function githubAssetRow('))+app.slice(app.indexOf('const githubRunActive='),app.indexOf('function githubRepoMetaCard'))+app.slice(app.indexOf('function githubRunMatches('),app.indexOf('async function loadGithubActions(')),ctx)
test('arquiteturas: ARM64, ARM32, x86, x86_64, universal e arquivos sem identificação',()=>{
 for(const [name,expected] of [['app-arm64-v8a.apk','arm64-v8a'],['app-armeabi-v7a.apk','armeabi-v7a'],['app-x86_64.apk','x86_64'],['app-x86.apk','x86'],['app-universal.APK','universal'],['app.apk','APK sem arquitetura indicada'],['app-x86.zip','Outros arquivos']])assert.equal(vm.runInContext(`githubAssetArchitecture(${JSON.stringify(name)})`,ctx),expected)
})
test('filtros e avisos apenas para transições observadas',()=>{
 assert.equal(vm.runInContext("githubRunMatches({status:'queued'},'active')",ctx),true)
 assert.equal(vm.runInContext("githubRunMatches({status:'completed',conclusion:'failure'},'failure')",ctx),true)
 assert.equal(vm.runInContext("githubRunMatches({status:'completed',conclusion:'cancelled'},'other')",ctx),true)
 assert.equal(vm.runInContext("githubFinishedRuns([{id:1,status:'in_progress'},{id:2,status:'completed'}],[{id:1,status:'completed'},{id:2,status:'completed'},{id:3,status:'completed'}]).map(r=>r.id).join(',')",ctx),'1')
})
test('acompanhamento explícito, intervalo limitado, encerramento e pausa em falhas',()=>{
 assert.match(app,/let watching=false/);assert.match(app,/60000\);else stop\(\)/);assert.match(app,/document.hidden\|\|\$\('confirm-dialog'\).open/);assert.match(app,/function setGithubRepoSection\(active=''\)\{\s*stopGithubWatch\(\)/);assert.match(app,/acompanhamento pausado/);assert.match(app,/history=history.slice\(0,10\)/)
})
