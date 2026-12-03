import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { base32, hashPassword, totp } from '../src/security.js'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'als-update-api-'))
process.env.ALS_DATA_DIR = dir
const { createServer } = await import('../src/server.js')
const secret = base32(crypto.randomBytes(20))
const password = 'TesteSeguro#1234567890'
fs.writeFileSync(path.join(dir, 'admin.json'), JSON.stringify({ passwordHash: hashPassword(password), totpSecret: secret }))

test('atualização usa sessão, CSRF e repositório, sem senha repetida', async () => {
  const calls = []
  const server = createServer({ taskRunner: async (task) => { calls.push(task); return { ok: true, message: 'Atualização iniciada no teste' } } })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${server.address().port}`
  async function call(endpoint, method = 'GET', payload, cookie, csrf) {
    const res = await fetch(url + endpoint, { method, headers: {
      ...(payload !== undefined ? { Origin: 'http://localhost:8181', 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}), ...(csrf ? { 'X-CSRF-Token': csrf } : {})
    }, body: payload !== undefined ? JSON.stringify(payload) : undefined })
    return { code: res.status, body: await res.json(), cookies: res.headers.getSetCookie() }
  }
  try {
    assert.equal((await call('/api/updates')).code, 401)
    assert.equal((await call('/api/updates/targets')).code, 401)
    assert.equal((await call('/api/updates/history')).code, 401)
    const login = await call('/api/login', 'POST', { password, otp: totp(secret) })
    assert.equal(login.code, 200)
    const cookie = login.cookies.find(c => c.startsWith('als_session=')).split(';')[0]
    const csrf = login.body.csrf
    fs.writeFileSync(path.join(dir, 'project-update-status.json'), JSON.stringify({project:'iguatamaonline',operationId:'site-op',stage:'complete',updatedAt:'2026-11-27T00:00:00Z',version:'1.0.161'}))
    const catalog = await call('/api/updates/targets', 'GET', undefined, cookie)
    assert.equal(catalog.code, 200)
    const history = await call('/api/updates/history', 'GET', undefined, cookie)
    assert.equal(history.code, 200)
    assert.equal(history.body.retentionPerTarget, 30)
    assert.equal(history.body.targets.length, 2)
    assert.equal(catalog.body.schema, 1)
    assert.equal(catalog.body.maxUploadBytes, 33554432)
    assert.deepEqual(catalog.body.targets.map(t => t.id), ['al-sistemas-vps', 'iguatamaonline'])
    assert.equal(catalog.body.targets[1].status.operationId, 'site-op')
    assert.equal(catalog.body.targets[1].status.stage, 'completed')
    assert.equal(catalog.body.targets[1].status.terminal, true)
    assert.equal(catalog.body.targets[0].routes.upload, '/api/updates/upload')
    assert.equal(calls.length, 0)

    assert.equal((await call('/api/updates/apply', 'POST', { password, otp: totp(secret) }, cookie)).code, 403)
    assert.equal((await call('/api/updates/configure', 'POST', { repo: '../../admin' }, cookie, csrf)).code, 400)
    const info = await call('/api/updates', 'GET', undefined, cookie)
    assert.equal(info.body.signingReady, undefined)
    const config = await call('/api/updates/configure', 'POST', { repo: 'owner/repo' }, cookie, csrf)
    assert.equal(config.code, 200)
    assert.equal((await call('/api/updates/apply', 'POST', { password }, cookie, csrf)).code, 400)
    assert.equal((await call('/api/updates/apply', 'POST', {}, undefined, csrf)).code, 401)
    // Stale UI status must not bypass the root executor's authoritative gate.
    fs.writeFileSync(path.join(dir, 'update-status.json'), JSON.stringify({id:'f'.repeat(24),stage:'queued',time:new Date().toISOString()}))
    const accepted = await call('/api/updates/apply', 'POST', {}, cookie, csrf)
    assert.equal(accepted.code, 202)
    assert.deepEqual(calls, [{ action: 'start_update' }])
    assert.equal((await call('/api/updates/control')).code,401)
    assert.equal((await call('/api/updates/control','GET',undefined,cookie)).code,200)
    const id='a'.repeat(24)
    assert.equal((await call('/api/updates/cancel','POST',{id},cookie)).code,403)
    assert.equal((await call('/api/updates/cancel','POST',{id:'../../etc'},cookie,csrf)).code,400)
    assert.equal((await call('/api/updates/cancel','POST',{id},cookie,csrf)).code,202)
    assert.deepEqual(calls.slice(1),[{action:'update_control_status'},{action:'cancel_update',id}])
  } finally { await new Promise(resolve => server.close(resolve)); fs.rmSync(dir, { recursive: true, force: true }) }
})
