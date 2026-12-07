import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const read = name => fs.readFileSync(new URL('../public/'+name,import.meta.url),'utf8')
const html=read('index.html'),css=read('style.css'),js=read('app.js')
const code=js.slice(js.indexOf('let devicesSnapshot = null'),js.indexOf("$('devices-refresh').addEventListener"))
function setup(api) {
  function elem(tag,text='',className='') { return {tag,textContent:text,className,children:[],append(...children){this.children.push(...children)},replaceChildren(...children){this.children=children},setAttribute(){},focus(){}} }
  const elements=Object.fromEntries(['devices-note','devices-summary','devices-list','devices-detail','devices-query','devices-filter','devices-count','devices-filters','devices-search-toggle','devices-filter-open','devices-filter-dialog','devices-refresh','devices-filter-reset'].map(id=>[id,elem('div')]))
  const ctx=vm.createContext({devicesGeneration:0,csrf:'session',currentAppRoute:'devices',$:id=>elements[id],node:elem,iconGraphic:name=>elem('svg','',name),document:{createElementNS:(_,tag)=>elem(tag)},appendLine:(where,k,v)=>where.append(elem('div',k+' '+v)),api})
  vm.runInContext(code,ctx)
  const texts=el=>[el.textContent,...el.children.flatMap(texts)].join(' ')
  return {ctx,elements,texts,run:()=>vm.runInContext('devicesRefresh()',ctx)}
}
const data={applications:[{_id:'sentinela',name:'Uai Sentinela'}],devices:[{_id:'11111111111111111111111111111111',label:'Meu telefone',appId:'sentinela',status:'recente',report:{pending:0,appVersion:'1.0'},telemetry:{batteryPercent:0,charging:false,batteryTemperatureC:30,network:'wifi',serverTime:'2026-12-07T10:00:00Z'},alerts:[]},{_id:'22222222222222222222222222222222',label:'Revogado',appId:'sentinela',status:'revogado',revokedAt:1,report:{pending:12,appVersion:'segredo'},telemetry:{batteryPercent:99},alerts:[]}]}
test('grade de 17 módulos em três colunas e rota administrativa dedicada',()=>{
  const modules=html.split('id="page-modules"')[1].split('id="page-sync"')[0]
  assert.equal((modules.match(/class="module-tile/g)||[]).length,17)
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

function find(el,label){if(el.textContent===label)return el;for(const child of el.children){const found=find(child,label);if(found)return found}}
test('pesquisa sem acentos, filtros e resumo global preservado',async()=>{
  const t=setup(async()=>data);await t.run();t.elements['devices-query'].value='SENTINÉLA';t.elements['devices-filter'].value='recente';vm.runInContext('devicesRender(devicesSnapshot)',t.ctx);assert.match(t.elements['devices-count'].textContent,/1 de 2/);assert.doesNotMatch(t.texts(t.elements['devices-list']),/Revogado/);assert.match(t.texts(t.elements['devices-summary']),/Vínculos listados 2/);t.elements['devices-query'].value='não existe';vm.runInContext('devicesRender(devicesSnapshot)',t.ctx);assert.match(t.texts(t.elements['devices-list']),/Nenhum vínculo corresponde/);
})
test('detalhe autorizado consulta histórico sob demanda; voltar descarta resposta pendente',async()=>{
  let resolve, calls=0;const t=setup(async(url)=>{calls++;if(url.endsWith('overview'))return data;assert.match(url,/history\?deviceId=11111111111111111111111111111111/);return new Promise(r=>resolve=r)});await t.run();find(t.elements['devices-list'],'Ver detalhes').onclick();const detail=t.elements['devices-detail'];assert.equal(calls,1);assert.match(t.texts(detail),/0%/);assert.match(t.texts(detail),/Memória e armazenamento/);const request=find(detail,'Consultar histórico').onclick();assert.equal(calls,2);find(detail,'Voltar aos aparelhos').onclick();resolve({limit:50,items:[{state:'sincronizado',sequence:9}]});await request;assert.equal(detail.children.length,0);assert.equal(detail.hidden,true);
})
test('detalhe de revogado não expõe telemetria ou permite histórico',async()=>{
  const t=setup(async()=>data);await t.run();find(t.elements['devices-list'].children[1],'Ver detalhes').onclick();const out=t.texts(t.elements['devices-detail']);assert.doesNotMatch(out,/99%|segredo|Consultar histórico/);assert.match(out,/vínculo inativo/);
})
test('histórico exibe sequência e contadores existentes, inclusive zero',async()=>{
  const t=setup(async(url)=>url.endsWith('overview')?data:{limit:50,items:[{serverTime:'2026-12-07T10:00:00Z',sequence:1,state:'ok',sent:0,received:2,pending:0}]});await t.run();find(t.elements['devices-list'],'Ver detalhes').onclick();await find(t.elements['devices-detail'],'Consultar histórico').onclick();assert.match(t.texts(t.elements['devices-detail']),/0 \/ 2 \/ 0/);
})
test('categorias individuais em três colunas, uma seção visível por vez',async()=>{
 const t=setup(async()=>data);await t.run();find(t.elements['devices-list'],'Ver detalhes').onclick();const detail=t.elements['devices-detail'];const panels=detail.children.find(x=>x.className==='device-category-panels');const categories=detail.children.find(x=>x.className==='device-category-grid');assert.equal(categories.children.length,8);assert.equal(panels.children.filter(x=>!x.hidden).length,1);assert.match(t.texts(panels.children.find(x=>!x.hidden)),/Informações do vínculo/);categories.children.find(x=>find(x,'Diagnóstico')).onclick();assert.equal(panels.children.filter(x=>!x.hidden).length,1);assert.match(t.texts(panels.children.find(x=>!x.hidden)),/Diagnóstico de sincronização/);assert.match(css,/\.device-category-grid\{display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/)
})
test('diagnóstico distingue ausência, atraso, erros, pendências e revogação',()=>{
 const t=setup(async()=>data);const diag=d=>JSON.stringify(t.ctx.devicesDiagnosis(d));assert.match(diag({status:'aguardando'}),/Aguardando primeiro relatório/);assert.match(diag({status:'sem comunicação',report:{state:'offline',pending:2}}),/Relatório atrasado/);assert.match(diag({status:'recente',report:{state:'error',pending:0}}),/Erro informado/);assert.match(diag({status:'recente',report:{state:'ok',pending:2}}),/fila local/);assert.match(diag({status:'recente',report:{state:'ok',pending:0}}),/sem pendências/);assert.doesNotMatch(diag({status:'revogado',revokedAt:1,report:{state:'error',pending:999}}),/999|Erro informado/)
})
test('toolbar compacta e ajuda/filtros usam os pop-ups padrão',()=>{
 for(const id of ['devices-search-toggle','devices-filter-open','devices-refresh','devices-manage','devices-help'])assert.match(html,new RegExp('id="'+id+'"[^>]*aria-label='))
 assert.match(html,/id="devices-filter-dialog" class="panel-popup" data-panel-popup/)
 assert.match(html,/data-context-help="devices"/);assert.match(html,/data-help-topic="devices"/)
 assert.match(html,/Isso não comprova presença online/)
 assert.match(css,/\.devices-toolbar \.icon-button\{width:44px/)
})
test('pesquisa recolhida por padrão; filtros preservados ao atualizar e limpos ao sair',async()=>{
 const t=setup(async()=>data);await t.run();assert.equal(t.elements['devices-filters'].hidden,true);assert.equal(t.elements['devices-search-toggle'].disabled,false)
 vm.runInContext('devicesSearchOpen=true',t.ctx);t.elements['devices-query'].value='telefone';t.elements['devices-filter'].value='recente';vm.runInContext('devicesRender(devicesSnapshot)',t.ctx)
 await t.run();assert.equal(t.elements['devices-filters'].hidden,false);assert.equal(t.elements['devices-query'].value,'telefone');assert.equal(t.elements['devices-filter'].value,'recente');assert.match(t.elements['devices-count'].textContent,/1 de 2/)
 vm.runInContext('devicesClear()',t.ctx);assert.equal(t.elements['devices-query'].value,'');assert.equal(t.elements['devices-filter'].value,'all');assert.equal(t.elements['devices-filters'].hidden,true)
})
test('estado vazio mantém gerenciamento e desativa pesquisa e filtro',async()=>{
 const t=setup(async()=>({applications:[],devices:[]}));await t.run();assert.equal(t.elements['devices-search-toggle'].disabled,true);assert.equal(t.elements['devices-filter-open'].disabled,true);assert.ok(find(t.elements['devices-list'],'Gerenciar vínculos'));assert.equal(t.elements['devices-count'].textContent,'')
})
