import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {resourceAlerts} from '../src/resource_alerts.js'
import {monitor} from '../src/monitor.js'
const healthy=()=>({cpuPercent:20,cpuCount:2,loadAverage:[0.2,0.3,0.4],ram:{total:100,available:60,source:'available'},disk:{total:100,free:40,inodes:{total:100,free:50}},swap:{total:0,free:0},services:{nginx:'active','php8.3-fpm':'active',mariadb:'active','alsistemas-vps':'active'}})
test('recursos saudáveis e sem swap',()=>assert.deepEqual(resourceAlerts(healthy()),{alerts:[],unavailable:[]}))
test('limites de CPU, RAM, disco, inodes e swap',()=>{
 const s=healthy();s.cpuPercent=95;s.ram.available=8;s.disk.free=15;s.disk.inodes.free=5;s.swap={total:100,free:30};s.loadAverage[1]=3
 const {alerts}=resourceAlerts(s);assert.deepEqual(Object.fromEntries(alerts.map(a=>[a.id,a.severity])),{cpu:'critical',ram:'critical',inodes:'critical',load:'critical',disk:'warning',swap:'warning'});assert.equal(alerts[0].severity,'critical')
})
test('dados ausentes ou inválidos não são interpretados como zero',()=>{
 const s=healthy();s.cpuPercent=null;s.ram={total:100,available:1,source:'free'};s.disk.free=101;s.disk.inodes.free=null;s.swap={total:null,free:null};s.loadAverage[1]=null;s.services.mariadb='inactive/unknown'
 const h=resourceAlerts(s);assert.equal(h.alerts.length,0);assert.equal(h.unavailable.length,7);assert.ok(h.unavailable.includes('MariaDB'))
})
test('serviço parado, transição e consulta não confirmada são diferentes',()=>{
 const s=healthy();s.services.nginx='failed';s.services.mariadb='inactive';s.services['php8.3-fpm']='reloading';delete s.services['alsistemas-vps'];const h=resourceAlerts(s)
 assert.deepEqual(h.alerts.map(a=>[a.id,a.severity]),[['service:nginx','critical'],['service:mariadb','critical'],['service:php8.3-fpm','warning']]);assert.deepEqual(h.unavailable,['AL Sistemas VPS'])
})
test('carga média normalizada por vCPUs',()=>{
 const s=healthy();s.loadAverage[1]=2;assert.equal(resourceAlerts(s).alerts[0].severity,'warning');s.cpuCount=4;assert.equal(resourceAlerts(s).alerts.length,0)
})
test('statfs informa inodes e rejeita contadores inválidos',()=>{
 const opts={read:()=>'',serviceStates:{},statfs:()=>({blocks:100,bsize:4096,bavail:50,files:500,ffree:10})};assert.deepEqual(monitor(opts).disk.inodes,{total:500,free:10});assert.deepEqual(monitor({...opts,statfs:()=>({files:10,ffree:11})}).disk.inodes,{total:null,free:null});assert.deepEqual(monitor({...opts,statfs:()=>{throw Error('indisponível')}}).disk.inodes,{total:null,free:null})
})
const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8')
function scheduler(){
 const controls={'overview-auto-refresh':{checked:true},'overview-monitor-note':{},refresh:{disabled:false}};let next, calls=0, delay
 const ctx={csrf:'session',currentAppRoute:'overview',document:{hidden:false},$:id=>controls[id],setTimeout:(fn,ms)=>{next=fn;delay=ms;return 1},clearTimeout:()=>{next=null},loadDashboardOverview:opts=>{assert.equal(opts.metricsOnly,true);calls++}}
 const code=source.slice(source.indexOf('let overviewTimer=null'),source.indexOf("$('overview-auto-refresh').addEventListener"))
 const api=runInNewContext(code+'\n;({scheduleOverviewRefresh,stopOverviewRefresh,fail:n=>overviewFailures=n})',ctx)
 return {ctx,controls,...api,fire:()=>next?.(),delay:()=>delay,calls:()=>calls,pending:()=>!!next}
}
test('agenda somente com tela visível, sessão ativa e opção habilitada',()=>{
 const s=scheduler();s.scheduleOverviewRefresh();assert.equal(s.delay(),30000);s.fire();assert.equal(s.calls(),1);s.ctx.document.hidden=true;s.scheduleOverviewRefresh();assert.equal(s.pending(),false);s.ctx.document.hidden=false;s.ctx.currentAppRoute='terminal';s.scheduleOverviewRefresh();assert.equal(s.pending(),false);s.ctx.currentAppRoute='overview';s.ctx.csrf='';s.scheduleOverviewRefresh();assert.equal(s.pending(),false);s.ctx.csrf='session';s.controls['overview-auto-refresh'].checked=false;s.scheduleOverviewRefresh();assert.equal(s.pending(),false)
})
test('não inicia requisição concorrente e aplica espera progressiva',()=>{
 const s=scheduler();s.fail(1);s.scheduleOverviewRefresh();assert.equal(s.delay(),60000);s.fail(4);s.scheduleOverviewRefresh();assert.equal(s.delay(),120000);s.controls.refresh.disabled=true;s.fire();assert.equal(s.calls(),0);s.stopOverviewRefresh();assert.equal(s.pending(),false)
})
