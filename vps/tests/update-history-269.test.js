import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'als-history-'))
process.env.ALS_DATA_DIR = dir
const { updateHistory } = await import('../src/update_history.js')
test('history is bounded, sanitized and isolates unavailable targets', () => {
  try {
    assert.deepEqual(updateHistory().targets.map(x=>x.available), [true,true])
    const row={operationId:'a'.repeat(24),stage:'failed',startedAt:'2026-11-30T19:00:00Z',updatedAt:'2026-11-30T19:00:01Z',recovery:'confirmed',reasonCode:'migration',message:'SECRET',steps:[{stage:'backup',updatedAt:'2026-11-30T19:00:00Z',password:'SECRET'}]}
    fs.writeFileSync(path.join(dir,'core-update-history.json'), JSON.stringify({schema:1,operations:Array(35).fill(row)}))
    fs.symlinkSync(path.join(dir,'core-update-history.json'),path.join(dir,'project-update-history.json'))
    const h=updateHistory(); assert.equal(h.targets[0].operations.length,30); assert.equal(h.targets[0].operations[0].recovery,'confirmed'); assert.equal(h.targets[1].available,false); assert.ok(!JSON.stringify(h).includes('SECRET'))
    fs.unlinkSync(path.join(dir,'project-update-history.json')); fs.writeFileSync(path.join(dir,'project-update-history.json'),Buffer.alloc(262145)); assert.equal(updateHistory().targets[1].available,false)
  } finally {fs.rmSync(dir,{recursive:true,force:true})}
})
