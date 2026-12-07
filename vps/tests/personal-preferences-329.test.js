import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {changePreferences,expired,rotateBackup} from '../public/personal-vault/preferences.js'
import {defaultOnlineSettings} from '../public/personal-vault/crypto-client.js'
import {encryptPortableBackup,readBackupFile} from '../public/personal-vault/portable-backup.js'
const old='senha antiga fictícia 12345', next='senha nova fictícia 67890'
const settings={...defaultOnlineSettings,projects:['Projeto'],emails:[{email:'teste@example.org',label:'Teste'}]}
const item={id:'a0000000-0000-4000-8000-000000000001',title:'Teste',category:'login',account:'',secret:'segredo de teste',url:'',notes:'',updatedAt:'2026-11-04T19:00:00Z'}
const content={version:2,exportedAt:'2026-11-04T19:00:00Z',items:[item],settings,brand:{vaultName:'Meu Cofre',vaultDescription:'Teste',accentColor:'#123456',logoImage:null,iconImage:null}}
test('preferências alteradas preservam catálogos e validam opções',()=>{
 const updated=changePreferences(settings,{theme:'system',view:'cards',autoLockMinutes:'5'})
 assert.deepEqual(updated,{...settings,theme:'system',view:'cards',autoLockMinutes:5,viewSelection:'explicit'})
 assert.throws(()=>changePreferences(settings,{theme:'system',view:'cards',autoLockMinutes:'0'}),/Preferências inválidas/)
 assert.throws(()=>changePreferences(settings,{theme:'other',view:'cards',autoLockMinutes:'5'}),/Preferências inválidas/)
 assert.equal(settings.theme,'light')
})
test('prazo expirado não é considerado ativo, inclusive no instante limite',()=>{
 assert.equal(expired({deadline:100,sessionExpires:200},99),false)
 assert.equal(expired({deadline:100,sessionExpires:200},100),true)
 assert.equal(expired({deadline:0,sessionExpires:100},100),true)
 assert.equal(expired({deadline:0,sessionExpires:100},99),false)
})
test('troca autentica snapshot, mantém conteúdo e impede acesso com senha antiga',async()=>{
 const original=await encryptPortableBackup(content,old)
 await assert.rejects(rotateBackup(original,'errada',next,next),/incorreta|danificado/)
 await assert.rejects(rotateBackup(original,old,next,'diferente'),/coincidem/)
 await assert.rejects(rotateBackup(original,old,old,old),/diferente/)
 const sealed=await rotateBackup(original,old,next,next)
 assert.notEqual(sealed.kdf.salt,original.kdf.salt)
 assert.notEqual(sealed.cipher.iv,original.cipher.iv)
 assert.deepEqual(await readBackupFile(sealed,next),{version:2,items:[item],settings,brand:content.brand})
 await assert.rejects(readBackupFile(sealed,old),/incorreta|danificado/)
 assert.deepEqual((await readBackupFile(original,old)).items,[item])
 assert.ok(!JSON.stringify(sealed).includes(item.secret))
})
test('controles novos estão presentes e sem IDs duplicados',()=>{
 const html=fs.readFileSync(new URL('../public/personal-vault.html',import.meta.url),'utf8')
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length)
 for(const id of ['preferences','preferences-dialog','preferences-form','change-password','password-dialog','password-form'])assert.ok(ids.includes(id))
})
