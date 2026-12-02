import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8')
const ui=fs.readFileSync(new URL('../public/hosting.js',import.meta.url),'utf8')
const main=html.match(/<dialog[^>]*id="project-dialog"[^>]*>[\s\S]*?<\/dialog>/)[0]
const modal=html.match(/<dialog[^>]*id="hosting-tool-dialog"[^>]*>[\s\S]*?<\/dialog>/)[0]
test('resumo mantém upload e preparação; ferramentas estão em diálogo padrão separado',()=>{
  for(const id of ['hosting-file','hosting-inspect-zip','hosting-node-prepare','hosting-upload-submit']) assert.ok(main.includes(`id="${id}"`))
  assert.match(modal,/class="panel-popup hosting-dialog hosting-tool-dialog" data-panel-popup/)
  for(const id of ['hosting-guide-result','hosting-node-result','hosting-node-candidate-result','hosting-node-config-editor','hosting-node-build-result','hosting-node-process-result','hosting-node-proxy-result','hosting-node-logs-result']) {
    assert.ok(!main.includes(`id="${id}"`)); assert.ok(modal.includes(`id="${id}"`))
  }
})
test('atalhos apontam para seções reais e nenhuma ID de hospedagem foi duplicada',()=>{
  const sections=[...modal.matchAll(/data-hosting-tool="([\w-]+)"/g)].map(m=>m[1]); assert.equal(sections.length,11)
  for(const [,key] of html.matchAll(/data-hosting-tool-open="([\w-]+)"/g)) assert.ok(sections.includes(key))
  const ids=[...html.matchAll(/id="(hosting-[\w-]+)"/g)].map(m=>m[1]); assert.equal(ids.length,new Set(ids).size)
})
test('próxima etapa abre a seção sem executar ações e fecha modal para voltar ao ZIP',()=>{
  const next=ui.slice(ui.indexOf("$('hosting-guide-next').addEventListener"),ui.indexOf('function hpResetNode'))
  assert.match(next,/target\.closest\('\[data-hosting-tool\]'\)/); assert.match(next,/hpOpenTool\(section\.dataset\.hostingTool\)/);assert.match(next,/hpToolDialog\.close\(\)/);assert.doesNotMatch(next,/\.click\(|\bapi\(/)
  assert.match(ui,/hpToolDialog\.showModal\(\)/);assert.match(ui,/section\.hidden = section !== active/)
})
test('senha não salva é limpa na saída e mudança de projeto',()=>{
  assert.match(ui,/function hpClearToolSecret\(\) \{ \$\('hosting-node-config-value'\)\.value = '' \}/)
  assert.match(ui,/hpToolDialog\.addEventListener\('cancel',hpClearToolSecret\)/)
  assert.match(ui,/function openManagedHosting\(project\) \{\s*if \(hpToolDialog\.open\) hpToolDialog\.close\(\)\s*hpClearToolSecret\(\)/)
})
