import test from 'node:test'
import assert from 'node:assert/strict'
import { checkRelease, compareVersion, readReleaseBytes } from '../src/updates.js'
import { lookupProjectRelease } from '../src/project_release.js'
const release = {tag_name:'v2.0.80', assets:[{name:'AL-Sistemas-v2.0.80-VPS.zip'},{name:'update-manifest.json'}]}
const fetchRelease = data => async url => url.endsWith('/releases/latest') ? Response.json(data) : new Response('',{status:404})
test('metadados sem Content-Length são limitados e a leitura é cancelada', async () => {
  let canceled = false
  const response = new Response(new ReadableStream({pull(c){c.enqueue(new Uint8Array(600000))},cancel(){canceled=true}}))
  await assert.rejects(checkRelease('2.0.79', async()=>response, 'owner/repo'), /limite/)
  assert.equal(canceled,true)
})
test('histórico extenso mantém o bloco da versão e README sem baixar tudo', async () => {
  const result = await checkRelease('2.0.79', async url => {
    if(url.endsWith('/releases/latest')) return Response.json(release)
    const first = url.endsWith('/README.md') ? '# Novo README\n' : '## 2.0.80 — Nova\n- correção atual\n## 2.0.79 — antiga\n'
    const text = first + 'texto antigo\n'.repeat(7000)
    return new Response(text,{headers:{'Content-Length':String(Buffer.byteLength(text))}})
  }, 'owner/repo')
  assert.match(result.readme,/Novo README/)
  assert.match(result.changes,/correção atual/)
  assert.doesNotMatch(result.changes,/antiga/)
})
test('release preliminar e metadados inválidos não habilitam atualização',async()=>{
  for(const data of [null,[],{...release,draft:true},{...release,prerelease:true}])
    await assert.rejects(checkRelease('2.0.79',fetchRelease(data),'owner/repo'),/estável/)
  assert.equal(compareVersion('999999999999999999999.0.0','2.0.79'),null)
  assert.equal(compareVersion(null,'2.0.79'),null)
})
test('assets duplicados não habilitam instalação e entradas nulas são ignoradas',async()=>{
  assert.equal((await checkRelease('2.0.79',fetchRelease({...release,assets:[null,...release.assets]}),'owner/repo')).assetsReady,true)
  assert.equal((await checkRelease('2.0.79',fetchRelease({...release,assets:[...release.assets,release.assets[0]]}),'owner/repo')).assetsReady,false)
})
test('leitura compartilhada respeita limites e recusa metadados inválidos do portal', async()=>{
  assert.equal((await readReleaseBytes(new Response('abcd'),3,{prefix:true})).toString(),'abc')
  await assert.rejects(readReleaseBytes(new Response('abcd'),3),/grande/)
  await assert.rejects(lookupProjectRelease('owner/repo',async()=>Response.json(null)),/inválidos/)
  await assert.rejects(lookupProjectRelease('owner/repo',async()=>new Response('x'.repeat(300001))),/grande/)
})
