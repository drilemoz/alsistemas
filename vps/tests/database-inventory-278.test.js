import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createHash} from 'node:crypto'
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'als-db-'))
process.env.ALS_DATA_DIR=dir
const {createServer}=await import('../src/server.js')
const {writeJson}=await import('../src/store.js')
test.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
test('inventário MariaDB autenticado, sem SQL livre e cache compartilhado',async()=>{
  const token='a'.repeat(64),csrf='b'.repeat(64)
  writeJson('sessions.json',{[createHash('sha256').update(token).digest('hex')]:{csrf,expires:Date.now()+60000}})
  const calls=[]
  const server=createServer({taskRunner:async task=>{calls.push(task);return {ok:true,databases:[],tables:[]}}})
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const url=`http://127.0.0.1:${server.address().port}/api/database/inventory`,headers={Cookie:`als_session=${token}`,'X-CSRF-Token':csrf,Origin:'http://localhost:8181'}
  try{
    assert.equal((await fetch(url)).status,401)
    assert.equal((await fetch(url+'?sql=SELECT%201',{headers})).status,400)
    assert.equal((await fetch(url,{method:'POST',headers})).status,405)
    const rs=await Promise.all([fetch(url,{headers}),fetch(url,{headers})]);assert.ok(rs.every(r=>r.status===200));assert.deepEqual(calls,[{action:'database_inventory'}])
  }finally{await new Promise(r=>server.close(r))}
})
test('interface contém inventário somente leitura e estados parciais',()=>{
 const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8'),js=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8')
 for(const id of ['database-panel','database-refresh','database-query','database-tables','database-metrics'])assert.match(html,new RegExp(`id="${id}"`))
 assert.match(js,/Consulta parcial/);assert.match(js,/Linhas estimadas/);assert.match(js,/resetDatabaseView/);assert.match(js,/\/api\/database\/inventory/)
})
