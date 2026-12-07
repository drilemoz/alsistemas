import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const app=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8')
const ctx=vm.createContext({})
vm.runInContext(app.slice(app.indexOf('function githubReviewCounts('),app.indexOf('function githubSourceStage(')),ctx)
const review={changes:[{path:'src/App.js',operation:'added'},{path:'README.md',operation:'modified'}],ignored:['.env.example'],unchanged:7}
ctx.review=review
test('resumo e filtros de caminhos da prévia não alteram a entrada',()=>{
 assert.equal(vm.runInContext('JSON.stringify(githubReviewCounts(review))',ctx),JSON.stringify({added:1,modified:1,unchanged:7,ignored:1}))
 assert.equal(vm.runInContext("githubReviewFilter(review,'all','app').map(c=>c.path).join(',')",ctx),'src/App.js')
 assert.equal(vm.runInContext("githubReviewFilter(review,'ignored','ENV').map(c=>c.path).join(',')",ctx),'.env.example')
 assert.equal(vm.runInContext("githubReviewFilter(review,'modified','').length",ctx),1)
 assert.equal(review.changes.length,2)
})
test('histórico de publicações limitado, deduplicado por repo e trabalho, sem arquivos',()=>{
 assert.equal(vm.runInContext(`(()=>{let h=[];for(let i=0;i<25;i++)h=githubRememberPublication(h,'owner/app',{id:i,state:'running',branch:'main',changes:['secret']},i);h=githubRememberPublication(h,'owner/app',{id:24,state:'completed',branch:'main',commit:'abc'},26);h=githubRememberPublication(h,'owner/other',{id:24,state:'failed',branch:'main'},27);h=githubRememberPublication(h,'owner/app',{id:99,state:'preview'},28);return [h.length,h[0].repo,h[1].state,h[1].commit,h.at(-1).id,h.some(x=>'changes' in x)].join('|')})()`,ctx),'20|owner/other|completed|abc|6|false')
})
test('invalidação de prévia e confirmação preservadas no formulário',()=>{
 assert.match(app,/function invalidate\(\)\{revision\+\+;approvedPreview=null/)
 assert.match(app,/strip\.addEventListener\('change',invalidate\)/)
 assert.match(app,/at!==revision\|\|approvedPreview!==j/)
 assert.match(app,/at!==revision\|\|j.branch!==target/)
 assert.match(app,/confirm:j.branch/)
 assert.equal((app.match(/githubSourceJobs.clear\(\);githubPublicationHistory=\[\];/g)||[]).length,2)
})
