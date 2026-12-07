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
test('HTTP: sessão e CSRF administrativas, isolamento do bearer e relatório nativo',async()=>{const f=fixture(),server=createServer({vault:{sync:f.api}});const session='a'.repeat(64),csrf='b'.repeat(64);fs.writeFileSync(path.join(temp,'sessions.json'),JSON.stringify({[createHash('sha256').update(session).digest('hex')]:{csrf,expires:Date.now()+60000}}));await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port,admin={cookie:'als_session='+session,origin:'http://localhost:8181','x-csrf-token':csrf};async function call(route,payload,headers={}){const r=await fetch(url+'/api/sync/'+route,{method:payload?'POST':'GET',headers:{...(payload?{'content-type':'application/json'}:{}),...headers},body:payload?JSON.stringify(payload):undefined});return {status:r.status,body:await r.json()}}try{assert.equal((await call('admin/overview')).status,401);assert.equal((await call('admin/applications',{appId:'uai-sentinela',name:'Uai Sentinela'},{cookie:admin.cookie,origin:admin.origin})).status,403);assert.equal((await call('admin/applications',{appId:'uai-sentinela',name:'Uai Sentinela'},admin)).status,201);const issued=await call('admin/devices',{appId:'uai-sentinela',label:'Meu celular',confirm:'VINCULAR'},admin);assert.equal(issued.status,201);const bearer={authorization:'Bearer '+issued.body.token};const invitation=await call('admin/invites',{appId:'uai-sentinela',label:'Pareado',confirm:'VINCULAR'},admin);assert.equal(invitation.status,201);const pairing={appId:'uai-sentinela',code:invitation.body.code,consent:true};assert.equal((await call('v1/pair',pairing,{origin:admin.origin})).status,403);assert.equal((await call('v1/pair',pairing)).status,200);assert.equal((await call('v1/pair',pairing)).status,401);assert.equal((await call('admin/history?deviceId='+issued.body.deviceId,undefined,bearer)).status,401);assert.equal((await call('v1/report',report)).status,401);assert.equal((await call('v1/report',report,{...bearer,origin:admin.origin})).status,403);assert.equal((await call('v1/report',report,{...bearer,cookie:admin.cookie})).status,403);assert.equal((await call('v1/report',report,bearer)).status,200);const push={consent:true,operationId:'a'.repeat(32),baseRevision:0,patch:{theme:'dark'}};assert.equal((await call('v1/preferences/push',push)).status,401);assert.equal((await call('v1/preferences/push',push,{...bearer,origin:admin.origin})).status,403);assert.equal((await call('v1/preferences/push',push,bearer)).status,200);assert.equal((await call('v1/preferences/pull',{consent:true},bearer)).body.values.theme,'dark');assert.equal((await call('v1/capabilities',{consent:true},bearer)).body.appId,'uai-sentinela');assert.equal((await call('v1/preferences/push',{...push,operationId:'b'.repeat(32)},bearer)).status,409);assert.equal((await call('v1/preferences/pull',{consent:false},bearer)).status,400);assert.equal((await call('admin/overview',undefined,bearer)).status,401);const overview=await call('admin/overview',undefined,{cookie:admin.cookie});assert.equal(overview.body.devices.find(d=>d._id===issued.body.deviceId).report.sent,3);const history=await call('admin/history?deviceId='+issued.body.deviceId,undefined,{cookie:admin.cookie});assert.equal(history.status,200);assert.equal(history.body.items.length,1);const telemetry={consent:true,batteryPercent:78,charging:true,batteryTemperatureC:32,network:'mobile'};assert.equal((await call('v1/report',{...report,sequence:2,telemetry},bearer)).status,200);assert.equal((await call('admin/overview',undefined,{cookie:admin.cookie})).body.devices.find(d=>d._id===issued.body.deviceId).telemetry.batteryPercent,78);assert.equal((await call('v1/report',{...report,sequence:3,telemetry:{...telemetry,consent:false}},bearer)).status,400);assert.ok(!JSON.stringify(overview).includes('tokenHash'));assert.equal((await call('admin/revoke',{deviceId:issued.body.deviceId,confirm:'REVOGAR'},admin)).status,200);assert.equal((await call('v1/report',{...report,sequence:2},bearer)).status,401);assert.equal((await call('v1/preferences/pull',{consent:true},bearer)).status,401);const caps=await call('v1/capabilities',{consent:true},{authorization:'Bearer '+invitation.body.code});assert.equal(caps.status,401);assert.equal((await call('admin/backups?appId=uai-sentinela',undefined,bearer)).status,401);const backupReq={appId:'uai-sentinela',baseRevision:1,confirm:'BACKUP'};assert.equal((await call('admin/backups/create',backupReq,{cookie:admin.cookie,origin:admin.origin})).status,403);const backup=await call('admin/backups/create',backupReq,admin);assert.equal(backup.status,201);assert.equal((await call('admin/backups?appId=uai-sentinela',undefined,{cookie:admin.cookie})).body.items.length,1);assert.equal((await call('admin/backups/restore',{appId:'uai-sentinela',backupId:backup.body.id,baseRevision:1,confirm:'RESTAURAR'},admin)).status,200);assert.equal((await call('admin/backups/delete',{appId:'uai-sentinela',backupId:backup.body.id,backupRevision:1,confirm:'EXCLUIR'},admin)).status,200);const asset=await fetch(url+'/personal-vault/preferences.js');assert.equal(asset.status,200)}finally{await new Promise(r=>server.close(r));fs.rmSync(temp,{recursive:true,force:true})}})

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
