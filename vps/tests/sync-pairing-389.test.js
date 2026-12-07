import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const app=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
test('Sentinela forces temporary invite and hides technical mode; others retain choice',()=>{
 const fields=Object.fromEntries(['sync-app-select','sync-mode','sync-method-wrap','sync-generate','sync-method-note'].map(k=>[k,{}]));
 vm.runInNewContext(app.match(/function syncMethod\(\)\{[^\n]+\}/)[0]+';syncMethod()',{$:k=>fields[k]});
 fields['sync-app-select'].value='uai-sentinela';fields['sync-mode'].value='devices';
 vm.runInNewContext(app.match(/function syncMethod\(\)\{[^\n]+\}/)[0]+';syncMethod()',{$:k=>fields[k]});
 assert.equal(fields['sync-mode'].value,'invites');assert.equal(fields['sync-mode'].disabled,true);assert.equal(fields['sync-method-wrap'].hidden,true);
 fields['sync-app-select'].value='other';fields['sync-mode'].value='devices';
 vm.runInNewContext(app.match(/function syncMethod\(\)\{[^\n]+\}/)[0]+';syncMethod()',{$:k=>fields[k]});assert.equal(fields['sync-mode'].disabled,false);assert.equal(fields['sync-mode'].value,'devices');
 assert.match(app,/fields\.appId==='uai-sentinela'\?'invites':mode\|\|'invites'/);
});
test('copy explicit, fallback and QR before secret field',()=>{assert.match(app,/sync-token-copy'\)\.addEventListener\('click',async/);assert.match(app,/navigator\.clipboard\.writeText\(value\)/);assert.match(app,/field\.focus\(\);field\.select\(\)/);assert.match(app,/QR indisponível/);assert.ok(html.indexOf('id="sync-token-qr"')<html.indexOf('id="sync-token"'));assert.match(html,/id="sync-token-copy"/);assert.doesNotMatch(html,/aplicativo Android ainda precisa/)});
