import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {createTerminalManager} from '../src/terminal.js'
import '../public/terminal-screen.js'
const Queue=globalThis.ALTerminalInputQueue
const defer=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}}
class Socket extends EventEmitter {writableLength=0;write(){}destroy(){this.emit('close')}}
test('Ctrl+C bypasses saturated queue, discards unsent commands and retains order of in-flight request',async()=>{
 const gate=defer(),sent=[],messages=[];const q=new Queue(async value=>{sent.push(value);if(value==='first')await gate.promise},v=>messages.push(v))
 const first=q.push('first'),waiting=Array.from({length:63},()=>q.push('pending'));assert.equal(await q.push('overflow'),false)
 const interrupt=q.push('\x03');assert.deepEqual(sent,['first']);assert.ok((await Promise.all(waiting)).every(v=>v===false));gate.resolve()
 assert.equal(await first,true);assert.equal(await interrupt,true);assert.deepEqual(sent,['first','\x03']);assert.match(messages.at(-1),/enviado/)
 assert.equal(await q.push('next'),true);assert.deepEqual(sent,['first','\x03','next'])
})
test('uncertain input failure cancels pending commands without retry',async()=>{
 const gate=defer(),sent=[],messages=[];const q=new Queue(async value=>{sent.push(value);await gate.promise},v=>messages.push(v))
 const a=q.push('first'),b=q.push('second');gate.reject(new Error('timeout'));assert.equal(await a,false);assert.equal(await b,false);assert.deepEqual(sent,['first']);assert.match(messages.at(-1),/não confirmado/)
})
test('closing input queue invalidates in-flight result and cancels pending items',async()=>{
 const gate=defer(),sent=[];const q=new Queue(async value=>{sent.push(value);await gate.promise})
 const a=q.push('first'),b=q.push('second');q.close();assert.equal(await b,false);assert.equal(await q.push('new'),false);gate.resolve();assert.equal(await a,false);assert.deepEqual(sent,['first'])
})
test('concurrent open waits for same socket and resumes only after connection',async()=>{
 const socket=new Socket();let calls=0,ready=false;const m=createTerminalManager({connect:()=>{calls++;return socket},isSessionActive:()=>true})
 try{const a=m.open('one',Date.now()+900000),b=m.open('one',Date.now()+900000).then(x=>{ready=true;return x});await Promise.resolve();assert.equal(ready,false);assert.equal(calls,1);socket.emit('connect');const [x,y]=await Promise.all([a,b]);assert.equal(x.id,y.id);assert.equal(y.resumed,true)}finally{m.dispose()}
})
test('concurrent open rejects both callers on socket failure',async()=>{
 const socket=new Socket();const m=createTerminalManager({connect:()=>socket,isSessionActive:()=>true})
 try{const a=m.open('one',Date.now()+900000),b=m.open('one',Date.now()+900000);socket.emit('error',new Error('socket'));await Promise.all([assert.rejects(a,{status:503}),assert.rejects(b,{status:503})])}finally{m.dispose()}
})
test('revocation during connect rejects open; decoder flushes on close',async()=>{
 let active=true,socket;const m=createTerminalManager({connect:()=>{socket=new Socket();return socket},isSessionActive:()=>active})
 try{const p=m.open('one',Date.now()+900000);active=false;socket.emit('connect');await assert.rejects(p,{status:503});active=true;const q=m.open('one',Date.now()+900000);socket.emit('connect');const {id}=await q;socket.emit('data',Buffer.from([0xc3]));socket.emit('close');const state=m.poll('one',id,0);assert.equal(state.closed,true);assert.equal(state.output,'�')}finally{m.dispose()}
})
