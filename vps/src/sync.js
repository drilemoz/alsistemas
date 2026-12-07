import { randomBytes, createHash } from 'node:crypto'

export const SYNC_DB = 'alsistemas_sync'
const fail = (message, status=400) => Object.assign(new Error(message), {status})
const hash = value => createHash('sha256').update(value).digest('hex')
const id = value => typeof value === 'string' && /^[a-z][a-z0-9_-]{1,63}$/.test(value)
const deviceId = value => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value)
const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max && !/[\x00-\x1f\x7f]/.test(value)
const keys = (value, fields) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).sort().join(',') === fields.split(',').sort().join(',')
const counter = value => Number.isSafeInteger(value) && value >= 0 && value <= 1000000000
const projection = {_id:1, appId:1, label:1, createdAt:1, revokedAt:1, expiresAt:1, lastSeen:1, report:1}

// Only synchronization metadata; no content, location, external credentials or remote commands.
export function createSync({withDb, now=()=>new Date()}) {
  return {
    async list() {
      return withDb(async db => {
        const applications = await db.collection('applications').find({}, {projection:{_id:1,name:1,createdAt:1}}).sort({_id:1}).limit(100).toArray()
        const devices = await db.collection('devices').find({}, {projection}).sort({createdAt:-1}).limit(200).toArray()
        const time = now().getTime()
        return {database:SYNC_DB, applications, devices:devices.map(d=>({...d, status:d.revokedAt?'revogado':new Date(d.expiresAt).getTime()<=time?'expirado':!d.lastSeen?'aguardando':time-new Date(d.lastSeen).getTime()<=600000?'recente':'sem comunicação'}))}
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
    async revoke(input) {
      if(!keys(input,'deviceId,confirm') || !deviceId(input.deviceId) || input.confirm!=='REVOGAR') throw fail('Confirmação inválida.')
      return withDb(async db=>{
        const result=await db.collection('devices').updateOne({_id:input.deviceId,revokedAt:null},{$set:{revokedAt:now().toISOString()},$unset:{tokenHash:''}})
        if(!result.matchedCount)throw fail('Dispositivo inexistente ou já revogado.',404)
        return {revoked:true}
      })
    },
    async report(authorization,input) {
      const match=typeof authorization==='string'&&/^Bearer ([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(authorization)
      if(!match)throw fail('Credencial de dispositivo inválida.',401)
      if(!keys(input,'sequence,appVersion,state,sent,received,pending') || !counter(input.sequence) || input.sequence===0 || !text(input.appVersion,40) || !['idle','syncing','ok','error','offline'].includes(input.state) || ![input.sent,input.received,input.pending].every(counter))throw fail('Relatório de sincronização inválido.')
      const report={sequence:input.sequence,appVersion:input.appVersion.trim(),state:input.state,sent:input.sent,received:input.received,pending:input.pending}
      return withDb(async db=>{
        const c=db.collection('devices'), time=now().toISOString()
        const auth={_id:match[1],tokenHash:hash(match[2]),revokedAt:null,expiresAt:{$gt:time}}
        const old=await c.findOne(auth,{projection:{report:1}})
        if(!old)throw fail('Credencial inválida, expirada ou revogada.',401)
        if(old.report && report.sequence<=old.report.sequence){
          if(report.sequence===old.report.sequence && Object.keys(report).every(k=>report[k]===old.report[k]))return {accepted:true,duplicate:true,sequence:report.sequence}
          throw fail('Sequência anterior ou conflitante.',409)
        }
        const result=await c.updateOne({...auth, ...(old.report?{'report.sequence':old.report.sequence}:{report:null})},{$set:{report,lastSeen:time}})
        if(!result.matchedCount)throw fail('Vínculo ou relatório alterado; tente novamente.',409)
        return {accepted:true,duplicate:false,sequence:report.sequence,serverTime:time}
      })
    }
  }
}
