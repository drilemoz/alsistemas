import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const ui=fs.readFileSync(new URL('../public/hosting.js',import.meta.url),'utf8')
const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8')
const model=ui.split('// BEGIN deployment guide model')[1].split('// END deployment guide model')[0].split('\n').slice(1).join('\n')
const ctx=vm.createContext({}); vm.runInContext(model,ctx)
const steps=(data,selection=null)=>Array.from(ctx.hpDeploymentSteps(data,selection))
const next=(data,selection=null)=>ctx.hpDeploymentNext(steps(data,selection),data,selection)
const ready={candidate:{state:'prepared',technology:'nextjs',runtimeMajor:22,sha256:'a'},environment:{memory:{availableMiB:1200},storage:{freeMiB:4000}},dependencies:{state:'installed',runtimeReady:true,buildCompatible:true},config:{variables:[]},build:{state:'built'},process:{state:'running',stale:false,networkReady:true,networkMode:'external'},proxy:{httpsConfigured:true,canPublish:true,published:false}}
const row=(data,name)=>steps(data).find(r=>r.name===name)
test('ZIP não preparado não herda o estado do candidato anterior',()=>{
  assert.equal(next(ready,{prepared:false,inspected:false}).target,'hosting-inspect-zip')
  assert.equal(next(ready,{prepared:false,inspected:true}).target,'hosting-node-prepare')
  assert.equal(steps(ready,{prepared:false,inspected:true}).some(r=>r.name==='Compilação'),false)
})
test('ZIP estático e ZIP incompatível têm caminhos diferentes',()=>{
  assert.equal(next(ready,{static:true}).target,'hosting-upload-submit')
  assert.equal(next(ready,{unsupported:true}).target,'hosting-open-upload')
})
test('lockfile ausente orienta revisão na origem, não instalação automática',()=>{
  const data={candidate:{state:'blocked',lockfiles:[],blockers:['Lockfile ausente']}}
  assert.equal(next(data).target,'hosting-open-upload')
  assert.match(row(data,'Código-fonte').detail,/npm install --package-lock-only --ignore-scripts/)
})
test('runtime independente indisponível bloqueia a etapa mesmo com Node do sistema',()=>{
  const data={...ready,dependencies:{state:'installed',runtimeReady:false,buildCompatible:true}}
  assert.equal(next(data).target,'hosting-node-runtime-check')
  assert.notEqual(row(data,'Dependências').state,'ok')
})
test('instalação legada não permite marcar build como confirmado',()=>{
  const data={...ready,dependencies:{state:'installed',runtimeReady:true,buildCompatible:false,canInstall:true}}
  assert.equal(row(data,'Compilação').state,'blocked')
  assert.equal(next(data).target,'hosting-node-deps-check')
})
test('estado indisponível e processo obsoleto não são sucesso',()=>{
  const data={...ready,dependencies:null,process:{...ready.process,stale:true},proxy:null}
  assert.equal(row(data,'Dependências').state,'unknown')
  assert.equal(row(data,'Execução privada').state,'blocked')
  assert.equal(row(data,'Publicação').state,'unknown')
})
test('rede isolada é revisão, configuração de HTTPS não prova disponibilidade',()=>{
  const data={...ready,process:{...ready.process,networkMode:'isolated'}}
  assert.equal(row(data,'Rede').state,'review')
  assert.match(row(data,'HTTPS e domínio').detail,/não confirmado/)
  assert.equal(next(data).target,'hosting-node-proxy-check')
})
test('publicação existente tem prioridade sobre estado histórico das unidades após reboot',()=>{
  const data={...ready,dependencies:{state:'unknown',runtimeReady:true},build:{state:'unknown'},proxy:{published:true,httpsConfigured:true,processState:'running',recoveryRegistered:true,supervisorActive:true}}
  assert.equal(next(data).target,'hosting-node-proxy-check')
  assert.equal(row(data,'Recuperação').state,'ok')
  assert.match(row(data,'Recuperação').detail,/reboot real não confirmado/)
})
test('recursos não confirmados, registros esgotados e supervisor ausente são sinalizados',()=>{
  const data={...ready,environment:{memory:{availableMiB:500},storage:{freeMiB:null}},dependencies:{...ready.dependencies,jobsUsed:128,jobsLimit:128},proxy:{...ready.proxy,published:true,processState:'running',recoveryRegistered:true,supervisorActive:false}}
  assert.equal(row(data,'Recursos (referência)').state,'warning')
  assert.equal(row(data,'Registros de tarefas').state,'blocked')
  assert.equal(row(data,'Recuperação').state,'warning')
})
test('assistente utiliza somente GET e botão de navegação não executa ação',()=>{
  for(const id of ['hosting-guide-refresh','hosting-guide-next','hosting-guide-result']) assert.match(html,new RegExp('id="'+id+'"'))
  const guide=ui.slice(ui.indexOf('async function hpGuideRefresh'),ui.indexOf('function hpResetNode'))
  assert.match(guide,/api\(hpApi\(name,path\),'GET'/)
  assert.doesNotMatch(guide,/'POST'|\.click\(/)
  assert.match(guide,/data.candidate\?\.sha256!==previous/)
  assert.match(guide,/hpGuidePreparedHash/)
  assert.match(guide,/target\.focus/)
})
