import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const js=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8')
const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8')
function setup(api){
 const elem=(tag,text='',className='')=>({tag,textContent:text,className,children:[],append(...c){this.children.push(...c)},replaceChildren(...c){this.children=c},setAttribute(){},addEventListener(){}})
 const elements=new Map();const $=id=>{if(!elements.has(id))elements.set(id,elem('div'));return elements.get(id)}
 const ctx=vm.createContext({csrf:'session',currentAppRoute:'overview',$,node:elem,appendLine:(e,k,v)=>e.append(elem('div',k+' '+v)),api})
 const cut=(a,b)=>js.slice(js.indexOf(a),js.indexOf(b))
 vm.runInContext(cut('function devicesActiveLink(d)', 'function devicesSearchText')+cut('let overviewDevicesGeneration = 0','let devicesSnapshot = null')+cut('function devicesHistoryChart','function devicesDiagnosis'),ctx)
 return {ctx,$,refresh:()=>ctx.overviewDevicesRefresh()}
}
const sample={applications:[{}],devices:[{status:'recente',report:{pending:0},alerts:['low_battery','low_battery']},{status:'sem comunicação',report:{pending:3},alerts:['no_recent_report','sync_error']},{status:'aguardando'},{status:'revogado',revokedAt:1,report:{pending:99},alerts:['sync_error']},{status:'pareamento pendente',pairingPending:true}]}
test('resumo agrega somente vínculos ativos e distingue zero de ausência de contador',()=>{
 const {ctx}=setup();const r=ctx.overviewDevicesSummary(sample);assert.equal(r.total,5);assert.equal(r.recent,1);assert.equal(r.late,1);assert.equal(r.waiting,1);assert.equal(r.inactive,2);assert.equal(r.pending,3);assert.equal(r.reportCount,2);assert.equal(r.alerts,3);assert.equal(ctx.overviewDevicesSummary({applications:[],devices:[]}).pending,null);assert.equal(ctx.overviewDevicesSummary({applications:[],devices:[sample.devices[0]]}).pending,0)
})
test('consulta administrativa independente e falha limpa dados antigos',async()=>{
 let fail=false;const t=setup(async(url,method)=>{assert.equal(url,'/api/sync/admin/overview');assert.equal(method,'GET');if(fail)throw Error('offline');return sample});await t.refresh();assert.equal(t.$('overview-devices-stats').children.length,6);assert.equal(t.$('overview-devices-distribution').children.length,4);fail=true;await t.refresh();assert.equal(t.$('overview-devices-stats').children.length,0);assert.match(t.$('overview-devices-status').textContent,/indisponível/);assert.equal(t.$('overview-devices-refresh').disabled,false)
})
test('descarta resultados ao mudar sessão, sair ou iniciar uma consulta mais recente',async()=>{
 for(const action of ["csrf='outra'","currentAppRoute='devices';overviewDevicesClear()","overviewDevicesClear()"]){let resolve;const t=setup(()=>new Promise(r=>resolve=r));const pending=t.refresh();vm.runInContext(action,t.ctx);resolve(sample);await pending;assert.equal(t.$('overview-devices-stats').children.length,0)}
})
test('gráfico histórico usa no máximo dez amostras válidas, preservando zero e ordem',()=>{
 const t=setup();const where=t.$('chart');t.ctx.devicesHistoryChart(where,Array.from({length:12},(_,i)=>({sequence:12-i,pending:i===2?null:i===10?0:i})));const rows=where.children[0].children.slice(2);assert.equal(rows.length,10);assert.equal(rows[0].children[0].textContent,'#2');assert.equal(rows[0].children[1].value,0);assert.equal(rows.at(-1).children[0].textContent,'#12');assert.equal(rows[0].children[1].max,9)
})
test('consulta de aparelhos não integra polling automático da VPS',()=>{
 assert.match(html,/id="overview-devices-stats"/);assert.match(html,/id="overview-devices-alerts"/);assert.doesNotMatch(js.slice(js.indexOf('async function loadDashboardOverview'),js.indexOf('async function loadAuditPage')),/overviewDevicesRefresh/);assert.match(js,/if \(page === 'overview'\) \{ void loadDashboardOverview\(\); void overviewDevicesRefresh\(\) \}/)
})
