import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const read = name => fs.readFileSync(new URL('../public/'+name,import.meta.url),'utf8')
const html=read('index.html'),css=read('style.css'),js=read('app.js')
const code=js.slice(js.indexOf('function devicesClear()'),js.indexOf("$('devices-refresh').addEventListener"))
function setup(api) {
  function elem(tag,text='',className='') { return {tag,textContent:text,className,children:[],append(...children){this.children.push(...children)},replaceChildren(...children){this.children=children},setAttribute(){}} }
  const elements=Object.fromEntries(['devices-note','devices-summary','devices-list'].map(id=>[id,elem('div')]))
  const ctx=vm.createContext({devicesGeneration:0,csrf:'session',currentAppRoute:'devices',$:id=>elements[id],node:elem,document:{createElementNS:(_,tag)=>elem(tag)},appendLine:(where,k,v)=>where.append(elem('div',k+' '+v)),api})
  vm.runInContext(code,ctx)
  const texts=el=>[el.textContent,...el.children.flatMap(texts)].join(' ')
  return {ctx,elements,texts,run:()=>vm.runInContext('devicesRefresh()',ctx)}
}
const data={applications:[{_id:'sentinela',name:'Uai Sentinela'}],devices:[{label:'Meu telefone',appId:'sentinela',status:'recente',report:{pending:0,appVersion:'1.0'},telemetry:{batteryPercent:0,charging:false,batteryTemperatureC:30,network:'wifi',serverTime:'2026-12-07T10:00:00Z'},alerts:[]},{label:'Revogado',appId:'sentinela',status:'revogado',revokedAt:1,report:{pending:12,appVersion:'segredo'},telemetry:{batteryPercent:99},alerts:[]}]}
test('grade de 12 módulos em três colunas e rota administrativa dedicada',()=>{
  const modules=html.split('id="page-modules"')[1].split('id="page-sync"')[0]
  assert.equal((modules.match(/class="module-tile/g)||[]).length,12)
  assert.match(css,/#page-modules \.module-grid-compact\{grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/)
  assert.match(html,/id="page-devices"/);assert.match(js,/if \(route === 'devices'\) void devicesRefresh\(\)/)
  assert.match(js,/if \(currentAppRoute === 'devices' && route !== 'devices'\) devicesClear\(\)/)
})
test('renderiza valores zero e oculta dados de vínculo revogado',async()=>{
  const t=setup(async(url,method)=>{assert.equal(url,'/api/sync/admin/overview');assert.equal(method,'GET');return data});await t.run()
  const out=t.texts(t.elements['devices-list']);assert.match(out,/Uai Sentinela/);assert.match(out,/0%/);assert.match(out,/Wi-Fi/);assert.match(out,/Não carregando/);assert.doesNotMatch(out,/99%|segredo/)
  assert.match(t.texts(t.elements['devices-summary']),/Vínculos listados 2/)
})
test('estado vazio e falha de conexão sem mostrar contadores antigos',async()=>{
  const empty=setup(async()=>({applications:[],devices:[]}));await empty.run();assert.match(empty.texts(empty.elements['devices-list']),/Nenhum aparelho/)
  const err=setup(async()=>{throw Error('Atlas indisponível')});await err.run();assert.match(err.elements['devices-note'].textContent,/Atlas indisponível/);assert.equal(err.elements['devices-list'].children.length,0)
})
test('descarta respostas antigas ao sair da página ou trocar sessão',async()=>{
  for(const action of ["currentAppRoute='sync'; devicesClear()","csrf='outra'; devicesClear()","devicesClear()"]){
    let resolve;const t=setup(()=>new Promise(r=>resolve=r));const pending=t.run();vm.runInContext(action,t.ctx);resolve(data);await pending;assert.equal(t.elements['devices-list'].children.length,0)
  }
})
