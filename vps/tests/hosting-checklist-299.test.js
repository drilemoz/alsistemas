import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const ui=fs.readFileSync(new URL('../public/hosting.js',import.meta.url),'utf8')
const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8')
const ctx=vm.createContext({}); vm.runInContext(ui.split('// BEGIN ZIP checklist model\n')[1].split('// END ZIP checklist model')[0],ctx)
const zip={technology:'nextjs',publishable:false,node:'22.x',lockfiles:[],scripts:{build:true,start:true}}
const data={runtime:{runtimes:[{major:22,ready:false},{major:24,ready:true}]},environment:{node:{version:'24.22.2'},npm:{state:'missing'},memory:{availableMiB:1200},storage:{freeMiB:18000}}}
const checks=(z=zip,d=data,status={})=>Array.from(ctx.hpZipChecks(z,d,status))
const get=(rows,name)=>rows.find(r=>r.name===name)
test('Next.js: check individual, runtime independente não herda Node/npm do host',()=>{
 const rows=checks(); assert.equal(get(rows,'Estrutura do ZIP').state,'ok'); assert.equal(get(rows,'package-lock.json').state,'blocked'); assert.match(get(rows,'package-lock.json').help,/instalador administrativo/); assert.equal(get(rows,'Runtime independente').state,'blocked'); assert.equal(get(rows,'RAM disponível').state,'ok'); assert.equal(get(rows,'Script start').state,'ok')
})
test('dados ausentes e scripts vazios não são marcados como confirmados',()=>{
 const rows=checks({...zip,scripts:{start:false}},{}); assert.equal(get(rows,'Script start').state,'blocked'); assert.equal(get(rows,'Script build').state,'unknown'); assert.equal(get(rows,'RAM disponível').state,'unknown'); assert.equal(get(rows,'Runtime independente').state,'unknown')
})
test('lockfile compatível e runtime independente podem estar prontos mesmo sem npm do host',()=>{
 const rows=checks({...zip,lockfiles:['package-lock.json'],preflight:{lockState:'valid',manifestCompatible:true,blockedFiles:0}},{...data,runtime:{runtimes:[{major:22,ready:true}]}}); assert.equal(get(rows,'package-lock.json').state,'ok'); assert.equal(get(rows,'Runtime independente').state,'ok'); assert.equal(get(rows,'Código em área privada').state,'pending')
})
test('preparação exige identidade do ZIP e DNS/HTTPS mostram estado real',()=>{
 const d={...data,candidate:{state:'blocked'}}; assert.equal(get(checks(zip,d),'Código em área privada').state,'pending'); const rows=checks(zip,{...d,selectedPrepared:true},{plan:{domain:'example.org'},dns:{state:'confirmed'},tls:{state:'failed'}}); assert.equal(get(rows,'Código em área privada').state,'ok'); assert.equal(get(rows,'DNS').state,'ok'); assert.equal(get(rows,'HTTPS').state,'blocked')
})
test('HTML não exige Node e análise automática não executa publicação',()=>{
 assert.equal(checks({technology:'static',publishable:true}).length,1); assert.match(ui,/if\(hpFile\) void hpInspectZip\(\)/); assert.match(ui,/submit.hidden = .*hpInspection\?\.publishable !== true/); assert.match(html,/data-hosting-tool="correction"/); const fix=ui.slice(ui.indexOf('function hpShowCorrection'),ui.indexOf('let hpGuideActive')); assert.match(fix,/target\.click\(\)/); assert.doesNotMatch(fix,/\bapi\(/)
})
test('lockfile inválido nunca aparece verde e arquivos privados são detectados antes da preparação',()=>{
 const z={...zip,lockfiles:['package-lock.json'],preflight:{lockState:'invalid',manifestCompatible:false,blockedFiles:1,ignoredFiles:3}}
 const rows=checks(z); assert.equal(get(rows,'package-lock.json').state,'blocked'); assert.equal(get(rows,'Arquivos privados').state,'blocked'); assert.equal(get(rows,'Dependências do manifesto').state,'blocked'); assert.equal(ctx.hpDirectEligible(z),false)
 assert.equal(get(checks({...zip,lockfiles:['package-lock.json']}),'package-lock.json').state,'unknown')
})
test('instalação guiada permite lock ausente somente com manifesto e arquivos verificados',()=>{
 const z={...zip,preflight:{lockState:'missing',manifestCompatible:true,blockedFiles:0,ignoredFiles:3}}
 assert.equal(ctx.hpDirectEligible(z),true)
 assert.equal(ctx.hpDirectEligible({...z,scripts:{build:true,start:false}}),false)
 assert.equal(ctx.hpDirectCommand('al-portal','alsistemas.iguatama.online'),'sudo python3 /usr/local/libexec/node_deploy_cli.py --project al-portal --domain alsistemas.iguatama.online --external')
 assert.equal(ctx.hpDirectCommand('a;id','example.org'),null);assert.equal(ctx.hpDirectCommand('portal','a.org;id'),null)
})
test('publicação automática aparece antes do diagnóstico opcional, com correção executável',()=>{
 const primary=html.indexOf('id="hosting-auto-start"'), diagnostic=html.indexOf('id="hosting-checklist-details"')
 assert.ok(primary>html.indexOf('id="hosting-file"')&&primary<diagnostic)
 assert.match(ui,/if\(hpAutoEligible\(\)\) \{ \$\('hosting-node-prepare'\)\.hidden=true/)
 assert.match(ui,/hpAutoConfirm\(\); return/)
 assert.match(ui,/target\.click\(\)/)
})

test('Node.js genérico aceita start sem build; Vite segue fluxo estático',()=>{
 const z={...zip,technology:'nodejs',scripts:{build:false,start:true},preflight:{lockState:'missing',manifestCompatible:true,blockedFiles:0}}
 assert.equal(ctx.hpDirectEligible(z),true)
 assert.equal(ctx.hpDirectEligible({...z,scripts:{start:false}}),false)
 assert.equal(ctx.hpDirectEligible({...z,technology:'vite'}),false)
 assert.equal(get(checks(z),'Script start').state,'ok')
 assert.equal(get(checks(z),'Script build'),undefined)
 assert.doesNotMatch(ui,/link\.href='https:\/\/alsistemas\.iguatama\.online'/)
})
