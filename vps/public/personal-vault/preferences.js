import {validateOnlineSettings} from './crypto-client.js'
import {encryptPortableBackup,readBackupFile} from './portable-backup.js'

export function changePreferences(settings, input){
 return validateOnlineSettings({...settings,theme:input.theme,view:input.view,viewSelection:'explicit',autoLockMinutes:Number(input.autoLockMinutes)})
}
export function expired({deadline,sessionExpires},now=Date.now()){
 return now>=sessionExpires || (deadline>0 && now>=deadline)
}
// Authenticate the current snapshot before changing the passphrase. No plaintext leaves the browser.
export async function rotateBackup(snapshot,current,next,confirmation){
 if(typeof next!=='string'||next.length<12||next.length>256)throw Error('Use uma nova senha entre 12 e 256 caracteres.')
 if(next!==confirmation)throw Error('As novas senhas não coincidem.')
 if(current===next)throw Error('Escolha uma senha diferente da atual.')
 const data=await readBackupFile(snapshot,current)
 if(data.version!==2)throw Error('Migre o backup original antes de trocar a senha.')
 return encryptPortableBackup({...data,exportedAt:new Date().toISOString()},next)
}
