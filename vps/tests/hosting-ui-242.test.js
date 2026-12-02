import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const read = name => fs.readFileSync(new URL('../public/'+name,import.meta.url),'utf8')
const html = read('index.html'), ui = read('hosting.js'), app = read('app.js')
const panel = html.slice(html.indexOf('id="project-dialog"'),html.indexOf('id="page-services"'))
test('revisão, upload e DNS reutilizam a mesma janela sem confirmação sobreposta', () => {
  for (const id of ['hosting-wizard','hosting-review','hosting-publish','hosting-dns-results','hosting-upload-result']) assert.ok(panel.includes('id="'+id+'"'))
  assert.doesNotMatch(html,/id="managed-(?:hosting|upload)-dialog"/)
  assert.doesNotMatch(ui,/confirmAction\(|openDnsResult\(/)
  assert.match(ui,/keepPopup:'project-dialog'/)
  assert.match(app,/closePanelPopups\(keepPopup\)/)
})
test('upload tem seletor controlado e botão real para abrir o resultado', () => {
  assert.match(panel,/<input type="file"[^>]*id="hosting-file"[^>]*hidden>/)
  assert.match(panel,/<a class="button-link" id="hosting-open-site"[^>]*target="_blank"/)
  assert.match(ui,/Validando e publicando na VPS/)
  assert.match(ui,/Publicação concluída/)
  assert.match(ui,/Publicação concluída','success'/)
  assert.match(ui,/tls\?\.state === 'active' \? 'https:\/\/' : 'http:\/\/'/)
  assert.match(ui,/url\.searchParams\.set\('v',String\(version\)\)/)
})

test('diagnóstico Node.js integra a janela de hospedagem e invalida resultados antigos',()=>{
  assert.match(panel,/id="hosting-node-check"/); assert.match(panel,/id="hosting-node-result"/); assert.match(ui,/hpNodeRequest\+\+/); assert.match(ui,/hpApi\(name,'\/node-environment'\)/); assert.match(ui,/hpInspection\?\.node/)
})

test('preparação Node.js permanece separada da publicação',()=>{
  assert.match(panel,/id="hosting-node-prepare"/); assert.match(panel,/id="hosting-node-candidate"/); assert.match(ui,/prepare \? '\/node-prepare'/); assert.match(ui,/Código guardado em área privada/);
})

test('dependências Node.js são uma ação separada da publicação',()=>{
  assert.match(panel,/id="hosting-node-deps-check"/); assert.match(panel,/id="hosting-node-deps-start" hidden/); assert.match(ui,/hpApi\(name,'\/node-dependencies'\)/); assert.match(ui,/result.canInstall/);
})

test('runtimes e logs têm consulta separada e renderização textual',()=>{
  assert.match(panel,/id="hosting-node-runtime-check"/); assert.match(panel,/id="hosting-node-logs-check"/);
  assert.match(ui,/logs\?'\/node-dependencies-logs':'\/node-runtime'/);
  assert.match(ui,/node\('pre',result.lines.join/);
})

test('compilação é explícita, privada e logs são textuais',()=>{
  assert.match(panel,/id="hosting-node-build-start" hidden/); assert.match(panel,/id="hosting-node-build-logs"/); assert.match(ui,/logs\?'\/node-build-logs':'\/node-build'/); assert.match(ui,/result.canBuild/);
})

test('prévia privada tem controles explícitos e métricas textuais',()=>{
  for(const id of ['start','stop','restart','logs','check']) assert.match(panel,new RegExp('id="hosting-node-process-'+id+'"'))
  assert.match(ui,/logs\?'\/node-process-logs':'\/node-process'/); assert.match(ui,/operation:mode/); assert.match(ui,/result.cpuUsageNs/); assert.match(panel,/porta é interna à rede privada/)
})

test('proxy HTTPS exige confirmação e permite restaurar',()=>{
  for(const id of ['check','publish','restore']) assert.match(panel,new RegExp('id="hosting-node-proxy-'+id+'"'))
  assert.match(ui,/hpApi\(name,'\/node-proxy'\)/); assert.match(ui,/window.confirm/); assert.match(ui,/result.canRestore/)
})
