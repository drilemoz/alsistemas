import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const read=name=>fs.readFileSync(new URL('../public/'+name,import.meta.url),'utf8')
const html=read('index.html'),app=read('app.js'),css=read('style.css')
test('configuração do GitHub abre o cofre comum e ações preservam nomes acessíveis',()=>{
 assert.match(html,/id="github-config"[^>]+aria-label="Configurar conexão GitHub"/)
 assert.match(app,/\$\('github-config'\)\.addEventListener\('click',\(\)=>openProvider\('github'\)\)/)
 assert.match(html,/id="vault-provider-edit"[^>]+aria-label="Alterar credencial"/)
 assert.match(html,/<details id="vault-provider-history-details" class="provider-disclosure">/)
 assert.match(html,/<details id="vault-provider-danger" class="provider-disclosure">/)
 assert.match(html,/name="secret" type="password" autocomplete="new-password"/)
 assert.match(css,/\.provider-facts\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/)
})
test('credencial: distingue estados e não exibe chave, preserva legado e edição',()=>{
 const elem=(tag='',text='',className='')=>({tag,textContent:text,className,hidden:false,children:[],append(...args){this.children.push(...args)},replaceChildren(){this.children=[]}})
 const items=new Map(),$=id=>{if(!items.has(id))items.set(id,elem());return items.get(id)}
 const ctx=vm.createContext({$,node:elem,iconGraphic:name=>elem('icon',name),vaultCredential:elem(),providerItem:null,providerEditing:false})
 vm.runInContext(app.slice(app.indexOf('function renderProvider(item)'),app.indexOf("$('vault-provider-edit').addEventListener")),ctx)
 const show=item=>{ctx.item=item;vm.runInContext('renderProvider(item)',ctx)}
 const serialized=()=>JSON.stringify([...items.values()]);
 show({configured:true,secret:'fake-private-key',lastCheck:{connected:true,latencyMs:198,checkedAt:'2026-12-07T14:00:00Z'},history:[]});assert.match(serialized(),/Autenticação aceita/);assert.match(serialized(),/198 ms/);assert.doesNotMatch(serialized(),/fake-private-key/)
 show({configured:true,legacy:true,lastCheck:{connected:false}});assert.match(serialized(),/Falha no último teste/);assert.match(serialized(),/Não medida/);assert.equal($('vault-provider-danger').hidden,true)
 show({configured:true});assert.match(serialized(),/Ainda não verificada/);assert.equal($('vault-provider-danger').hidden,false)
 ctx.providerEditing=true;show({configured:true});assert.equal(ctx.vaultCredential.hidden,false);assert.equal($('vault-provider-overview').hidden,true)
 ctx.providerEditing=false;show(null);assert.equal(ctx.vaultCredential.hidden,false);assert.equal($('vault-provider-cancel').hidden,true)
})
