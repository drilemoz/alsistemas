import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {
  encryptPortableBackup,readBackupFile,validatePortableContent,isPortableBackupFile,
  PORTABLE_BACKUP_FORMAT,validateBackupItems,
} from '../public/personal-vault/portable-backup.js';
import {createVault,encryptItem,encryptOnlineSettings,defaultOnlineSettings,generateRecoveryCode} from '../public/personal-vault/crypto-client.js';

const pass='Frase exclusiva de BACKUP fictícia 12345';
const item={id:'a0000000-0000-4000-8000-000000000001',title:'GitHub teste',category:'login',account:'Projeto antigo',
  email:'teste@example.org',loginUsername:'demo',secret:'SEGREDO_APENAS_DE_TESTE',url:'https://example.org',notes:'nota de teste',updatedAt:'2026-11-04T19:00:00Z'};
const settings={...defaultOnlineSettings,emails:[{email:'teste@example.org',label:'Teste'}],projects:['Projeto de teste']};
const brand={vaultName:'Cofre Portátil',vaultDescription:'Fictício',accentColor:'#123456',logoImage:null,iconImage:null};
const content={version:2,exportedAt:'2026-11-04T19:00:00Z',items:[item],settings,brand};

test('v2: arquivo possui somente KDF+AES-GCM e permite restaurar com senha independente',async()=>{
  const file=await encryptPortableBackup(content,pass);
  const second=await encryptPortableBackup(content,pass);
  assert.notEqual(file.kdf.salt,second.kdf.salt);
  assert.notEqual(file.cipher.iv,second.cipher.iv);
  assert.equal(file.format,PORTABLE_BACKUP_FORMAT);
  assert.ok(isPortableBackupFile(file));
  const text=JSON.stringify(file);
  for(const sensitive of ['SEGREDO_APENAS_DE_TESTE','teste@example.org','Cofre Portátil','Projeto de teste'])assert.ok(!text.includes(sensitive));
  assert.equal(file.kdf.iterations,600000);
  assert.deepEqual(await readBackupFile(file,pass),{version:2,items:[item],settings,brand});
  await assert.rejects(readBackupFile(file,'senha errada 123456'),/incorreta|danificado/);
  const altered={...file,cipher:{...file.cipher,data:(file.cipher.data[0]==='A'?'B':'A')+file.cipher.data.slice(1)}};
  await assert.rejects(readBackupFile(altered,pass),/incorreta|danificado/);
  await assert.rejects(encryptPortableBackup(content,'curta'),/12 e 256/);
});

test('v2: todos os campos de visual, e-mails e projetos passam pela validação',async()=>{
  assert.equal(validatePortableContent(content).brand.logoImage,null);
  const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAHUlEQVR4nGMUL0n8z0ABYKJE86gBowaMGjCYDAAAChoCC6+panYAAAAASUVORK5CYII=';
  const withImages={...content,brand:{...brand,logoImage:png,iconImage:png}};
  const sealed=await encryptPortableBackup(withImages,pass);
  assert.equal((await readBackupFile(sealed,pass)).brand.logoImage,png);
  assert.equal(JSON.stringify(sealed).includes('data:image/png'),false);
  assert.throws(()=>validatePortableContent({...content,items:[item,item]}),/IDs repetidos/);
  assert.throws(()=>validatePortableContent({...content,items:[{...item,secret:'X'.repeat(12001)}]}),/inválidos/);
  assert.throws(()=>validatePortableContent({...content,items:new Array(501).fill(item)}),/500/);
  assert.throws(()=>validatePortableContent({...content,brand:{...brand,logoImage:'<script>alert(1)</script>'}}),/Imagem inválida/);
  assert.throws(()=>validatePortableContent({...content,settings:{...settings,autoLockMinutes:0}}),/Preferências inválidas/);
  assert.throws(()=>validateBackupItems([{...item,id:'bad'}]),/inválidos/);
});

test('v1: importa backup de OUTRA instalação com senha antiga ou código de recuperação',async()=>{
  const code=generateRecoveryCode();
  const {envelope,key}=await createVault('Senha fictícia antiga 123',code);
  const legacy={format:'drilemoz-vault-backup',version:1,envelope,
    items:[await encryptItem(key,item)],settings:await encryptOnlineSettings(key,settings)};
  assert.deepEqual(await readBackupFile(legacy,'Senha fictícia antiga 123'),{version:1,items:[item],settings,brand:null});
  assert.deepEqual((await readBackupFile(legacy,code)).items,[item]);
  await assert.rejects(readBackupFile(legacy,'Senha errada'),/incorreta/);
  const invalid={...legacy,items:[{...legacy.items[0],data:(legacy.items[0].data[0]==='X'?'Y':'X')+legacy.items[0].data.slice(1)}]};
  await assert.rejects(readBackupFile(invalid,'Senha fictícia antiga 123'));
});

