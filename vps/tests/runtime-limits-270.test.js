import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import http from 'node:http'
import {createRateLimiter,createReadCache} from '../src/runtime_limits.js'
import {monitorServiceStates} from '../src/monitor.js'
import {verifyPassword,hashPassword} from '../src/security.js'
const root=fs.mkdtempSync(path.join(os.tmpdir(),'als-270-'))
process.env.ALS_DATA_DIR=root
const {createServer}=await import('../src/server.js')
const token='a'.repeat(64), csrf='b'.repeat(64)
const hash=crypto.createHash('sha256').update(token).digest('hex')
fs.writeFileSync(path.join(root,'sessions.json'),JSON.stringify({[hash]:{csrf,expires:Date.now()+600000}}))
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}}
const headers={Cookie:'als_session='+token,Origin:'http://localhost:8181','X-CSRF-Token':csrf}
async function withServer(options,fn){
  const server=createServer({hostStatus:()=>({state:'idle',canCheckBoot:true}),...options})
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const base='http://127.0.0.1:'+server.address().port
  const call=(url,data)=>fetch(base+url,{method:data?'POST':'GET',headers:{...headers,...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined})
  try{await fn(call,base)}finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
}
test('limite cheio não apaga bloqueios e expira entradas antigas',()=>{
  let time=0;const limiter=createRateLimiter({maxEntries:2,windowMs:10,now:()=>time})
  assert.equal(limiter.allow('login',1),true)
  assert.equal(limiter.allow('other',2),true)
  assert.equal(limiter.allow('new',2),false)
  assert.equal(limiter.allow('login',1),false)
  time=10;assert.equal(limiter.allow('new',2),true)
  assert.equal(limiter.allow('login',1),true)
  limiter.reset('login');assert.equal(limiter.allow('login',1),true)
})
test('cache coalescente, isolado por clone, expira e não guarda falhas',async()=>{
  let time=0,calls=0,failed=true
  const load=createReadCache(async()=>{calls++;if(failed)throw Error('indisponível');return {rows:[]}},10,()=>time)
  await assert.rejects(load(),/indisponível/);failed=false
  const [a,b]=await Promise.all([load(),load()]);a.rows.push('x');assert.deepEqual(b.rows,[])
  assert.deepEqual(await load(),{rows:[]});assert.equal(calls,2)
  time=10;await load();assert.equal(calls,3)
})
test('dashboard consulta unidades fixas em um processo e não infere estados ausentes',async()=>{
  let calls=0
  const result=await monitorServiceStates(async(bin,args)=>{
    calls++;assert.equal(bin,'/bin/systemctl');assert.deepEqual(args.slice(-4),['nginx.service','php8.3-fpm.service','mariadb.service','alsistemas-vps.service'])
    return {stdout:'Id=nginx.service\nActiveState=active\nLoadState=loaded\n\nId=mariadb.service\nActiveState=failed\nLoadState=loaded\n\nId=php8.3-fpm.service\nActiveState=inactive\nLoadState=not-found'}
  });assert.equal(calls,1);assert.deepEqual(result,{nginx:'active','php8.3-fpm':'inactive/unknown',mariadb:'failed','alsistemas-vps':'inactive/unknown'})
  assert.equal((await monitorServiceStates(async()=>{throw Error('timeout')})).nginx,'inactive/unknown')
})
test('senha fora do limite de cadastro não é aceita no login',()=>{
  const oversized='x'.repeat(257);assert.equal(verifyPassword(oversized,hashPassword(oversized)),false)
})
test('API compartilha amostra e consultas de sites, exige sessão e não mistura estados',async()=>{
  let metrics=0,sites=0;const gate=deferred()
  await withServer({hostMonitor:async()=>{metrics++;await gate.promise;return {maintenance:{busy:[]},reboot:{state:'old'}}},siteHealth:async()=>{sites++;return {sites:[]}}},async(call,base)=>{
    assert.equal((await fetch(base+'/api/monitor')).status,401)
    const a=call('/api/monitor'),b=call('/api/monitor');gate.resolve()
    const rows=await Promise.all([a,b].map(async p=>(await p).json()));assert.equal(metrics,1)
    assert.equal(rows[0].reboot.state,'idle');assert.deepEqual(rows[1].maintenance.busy,[])
    await Promise.all([call('/api/host/sites'),call('/api/host/sites')]);assert.equal(sites,1)
    assert.equal((await fetch(base+'/app.js',{method:'HEAD'})).status,200)
    assert.equal((await fetch(base+'/not-allowed')).status,404)
  })
})
test('API limita tarefas concorrentes e libera vagas ao concluir ou falhar',async()=>{
  const gate=deferred(),started=deferred();let calls=0
  await withServer({taskRunner:async()=>{const n=++calls;if(n===2)started.resolve();await gate.promise;if(n===1)throw Error('falha de teste');return {ok:true}}},async(call)=>{
    const task={action:'validate_nginx'};const a=call('/api/tasks',task),b=call('/api/tasks',task)
    try{await started.promise;assert.equal((await call('/api/tasks',task)).status,429);assert.equal(calls,2)}finally{gate.resolve()}
    assert.deepEqual((await Promise.all([a,b])).map(r=>r.status).sort(),[200,422])
    assert.equal((await call('/api/tasks',task)).status,200)
  })
})
test('upload abortado não deixa temporário; dois envios ocupam vagas até o handoff terminar',async()=>{
  const started=deferred(),gate=deferred();let calls=0
  await withServer({taskRunner:async task=>{calls++;assert.equal(fs.statSync(path.join(root,task.upload)).size,1024);if(calls===2)started.resolve();await gate.promise;return {ok:true}}},async(call,base)=>{
    const uploadHeaders={...headers,'Content-Type':'application/zip'}
    const partial=http.request(base+'/api/updates/upload',{method:'POST',headers:{...uploadHeaders,'Content-Length':1024}});partial.on('error',()=>{});partial.write(Buffer.alloc(600))
    // Espera a criação efetiva do temporário antes de abortar.
    for(let i=0;i<100&&!fs.readdirSync(root).some(n=>n.startsWith('upload-'));i++)await new Promise(r=>setTimeout(r,10))
    assert.ok(fs.readdirSync(root).some(n=>n.startsWith('upload-')));partial.destroy()
    for(let i=0;i<100&&fs.readdirSync(root).some(n=>n.startsWith('upload-'));i++)await new Promise(r=>setTimeout(r,10))
    assert.equal(fs.readdirSync(root).filter(n=>n.startsWith('upload-')).length,0)
    const ctrl=new AbortController()
    const send=signal=>fetch(base+'/api/updates/upload',{method:'POST',headers:uploadHeaders,body:Buffer.alloc(1024),signal})
    const a=send(ctrl.signal).catch(e=>e), b=send()
    try{await started.promise;ctrl.abort();await a
      assert.equal((await send()).status,429);assert.equal(calls,2)
      assert.equal((await call('/api/host/reboot',{confirm:'REINICIAR'})).status,409)
    }finally{gate.resolve()}
    assert.equal((await b).status,202)
    for(let i=0;i<100&&fs.readdirSync(root).some(n=>n.startsWith('upload-'));i++)await new Promise(r=>setTimeout(r,10))
    assert.equal(fs.readdirSync(root).filter(n=>n.startsWith('upload-')).length,0)
  })
})
test.after(()=>fs.rmSync(root,{recursive:true,force:true}))
