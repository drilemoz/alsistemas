import { randomBytes, createHash } from 'node:crypto'

export const SYNC_DB = 'alsistemas_sync'
const fail = (message, status=400) => Object.assign(new Error(message), {status})
const hash = value => createHash('sha256').update(value).digest('hex')
const id = value => typeof value === 'string' && /^[a-z][a-z0-9_-]{1,63}$/.test(value)
const deviceId = value => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value)
const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max && !/[\x00-\x1f\x7f]/.test(value)
const keys = (value, fields) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).sort().join(',') === fields.split(',').sort().join(',')
const counter = value => Number.isSafeInteger(value) && value >= 0 && value <= 1000000000
const projection = {_id:1, appId:1, label:1, createdAt:1, revokedAt:1, expiresAt:1, lastSeen:1, report:1, pairingPending:1, telemetry:1}

// Optional coarse health metrics: explicit consent per report, latest sample only.
function normalizeTelemetry(value) {
  if(!keys(value,'consent,batteryPercent,charging,batteryTemperatureC,network') || value.consent!==true ||
    !(value.batteryPercent===null || Number.isInteger(value.batteryPercent)&&value.batteryPercent>=0&&value.batteryPercent<=100) ||
    !(value.charging===null || typeof value.charging==='boolean') ||
    !(value.batteryTemperatureC===null || Number.isFinite(value.batteryTemperatureC)&&value.batteryTemperatureC>=-30&&value.batteryTemperatureC<=100) ||
    !['wifi','mobile','ethernet','other','unknown','offline'].includes(value.network))throw fail('Telemetria inválida; confirme a autorização no dispositivo.')
  return {batteryPercent:value.batteryPercent,charging:value.charging,batteryTemperatureC:value.batteryTemperatureC,network:value.network}
}

// Only non-sensitive, explicitly authorized app preferences; no arbitrary payloads.
const preferenceRules = {
  theme: v => ['system','light','dark'].includes(v),
  language: v => ['system','pt-BR','en','es'].includes(v),
  textScale: v => [0.85,1,1.15,1.3].includes(v),
  animations: v => typeof v==='boolean'
}
function preferencePatch(value) {
  if(!value || typeof value!=='object' || Array.isArray(value))throw fail('Preferências inválidas.')
  const entries=Object.entries(value).sort(([a],[b])=>a.localeCompare(b))
  if(!entries.length || entries.some(([k,v])=>!Object.hasOwn(preferenceRules,k)||(v!==null&&!preferenceRules[k](v))))throw fail('Preferência não permitida ou inválida.')
  return Object.fromEntries(entries)
}
const emptySettings = () => ({revision:0,values:{},receipts:[],updatedAt:null})
const snapshot = state => ({revision:state.revision,values:state.values,updatedAt:state.updatedAt})
const emptyBackups = () => ({revision:0,items:[]})
const backupMeta = ({values,...item}) => ({...item,bytes:Buffer.byteLength(JSON.stringify(values),'utf8')})
const casField = (app,field,revision) => app[field]?{[`${field}.revision`]:revision}:{[field]:{$exists:false}}
function deviceAlerts(d,time) {
  if(d.revokedAt||d.pairingPending||new Date(d.expiresAt).getTime()<=time)return []
  const alerts=[]
  if(d.lastSeen&&time-new Date(d.lastSeen).getTime()>600000)alerts.push('no_recent_report')
  if(d.telemetry&&Number.isInteger(d.telemetry.batteryPercent)&&d.telemetry.batteryPercent<=15&&time-new Date(d.telemetry.serverTime).getTime()<=600000)alerts.push('low_battery')
  if(d.report?.state==='error')alerts.push('sync_error')
  return alerts
}
async function authorizedApp(db,authorization,time) {
  const match=typeof authorization==='string'&&/^Bearer ([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(authorization)
  if(!match)throw fail('Credencial de dispositivo inválida.',401)
  const device=await db.collection('devices').findOne({_id:match[1],tokenHash:hash(match[2]),revokedAt:null,expiresAt:{$gt:time}},{projection:{_id:1,appId:1}})
  if(!device)throw fail('Credencial inválida, expirada ou revogada.',401)
  return device
}

// No personal content, location, physical identifiers, external credentials or remote commands.
export function createSync({withDb, now=()=>new Date()}) {
  return {
    async list() {
      return withDb(async db => {
        const applications = await db.collection('applications').find({}, {projection:{_id:1,name:1,createdAt:1,settingsSync:1,settingsBackups:1}}).sort({_id:1}).limit(100).toArray()
        const devices = await db.collection('devices').find({}, {projection}).sort({createdAt:-1}).limit(200).toArray()
        const time = now().getTime()
        return {database:SYNC_DB, applications:applications.map(({settingsSync,settingsBackups,...a})=>({...a,backupCount:settingsBackups?.items.length||0,settingsRevision:settingsSync?.revision||0,settingsUpdatedAt:settingsSync?.updatedAt||null})), devices:devices.map(d=>({...d, alerts:deviceAlerts(d,time), status:d.revokedAt?'revogado':new Date(d.expiresAt).getTime()<=time?'expirado':d.pairingPending?'pareamento pendente':!d.lastSeen?'aguardando':time-new Date(d.lastSeen).getTime()<=600000?'recente':'sem comunicação'}))}
      })
    },
    async register(input) {
      if(!keys(input,'appId,name') || !id(input.appId) || !text(input.name,80)) throw fail('Identificador ou nome inválido.')
      return withDb(async db => {
        const c=db.collection('applications')
        if(await c.countDocuments({})>=100) throw fail('Limite de aplicativos atingido.',409)
        const doc={_id:input.appId,name:input.name.trim(),createdAt:now().toISOString()}
        try{await c.insertOne(doc)}catch(e){if(e.code===11000)throw fail('Aplicativo já cadastrado.',409);throw e}
        return doc
      })
    },
    async enroll(input) {
      if(!keys(input,'appId,label,confirm') || !id(input.appId) || !text(input.label,80) || input.confirm!=='VINCULAR') throw fail('Vínculo inválido.')
      return withDb(async db => {
        if(!await db.collection('applications').findOne({_id:input.appId})) throw fail('Aplicativo inexistente.',404)
        const c=db.collection('devices')
        if(await c.countDocuments({})>=200) throw fail('Limite de dispositivos atingido.',409)
        const time=now(), _id=randomBytes(16).toString('hex'), token=randomBytes(32).toString('hex')
        const doc={_id,appId:input.appId,label:input.label.trim(),createdAt:time.toISOString(),expiresAt:new Date(time.getTime()+90*86400000).toISOString(),revokedAt:null,lastSeen:null,report:null,tokenHash:hash(token)}
        await c.insertOne(doc)
        return {deviceId:_id, appId:doc.appId, token:`${_id}.${token}`, expiresAt:doc.expiresAt}
      })
    },
    // A short-lived, high entropy invitation is exchanged once for a device credential.
    async invite(input) {
      if(!keys(input,'appId,label,confirm') || !id(input.appId) || !text(input.label,80) || input.confirm!=='VINCULAR') throw fail('Vínculo inválido.')
      return withDb(async db=>{
        if(!await db.collection('applications').findOne({_id:input.appId}))throw fail('Aplicativo inexistente.',404)
        const c=db.collection('devices')
        if(await c.countDocuments({})>=200)throw fail('Limite de dispositivos atingido.',409)
        const time=now(), _id=randomBytes(16).toString('hex'), secret=randomBytes(32).toString('hex')
        const expiresAt=new Date(time.getTime()+600000).toISOString()
        await c.insertOne({_id,appId:input.appId,label:input.label.trim(),createdAt:time.toISOString(),expiresAt,revokedAt:null,lastSeen:null,report:null,pairingPending:true,pairingHash:hash(secret)})
        return {deviceId:_id,appId:input.appId,code:`${_id}.${secret}`,expiresAt}
      })
    },
    async pair(input) {
      if(!keys(input,'appId,code,consent') || !id(input.appId) || input.consent!==true || typeof input.code!=='string')throw fail('Pareamento inválido; confirme a autorização no dispositivo.')
      const match=/^([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(input.code)
      if(!match)throw fail('Convite inválido ou expirado.',401)
      return withDb(async db=>{
        const c=db.collection('devices'), time=now(), token=randomBytes(32).toString('hex'), expiresAt=new Date(time.getTime()+90*86400000).toISOString()
        const result=await c.updateOne({_id:match[1],appId:input.appId,pairingPending:true,pairingHash:hash(match[2]),revokedAt:null,expiresAt:{$gt:time.toISOString()}},{$set:{tokenHash:hash(token),pairingPending:false,pairedAt:time.toISOString(),expiresAt},$unset:{pairingHash:''}})
        if(!result.matchedCount)throw fail('Convite inválido, utilizado ou expirado.',401)
        return {deviceId:match[1],appId:input.appId,token:`${match[1]}.${token}`,expiresAt}
      })
    },
    async history(value) {
      if(!deviceId(value))throw fail('Identificador inválido.')
      return withDb(async db=>{
        const d=await db.collection('devices').findOne({_id:value},{projection:{_id:1,label:1,history:1}})
        if(!d)throw fail('Dispositivo inexistente.',404)
        return {deviceId:d._id,label:d.label,items:(d.history||[]).slice().reverse(),limit:50}
      })
    },
    async revoke(input) {
      if(!keys(input,'deviceId,confirm') || !deviceId(input.deviceId) || input.confirm!=='REVOGAR') throw fail('Confirmação inválida.')
      return withDb(async db=>{
        const result=await db.collection('devices').updateOne({_id:input.deviceId,revokedAt:null},{$set:{revokedAt:now().toISOString()},$unset:{tokenHash:'',pairingHash:'',telemetry:''}})
        if(!result.matchedCount)throw fail('Dispositivo inexistente ou já revogado.',404)
        return {revoked:true}
      })
    },
    async pullPreferences(authorization,input) {
      if(!keys(input,'consent')||input.consent!==true)throw fail('Confirme a sincronização de preferências no aplicativo.')
      return withDb(async db=>{
        const device=await authorizedApp(db,authorization,now().toISOString())
        const app=await db.collection('applications').findOne({_id:device.appId},{projection:{settingsSync:1}})
        if(!app)throw fail('Aplicativo inexistente.',404)
        return snapshot(app.settingsSync||emptySettings())
      })
    },
    async pushPreferences(authorization,input) {
      if(!keys(input,'consent,operationId,baseRevision,patch')||input.consent!==true||!deviceId(input.operationId)||!counter(input.baseRevision))throw fail('Operação de preferências inválida.')
      const patch=preferencePatch(input.patch), digest=hash(JSON.stringify({baseRevision:input.baseRevision,patch}))
      return withDb(async db=>{
        const time=now().toISOString(), device=await authorizedApp(db,authorization,time), c=db.collection('applications')
        const app=await c.findOne({_id:device.appId},{projection:{settingsSync:1}})
        if(!app)throw fail('Aplicativo inexistente.',404)
        const state=app.settingsSync||emptySettings()
        const prior=state.receipts.find(r=>r.deviceId===device._id&&r.operationId===input.operationId)
        if(prior){
          if(prior.digest!==digest)throw fail('Identificador de operação reutilizado com outro conteúdo.',409)
          return {...snapshot(state),duplicate:true,appliedRevision:prior.revision}
        }
        if(state.revision!==input.baseRevision)throw fail('Revisão conflitante; consulte as preferências antes de reenviar.',409)
        if(state.revision>=1000000000)throw fail('Limite de revisões atingido.',409)
        const values={...state.values}
        for(const [k,v] of Object.entries(patch)){if(v===null)delete values[k];else values[k]=v}
        const revision=state.revision+1
        const next={revision,values,updatedAt:time,receipts:[...state.receipts,{deviceId:device._id,operationId:input.operationId,digest,revision}].slice(-50)}
        // Recheck authorization just before CAS; an already in-flight operation may finish on revocation.
        await authorizedApp(db,authorization,now().toISOString())
        const result=await c.updateOne({_id:device.appId,...(app.settingsSync?{'settingsSync.revision':state.revision}:{settingsSync:{$exists:false}})},{$set:{settingsSync:next}})
        if(!result.matchedCount)throw fail('Revisão alterada; consulte as preferências ou repita a operação.',409)
        return {...snapshot(next),duplicate:false,appliedRevision:revision}
      })
    },
    async capabilities(authorization,input) {
      if(!keys(input,'consent')||input.consent!==true)throw fail('Confirme a consulta no aplicativo.')
      return withDb(async db=>{
        const device=await authorizedApp(db,authorization,now().toISOString())
        return {appId:device.appId,protocol:1,operations:['report','preferences/pull','preferences/push','capabilities'],externalProviders:[]}
      })
    },
    async backups(appId) {
      if(!id(appId))throw fail('Aplicativo inválido.')
      return withDb(async db=>{
        const app=await db.collection('applications').findOne({_id:appId},{projection:{settingsSync:1,settingsBackups:1}})
        if(!app)throw fail('Aplicativo inexistente.',404)
        const b=app.settingsBackups||emptyBackups(), items=b.items.map(backupMeta)
        return {appId,revision:b.revision,settingsRevision:app.settingsSync?.revision||0,limit:10,items,bytes:items.reduce((n,item)=>n+item.bytes,0)}
      })
    },
    async createBackup(input) {
      if(!keys(input,'appId,baseRevision,confirm')||!id(input.appId)||!counter(input.baseRevision)||input.confirm!=='BACKUP')throw fail('Backup inválido.')
      return withDb(async db=>{
        const c=db.collection('applications'), app=await c.findOne({_id:input.appId})
        if(!app)throw fail('Aplicativo inexistente.',404)
        const state=app.settingsSync||emptySettings(), b=app.settingsBackups||emptyBackups()
        if(state.revision!==input.baseRevision||b.items.length>=10||b.revision>=1000000000)throw fail('Revisão alterada ou limite de backups atingido.',409)
        const item={id:randomBytes(16).toString('hex'),createdAt:now().toISOString(),sourceRevision:state.revision,values:{...state.values}}
        const result=await c.updateOne({_id:input.appId,...casField(app,'settingsSync',state.revision),...casField(app,'settingsBackups',b.revision)},{$set:{settingsBackups:{revision:b.revision+1,items:[item,...b.items]}}})
        if(!result.matchedCount)throw fail('Dados alterados; atualize antes de continuar.',409)
        return backupMeta(item)
      })
    },
    async restoreBackup(input) {
      if(!keys(input,'appId,backupId,baseRevision,confirm')||!id(input.appId)||!deviceId(input.backupId)||!counter(input.baseRevision)||input.confirm!=='RESTAURAR')throw fail('Restauração inválida.')
      return withDb(async db=>{
        const c=db.collection('applications'),app=await c.findOne({_id:input.appId})
        if(!app)throw fail('Aplicativo inexistente.',404)
        const state=app.settingsSync||emptySettings(),b=app.settingsBackups||emptyBackups(),item=b.items.find(x=>x.id===input.backupId)
        if(!item)throw fail('Backup inexistente.',404)
        if(state.revision!==input.baseRevision||state.revision>=1000000000)throw fail('Revisão alterada ou limite atingido.',409)
        const next={...state,revision:state.revision+1,values:{...item.values},updatedAt:now().toISOString()}
        const result=await c.updateOne({_id:input.appId,...casField(app,'settingsSync',state.revision),...casField(app,'settingsBackups',b.revision)},{$set:{settingsSync:next}})
        if(!result.matchedCount)throw fail('Dados alterados; atualize antes de continuar.',409)
        return {revision:next.revision,updatedAt:next.updatedAt}
      })
    },
    async deleteBackup(input) {
      if(!keys(input,'appId,backupId,backupRevision,confirm')||!id(input.appId)||!deviceId(input.backupId)||!counter(input.backupRevision)||input.confirm!=='EXCLUIR')throw fail('Exclusão inválida.')
      return withDb(async db=>{
        const c=db.collection('applications'),app=await c.findOne({_id:input.appId})
        if(!app)throw fail('Aplicativo inexistente.',404)
        const b=app.settingsBackups||emptyBackups()
        if(b.revision!==input.backupRevision||b.revision>=1000000000)throw fail('Lista alterada; atualize antes de continuar.',409)
        if(!b.items.some(x=>x.id===input.backupId))throw fail('Backup inexistente.',404)
        const result=await c.updateOne({_id:input.appId,...casField(app,'settingsBackups',b.revision)},{$set:{settingsBackups:{revision:b.revision+1,items:b.items.filter(x=>x.id!==input.backupId)}}})
        if(!result.matchedCount)throw fail('Lista alterada; atualize antes de continuar.',409)
        return {deleted:true}
      })
    },
    async report(authorization,input) {
      const match=typeof authorization==='string'&&/^Bearer ([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(authorization)
      if(!match)throw fail('Credencial de dispositivo inválida.',401)
      if(!(keys(input,'sequence,appVersion,state,sent,received,pending') || keys(input,'sequence,appVersion,state,sent,received,pending,telemetry')) || !counter(input.sequence) || input.sequence===0 || !text(input.appVersion,40) || !['idle','syncing','ok','error','offline'].includes(input.state) || ![input.sent,input.received,input.pending].every(counter))throw fail('Relatório de sincronização inválido.')
      const telemetry=Object.hasOwn(input,'telemetry')?normalizeTelemetry(input.telemetry):null
      const report={sequence:input.sequence,appVersion:input.appVersion.trim(),state:input.state,sent:input.sent,received:input.received,pending:input.pending}
      return withDb(async db=>{
        const c=db.collection('devices'), time=now().toISOString()
        const auth={_id:match[1],tokenHash:hash(match[2]),revokedAt:null,expiresAt:{$gt:time}}
        const old=await c.findOne(auth,{projection:{report:1,history:1,telemetry:1}})
        if(!old)throw fail('Credencial inválida, expirada ou revogada.',401)
        if(old.report && report.sequence<=old.report.sequence){
          if(report.sequence===old.report.sequence && Object.keys(report).every(k=>report[k]===old.report[k]) && (telemetry===null?!old.telemetry:!!old.telemetry&&Object.keys(telemetry).every(k=>telemetry[k]===old.telemetry[k])))return {accepted:true,duplicate:true,sequence:report.sequence}
          throw fail('Sequência anterior ou conflitante.',409)
        }
        const result=await c.updateOne({...auth, ...(old.report?{'report.sequence':old.report.sequence}:{report:null})},{$set:{report,lastSeen:time,history:[...(old.history||[]),{...report,serverTime:time}].slice(-50),...(telemetry?{telemetry:{...telemetry,serverTime:time}}:{})},...(!telemetry?{$unset:{telemetry:''}}:{})})
        if(!result.matchedCount)throw fail('Vínculo ou relatório alterado; tente novamente.',409)
        return {accepted:true,duplicate:false,sequence:report.sequence,serverTime:time}
      })
    }
  }
}
