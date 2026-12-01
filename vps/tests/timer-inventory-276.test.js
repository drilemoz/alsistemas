import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'als-timers-'))
process.env.ALS_DATA_DIR=dir
const { timerInventory }=await import('../src/timer_inventory.js')
const { serviceInventory }=await import('../src/service_inventory.js')
const {createServer}=await import('../src/server.js')
const {writeJson,dataPath}=await import('../src/store.js')
test.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
const loaded='backup.timer loaded active waiting Backup\nfailed.timer loaded failed failed Error\nabsent.timer not-found inactive dead Missing\n--bad.timer loaded active waiting Bad\n'
const files='backup.timer enabled enabled\nfailed.timer disabled disabled\nold.timer static -\n'
test('combina inventário, estados e horários com apenas três consultas fixas',async()=>{
  const calls=[]
  const out=await timerInventory(async args=>{
    calls.push(args)
    if(args[0]==='list-units')return loaded
    if(args[0]==='list-unit-files')return files
    assert.deepEqual(args.slice(2),['--','failed.timer','backup.timer'])
    return 'Id=backup.timer\nActiveState=active\nUnitFileState=enabled\nNextElapseUSecRealtime=Tue 2026-12-01 08:00:00 UTC\nLastTriggerUSec=Mon 2026-11-30 08:00:00 UTC\nUnit=backup.service\nResult=success\n\nId=failed.timer\nActiveState=failed\nNextElapseUSecRealtime=n/a\nNextElapseUSecMonotonic=2h\nResult=resources\n\nId=foreign.timer\nResult=success\n'
  })
  assert.equal(calls.length,3);assert.equal(out.detailsAvailable,true)
  assert.deepEqual(out.timers.map(t=>t.name),['failed.timer','backup.timer','old.timer'])
  assert.equal(out.timers[0].monotonic,true);assert.equal(out.timers[0].next,null)
  assert.equal(out.timers[1].trigger,'backup.service');assert.match(out.timers[1].next,/UTC/);assert.match(out.timers[1].last,/2026-11-30/)
  assert.equal(out.timers[2].active,'not-loaded')
})
test('não confunde falha da consulta com timer ou serviço parado',async()=>{
  const out=await timerInventory(args=>{if(args[0]==='list-unit-files')return files;throw Error('unavailable')})
  assert.equal(out.unitsAvailable,false);assert.equal(out.filesAvailable,true);assert.equal(out.detailsAvailable,false)
  assert.ok(out.timers.every(t=>t.active==='unknown'))
  const svc=serviceInventory((p,args)=>{if(args[0]==='list-unit-files')return 'nginx.service enabled enabled';throw Error('unavailable')})
  assert.equal(svc.services[0].active,'unknown');assert.equal(svc.unitsAvailable,false)
})
test('mantém dados parciais quando show falha ou omite unidades',async()=>{
  for(const partial of [true,false]){
    const out=await timerInventory(args=>{if(args[0]==='list-unit-files')return files;if(args[0]==='list-units')return loaded;if(partial)return 'Id=backup.timer\nResult=success\n';throw Error('timeout')})
    assert.equal(out.detailsAvailable,false);assert.equal(out.timers.length,3);assert.equal(out.timers[0].active,'failed')
  }
})
test('limita quantidade de timers e consulta detalhes em lote priorizando falhas',async()=>{
  const names=Array.from({length:450},(_,i)=>`t${i}.timer loaded active waiting Test`).join('\n')+'\nz.timer loaded failed failed Error'
  const out=await timerInventory(args=>{if(args[0]==='list-units')return names;if(args[0]==='list-unit-files')return '';assert.equal(args.length,63);assert.equal(args[3],'z.timer');return ''})
  assert.equal(out.timers.length,400);assert.equal(out.truncated,true);assert.equal(out.detailsLimited,true)
})
test('API de timers exige autenticação, compartilha consultas e não aceita mutações',async()=>{
  const token='a'.repeat(64), csrf='b'.repeat(64)
  assert.equal(dataPath('sessions.json'),path.join(dir,'sessions.json'))
  writeJson('sessions.json',{[createHash('sha256').update(token).digest('hex')]:{csrf,expires:Date.now()+60000}})
  let calls=0
  const server=createServer({timersReader:async()=>{calls++;return {timers:[],filesAvailable:true,unitsAvailable:true}},taskRunner:async()=>{assert.fail('Não deve executar tarefa privilegiada')}})
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const url=`http://127.0.0.1:${server.address().port}/api/services/timers`, headers={Cookie:`als_session=${token}`,'X-CSRF-Token':csrf,Origin:'http://localhost:8181'}
  try{
    assert.equal((await fetch(url)).status,401)
    const results=await Promise.all([fetch(url,{headers}),fetch(url,{headers})]);assert.ok(results.every(r=>r.status===200));assert.equal(calls,1)
    assert.equal((await fetch(url,{method:'POST',headers})).status,405);assert.equal(calls,1)
  }finally{await new Promise(r=>server.close(r))}
})
test('interface contém filtro de falhas, consulta sob demanda e campos de agendamento',()=>{
  const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8'), js=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8')
  assert.match(html,/value="failed">Com falhas/);assert.match(html,/id="timers-panel"/);assert.match(js,/!\$\('timers-panel'\)\.open/);assert.match(js,/Último disparo \(UTC\)/);assert.match(js,/Próximo disparo \(UTC\)/)
})
