import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import '../public/terminal-screen.js'
const {summary,preferences,History}=globalThis.ALTerminalView
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8')
test('resumo pt-BR usa métricas estruturadas, não confunde ausência com zero',()=>{
 const facts=Object.fromEntries(summary({hostname:'ip-example',uptimeSeconds:4*86400+23*3600+3*60,loadAverage:[.11,.11,.05],cpuCount:2,ram:{available:1024**3,total:2*1024**3},disk:{free:null,total:25*1024**3},services:{nginx:'active','php8.3-fpm':'failed',mariadb:'inactive/unknown'}}))
 assert.equal(facts.Servidor,'ip-example');assert.equal(facts['Tempo ligado'],'4 dias, 23 horas, 3 minutos');assert.equal(facts['Carga média (1 / 5 / 15 min)'],'0,11 / 0,11 / 0,05');assert.equal(facts['RAM disponível'],'1,0 GiB de 2,0 GiB');assert.equal(facts['Disco livre'],'Indisponível');assert.equal(facts.Nginx,'Ativo');assert.equal(facts['PHP-FPM'],'Falha');assert.equal(facts.MariaDB,'Indisponível')
 assert.equal(Object.fromEntries(summary(null))['Tempo ligado'],'Indisponível')
 assert.equal(Object.fromEntries(summary({uptimeSeconds:0,loadAverage:[0,0,0]}))['Tempo ligado'],'Menos de 1 minuto')
 assert.equal(Object.fromEntries(summary({loadAverage:[0,null,0]}))['Carga média (1 / 5 / 15 min)'],'Indisponível')
})
test('preferências só permitem valores locais conhecidos',()=>{
 assert.deepEqual(preferences({mode:'raw',font:11,secret:'ignore'}),{mode:'raw',font:11});assert.deepEqual(preferences({mode:'<script>',font:'16'}),{mode:'simple',font:13});assert.deepEqual(preferences(null),{mode:'simple',font:13})
})
test('histórico limitado, deduplicado, pesquisável e removível',()=>{
 const h=new History();for(let i=0;i<40;i++)h.add('echo '+i);assert.equal(h.items.length,30);assert.equal(h.items.at(-1),'echo 10');h.add('echo 20');assert.equal(h.items[0],'echo 20');assert.equal(h.items.length,30);assert.deepEqual(h.search('ECHO 20'),['echo 20']);h.add(' ');h.add('a'.repeat(2001));assert.equal(h.items[0],'echo 20');h.clear();assert.deepEqual(h.search(''),[])
})
test('modo simplificado é independente da saída, preferências não gravam comandos',()=>{
 const a=read('public/app.js'),h=read('public/index.html'),c=read('public/style.css')
 for(const id of ['terminal-mode-simple','terminal-mode-raw','terminal-friendly','terminal-summary-refresh','terminal-summary-data','terminal-font','terminal-expand','terminal-history-search','terminal-history-list','terminal-history-use','terminal-history-forget'])assert.match(h,new RegExp(`id="${id}"`))
 assert.match(a,/function terminalAppend\(raw\)\{if\(raw\)\{terminalScreen.write\(raw\);terminalScreen.render/)
 assert.match(a,/api\('\/api\/monitor','GET'/);assert.match(a,/localStorage.setItem\(terminalPreferenceKey,JSON.stringify\(terminalPrefs\)\)/);assert.doesNotMatch(a,/localStorage.setItem\([^\n]*terminalHistory/)
 assert.match(a,/await terminalSend\(value\+'\\n'\)&&g===terminalGeneration&&id===terminalId/)
 assert.match(a,/terminal-font'\).disabled=active\|\|terminalBusy/);assert.match(c,/\.terminal-panel \[hidden\]\{display:none!important\}/)
 assert.match(a,/terminalStopInput\(\)\{[^\n]*terminalForgetHistory\(\)/)
})
