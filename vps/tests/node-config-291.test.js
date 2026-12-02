import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8'), ui=fs.readFileSync(new URL('../public/hosting.js',import.meta.url),'utf8'), server=fs.readFileSync(new URL('../src/server.js',import.meta.url),'utf8')
test('variáveis de ambiente: senha mascarada, escopo público explícito e limpeza do campo',()=>{
  assert.match(html,/id="hosting-node-config-value" type="password"/)
  assert.match(ui,/input.value=''/); assert.match(ui,/poderá aparecer no JavaScript público/); assert.match(ui,/hpApi\(name,'\/node-config'\)/)
})
test('API de variáveis usa executor e auditoria sem payload sensível',()=>{
  const section=server.slice(server.indexOf("if (operation === 'node-config'"),server.indexOf("if (operation === 'node-proxy'"))
  assert.match(section,/taskRunner\(task\)/); assert.match(section,/audit\(action,\{name,ip,success:true\}\)/); assert.doesNotMatch(section,/audit\([^\n]*input|audit\([^\n]*task\)/); assert.match(section,/Buffer.byteLength\(JSON.stringify\(task\)\)>4096/)
})
