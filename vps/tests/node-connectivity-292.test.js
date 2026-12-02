import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { probeAtlas,probeGithub,mongoReply } from '../src/node_connectivity.js'
const target={state:'ready',host:'cluster0.abc.mongodb.net',srv:true}
const srv={name:'node1.abc.mongodb.net',port:27017}
const good={resolveSrv:async()=>[srv],resolve4:async()=>['8.8.8.8']}
test('Atlas resolves SRV, pins public IPv4, uses fixed TLS port',async()=>{
  const calls=[]; const result=await probeAtlas(target,{resolver:good,dial:async(...args)=>{calls.push(args);return {state:'reachable'}}})
  assert.deepEqual(calls,[[srv.name,'8.8.8.8',27017,true]]);assert.equal(result.reachable,1)
})
test('Atlas rejects SRV cross-domain and ports without dial',async()=>{
  for(const r of [{name:'node1.evil.mongodb.net',port:27017},{...srv,port:443},{name:'localhost',port:27017}]){
    const result=await probeAtlas(target,{resolver:{...good,resolveSrv:async()=>[r]},dial:()=>assert.fail('dial')});assert.equal(result.stage,'srv')
  }
})
test('DNS blocks private, metadata, reserved and mixed IPv4 answers',async()=>{
  for(const ip of ['127.0.0.1','10.0.0.1','169.254.169.254','192.168.1.2','100.100.100.200','192.0.2.1','224.0.0.1','::1']){
    const resolver={...good,resolve4:async()=>['8.8.8.8',ip]};const dial=()=>assert.fail('dial')
    assert.equal((await probeAtlas(target,{resolver,dial})).stage,'dns');assert.equal((await probeGithub({resolver,dial})).stage,'dns')
  }
})
test('only known Atlas targets and no credential forwarding',async()=>{
  for(const t of [{state:'ready',host:'user:secret@x.mongodb.net',srv:true},{state:'ready',host:'x.mongodb.net.evil',srv:true},{state:'not-configured'}]) {
    assert.equal((await probeAtlas(t,{resolver:{resolve4:()=>assert.fail('DNS')},dial:()=>assert.fail('dial')})).stage,'configuration')
  }
  const result=await probeGithub({resolver:good,dial:async(...args)=>{assert.deepEqual(args,['api.github.com','8.8.8.8',443,false]);return {state:'reachable',stage:'tls'}}});assert.equal(result.state,'reachable')
})
test('Mongo wire framing rejects bad opcode, length and request id',()=>{
  const b=Buffer.alloc(26); b.writeInt32LE(26,0); b.writeInt32LE(42,8); b.writeInt32LE(2013,12); b.writeInt32LE(5,21)
  assert.equal(mongoReply(b,42),true);assert.equal(mongoReply(b.subarray(0,10),42),null);assert.equal(mongoReply(b,43),false)
  b.writeInt32LE(1,12);assert.equal(mongoReply(b,42),false);b.writeInt32LE(999999,0);assert.equal(mongoReply(b,42),false)
})
test('UI describes scope and server accepts no arbitrary destination',()=>{
  const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8'), ui=fs.readFileSync(new URL('../public/hosting.js',import.meta.url),'utf8'), server=fs.readFileSync(new URL('../src/server.js',import.meta.url),'utf8')
  assert.match(html,/hosting-node-connectivity-check/);assert.match(ui,/Teste do painel, não da aplicação/)
  const route=server.slice(server.indexOf("if (operation === 'node-connectivity'"),server.indexOf("if (operation === 'node-config'"))
  assert.match(route,/Object.keys\(input\).length/);assert.match(route,/taskRunner\(\{action:'node_connectivity_target',name\}\)/);assert.match(route,/connectivity\(result.atlas\)/);assert.doesNotMatch(route,/json\(res,200,result\)/)
})
