import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = file => fs.readFileSync(new URL('../public/' + file, import.meta.url), 'utf8')
const html = read('index.html'), css = read('style.css'), app = read('app.js'), domains = read('domains.js')
const nav = html.match(/<nav[^>]+class="bottom-nav">[\s\S]*?<\/nav>/)?.[0]
const modules = html.match(/<section[^>]*id="page-modules"[\s\S]*?<\/section>/)?.[0]
const apis = html.match(/<section[^>]*id="page-apis"[\s\S]*?<\/section>/)?.[0]

test('barra de quatro atalhos e ferramentas de Mais transferidas para Módulos', () => {
  assert.deepEqual([...nav.matchAll(/data-tab="([^"]+)"/g)].map(match => match[1]), ['overview','projects','devices','modules'])
  assert.doesNotMatch(html, /id="more-(?:nav|dialog|close)"/)
  for (const route of ['domains','updates','security','audit','help']) {
    assert.match(modules, new RegExp('data-tab="'+route+'"[^>]*><svg[^>]*><use href="#i-'))
    assert.match(html, new RegExp('id="page-'+route+'"'))
  }
  assert.doesNotMatch(app, /more-(?:nav|dialog|close|links)/)
  assert.match(app, /button.closest\('\.bottom-nav'\) \? 'modules' : navTab/)
})

test('APIs em três colunas, com todos os 20 provedores e estados', () => {
  assert.match(apis, /class="module-grid module-grid-compact"/)
  assert.equal([...apis.matchAll(/data-api-provider="([^"]+)"/g)].length,20)
  assert.equal([...apis.matchAll(/<span>Configurar conexão<\/span>/g)].length,20)
  assert.match(css, /#page-apis \.module-grid-compact\{grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/)
  for (const id of ['apis-import-open','apis-export-open','apis-recovery-open']) assert.ok(apis.includes('id="'+id+'"'))
})

test('rodapé móvel reserva espaço uma vez e a lista DNS reutiliza ícones por tipo', () => {
  assert.doesNotMatch(css, /\.workspace\{[^}]*padding-bottom/)
  assert.match(css, /#dashboard:not\(\.hidden\) ~ footer\{padding-bottom:calc/)
  assert.match(html, /class="domain-dns-heading"><svg/)
  assert.match(domains, /emblem\.append\(dnsSvg\(dnsIconForType\(type\)\)\)/)
})
