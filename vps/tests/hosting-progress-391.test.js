import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const source=fs.readFileSync(new URL('../public/hosting.js',import.meta.url),'utf8')
const code=source.slice(source.indexOf('function hpUpload('),source.indexOf('async function hpInspectZip('))

test('upload de hospedagem exibe progresso real e distingue processamento do servidor',async()=>{
  let xhr,now=0
  const feedback=[]
  const progress={value:0,removeAttribute(key){assert.equal(key,'value');delete this.value}}
  class XHR {
    constructor(){xhr=this;this.upload={}}
    open(method,url){assert.equal(method,'POST');assert.equal(url,'memorias/inspect')}
    setRequestHeader(){}
    send(file){assert.equal(file.size,70*1024*1024)}
  }
  const context=vm.createContext({XMLHttpRequest:XHR,hpApi:(name,route)=>name+route,csrf:'fixture',performance:{now:()=>now},projectReadableSize:n=>(n/1024/1024)+' MiB',hpFeedback:(...args)=>feedback.push(args)})
  vm.runInContext(code,context)
  const pending=context.hpUpload('memorias',{size:70*1024*1024},progress,()=>true,true)
  assert.equal(progress.value,0)
  assert.match(feedback.at(-1)[1],/0%/)
  now=35000
  xhr.upload.onprogress({loaded:35*1024*1024})
  assert.equal(progress.value,50)
  assert.match(feedback.at(-1)[3],/35 MiB de 70 MiB · 1 MiB\/s/)
  assert.match(feedback.at(-1)[3],/Restante estimado: 0 min 35 s/)
  xhr.upload.onload()
  assert.equal(progress.value,undefined)
  assert.match(feedback.at(-1)[1],/Verificando integridade/)
  assert.match(feedback.at(-1)[3],/Envio 100%/)
  xhr.status=200
  xhr.responseText=JSON.stringify({ok:true,publishable:true,zipVerified:true,files:3})
  xhr.onload()
  assert.equal((await pending).zipVerified,true)
})
