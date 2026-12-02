// Diagnostics from the trusted panel, not from the isolated application. No URI or secret
// is sent to a probe. DNS results are restricted to public IPv4 and pinned for TLS.
import { Resolver } from 'node:dns/promises'
import tls from 'node:tls'
import { randomInt } from 'node:crypto'
import { publicIPv4 } from './dns_diagnostics.js'

const atlasHost = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+mongodb\.net$/
const labels = { ready:'ready', 'not-configured':'not-configured', ambiguous:'ambiguous', unsupported:'unsupported' }
const safeIP = ip => publicIPv4(ip) && !ip.startsWith('169.254.') && !ip.startsWith('192.0.0.') && !ip.startsWith('192.0.2.')
const failure = (state,stage) => ({state,stage})

async function address(resolver,host) {
  const ips=await resolver.resolve4(host)
  if (!Array.isArray(ips) || !ips.length || ips.length>32 || !ips.every(safeIP)) throw new Error('unsafe-address')
  return ips[0]
}

function helloPacket(id) {
  // OP_MSG, BSON {hello:1, $db:"admin"}. No authentication data.
  const bson=Buffer.from('1f0000001068656c6c6f000100000002246462000600000061646d696e0000','hex')
  const buf=Buffer.alloc(21+bson.length)
  buf.writeInt32LE(buf.length,0); buf.writeInt32LE(id,4); buf.writeInt32LE(2013,12)
  bson.copy(buf,21)
  return buf
}

// Only framing is interpreted, not arbitrary BSON fields. A valid OP_MSG response
// demonstrates Mongo wire-protocol reachability, not successful login or a database ping.
export function mongoReply(buf,id) {
  if (buf.length<4) return null
  const size=buf.readInt32LE(0)
  if (size<26 || size>65536) return false
  if (buf.length<size) return null
  if (buf.length!==size || buf.readInt32LE(8)!==id || buf.readInt32LE(12)!==2013 || buf.readUInt32LE(16)!==0 || buf[20]!==0) return false
  return buf.readInt32LE(21)===size-21 && buf[size-1]===0
}

function connect(host,ip,port,mongo=false) {
  return new Promise(resolve=>{
    let done=false, stage='tls', socket, timer, buf=Buffer.alloc(0)
    const id=randomInt(1,2147483647)
    const finish=result=>{ if(done)return; done=true; clearTimeout(timer); socket?.destroy(); resolve(result) }
    timer=setTimeout(()=>finish(failure('timeout',stage)),3500)
    try {
      socket=tls.connect({host:ip,port,servername:host,rejectUnauthorized:true,minVersion:'TLSv1.2'},()=>{
        if (!socket.authorized) return finish(failure('failed','tls'))
        if (!mongo) return finish({state:'reachable',stage:'tls'})
        stage='mongo-wire'; socket.write(helloPacket(id))
      })
      socket.on('error',()=>finish(failure('failed',stage)))
      socket.on('end',()=>finish(failure('failed',stage)))
      socket.on('data',chunk=>{
        if (!mongo || stage!=='mongo-wire' || buf.length+chunk.length>65536) return finish(failure('failed',stage))
        buf=Buffer.concat([buf,chunk]); const valid=mongoReply(buf,id)
        if(valid!==null) finish(valid?{state:'reachable',stage}:failure('failed',stage))
      })
    } catch { finish(failure('failed',stage)) }
  })
}

export async function probeAtlas(target,{resolver=new Resolver({timeout:1200,tries:1}),dial=connect}={}) {
  if (!target || !Object.hasOwn(labels,target.state)) return failure('unsupported','configuration')
  if (target.state!=='ready') return failure(target.state,'configuration')
  if (typeof target.host!=='string' || !atlasHost.test(target.host) || typeof target.srv!=='boolean') return failure('unsupported','configuration')
  let seeds=[target.host]
  try {
    if (target.srv) {
      const srv=await resolver.resolveSrv('_mongodb._tcp.'+target.host)
      const parent=target.host.split('.').slice(1).join('.')
      if (!Array.isArray(srv) || !srv.length || srv.length>16 || !srv.every(r=>r.port===27017 && typeof r.name==='string' && atlasHost.test(r.name) && r.name.endsWith('.'+parent))) return failure('blocked','srv')
      seeds=[...new Set(srv.map(r=>r.name))].slice(0,3)
    }
  } catch { return failure('failed','srv') }
  // Resolve every selected seed before opening any connection. Never use a second DNS lookup for TLS.
  let ips
  try { ips=await Promise.all(seeds.map(host=>address(resolver,host))) }
  catch { return failure('blocked-or-unresolved','dns') }
  const results=await Promise.all(seeds.map((host,i)=>dial(host,ips[i],27017,true)))
  return {state:results.some(r=>r.state==='reachable')?'reachable':'failed',stage:results.some(r=>r.state==='reachable')?'mongo-wire':'connection',tested:results.length,reachable:results.filter(r=>r.state==='reachable').length}
}

export async function probeGithub({resolver=new Resolver({timeout:1200,tries:1}),dial=connect}={}) {
  try { return await dial('api.github.com',await address(resolver,'api.github.com'),443,false) }
  catch { return failure('blocked-or-unresolved','dns') }
}

export async function connectivity(target) {
  const [atlas,github]=await Promise.all([probeAtlas(target),probeGithub()])
  return {ok:true,scope:'panel-host',applicationNetwork:'not-tested',atlas,github,checkedAt:new Date().toISOString(),authenticated:false}
}
