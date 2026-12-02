import test from 'node:test'
import assert from 'node:assert/strict'
import { nodeCompatibility, nodeEnvironment, memoryInventory, environmentAssessment } from '../src/node_environment.js'
const mem = 'MemTotal:       2097152 kB\nMemAvailable:    1048576 kB\nSwapTotal:      1048576 kB\nSwapFree:        524288 kB\n'
test('comparação conservadora de versões do runtime',()=>{
  for (const [version,range,state] of [['22.16.0','22.x','compatible'],['24.0.0','22.x','incompatible'],['24.0.0','>=22','compatible'],['22.1.0','>=22.2','incompatible'],['22.1.0','^22.0.0','compatible'],['22.1.0','~22.0.0','incompatible'],['22.0.0','22.0.0','compatible'],['22.0.0','22 || 24','unknown'],['22.0.0','>=22 <25','unknown'],['22.0.0','>22','unknown'],['22.0.0',null,'unspecified'],[null,'22.x','unknown']]) assert.equal(nodeCompatibility(version,range),state,range)
})
test('inventário somente leitura, binários fixos, ambiente limpo e limites',async()=>{
  const calls=[]
  const result=await nodeEnvironment({runner:async(command,args,options)=>{calls.push(command);assert.deepEqual(args,['--version']);assert.equal(options.cwd,'/');assert.equal(options.env.PATH,'/usr/bin:/bin');assert.equal(options.timeout,2500);return {stdout:command.endsWith('/node')?'v22.16.0\n':'10.9.2\n'}},read:async path=>{assert.equal(path,'/proc/meminfo');return mem},disk:async(path,options)=>{assert.equal(path,'/var/www/projetos');assert.equal(options.bigint,true);return {bavail:1048576n,bsize:4096n}}})
  assert.deepEqual(calls,['/usr/bin/node','/usr/bin/npm']);assert.equal(result.storage.freeMiB,4096);assert.equal(result.memory.availableMiB,1024);assert.equal(result.memory.swapFreeMiB,512)
  const ready=environmentAssessment(result,'22.x');assert.equal(ready.state,'preflight-ok');assert.equal(ready.deploymentSupported,false)
  assert.equal(environmentAssessment(result,'24.x').state,'attention')
  assert.equal(environmentAssessment({...result,memory:{...result.memory,availableMiB:200}},'22.x').state,'attention')
})
test('falhas e informações ausentes não são sinalizadas como prontas',async()=>{
  const result=await nodeEnvironment({runner:async()=>{throw Object.assign(new Error('private'),{code:'ENOENT'})},read:async()=>{throw new Error('private')},disk:async()=>{throw new Error('private')}})
  assert.equal(result.node.state,'missing');assert.equal(result.npm.state,'missing');assert.equal(result.storage.freeMiB,null)
  assert.deepEqual(memoryInventory(''),{totalMiB:null,availableMiB:null,swapTotalMiB:null,swapFreeMiB:null})
  const checked=environmentAssessment(result,'22.x');assert.equal(checked.state,'attention');assert.ok(checked.reasons.length>=4);assert.doesNotMatch(JSON.stringify(checked),/private/)
})
