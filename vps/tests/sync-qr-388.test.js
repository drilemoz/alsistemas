import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const source=fs.readFileSync(new URL('../public/sync-qr.js',import.meta.url),'utf8')
const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8')
const app=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8')
function fixture(){const sandbox={window:{}};vm.runInNewContext(source,sandbox);const rects=[];const ctx={fillStyle:'',fillRect(...args){rects.push([this.fillStyle,...args])}};const canvas={hidden:true,width:1,height:1,getContext:()=>ctx};return {qr:sandbox.window.AlSyncQr,canvas,rects}}
test('local QR with four-module margin and valid invite',()=>{const {qr,canvas,rects}=fixture();assert.equal(qr.draw(canvas,'a'.repeat(32)+'.'+'b'.repeat(64)),true);assert.equal(canvas.hidden,false);assert.equal(canvas.width,canvas.height);assert.deepEqual(rects[0],['#fff',0,0,canvas.width,canvas.height]);assert.ok(rects.length>100);assert.ok(rects.slice(1).every(([color,x,y,w,h])=>color==='#000'&&x>=20&&y>=20&&w===5&&h===5&&x+w<=canvas.width-20&&y+h<=canvas.height-20));qr.clear(canvas);assert.equal(canvas.width,1);assert.equal(canvas.height,1);assert.equal(canvas.hidden,true)})
test('rejects malformed inputs, clears previous canvas',()=>{const {qr,canvas}=fixture();for(const input of ['https://example.com','a'.repeat(97),'A'.repeat(32)+'.'+'b'.repeat(64),null]){assert.equal(qr.draw(canvas,input),false);assert.equal(canvas.hidden,true);assert.equal(canvas.width,1)}})
test('invite only; local asset, dialog and session cleanup',()=>{assert.match(app,/op==='invites'&&payload\.appId==='uai-sentinela'/);assert.match(app,/function syncClear\(\)\{syncQrClear\(\)/);assert.match(app,/sync-token-dialog'\)\.addEventListener\('close',\(\)=>\{syncQrClear\(\)/);assert.ok(html.indexOf('/sync-qr.js')<html.indexOf('/app.js'));assert.doesNotMatch(source,/\bfetch\s*\(|XMLHttpRequest|sendBeacon/)})
