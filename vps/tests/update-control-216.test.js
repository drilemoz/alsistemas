import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const app=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8')
const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8')
test('controle de atualização consulta o servidor, pede confirmação e separa recusa de falha',()=>{
  for(const id of ['update-control-status','update-control-check','update-control-cancel']) assert.ok(html.includes(`id="${id}"`))
  assert.match(app,/api\('\/api\/updates\/control','GET'/)
  assert.match(app,/api\('\/api\/updates\/cancel','POST',\{id:selected.operationId\}/)
  assert.match(app,/if \(!selected\?\.canCancel \|\| !selected.operationId\) return/)
  assert.match(app,/stage:'rejected', message:error.message/)
  assert.match(app,/stage === 'failed' \? state\?\.failedStage : stage/)
  assert.match(app,/button.classList.toggle\('hidden',!data.canCancel\)/)
})
