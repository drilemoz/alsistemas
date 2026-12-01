import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const ui = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8')
const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8')
test('inventário privado acessível pela central e verificação explícita', () => {
  for (const id of ['portal-backup-open','portal-backup-inventory-refresh','portal-backup-inventory-status','portal-backup-inventory-list']) assert.ok(html.includes(`id="${id}"`))
  assert.match(ui, /api\('\/api\/backups\/portal', 'POST', \{ backup: item.id \}\)/)
  assert.match(ui, /Restauração não testada/)
})
