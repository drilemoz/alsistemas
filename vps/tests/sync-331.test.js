import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {createSync} from '../src/sync.js'
import {mongoDatabases} from '../src/vault/mongo-browser.js'
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'als-sync-'))
process.env.ALS_DATA_DIR=temp
const {createServer}=await import('../src/server.js')
const report={sequence:1,appVersion:'1.0',state:'ok',sent:3,received:2,pending:1}
function fixture(){const data={applications:[],devices:[]};let now=new Date('2026-12-03T00:00:00Z');const matches=(d,q)=>Object.entries(q).every(([k,v])=>{const a=k.split('.').reduce((o,p)=>o?.[p],d);return v&&typeof v==='object'&&'$exists'in v?(a!==undefined)===v.$exists:v&&typeof v==='object'&&'$gt'in v?a>v.$gt:a===v});const project=(d,p)=>p?Object.fromEntries(Object.keys(p).filter(k=>Object.hasOwn(d,k)).map(k=>[k,structuredClone(d[k])])):structuredClone(d);const db={collection(name){const rows=data[name];return {async countDocuments(){return rows.length},async insertOne(d){if(rows.some(r=>r._id===d._id))throw Object.assign(Error('duplicate'),{code:11000});rows.push(structuredClone(d))},async findOne(q,o){const d=rows.find(r=>matches(r,q));return d?project(d,o?.projection):null},find(q,o){return {sort(){return this},limit(){return this},async toArray(){return rows.filter(r=>matches(r,q)).map(r=>project(r,o?.projection))}}},async updateOne(q,u){const r=rows.find(r=>matches(r,q));if(!r)return {matchedCount:0};Object.assign(r,structuredClone(u.$set));for(const k of Object.keys(u.$unset||{}))delete r[k];return {matchedCount:1}}}}};return {data,api:createSync({withDb:fn=>fn(db),now:()=>now}),advance:ms=>{now=new Date(now.getTime()+ms)}}}
async function enroll(a,label='Meu celular'){return a.enroll({appId:'uai-sentinela',label,confirm:'VINCULAR'})}
test('cadastro, credencial individual, relatório idempotente, privacidade e revogação',async()=>{const f=fixture(),a=f.api;await assert.rejects(enroll(a),e=>e.status===404);await a.register({appId:'uai-sentinela',name:'Uai Sentinela'});await assert.rejects(a.register({appId:'uai-sentinela',name:'Duplicado'}),e=>e.status===409);const one=await enroll(a),two=await enroll(a,'Segundo');assert.notEqual(one.token,two.token);assert.ok(!JSON.stringify(f.data).includes(one.token.split('.')[1]));assert.ok(!JSON.stringify(await a.list()).includes('tokenHash'));assert.equal((await a.list()).devices[0].status,'aguardando');await assert.rejects(a.report('Bearer '+one.token,{...report,latitude:1}),e=>e.status===400);await assert.rejects(a.report('Bearer '+one.deviceId+'.'+two.token.split('.')[1],report),e=>e.status===401);assert.equal((await a.report('Bearer '+one.token,report)).duplicate,false);assert.equal((await a.report('Bearer '+one.token,report)).duplicate,true);await assert.rejects(a.report('Bearer '+one.token,{...report,sent:5}),e=>e.status===409);assert.equal((await a.list()).devices[0].status,'recente');assert.equal((await a.list()).devices[1].report,null);f.advance(600001);assert.equal((await a.list()).devices[0].status,'sem comunicação');await a.revoke({deviceId:one.deviceId,confirm:'REVOGAR'});await assert.rejects(a.report('Bearer '+one.token,{...report,sequence:2}),e=>e.status===401);f.advance(91*86400000);await assert.rejects(a.report('Bearer '+two.token,report),e=>e.status===401);assert.equal((await a.list()).devices[1].status,'expirado')})
test('banco reservado não aparece no explorador',async()=>{assert.deepEqual(await mongoDatabases({db:()=>({admin:()=>({listDatabases:async()=>({databases:[{name:'alsistemas_sync'},{name:'outro'}]})})})}),['alsistemas','outro'])})
test('HTTP: sessão e CSRF administrativas, isolamento do bearer e relatório nativo',async()=>{const f=fixture(),server=createServer({vault:{sync:f.api}});const session='a'.repeat(64),csrf='b'.repeat(64);fs.writeFileSync(path.join(temp,'sessions.json'),JSON.stringify({[createHash('sha256').update(session).digest('hex')]:{csrf,expires:Date.now()+60000}}));await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port,admin={cookie:'als_session='+session,origin:'http://localhost:8181','x-csrf-token':csrf};async function call(route,payload,headers={}){const r=await fetch(url+'/api/sync/'+route,{method:payload?'POST':'GET',headers:{...(payload?{'content-type':'application/json'}:{}),...headers},body:payload?JSON.stringify(payload):undefined});return {status:r.status,body:await r.json()}}try{assert.equal((await call('admin/overview')).status,401);assert.equal((await call('admin/applications',{appId:'uai-sentinela',name:'Uai Sentinela'},{cookie:admin.cookie,origin:admin.origin})).status,403);assert.equal((await call('admin/applications',{appId:'uai-sentinela',name:'Uai Sentinela'},admin)).status,201);const issued=await call('admin/devices',{appId:'uai-sentinela',label:'Meu celular',confirm:'VINCULAR'},admin);assert.equal(issued.status,201);const bearer={authorization:'Bearer '+issued.body.token};const alertPrefs={deviceId:issued.body.deviceId,lowBattery:true,lateReport:true,syncError:true,batteryThreshold:20,lateMinutes:30};assert.equal((await call('admin/alert-preferences',alertPrefs,{...bearer,origin:admin.origin})).status,401);assert.equal((await call('admin/alert-preferences',alertPrefs,{cookie:admin.cookie,origin:admin.origin})).status,403);assert.equal((await call('admin/alert-preferences',alertPrefs,admin)).status,200);const invitation=await call('admin/invites',{appId:'uai-sentinela',label:'Pareado',confirm:'VINCULAR'},admin);assert.equal(invitation.status,201);const pairing={appId:'uai-sentinela',code:invitation.body.code,consent:true};assert.equal((await call('v1/pair',pairing,{origin:admin.origin})).status,403);assert.equal((await call('v1/pair',pairing)).status,200);assert.equal((await call('v1/pair',pairing)).status,401);assert.equal((await call('admin/history?deviceId='+issued.body.deviceId,undefined,bearer)).status,401);assert.equal((await call('v1/report',report)).status,401);assert.equal((await call('v1/report',report,{...bearer,origin:admin.origin})).status,403);assert.equal((await call('v1/report',report,{...bearer,cookie:admin.cookie})).status,403);assert.equal((await call('v1/report',report,bearer)).status,200);const push={consent:true,operationId:'a'.repeat(32),baseRevision:0,patch:{theme:'dark'}};assert.equal((await call('v1/preferences/push',push)).status,401);assert.equal((await call('v1/preferences/push',push,{...bearer,origin:admin.origin})).status,403);assert.equal((await call('v1/preferences/push',push,bearer)).status,200);assert.equal((await call('v1/preferences/pull',{consent:true},bearer)).body.values.theme,'dark');assert.equal((await call('v1/capabilities',{consent:true},bearer)).body.appId,'uai-sentinela');assert.equal((await call('v1/preferences/push',{...push,operationId:'b'.repeat(32)},bearer)).status,409);assert.equal((await call('v1/preferences/pull',{consent:false},bearer)).status,400);assert.equal((await call('admin/overview',undefined,bearer)).status,401);const diagnosisRoute='admin/diagnosis?deviceId='+issued.body.deviceId;assert.equal((await call(diagnosisRoute)).status,401);assert.equal((await call(diagnosisRoute,undefined,bearer)).status,401);assert.equal((await call(diagnosisRoute,undefined,{cookie:admin.cookie})).body.sequence,1);const sampleRoute='admin/device-sample?deviceId='+issued.body.deviceId+'&category=location';assert.equal((await call(sampleRoute,undefined,bearer)).status,401);assert.equal((await call(sampleRoute,undefined,{cookie:admin.cookie})).body.sample,null);const overview=await call('admin/overview',undefined,{cookie:admin.cookie});assert.equal(overview.body.devices.find(d=>d._id===issued.body.deviceId).report.sent,3);const history=await call('admin/history?deviceId='+issued.body.deviceId,undefined,{cookie:admin.cookie});assert.equal(history.status,200);assert.equal(history.body.items.length,1);const telemetry={consent:true,batteryPercent:78,charging:true,batteryTemperatureC:32,network:'mobile'};assert.equal((await call('v1/report',{...report,sequence:2,telemetry},bearer)).status,200);assert.equal((await call('admin/overview',undefined,{cookie:admin.cookie})).body.devices.find(d=>d._id===issued.body.deviceId).telemetry.batteryPercent,78);assert.equal((await call('v1/report',{...report,sequence:3,telemetry:{...telemetry,consent:false}},bearer)).status,400);assert.ok(!JSON.stringify(overview).includes('tokenHash'));const inventory={consent:true,truncated:false,items:Array.from({length:30},(_,i)=>({packageName:'org.example.app'+i,label:'Aplicativo exemplo '+i,versionName:'1.0',versionCode:i}))};const extended={...report,sequence:3,applications:inventory};assert.ok(Buffer.byteLength(JSON.stringify(extended))>2048);assert.equal((await call('v1/report',extended,bearer)).status,200);const appSample='admin/device-sample?deviceId='+issued.body.deviceId+'&category=applications';assert.equal((await call(appSample,undefined,bearer)).status,401);assert.equal((await call(appSample,undefined,{cookie:admin.cookie})).body.sample.items.length,30);assert.equal((await call('admin/revoke',{deviceId:issued.body.deviceId,confirm:'REVOGAR'},admin)).status,200);assert.equal((await call('v1/report',{...report,sequence:2},bearer)).status,401);assert.equal((await call('v1/preferences/pull',{consent:true},bearer)).status,401);const caps=await call('v1/capabilities',{consent:true},{authorization:'Bearer '+invitation.body.code});assert.equal(caps.status,401);assert.equal((await call('admin/backups?appId=uai-sentinela',undefined,bearer)).status,401);const backupReq={appId:'uai-sentinela',baseRevision:1,confirm:'BACKUP'};assert.equal((await call('admin/backups/create',backupReq,{cookie:admin.cookie,origin:admin.origin})).status,403);const backup=await call('admin/backups/create',backupReq,admin);assert.equal(backup.status,201);assert.equal((await call('admin/backups?appId=uai-sentinela',undefined,{cookie:admin.cookie})).body.items.length,1);assert.equal((await call('admin/backups/restore',{appId:'uai-sentinela',backupId:backup.body.id,baseRevision:1,confirm:'RESTAURAR'},admin)).status,200);assert.equal((await call('admin/backups/delete',{appId:'uai-sentinela',backupId:backup.body.id,backupRevision:1,confirm:'EXCLUIR'},admin)).status,200);const asset=await fetch(url+'/personal-vault/preferences.js');assert.equal(asset.status,200)}finally{await new Promise(r=>server.close(r));fs.rmSync(temp,{recursive:true,force:true})}})

test('convite temporário: consentimento, aplicativo correto, uso único, expiração e revogação',async()=>{
 const f=fixture(),a=f.api;await a.register({appId:'uai-sentinela',name:'Uai Sentinela'});
 const invite=()=>a.invite({appId:'uai-sentinela',label:'Meu aparelho',confirm:'VINCULAR'});
 const one=await invite(), payload={appId:'uai-sentinela',code:one.code,consent:true};
 assert.equal((await a.list()).devices[0].status,'pareamento pendente');
 assert.ok(!JSON.stringify(f.data).includes(one.code.split('.')[1]));
 assert.ok(!JSON.stringify(await a.list()).includes('pairingHash'));
 await assert.rejects(a.pair({...payload,consent:false}),e=>e.status===400);
 await assert.rejects(a.pair({...payload,appId:'outro-app'}),e=>e.status===401);
 await assert.rejects(a.report('Bearer '+one.code,report),e=>e.status===401);
 const results=await Promise.allSettled([a.pair(payload),a.pair(payload)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 const paired=results.find(r=>r.status==='fulfilled').value;assert.equal(paired.deviceId,one.deviceId);assert.notEqual(paired.token,one.code);
 assert.equal((await a.report('Bearer '+paired.token,report)).accepted,true);
 const two=await invite();f.advance(600001);await assert.rejects(a.pair({...payload,code:two.code}),e=>e.status===401);
 const three=await invite();await a.revoke({deviceId:three.deviceId,confirm:'REVOGAR'});await assert.rejects(a.pair({...payload,code:three.code}),e=>e.status===401);
});
test('histórico limitado a 50 relatórios, isolado e sem duplicatas',async()=>{
 const f=fixture(),a=f.api;await a.register({appId:'uai-sentinela',name:'Uai Sentinela'});const one=await enroll(a),two=await enroll(a);
 for(let sequence=1;sequence<=52;sequence++){f.advance(1000);await a.report('Bearer '+one.token,{...report,sequence})}
 await a.report('Bearer '+one.token,{...report,sequence:52});const h=await a.history(one.deviceId);
 assert.equal(h.items.length,50);assert.equal(h.items[0].sequence,52);assert.equal(h.items[49].sequence,3);assert.equal((await a.history(two.deviceId)).items.length,0);
 assert.ok(!JSON.stringify(await a.list()).includes('history'));assert.ok(!JSON.stringify(h).includes('tokenHash'));
 await assert.rejects(a.history('invalid'),e=>e.status===400);
});

test('telemetria opcional: autorização, validação, idempotência, isolamento e limpeza',async()=>{
 const f=fixture(),a=f.api;await a.register({appId:'uai-sentinela',name:'Uai Sentinela'});const one=await enroll(a),two=await enroll(a),bearer='Bearer '+one.token;
 const telemetry={consent:true,batteryPercent:15,charging:false,batteryTemperatureC:39.5,network:'wifi'};
 for(const bad of [{...telemetry,consent:false},{...telemetry,batteryPercent:101},{...telemetry,charging:'false'},{...telemetry,batteryTemperatureC:101},{...telemetry,network:'SSID particular'},{...telemetry,latitude:1},null])await assert.rejects(a.report(bearer,{...report,telemetry:bad}),e=>e.status===400);
 await assert.rejects(a.report('Bearer '+one.deviceId+'.'+two.token.split('.')[1],{...report,telemetry}),e=>e.status===401);
 assert.equal((await a.report(bearer,{...report,telemetry})).duplicate,false);
 const snapshot=(await a.list()).devices.find(d=>d._id===one.deviceId).telemetry;
 assert.equal(snapshot.batteryPercent,15);assert.equal(snapshot.charging,false);assert.equal(snapshot.batteryTemperatureC,39.5);assert.equal(snapshot.network,'wifi');assert.ok(snapshot.serverTime);assert.equal(snapshot.consent,undefined);
 assert.equal((await a.list()).devices.find(d=>d._id===two.deviceId).telemetry,undefined);
 f.advance(1000);assert.equal((await a.report(bearer,{...report,telemetry})).duplicate,true);assert.deepEqual((await a.list()).devices.find(d=>d._id===one.deviceId).telemetry,snapshot);
 await assert.rejects(a.report(bearer,{...report,telemetry:{...telemetry,batteryPercent:16}}),e=>e.status===409);await assert.rejects(a.report(bearer,report),e=>e.status===409);
 assert.equal((await a.history(one.deviceId)).items[0].telemetry,undefined);
 await a.report(bearer,{...report,sequence:2});assert.equal((await a.list()).devices.find(d=>d._id===one.deviceId).telemetry,undefined);
 await a.report(bearer,{...report,sequence:3,telemetry:{consent:true,batteryPercent:null,charging:null,batteryTemperatureC:null,network:'unknown'}});
 assert.equal((await a.list()).devices.find(d=>d._id===one.deviceId).telemetry.batteryPercent,null);
 await a.revoke({deviceId:one.deviceId,confirm:'REVOGAR'});assert.equal((await a.list()).devices.find(d=>d._id===one.deviceId).telemetry,undefined);
 await assert.rejects(a.report(bearer,{...report,sequence:4,telemetry}),e=>e.status===401);
});


test('preferências bidirecionais, escopo de aplicativo, consentimento, concorrência e reenvio',async()=>{
 const f=fixture(),a=f.api;await a.register({appId:'uai-sentinela',name:'Uai Sentinela'});await a.register({appId:'outro-app',name:'Outro'});
 const one=await enroll(a),two=await enroll(a,'Segundo');const other=await a.enroll({appId:'outro-app',label:'Outro',confirm:'VINCULAR'});
 const b='Bearer '+one.token,b2='Bearer '+two.token,bo='Bearer '+other.token;
 const pull=(token=b)=>a.pullPreferences(token,{consent:true});const push={consent:true,operationId:'1'.repeat(32),baseRevision:0,patch:{theme:'dark',animations:false}};
 assert.deepEqual(await pull(),{revision:0,values:{},updatedAt:null});
 for(const bad of [{...push,consent:false},{...push,patch:{}},{...push,patch:{location:'x'}},{...push,patch:{theme:{x:1}}},{...push,patch:{textScale:9}},{...push,patch:JSON.parse('{"__proto__":true}')},{...push,appId:'outro-app'}])await assert.rejects(a.pushPreferences(b,bad),e=>e.status===400);
 const concurrent=await Promise.allSettled([a.pushPreferences(b,push),a.pushPreferences(b2,{...push,operationId:'2'.repeat(32),patch:{language:'pt-BR'}})]);
 assert.equal(concurrent.filter(r=>r.status==='fulfilled').length,1);assert.equal(concurrent.find(r=>r.status==='rejected').reason.status,409);
 const first=concurrent[0].status==='fulfilled';const winner=first?push:{...push,operationId:'2'.repeat(32),patch:{language:'pt-BR'}};const token=first?b:b2;
 assert.equal((await a.pushPreferences(token,winner)).duplicate,true);await assert.rejects(a.pushPreferences(token,{...winner,patch:{theme:'light'}}),e=>e.status===409);
 assert.deepEqual((await pull(b2)).values,(await pull()).values);assert.equal((await pull(bo)).revision,0);
 const r=await a.pushPreferences(b,{...push,operationId:'3'.repeat(32),baseRevision:1,patch:{theme:null,language:'en',textScale:1.15}});assert.equal(r.revision,2);assert.equal(r.values.theme,undefined);assert.equal(r.values.language,'en');
 const overview=await a.list();assert.equal(overview.applications[0].settingsRevision,2);assert.ok(!JSON.stringify(overview).includes('receipts'));assert.ok(!JSON.stringify(overview).includes('settingsSync'));assert.ok(!JSON.stringify(overview).includes('textScale'));
 await a.revoke({deviceId:one.deviceId,confirm:'REVOGAR'});await assert.rejects(pull(),e=>e.status===401);await assert.rejects(a.pushPreferences(b,{...push,baseRevision:2}),e=>e.status===401);f.advance(91*86400000);await assert.rejects(pull(b2),e=>e.status===401);
});
test('recibos limitados e reenvio antigo não sobrescreve revisão atual',async()=>{
 const f=fixture(),a=f.api;await a.register({appId:'uai-sentinela',name:'Uai Sentinela'});const one=await enroll(a),b='Bearer '+one.token;
 const op=i=>({consent:true,operationId:i.toString(16).padStart(32,'0'),baseRevision:i,patch:{animations:i%2===0}});
 for(let i=0;i<52;i++)await a.pushPreferences(b,op(i));
 assert.equal(f.data.applications[0].settingsSync.receipts.length,50);assert.equal((await a.pushPreferences(b,op(2))).appliedRevision,3);await assert.rejects(a.pushPreferences(b,op(0)),e=>e.status===409);assert.equal((await a.pullPreferences(b,{consent:true})).revision,52);
});

test('backup administrativo: escopo, limite, revisões, restauração e exclusão',async()=>{
 const f=fixture(),a=f.api;await a.register({appId:'uai-sentinela',name:'Uai Sentinela'});await a.register({appId:'outro-app',name:'Outro'});const one=await enroll(a),token='Bearer '+one.token,appId='uai-sentinela';
 const push={consent:true,operationId:'1'.repeat(32),baseRevision:0,patch:{theme:'dark'}};await a.pushPreferences(token,push);
 const req={appId,baseRevision:1,confirm:'BACKUP'};await assert.rejects(a.createBackup({...req,confirm:'x'}),e=>e.status===400);await assert.rejects(a.createBackup({...req,baseRevision:0}),e=>e.status===409);
 const b=await a.createBackup(req);assert.equal(b.sourceRevision,1);assert.equal(b.bytes,16);assert.equal(b.values,undefined);
 assert.equal((await a.backups('outro-app')).items.length,0);assert.ok(!JSON.stringify(await a.list()).includes('settingsBackups'));
 await a.pushPreferences(token,{...push,operationId:'2'.repeat(32),baseRevision:1,patch:{theme:'light',language:'en'}});
 const restore={appId,backupId:b.id,baseRevision:2,confirm:'RESTAURAR'};
 await assert.rejects(a.restoreBackup({...restore,appId:'outro-app'}),e=>e.status===404);await assert.rejects(a.restoreBackup({...restore,baseRevision:1}),e=>e.status===409);
 const concurrent=await Promise.allSettled([a.restoreBackup(restore),a.restoreBackup(restore)]);assert.equal(concurrent.filter(x=>x.status==='fulfilled').length,1);
 assert.deepEqual((await a.pullPreferences(token,{consent:true})).values,{theme:'dark'});assert.equal((await a.pushPreferences(token,push)).duplicate,true);
 for(let i=0;i<9;i++)await a.createBackup({...req,baseRevision:3});await assert.rejects(a.createBackup({...req,baseRevision:3}),e=>e.status===409);
 const list=await a.backups(appId);assert.equal(list.items.length,10);assert.equal(list.bytes,160);assert.ok(!JSON.stringify(list).includes('theme'));
 const del={appId,backupId:b.id,backupRevision:list.revision,confirm:'EXCLUIR'};await assert.rejects(a.deleteBackup({...del,backupRevision:0}),e=>e.status===409);await a.deleteBackup(del);assert.equal((await a.backups(appId)).items.length,9);await assert.rejects(a.restoreBackup({...restore,baseRevision:3}),e=>e.status===404);
});
test('alertas atuais e descoberta autenticada sem provedores externos',async()=>{
 const f=fixture(),a=f.api;await a.register({appId:'uai-sentinela',name:'Uai Sentinela'});const one=await enroll(a),token='Bearer '+one.token;
 assert.deepEqual((await a.list()).devices[0].alerts,[]);await assert.rejects(a.capabilities(token,{consent:false}),e=>e.status===400);await assert.rejects(a.capabilities(token,{consent:true,url:'https://example.org'}),e=>e.status===400);
 const caps=await a.capabilities(token,{consent:true});assert.equal(caps.appId,'uai-sentinela');assert.deepEqual(caps.externalProviders,[]);
 await a.report(token,{...report,state:'error',telemetry:{consent:true,batteryPercent:15,charging:false,batteryTemperatureC:30,network:'wifi'}});
 assert.deepEqual((await a.list()).devices[0].alerts,['low_battery','sync_error']);f.advance(600001);assert.deepEqual((await a.list()).devices[0].alerts,['no_recent_report','sync_error']);await a.revoke({deviceId:one.deviceId,confirm:'REVOGAR'});assert.deepEqual((await a.list()).devices[0].alerts,[]);await assert.rejects(a.capabilities(token,{consent:true}),e=>e.status===401);
});

test('extensões de relatório: autorização, limites, isolamento, reenvio e remoção',async()=>{
 const f=fixture(),a=f.api;await a.register({appId:'uai-sentinela',name:'Uai Sentinela'});const one=await enroll(a),two=await enroll(a),bearer='Bearer '+one.token;
 const resources={consent:true,ramTotalBytes:6442450944,ramAvailableBytes:0,storageTotalBytes:128000000000,storageAvailableBytes:1000000000,cpuCores:8,cpuModel:'CPU exemplo'};
 const location={consent:true,latitude:0,longitude:0,accuracyM:0,measuredAt:'2026-12-03T00:00:00.000Z'};
 const payload={...report,resources,location};
 for(const bad of [{...payload,resources:{...resources,consent:false}},{...payload,resources:{...resources,ramAvailableBytes:resources.ramTotalBytes+1}},{...payload,resources:{...resources,cpuCores:0}},{...payload,location:{...location,consent:false}},{...payload,location:{...location,latitude:91}},{...payload,location:{...location,measuredAt:'2025-01-01T00:00:00.000Z'}},{...payload,location:{...location,extra:'x'}}])await assert.rejects(a.report(bearer,bad),e=>e.status===400);
 await assert.rejects(a.report('Bearer '+one.deviceId+'.'+two.token.split('.')[1],payload),e=>e.status===401);
 assert.equal((await a.report(bearer,payload)).duplicate,false);assert.equal((await a.report(bearer,payload)).duplicate,true);
 const sample=async (category,id=one.deviceId)=>(await a.deviceSample(id,category)).sample;
 assert.equal((await sample('resources')).ramAvailableBytes,0);assert.equal((await sample('location')).latitude,0);assert.equal((await sample('location')).consent,undefined);assert.equal(await sample('location',two.deviceId),null);
 for(const data of [await a.list(),await a.history(one.deviceId)]){assert.ok(!JSON.stringify(data).includes('latitude'));assert.ok(!JSON.stringify(data).includes('cpuModel'))}
 await assert.rejects(a.deviceSample(one.deviceId,'tokenHash'),e=>e.status===400);await assert.rejects(a.report(bearer,{...payload,location:{...location,longitude:1}}),e=>e.status===409);
 assert.deepEqual((await a.capabilities(bearer,{consent:true})).reportExtensions,['resources','location','applications','batteryDetails','networkDetails','healthHistory','syncPolicy']);
 f.advance(86400001);assert.equal(await sample('location'),null);assert.equal((await sample('resources')).cpuCores,8);
 await a.report(bearer,{...report,sequence:2,resources});assert.equal(f.data.devices[0].location,undefined);
 await a.report(bearer,{...report,sequence:3});assert.equal(await sample('resources'),null);
 await a.report(bearer,{...report,sequence:4,resources});await a.revoke({deviceId:one.deviceId,confirm:'REVOGAR'});assert.equal(await sample('resources'),null);assert.equal(f.data.devices[0].resources,undefined);
});

test('inventário selecionado e bateria avançada: validação, reenvio, isolamento e revogação',async()=>{
 const f=fixture(),a=f.api;await a.register({appId:'uai-sentinela',name:'Uai Sentinela'});const one=await enroll(a),two=await enroll(a),b='Bearer '+one.token;
 const entry={packageName:'org.example.alpha',label:'Exemplo',versionName:'1.2',versionCode:12};const other={...entry,packageName:'org.example.beta'};
 const applications={consent:true,items:[other,entry],truncated:false};const batteryDetails={consent:true,voltageMv:4000,currentUa:-250000,chargeCounterUah:0,health:'good',source:'none',status:'discharging',technology:'Li-ion'};
 const payload={...report,applications,batteryDetails};
 for(const invalid of [{...payload,applications:{...applications,consent:false}},{...payload,applications:{...applications,items:[entry,entry]}},{...payload,applications:{...applications,items:[{...entry,usage:12}]}},{...payload,applications:{...applications,items:Array(101).fill(entry)}},{...payload,applications:{...applications,items:[{...entry,packageName:'bad / id'}]}},{...payload,batteryDetails:{...batteryDetails,consent:false}},{...payload,batteryDetails:{...batteryDetails,voltageMv:0}},{...payload,batteryDetails:{...batteryDetails,health:'90%'}},{...payload,batteryDetails:{...batteryDetails,currentUa:20000001}}])await assert.rejects(a.report(b,invalid),e=>e.status===400);
 await a.report(b,payload);assert.equal((await a.deviceSample(one.deviceId,'applications')).sample.items[0].packageName,entry.packageName);assert.equal((await a.deviceSample(one.deviceId,'batteryDetails')).sample.chargeCounterUah,0);
 assert.equal((await a.deviceSample(two.deviceId,'applications')).sample,null);assert.equal((await a.deviceSample(two.deviceId,'batteryDetails')).sample,null);assert.ok(!(await a.list()).devices[0].applications);assert.ok(!(await a.list()).devices[0].batteryDetails);assert.ok(!JSON.stringify(await a.history(one.deviceId)).includes(entry.packageName));
 f.advance(1000);assert.equal((await a.report(b,{...payload,applications:{...applications,items:[entry,other]}})).duplicate,true);await assert.rejects(a.report(b,{...payload,batteryDetails:{...batteryDetails,currentUa:0}}),e=>e.status===409);
 await a.report(b,{...report,sequence:2,batteryDetails});assert.equal((await a.deviceSample(one.deviceId,'applications')).sample,null);assert.equal(f.data.devices[0].applications,undefined);
 await a.report(b,{...payload,sequence:3});await a.revoke({deviceId:one.deviceId,confirm:'REVOGAR'});assert.equal(f.data.devices[0].applications,undefined);assert.equal(f.data.devices[0].batteryDetails,undefined);assert.equal((await a.deviceSample(one.deviceId,'batteryDetails')).sample,null);
});

test('rede avançada: campos limitados, consentimento, isolamento e limpeza',async()=>{
 const f=fixture(),a=f.api;await a.register({appId:'uai-sentinela',name:'Uai Sentinela'});const one=await enroll(a),two=await enroll(a),b='Bearer '+one.token;
 const networkDetails={consent:true,transport:'wifi',validated:false,metered:null,signalLevel:0,downstreamKbps:0,upstreamKbps:1200};
 for(const bad of [{...networkDetails,consent:false},{...networkDetails,ssid:'rede'},{...networkDetails,transport:'5G'},{...networkDetails,signalLevel:5},{...networkDetails,validated:0},{...networkDetails,upstreamKbps:-1}])await assert.rejects(a.report(b,{...report,networkDetails:bad}),e=>e.status===400);
 const payload={...report,networkDetails};await a.report(b,payload);assert.equal((await a.report(b,payload)).duplicate,true);await assert.rejects(a.report(b,{...payload,networkDetails:{...networkDetails,signalLevel:1}}),e=>e.status===409);
 assert.equal((await a.deviceSample(one.deviceId,'networkDetails')).sample.signalLevel,0);assert.equal((await a.deviceSample(two.deviceId,'networkDetails')).sample,null);assert.ok(!JSON.stringify(await a.list()).includes('networkDetails'));assert.ok(!JSON.stringify(await a.history(one.deviceId)).includes('networkDetails'));
 await a.report(b,{...report,sequence:2});assert.equal((await a.deviceSample(one.deviceId,'networkDetails')).sample,null);await a.report(b,{...payload,sequence:3});await a.revoke({deviceId:one.deviceId,confirm:'REVOGAR'});assert.equal(f.data.devices[0].networkDetails,undefined);
});
test('histórico de recursos: opt-in, 50 amostras, janela de 7 dias, remoção e idempotência',async()=>{
 const f=fixture(),a=f.api;await a.register({appId:'uai-sentinela',name:'Uai Sentinela'});const one=await enroll(a),two=await enroll(a),b='Bearer '+one.token;
 const telemetry={consent:true,batteryPercent:0,charging:false,batteryTemperatureC:-1,network:'wifi'},resources={consent:true,ramTotalBytes:100,ramAvailableBytes:50,storageTotalBytes:100,storageAvailableBytes:0,cpuCores:8,cpuModel:'Teste'},healthHistory={consent:true};
 const payload={...report,telemetry,resources,healthHistory};for(const bad of [{...payload,healthHistory:{consent:false}},{...payload,healthHistory:{consent:true,items:[]}},{...report,healthHistory}])await assert.rejects(a.report(b,bad),e=>e.status===400);
 for(let sequence=1;sequence<=52;sequence++){f.advance(1000);await a.report(b,{...payload,sequence})}
 assert.equal((await a.report(b,{...payload,sequence:52})).duplicate,true);await assert.rejects(a.report(b,{...payload,sequence:52,healthHistory:{consent:false}}),e=>e.status===400);
 let items=(await a.deviceSample(one.deviceId,'healthHistory')).sample.items;assert.equal(items.length,50);assert.deepEqual(Object.keys(items[0]).sort(),['batteryPercent','batteryTemperatureC','ramUsedPercent','serverTime','storageUsedPercent']);assert.equal(items[0].batteryPercent,0);assert.equal(items[0].batteryTemperatureC,-1);assert.equal(items[0].ramUsedPercent,50);assert.equal(items[0].storageUsedPercent,100);
 assert.equal((await a.deviceSample(two.deviceId,'healthHistory')).sample,null);assert.ok(!JSON.stringify(await a.list()).includes('healthHistory'));assert.ok(!JSON.stringify(await a.history(one.deviceId)).includes('healthHistory'));
 await a.report(b,{...report,sequence:53,telemetry,healthHistory});items=(await a.deviceSample(one.deviceId,'healthHistory')).sample.items;assert.ok(items.every(e=>e.ramUsedPercent===null&&e.storageUsedPercent===null));
 f.advance(7*86400000+1);assert.equal((await a.deviceSample(one.deviceId,'healthHistory')).sample.items.length,0);await a.report(b,{...payload,sequence:54});assert.equal(f.data.devices[0].healthHistory.items.length,1);
 await a.report(b,{...report,sequence:55,telemetry,resources});assert.equal(f.data.devices[0].healthHistory,undefined);await a.report(b,{...payload,sequence:56});await a.revoke({deviceId:one.deviceId,confirm:'REVOGAR'});assert.equal(f.data.devices[0].healthHistory,undefined);assert.equal((await a.deviceSample(one.deviceId,'healthHistory')).sample,null);
});

test('preferências administrativas de alertas por vínculo, limites, compatibilidade e revogação',async()=>{
 const f=fixture(),a=f.api;await a.register({appId:'uai-sentinela',name:'Uai Sentinela'});const one=await enroll(a),two=await enroll(a);const bearer='Bearer '+one.token;
 const prefs={deviceId:one.deviceId,lowBattery:true,lateReport:true,syncError:false,batteryThreshold:30,lateMinutes:60};
 for(const bad of [{...prefs,batteryThreshold:51},{...prefs,lateMinutes:1},{...prefs,lowBattery:'true'},{...prefs,location:true}])await assert.rejects(a.saveAlertPreferences(bad),e=>e.status===400);
 await a.report(bearer,{...report,state:'error',telemetry:{consent:true,batteryPercent:25,charging:false,batteryTemperatureC:30,network:'wifi'}});
 assert.deepEqual((await a.list()).devices[0].alerts,['sync_error']);await a.saveAlertPreferences(prefs);
 assert.deepEqual((await a.list()).devices[0].alerts,['low_battery']);assert.equal((await a.list()).devices[1].alertPreferences,undefined);f.advance(11*60000);assert.deepEqual((await a.list()).devices[0].alerts,[]);f.advance(50*60000);assert.deepEqual((await a.list()).devices[0].alerts,['no_recent_report']);
 await a.revoke({deviceId:one.deviceId,confirm:'REVOGAR'});assert.equal((await a.list()).devices[0].alertPreferences,undefined);await assert.rejects(a.saveAlertPreferences(prefs),e=>e.status===404);
});
test('intervalo informado e resumo derivado de extensões, consentimento, idempotência e retirada',async()=>{
 const f=fixture(),a=f.api;await a.register({appId:'uai-sentinela',name:'Uai Sentinela'});const one=await enroll(a),b='Bearer '+one.token;const syncPolicy={consent:true,intervalMinutes:30};
 for(const bad of [{...syncPolicy,consent:false},{...syncPolicy,intervalMinutes:1},{...syncPolicy,shared:{location:true}}])await assert.rejects(a.report(b,{...report,syncPolicy:bad}),e=>e.status===400);
 const payload={...report,syncPolicy,telemetry:{consent:true,batteryPercent:50,charging:false,batteryTemperatureC:30,network:'wifi'}};await a.report(b,payload);assert.equal((await a.report(b,payload)).duplicate,true);
 const get=()=>a.deviceSample(one.deviceId,'syncPolicy');const s=(await get()).sample;assert.equal(s.intervalMinutes,30);assert.equal(s.shared.telemetry,true);assert.equal(s.shared.location,false);assert.ok(!JSON.stringify(await a.list()).includes('syncPolicy'));assert.ok(!JSON.stringify(await a.history(one.deviceId)).includes('syncPolicy'));
 await a.report(b,{...report,sequence:2,syncPolicy});assert.equal((await get()).sample.shared.telemetry,false);await a.report(b,{...report,sequence:3});assert.equal((await get()).sample,null);await a.report(b,{...report,sequence:4,syncPolicy});await a.revoke({deviceId:one.deviceId,confirm:'REVOGAR'});assert.equal((await get()).sample,null);
});

test('diagnóstico atualizado, intervalo distinto da janela de comunicação, vínculo inativo sem relatório',async()=>{
 const f=fixture(),a=f.api;await a.register({appId:'uai-sentinela',name:'Uai Sentinela'});const one=await enroll(a),b='Bearer '+one.token;
 await assert.rejects(a.diagnosis('x'),e=>e.status===400);await assert.rejects(a.diagnosis('0'.repeat(32)),e=>e.status===404);
 assert.equal((await a.diagnosis(one.deviceId)).communication,'waiting');
 await a.report(b,{...report,syncPolicy:{consent:true,intervalMinutes:30}});
 let d=await a.diagnosis(one.deviceId);assert.equal(d.protocol,1);assert.equal(d.communication,'recent');assert.equal(d.ageSeconds,0);assert.equal(d.pending,1);assert.equal(d.sequence,1);assert.equal(d.intervalMinutes,30);assert.equal(d.checks.find(c=>c.code==='pending').status,'warning');
 f.advance(11*60000);d=await a.diagnosis(one.deviceId);assert.equal(d.communication,'late');assert.equal(d.checks.find(c=>c.code==='interval').status,'ok');assert.equal(d.ageSeconds,660);
 f.advance(20*60000);d=await a.diagnosis(one.deviceId);assert.equal(d.checks.find(c=>c.code==='interval').status,'warning');assert.equal(d.checkedAt,'2026-12-03T00:31:00.000Z');assert.ok(!JSON.stringify(d).includes('tokenHash'));assert.ok(!JSON.stringify(d).includes('shared'));
 const invite=await a.invite({appId:'uai-sentinela',label:'Convite',confirm:'VINCULAR'});assert.equal((await a.diagnosis(invite.deviceId)).link,'pairing_pending');f.advance(600001);assert.equal((await a.diagnosis(invite.deviceId)).link,'expired');
 await a.revoke({deviceId:one.deviceId,confirm:'REVOGAR'});d=await a.diagnosis(one.deviceId);assert.equal(d.link,'revoked');assert.equal(d.lastSeen,null);assert.equal(d.appVersion,null);assert.equal(d.sequence,null);assert.equal(d.intervalMinutes,null);
});


test('intervalos curtos são anunciados e validados sem alterar protocolo',async()=>{
 const f=fixture(),a=f.api;await a.register({appId:'uai-sentinela',name:'Uai Sentinela'});const one=await enroll(a),b='Bearer '+one.token;
 assert.deepEqual((await a.capabilities(b,{consent:true})).reportIntervals,[5,10,15,30,60,120,240,480,1440]);
 for(const [i,minutes] of [5,10,15].entries()){await a.report(b,{...report,sequence:i+1,syncPolicy:{consent:true,intervalMinutes:minutes}});assert.equal((await a.diagnosis(one.deviceId)).intervalMinutes,minutes);}
 for(const minutes of [0,1,4,6,9,11,14,5.5,'5'])await assert.rejects(a.report(b,{...report,sequence:4,syncPolicy:{consent:true,intervalMinutes:minutes}}),e=>e.status===400);
});
