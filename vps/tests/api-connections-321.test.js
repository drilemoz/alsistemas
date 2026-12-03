import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {parseEnv,probeProvider} from '../src/vault/provider-connections.js'
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'als-321-'));process.env.ALS_DATA_DIR=dir
const {createVault}=await import('../src/vault/index.js')
const cloud={cloudName:'demo-cloud',apiKey:'fake-key',apiSecret:'fake@secret:1'}
const telegram='123456789:fake_bot_token_123456789'
const fields='CLOUDINARY_CLOUD_NAME=demo-cloud\nCLOUDINARY_API_KEY=fake-key\nCLOUDINARY_API_SECRET=fake@secret:1'
const uri='CLOUDINARY_URL=cloudinary://fake-key:fake%40secret%3A1@demo-cloud'
test('Cloudinary: URI e campos equivalentes, conflitos e entradas incompletas recusados',()=>{
 for(const input of [fields,uri,fields+'\n'+uri])assert.deepEqual(parseEnv(input).entries.cloudinary,cloud)
 for(const input of [fields+'\n'+uri.replace('demo-cloud','other'), 'CLOUDINARY_API_KEY=only',uri.replace('demo-cloud','bad.example.com'),uri+'?endpoint=evil',uri.replace('cloudinary:','https:')]){const parsed=parseEnv(input);assert.equal(parsed.entries.cloudinary,undefined);assert.ok(parsed.invalid.includes('cloudinary'))}
 assert.equal(parseEnv('SUPABASE_MANAGEMENT_API_TOKEN=sb-fake\nTELEGRAM_TOKEN='+telegram+'\nRESEND_API_KEY=re-fake').entries.telegram,telegram)
})
test('probes usam destinos oficiais, não seguem redirects e não executam mutações',async()=>{
 const cases=[['cloudinary',cloud,'https://api.cloudinary.com/v1_1/demo-cloud/ping','Basic '+Buffer.from('fake-key:fake@secret:1').toString('base64'),{status:'ok'}],['supabase','sb-fake','https://api.supabase.com/v1/projects','Bearer sb-fake',[]],['telegram',telegram,`https://api.telegram.org/bot${telegram}/getMe`,undefined,{ok:true,result:{is_bot:true}}],['resend','re-fake','https://api.resend.com/domains','Bearer re-fake',{data:[]}]]
 for(const [p,secret,url,auth,json] of cases){const r=await probeProvider(p,secret,async(u,o)=>{assert.equal(u,url);assert.equal(o.headers.Authorization,auth);assert.equal(o.method,'GET');assert.equal(o.redirect,'error');return Response.json(json)});assert.equal(r.connected,true);assert.ok(!JSON.stringify(r).includes('fake'))}
 let called=false;await assert.rejects(probeProvider('telegram','123:../evil',async()=>{called=true}),/inválido/);await assert.rejects(probeProvider('cloudinary',{...cloud,cloudName:'../evil'},async()=>{called=true}),/inválido/);assert.equal(called,false)
 await assert.rejects(probeProvider('telegram',telegram,async()=>Response.json({ok:false})),/não confirmou/)
 await assert.rejects(probeProvider('cloudinary',cloud,async()=>Response.json({status:'error'})),/não confirmou/)
 await assert.rejects(probeProvider('telegram',telegram,async()=>{throw Object.assign(new Error(telegram),{status:500})}),e=>!e.message.includes(telegram)&&e.status===502)
})
test('cofre: importação, criptografia, histórico, rejeição preserva anterior, exportação e remoção',async()=>{
 const records=new Map();let reject=false;const col={async findOne(q){return structuredClone(records.get(q._id))},async updateOne(q,u){const old=records.get(q._id)||{};const next={...old,_id:q._id,...u.$set};if(u.$push)next.checkHistory=[...u.$push.checkHistory.$each,...(old.checkHistory||[])].slice(0,20);records.set(q._id,next);return {matchedCount:1}},async deleteOne(q){records.delete(q._id)},find(){return {limit(){return {async toArray(){return [...records.values()]}}}}}}
 const v=createVault({driverReady:()=>true,clientFactory:()=>({async connect(){},async close(){},db(){return {async command(){},collection:()=>col}}}),fetcher:async u=>reject?new Response('',{status:403}):Response.json(u.includes('cloudinary')?{status:'ok'}:u.includes('telegram')?{ok:true,result:{is_bot:true}}:{})})
 try{await v.configure({uri:'mongodb+srv://test:fake@cluster.mongodb.net/'});const text=uri+'\nSUPABASE_ACCESS_TOKEN=sb-fake\nTELEGRAM_BOT_TOKEN='+telegram+'\nRESEND_API_KEY=re-fake';const selected=['cloudinary','supabase','telegram','resend'];const preview=await v.importPreview(text);assert.deepEqual(new Set(preview.providers),new Set(selected));assert.ok(!JSON.stringify(preview).includes('fake'));assert.ok((await v.importEnv({text,selected})).results.every(x=>x.saved));assert.equal(records.size,4);assert.ok(!JSON.stringify([...records.values()]).includes('fake'));const before=structuredClone(records.get('cloudinary'));reject=true;await assert.rejects(v.providerSave({provider:'cloudinary',...cloud,apiSecret:'wrong'}),/recusada/);assert.deepEqual(records.get('cloudinary'),before);assert.equal((await v.providerCheck({provider:'cloudinary'})).connected,false);reject=false;assert.equal((await v.providerCheck({provider:'cloudinary'})).connected,true);const overview=await v.providerOverview();assert.ok(overview.every(x=>x.configured));assert.ok(!JSON.stringify(overview).includes('fake'));assert.equal(overview.find(x=>x.provider==='cloudinary').history.length,3);assert.deepEqual(parseEnv(await v.exportEnv()).entries.cloudinary,cloud);assert.equal(parseEnv(await v.exportEnv()).entries.telegram,telegram);await v.providerDisconnect({provider:'cloudinary',confirm:'DESCONECTAR'});assert.equal(parseEnv(await v.exportEnv()).entries.cloudinary,undefined)}finally{fs.rmSync(dir,{recursive:true,force:true})}
})
test('interface contém os quatro serviços, campos condicionais e ajuda de autenticação',()=>{const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');const app=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');for(const p of ['cloudinary','supabase','telegram','resend']){assert.ok(html.includes(`data-api-provider="${p}"`));assert.ok(html.includes(`<option value="${p}">`));assert.ok(app.includes(p+':'))}assert.match(html,/id="vault-cloud-name" hidden/);assert.match(html,/name="cloudName"[^>]*required disabled/);assert.ok(app.includes("namedItem('cloudName').disabled=!cloud"));assert.ok(app.includes('CLOUDINARY_URL'))})
