import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const ui=fs.readFileSync(new URL('../public/hosting.js',import.meta.url),'utf8')
const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8')
const ctx=vm.createContext({});vm.runInContext(ui.split('// BEGIN deployment monitor model\n')[1].split('// END deployment monitor model')[0],ctx)
const task='da81f0eb3f5d75da833b5e37'
const legacy={state:'failed',step:3,message:`Tarefa deps falhou. Consulte journalctl -u als-node-deps-${task}.service`,id:'a'.repeat(24)}
test('monitor identifica etapa real e tarefa legada sem exigir SSH',()=>{
 const rows=Array.from(ctx.hpDeployRows(legacy));assert.deepEqual(rows.map(r=>r.state),['done','done','failed','pending','pending','pending']);assert.equal(ctx.hpDeployTask(legacy).id,task);assert.equal(ctx.hpDeployTask(legacy).path,'/node-dependencies-logs');assert.doesNotMatch(ctx.hpDeployMessage(legacy),/journalctl/)
 assert.equal(ctx.hpDeployTask({...legacy,state:'running'}),null);assert.equal(ctx.hpDeployTask({...legacy,message:'erro',taskKind:'deps',taskId:';id'}),null)
})
test('relatório usa apenas diagnóstico estruturado e declara limites',()=>{
 const report=ctx.hpDeployReportText(legacy,{note:'Journal consultado.',diagnostic:[{code:'EUSAGE',message:'Lockfile incompatível.'}],lines:['password=secret']},'portal','example.org',{runtimeMajor:22},'portal.zip',new Date('2026-12-02T17:47:16Z'))
 assert.match(report,/EUSAGE: Lockfile incompatível/);assert.match(report,/Etapa: 3\/6/);assert.match(report,/Tarefa: deps \/ da81/);assert.match(report,/Não confirmada/);assert.doesNotMatch(report,/password=secret|journalctl/)
 assert.match(ui,/log\.job!==task\.id/)
})
test('monitor e ferramentas separados e botão de erro disponível',()=>{
 const main=html.match(/<dialog[^>]*id="project-dialog"[^>]*>[\s\S]*?<\/dialog>/)[0];assert.match(main,/id="hosting-auto-open"/);assert.doesNotMatch(main,/id="hosting-checklist-details"|id="hosting-domain-open"/)
 assert.match(html,/data-hosting-tool="deployment"/);assert.match(html,/id="hosting-deploy-download"/);assert.match(ui,/hpOpenTool\('deployment'\)/)
})
