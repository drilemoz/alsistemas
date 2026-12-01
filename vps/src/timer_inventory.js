import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
const exec = promisify(execFile)
const validTimer = /^[A-Za-z0-9_:.@][A-Za-z0-9_:.@\\-]{0,159}\.timer$/
const flags = ['--no-pager','--plain','--no-legend','--type=timer']
const properties = ['Id','ActiveState','SubState','UnitFileState','NextElapseUSecRealtime','NextElapseUSecMonotonic','LastTriggerUSec','Unit','Result']
const detailLimit = 60, inventoryLimit = 400
const safeValue = value => value?.replace(/[\x00-\x1f\x7f]/g,' ').slice(0,220) || null
const timestamp = value => value && value !== 'n/a' && value !== '0' && value !== 'infinity' ? safeValue(value) : null
async function defaultRun(args) {
  return (await exec('/bin/systemctl',args,{encoding:'utf8',timeout:3000,maxBuffer:512*1024,env:{PATH:'/usr/bin:/bin',LC_ALL:'C',TZ:'UTC'}})).stdout
}
export async function timerInventory(run=defaultRun) {
  const rows = new Map()
  const [files,units] = await Promise.allSettled([
    Promise.resolve().then(()=>run(['list-unit-files',...flags])),
    Promise.resolve().then(()=>run(['list-units','--all',...flags]))
  ])
  const filesAvailable=files.status==='fulfilled', unitsAvailable=units.status==='fulfilled'
  let truncated=false
  function put(name, row) {
    if (!rows.has(name) && rows.size>=inventoryLimit) {truncated=true;return}
    rows.set(name,row)
  }
  // Priorizar unidades carregadas, em particular as que falharam.
  if (unitsAvailable) {
    const loaded=[]
    for (const line of units.value.split('\n')) {
      const [name,load,active,substate]=line.trim().split(/\s+/)
      if (!validTimer.test(name) || !active || load==='not-found') continue
      loaded.push({name,active:safeValue(active),substate:safeValue(substate),enabled:'unknown',loaded:true})
    }
    loaded.sort((a,b)=>Number(b.active==='failed')-Number(a.active==='failed')||Number(b.active==='active')-Number(a.active==='active')||a.name.localeCompare(b.name))
    for(const row of loaded) put(row.name,row)
  }
  if (filesAvailable) for (const line of files.value.split('\n')) {
    const [name,enabled]=line.trim().split(/\s+/)
    if (!validTimer.test(name) || !enabled) continue
    const row=rows.get(name)
    put(name,{name,active:unitsAvailable?'not-loaded':'unknown',loaded:false,...row,enabled:safeValue(enabled)})
  }
  const loaded=[...rows.values()].filter(row=>row.loaded)
  const targets=loaded.slice(0,detailLimit).map(row=>row.name)
  let detailsAvailable=targets.length===0 && unitsAvailable
  if (targets.length) try {
    const output=await run(['show',`--property=${properties.join(',')}`,'--',...targets])
    const allowed=new Set(targets), seen=new Set()
    for(const block of output.split(/\n\s*\n/)) {
      const values=Object.create(null)
      for(const line of block.split('\n')) {
        const idx=line.indexOf('=')
        if(idx>0 && properties.includes(line.slice(0,idx))) values[line.slice(0,idx)]=line.slice(idx+1)
      }
      if (!allowed.has(values.Id) || seen.has(values.Id)) continue
      seen.add(values.Id)
      const row=rows.get(values.Id)
      Object.assign(row,{details:true,active:safeValue(values.ActiveState)||row.active,substate:safeValue(values.SubState)||row.substate,
        enabled:safeValue(values.UnitFileState)||row.enabled,next:timestamp(values.NextElapseUSecRealtime),last:timestamp(values.LastTriggerUSec),
        monotonic:!!timestamp(values.NextElapseUSecMonotonic)&&values.NextElapseUSecMonotonic!=='infinity',trigger:safeValue(values.Unit),result:safeValue(values.Result)})
    }
    detailsAvailable=seen.size===targets.length
  } catch { /* estados do inventário continuam úteis */ }
  const timers=[...rows.values()].sort((a,b)=>Number(b.active==='failed')-Number(a.active==='failed')||Number(b.active==='active')-Number(a.active==='active')||a.name.localeCompare(b.name))
  return {timers,filesAvailable,unitsAvailable,detailsAvailable,truncated,detailsLimited:loaded.length>detailLimit,checkedAt:new Date().toISOString()}
}
