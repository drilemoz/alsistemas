import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const read = name => fs.readFileSync(new URL('../public/'+name,import.meta.url),'utf8')
const html=read('index.html'),css=read('style.css'),js=read('app.js')
const code=js.slice(js.indexOf('let devicesSnapshot = null'),js.indexOf("$('devices-refresh').addEventListener"))
function setup(api) {
  function elem(tag,text='',className='') { return {tag,textContent:text,className,children:[],append(...children){this.children.push(...children)},replaceChildren(...children){this.children=children},setAttribute(k,v){this[k]=v},focus(){},open:false,addEventListener(event,fn){this["on"+event]=fn},showModal(){this.open=true},close(){this.open=false;this.onclose?.()}} }
  const elements=Object.fromEntries(['devices-note','devices-summary','devices-list','devices-detail','devices-detail-dialog','devices-detail-title','devices-detail-subtitle','devices-query','devices-filter','devices-count','devices-filters','devices-search-toggle','devices-filter-open','devices-filter-dialog','devices-refresh','devices-filter-reset'].map(id=>[id,elem('div')]))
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
  const out=t.texts(t.elements['devices-list']);assert.match(out,/Uai Sentinela/);assert.match(out,/0%/);assert.match(out,/Wi-Fi/);assert.doesNotMatch(out,/Não carregando|Temperatura|Versão do aplicativo/);assert.doesNotMatch(out,/99%|segredo/)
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

function find(el,label){if(el.textContent===label||el.title===label)return el;for(const child of el.children){const found=find(child,label);if(found)return found}}
test('pesquisa sem acentos, filtros e resumo global preservado',async()=>{
  const t=setup(async()=>data);await t.run();t.elements['devices-query'].value='SENTINÉLA';t.elements['devices-filter'].value='recente';vm.runInContext('devicesRender(devicesSnapshot)',t.ctx);assert.match(t.elements['devices-count'].textContent,/1 de 2/);assert.doesNotMatch(t.texts(t.elements['devices-list']),/Revogado/);assert.match(t.texts(t.elements['devices-summary']),/Vínculos listados 2/);t.elements['devices-query'].value='não existe';vm.runInContext('devicesRender(devicesSnapshot)',t.ctx);assert.match(t.texts(t.elements['devices-list']),/Nenhum vínculo corresponde/);
})
test('detalhe autorizado consulta histórico sob demanda; voltar descarta resposta pendente',async()=>{
  let resolve, calls=0;const t=setup(async(url)=>{calls++;if(url.endsWith('overview'))return data;assert.match(url,/history\?deviceId=11111111111111111111111111111111/);return new Promise(r=>resolve=r)});await t.run();find(t.elements['devices-list'],'Ver detalhes').onclick();const detail=t.elements['devices-detail'];assert.equal(calls,1);assert.match(t.texts(detail),/0%/);assert.match(t.texts(detail),/Memória e armazenamento/);const request=find(detail,'Consultar histórico').onclick();assert.equal(calls,2);vm.runInContext('devicesCloseDetail()',t.ctx);resolve({limit:50,items:[{state:'sincronizado',sequence:9}]});await request;assert.equal(detail.children.length,0);assert.equal(t.elements['devices-detail-dialog'].open,false);assert.equal(t.elements['devices-list'].hidden,false);
})
test('detalhe de revogado não expõe telemetria ou permite histórico',async()=>{
  const t=setup(async()=>data);await t.run();find(t.elements['devices-list'].children[1],'Ver detalhes').onclick();const out=t.texts(t.elements['devices-detail']);assert.doesNotMatch(out,/99%|segredo|Consultar histórico/);assert.match(out,/vínculo inativo/);
})
test('histórico exibe sequência e contadores existentes, inclusive zero',async()=>{
  const t=setup(async(url)=>url.endsWith('overview')?data:{limit:50,items:[{serverTime:'2026-12-07T10:00:00Z',sequence:1,state:'ok',sent:0,received:2,pending:0}]});await t.run();find(t.elements['devices-list'],'Ver detalhes').onclick();await find(t.elements['devices-detail'],'Consultar histórico').onclick();assert.match(t.texts(t.elements['devices-detail']),/0 \/ 2 \/ 0/);
})
test('categorias individuais em três colunas, uma seção visível por vez',async()=>{
 const t=setup(async()=>data);await t.run();find(t.elements['devices-list'],'Ver detalhes').onclick();const detail=t.elements['devices-detail'];const panels=detail.children.find(x=>x.className==='device-category-panels');const categories=detail.children.find(x=>x.className==='device-category-grid');assert.equal(categories.children.length,11);assert.equal(panels.children.filter(x=>!x.hidden).length,1);assert.match(t.texts(panels.children.find(x=>!x.hidden)),/Informações do vínculo/);categories.children.find(x=>find(x,'Diagnóstico')).onclick();assert.equal(panels.children.filter(x=>!x.hidden).length,1);assert.match(t.texts(panels.children.find(x=>!x.hidden)),/Diagnóstico de sincronização/);assert.match(css,/\.device-category-grid\{display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/)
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

test('pop-up preserva lista, busca e filtro; detalhes permanecem sob demanda',async()=>{
 const t=setup(async()=>data);await t.run();t.elements['devices-query'].value='telefone';t.elements['devices-filter'].value='recente';vm.runInContext('devicesSearchOpen=true;devicesRender(devicesSnapshot)',t.ctx)
 const list=t.elements['devices-list'];const card=list.children[0];find(card,'Ver detalhes').onclick();assert.equal(t.elements['devices-detail-dialog'].open,true);assert.equal(list.hidden,false);assert.equal(t.elements['devices-detail-title'].textContent,'Meu telefone');assert.match(t.texts(t.elements['devices-detail']),/Não carregando/);assert.match(t.texts(t.elements['devices-detail']),/Conexão informada/);assert.doesNotMatch(t.texts(card),/Não carregando|Amostra recebida|Pendentes/);assert.match(t.texts(card),/0%/);vm.runInContext('devicesCloseDetail()',t.ctx);assert.equal(t.elements['devices-query'].value,'telefone');assert.equal(t.elements['devices-filter'].value,'recente');assert.equal(list.children[0],card);assert.equal(t.elements['devices-detail-title'].textContent,'Detalhes do vínculo')
 assert.match(html,/id="devices-detail-dialog" class="panel-popup device-detail-popup" data-panel-popup/)
})
test('resposta histórica após fechamento nativo não altera conteúdo; sair limpa diálogo',async()=>{
 let resolve;const t=setup(async url=>url.endsWith('overview')?data:new Promise(r=>resolve=r));await t.run();find(t.elements['devices-list'],'Ver detalhes').onclick();const detail=t.elements['devices-detail'];const pending=find(detail,'Consultar histórico').onclick();t.elements['devices-detail-dialog'].close();resolve({limit:50,items:[{sequence:77,pending:0}]});await pending;assert.doesNotMatch(t.texts(detail),/#77/);vm.runInContext('devicesClear()',t.ctx);assert.equal(detail.children.length,0);assert.equal(t.elements['devices-detail-subtitle'].textContent,'')
})
test('vínculo inativo não contabiliza alertas nem mostra métricas antigas',async()=>{
 const rows=structuredClone(data);rows.devices[1].alerts=['low_battery'];const t=setup(async()=>rows);await t.run();assert.match(t.texts(t.elements['devices-summary']),/Alertas 0/);assert.doesNotMatch(t.texts(t.elements['devices-list'].children[1]),/99%|Bateria|Alertas/);t.elements['devices-filter'].value='alerts';vm.runInContext('devicesRender(devicesSnapshot)',t.ctx);assert.match(t.elements['devices-count'].textContent,/0 de 2/)
})

test('indicadores filtram localmente, preservam pesquisa e voltam a todos',async()=>{
 const rows=structuredClone(data);rows.devices[0].alerts=['low_battery','sync_error'];let calls=0;const t=setup(async()=>{calls++;return rows});await t.run();t.elements['devices-query'].value='telefone';vm.runInContext('devicesRender(devicesSnapshot)',t.ctx);
 const summary=t.elements['devices-summary'];const stat=()=>summary.children.find(x=>x['data-device-filter']==='alerts');assert.equal(stat()['data-alert'],'true');stat().onclick();assert.equal(t.elements['devices-filter'].value,'alerts');assert.equal(stat()['aria-pressed'],'true');assert.equal(t.elements['devices-query'].value,'telefone');assert.match(t.elements['devices-count'].textContent,/1 de 2/);stat().onclick();assert.equal(t.elements['devices-filter'].value,'all');assert.equal(calls,1);
})
test('atalhos de cartão abrem a categoria correta e explicam alertas sem nova consulta',async()=>{
 const rows=structuredClone(data);rows.devices[0].alerts=['low_battery','no_recent_report','sync_error','__proto__'];let calls=0;const t=setup(async()=>{calls++;return rows});await t.run();const card=t.elements['devices-list'].children[0];const metrics=card.children.find(x=>x.className==='device-metrics');const activePanel=()=>t.elements['devices-detail'].children.find(x=>x.className==='device-category-panels').children.find(x=>!x.hidden);
 for(const [i,label] of [[0,/Carga/],[1,/Conexão informada/],[2,/Bateria baixa/]]){metrics.children[i].onclick();assert.match(t.texts(activePanel()),label);vm.runInContext('devicesCloseDetail()',t.ctx)}
 metrics.children[2].onclick();assert.match(t.texts(activePanel()),/até 15%/);assert.match(t.texts(activePanel()),/não significa que o aparelho esteja desligado/);assert.match(t.texts(activePanel()),/Aviso não reconhecido/);assert.equal(calls,1)
})
test('tons de estado, data da consulta, amostra e orientação autorizada',async()=>{
 const rows=structuredClone(data);rows.devices[0].status='sem comunicação';rows.devices[0].lastSeen=rows.devices[0].telemetry.serverTime;const t=setup(async()=>rows);await t.run();const [active,revoked]=t.elements['devices-list'].children;assert.equal(find(active,'Sem comunicação')['data-tone'],'late');assert.equal(revoked.children[0].children[1].children.find(x=>x.className==='pill device-status')['data-tone'],'inactive');assert.match(t.texts(active),/Relatório e amostra/);assert.match(t.elements['devices-note'].textContent,/Consulta: .*Dados declarados/);find(active,'Ver detalhes').onclick();assert.match(t.texts(t.elements['devices-detail']),/Aplicativo cadastrado sentinela/);assert.match(t.texts(t.elements['devices-detail']),/Integração com aplicativos/);assert.match(t.texts(t.elements['devices-detail']),/localização compartilhada/)
})
test('atualização desabilitada durante consulta; falha não deixa dados ou botão bloqueado',async()=>{
 let reject;const t=setup(()=>new Promise((_,r)=>reject=r));const request=t.run();assert.equal(t.elements['devices-refresh'].disabled,true);reject(Error('Falha'));await request;assert.equal(t.elements['devices-refresh'].disabled,false);assert.equal(t.elements['devices-summary'].children.length,0);assert.match(t.elements['devices-note'].textContent,/Falha/)
})
test('limpeza de pesquisa sem resultados e indicação do limite da consulta',async()=>{
 const rows=structuredClone(data);rows.devices=Array.from({length:200},(_,i)=>({...rows.devices[0],_id:String(i),label:'Telefone '+i}));const t=setup(async()=>rows);await t.run();assert.match(t.elements['devices-count'].textContent,/Limite da consulta/);t.elements['devices-query'].value='ausente';t.elements['devices-filter'].value='alerts';vm.runInContext('devicesRender(devicesSnapshot)',t.ctx);find(t.elements['devices-list'],'Limpar pesquisa e filtro').onclick();assert.equal(t.elements['devices-query'].value,'');assert.equal(t.elements['devices-filter'].value,'all');assert.equal(t.elements['devices-list'].children.length,200);assert.match(css,/@media\(min-width:900px\).*devices-list\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/)
})

test('recursos e localização são carregados apenas sob demanda; zero permanece válido',async()=>{
 let calls=0;const t=setup(async url=>{calls++;if(url.endsWith('overview'))return data;if(url.endsWith('category=resources'))return {sample:{ramTotalBytes:1073741824,ramAvailableBytes:0,storageTotalBytes:null,storageAvailableBytes:null,cpuCores:8,cpuModel:null,serverTime:'2026-12-03T00:00:00Z'}};assert.match(url,/category=location$/);return {sample:{latitude:0,longitude:0,accuracyM:0,measuredAt:'2026-12-03T00:00:00Z',serverTime:'2026-12-03T00:00:00Z'}}});await t.run();find(t.elements['devices-list'],'Ver detalhes').onclick();assert.equal(calls,1);const detail=t.elements['devices-detail'];await find(detail,'Consultar recursos').onclick();assert.match(t.texts(detail),/RAM em uso 100%/);await find(detail,'Consultar localização').onclick();assert.match(t.texts(detail),/Latitude 0/);assert.match(t.texts(detail),/Precisão 0 m/);assert.equal(find(detail,'Abrir no OpenStreetMap').rel,'noopener noreferrer');assert.equal(calls,3)
});

test('aplicativos e bateria detalhada sob demanda, filtro local e corrente negativa',async()=>{
 let calls=0;const t=setup(async url=>{calls++;if(url.endsWith('overview'))return data;if(url.endsWith('category=applications'))return {sample:{items:[{packageName:'org.example.alpha',label:'Alfa',versionName:'1',versionCode:0},{packageName:'org.example.beta',label:'Beta',versionName:null,versionCode:null}],truncated:true,serverTime:'2026-12-03T00:00:00Z'}};assert.match(url,/category=batteryDetails$/);return {sample:{voltageMv:4000,currentUa:-250000,chargeCounterUah:0,health:'good',source:'none',status:'discharging',technology:null,serverTime:'2026-12-03T00:00:00Z'}}});await t.run();find(t.elements['devices-list'],'Ver detalhes').onclick();const detail=t.elements['devices-detail'];assert.equal(calls,1);await find(detail,'Consultar aplicativos').onclick();assert.match(t.texts(detail),/Lista parcial/);assert.match(t.texts(detail),/Código da versão 0/);const search=(function walk(el){return el.tag==='input'&&el.type==='search'?el:el.children.map(walk).find(Boolean)})(detail);search.value='beta';search.oninput();assert.doesNotMatch(t.texts(detail),/org.example.alpha/);assert.match(t.texts(detail),/1 de 2 aplicativos/);await find(detail,'Consultar detalhes da bateria').onclick();assert.match(t.texts(detail),/Corrente instantânea -250 mA/);assert.match(t.texts(detail),/0 mAh/);assert.equal(calls,3)
});

test('rede detalhada e gráficos de recursos consultados separadamente; valores zero e negativos',async()=>{
 let calls=0;const t=setup(async url=>{calls++;if(url.endsWith('overview'))return data;if(url.endsWith('category=networkDetails'))return {sample:{transport:'wifi',validated:false,metered:null,signalLevel:0,downstreamKbps:0,upstreamKbps:1200,serverTime:'2026-12-03T00:00:00Z'}};assert.match(url,/category=healthHistory$/);return {sample:{items:[{serverTime:'2026-12-03T00:00:00Z',batteryPercent:0,batteryTemperatureC:-1,ramUsedPercent:50,storageUsedPercent:100}]}}});await t.run();find(t.elements['devices-list'],'Ver detalhes').onclick();const detail=t.elements['devices-detail'];assert.equal(calls,1);await find(detail,'Consultar detalhes de rede').onclick();assert.match(t.texts(detail),/Internet validada pelo sistema Não/);assert.match(t.texts(detail),/Nível de sinal 0 \/ 4/);assert.match(t.texts(detail),/Estimativa de download 0 Mbps/);await find(detail,'Consultar histórico de recursos').onclick();assert.match(t.texts(detail),/Todas as 1 amostras/);assert.match(t.texts(detail),/RAM em uso 50%/);assert.match(t.texts(detail),/Temperatura da bateria -1 °C/);assert.equal(calls,3)
});

test('preferências de alertas salvam por vínculo e intervalo autorizado é consultado sob demanda',async()=>{
 const rows=structuredClone(data);rows.devices[0].alertPreferences={lowBattery:true,lateReport:true,syncError:false,batteryThreshold:25,lateMinutes:60};let posted;
 const t=setup(async(url,method,payload)=>{if(url.endsWith('overview'))return rows;if(url.endsWith('category=syncPolicy'))return {sample:{intervalMinutes:30,shared:{telemetry:true},serverTime:'2026-12-07T10:00:00Z'}};assert.equal(method,'POST');assert.match(url,/alert-preferences$/);posted=payload;return {}});await t.run();find(t.elements['devices-list'],'Ver detalhes').onclick();const detail=t.elements['devices-detail'];await find(detail,'Consultar compartilhamento e intervalo').onclick();assert.match(t.texts(detail),/Intervalo declarado 30 min/);assert.match(t.texts(detail),/Localização Não compartilhado/);await find(detail,'Salvar alertas').onclick();assert.equal(posted.batteryThreshold,25);assert.equal(posted.syncError,false);assert.match(t.elements['devices-note'].textContent,/Preferências de alertas salvas/);
});
test('avisos de novos alertas apenas entre consultas sucessivas',async()=>{
 let rows=structuredClone(data);const t=setup(async()=>rows);await t.run();assert.doesNotMatch(t.elements['devices-note'].textContent,/novo\(s\)/);rows=structuredClone(data);rows.devices[0].alerts=['sync_error'];await t.run();assert.match(t.elements['devices-note'].textContent,/1 novo\(s\)/);await t.run();assert.doesNotMatch(t.elements['devices-note'].textContent,/novo\(s\)/);
});

test('diagnóstico sob demanda com verificação de atraso e encerramento seguro do diálogo',async()=>{
 let calls=0,resolve;const result={protocol:1,checkedAt:'2026-12-07T10:11:00Z',link:'active',communication:'late',lastSeen:'2026-12-07T10:00:00Z',ageSeconds:660,intervalMinutes:30,reportState:'ok',appVersion:'1.0',sequence:7,pending:2,checks:[{code:'report',status:'warning'},{code:'interval',status:'ok'},{code:'pending',status:'warning'}]};
 const t=setup(async url=>{calls++;if(url.endsWith('overview'))return data;assert.match(url,/admin\/diagnosis\?deviceId=/);if(calls===2)return result;return new Promise(r=>resolve=r)});await t.run();find(t.elements['devices-list'],'Ver detalhes').onclick();const detail=t.elements['devices-detail'];assert.equal(calls,1);await find(detail,'Atualizar diagnóstico').onclick();assert.match(t.texts(detail),/Intervalo declarado 30 min/);assert.match(t.texts(detail),/Intervalo declarado — OK/);assert.match(t.texts(detail),/Recebimento — Verificar/);assert.match(t.texts(detail),/Sequência 7/);const request=find(detail,'Atualizar diagnóstico').onclick();t.elements['devices-detail-dialog'].close();resolve({...result,sequence:99});await request;assert.doesNotMatch(t.texts(detail),/Sequência 99/);
});
