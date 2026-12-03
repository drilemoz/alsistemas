import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import os from 'node:os'
import path from 'node:path'
const app=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8')
const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8')
const css=fs.readFileSync(new URL('../public/style.css',import.meta.url),'utf8')
function fixture(){
 const elements=new Map(),fields=new Map();function el(){return {value:'',type:'password',disabled:false,open:true,hidden:false,textContent:'',events:{},attrs:{},classList:{toggle(){}},setAttribute(k,v){this.attrs[k]=v},querySelector(){return this.use??=el()},addEventListener(n,fn){this.events[n]=fn},replaceChildren(){},reset(){},focus(){},select(){}}}
 const $=id=>{if(!elements.has(id))elements.set(id,el());return elements.get(id)}
 const form=$('vault-config');form.elements={namedItem(n){if(!fields.has(n))fields.set(n,el());return fields.get(n)}};form.querySelector=()=>$('vault-save-connection');$('vault-mode').value='atlas'
 const provider=$('vault-credential');provider.elements=form.elements
 let apiImpl=async()=>{throw Error('Falha de status')}
 const ctx=vm.createContext({$,api:(...args)=>apiImpl(...args),clearTimeout(){},setTimeout(){},confirmAction:async()=>true,FormData:class {constructor(){return [['cluster','example.mongodb.net/'],['username','test'],['password',form.elements.namedItem('password').value]]}},appendLine(){},currentAppRoute:'none'})
 vm.runInContext(app.slice(app.indexOf('const vaultDialog='),app.indexOf('let githubPage='))+app.slice(app.indexOf("for(const id of ['vault-refresh','vault-refresh-provider'])"),app.indexOf('// Ações autenticadas')),ctx)
 return {$,form,fields,setApi(fn){apiImpl=fn},refresh:()=>vm.runInContext('vaultRefresh()',ctx),submit:()=>form.events.submit({preventDefault(){}})}
}
test('Atlas ações na mesma grade e visibilidade local sem submissão',()=>{
 assert.match(html,/<div class="vault-connection-actions"><button id="vault-save-connection" type="submit">[^]*?id="vault-refresh"[^]*?<\/div>/)
 assert.match(css,/\.vault-connection-actions\{display:grid;grid-template-columns:minmax\(0,1.65fr\) minmax\(0,1fr\)/)
 for(const id of ['vault-password-toggle','vault-uri-toggle'])assert.match(html,new RegExp(`<button type="button"[^>]*id="${id}"`))
 const f=fixture();f.$('vault-password-toggle').events.click();assert.equal(f.form.elements.namedItem('password').type,'text');assert.equal(f.$('vault-password-toggle').attrs['aria-pressed'],'true');f.$('vault-password-toggle').events.click();assert.equal(f.form.elements.namedItem('password').type,'password')
})
test('status com erro ou driver ausente não deixa Testar e salvar desabilitado',async()=>{
 const f=fixture();await f.refresh();assert.equal(f.$('vault-save-connection').disabled,false);assert.match(f.$('vault-connection-status').textContent,/Falha de status/)
 f.setApi(async url=>url.endsWith('/status')?{driver:false,configured:false}:{busy:false,activeState:'inactive'});await f.refresh();assert.equal(f.$('vault-save-connection').disabled,false);assert.equal(f.$('vault-driver-box').hidden,false);assert.match(f.$('vault-connection-status').textContent,/Driver MongoDB/)
})
test('falha de teste preserva senha, sucesso limpa senha; verificação não altera os campos',async()=>{
 const f=fixture();const password=f.form.elements.namedItem('password');password.value='fake-secret';f.setApi(async()=>{throw Error('Teste recusado')});await f.submit();assert.equal(password.value,'fake-secret');assert.equal(password.type,'password');assert.equal(f.$('vault-save-connection').disabled,false);assert.match(f.$('vault-connection-status').textContent,/recusado/)
 f.setApi(async(url,method,payload)=>{if(method==='POST'){assert.equal(payload.password,'fake-secret');return {configured:true,connected:true}}if(url.endsWith('/status'))return {driver:true,configured:true};return []});await f.submit();assert.equal(password.value,'');assert.match(f.$('vault-feedback').textContent,/salva com sucesso/);assert.equal(f.$('vault-save-connection').disabled,false)
})
test('driver ausente gera diagnóstico explícito; erros Atlas não retornam segredos',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'als-atlas313-'));process.env.ALS_DATA_DIR=dir
 try{const {createVault}=await import('../src/vault/index.js');const input={cluster:'example.mongodb.net/',username:'test',password:'fake-secret'};await assert.rejects(createVault({driverReady:()=>false}).configure(input),/Driver MongoDB indisponível/);const vault=createVault({driverReady:()=>true,clientFactory:()=>({async connect(){throw Object.assign(Error('fake-secret'),{code:18})},async close(){}})});await assert.rejects(vault.configure(input),e=>/Autenticação recusada/.test(e.message)&&!e.message.includes('fake-secret'));assert.equal(fs.existsSync(path.join(dir,'api-vault-mongo.json')),false)}finally{fs.rmSync(dir,{recursive:true,force:true})}
})
