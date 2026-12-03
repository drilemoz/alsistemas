import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const source=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8')
const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8')
const snippet=source.slice(source.indexOf('function institutionalRenderState(state)'),source.indexOf('let institutionalStatusGeneration'))
function run(state,busy=false){
 const elements=new Map();const $=id=>{if(!elements.has(id))elements.set(id,{hidden:false,disabled:false,dataset:{},replaceChildren(...children){this.children=children}});return elements.get(id)}
 const node=(tag,text)=>({tag,text});const appendLine=()=>{}
 new Function('$','node','appendLine','institutionalBusy',snippet+'\nreturn institutionalRenderState')($,node,appendLine,busy)(state)
 return {action:['prepare','publish','migrate'].filter(x=>!$('institutional-'+x).hidden),summary:$('institutional-summary').children[0].text,disabled:['prepare','publish','migrate'].every(x=>$('institutional-'+x).disabled)}
}
const base={runtime:true,conflict:false,certificate:false,configured:false,prepared:false}
test('portal: apenas a próxima ação válida, sem contornar bloqueios',()=>{
 for(const [state,action,summary] of [[base,['prepare'],'Publicação pendente'],[{...base,prepared:true},['publish'],'Pronto para publicar'],[{...base,certificate:true},['publish'],'Pronto para publicar'],[{...base,conflict:true,certificate:true,migrationProject:'portal'},['migrate'],'Pronto para migrar'],[{...base,conflict:true,certificate:true},[],'Domínio ocupado'],[{...base,conflict:true,migrationProject:'portal'},[],'Domínio ocupado'],[{...base,configured:true,certificate:true},[],'Portal configurado'],[{...base,runtime:false},[],'Portal interno indisponível']]){
 const result=run(state);assert.deepEqual(result.action,action);assert.equal(result.summary,summary)
 }
 assert.equal(run(base,true).disabled,true)
})
test('portal: endereço, diagnóstico e edição separados; apresentação multilinha',()=>{
 assert.match(html,/id="institutional-public-link"[^>]*href="https:\/\/alsistemas\.iguatama\.online"/)
 assert.match(html,/<details id="institutional-diagnostics">/)
 assert.match(html,/<details id="institutional-editor">/)
 assert.match(html,/<textarea name="description" rows="4"/)
})
