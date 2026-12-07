import {readBackupFile} from './portable-backup.js'
import {readInstanceBrand} from './instance-brand.js'
export async function decodeAtlasSource(kind,snapshot,password){
 if(kind==='local')return readBackupFile(snapshot.backup,password)
 if(kind!=='legacy')throw Error('Origem inválida.')
 const result=await readBackupFile({format:'drilemoz-vault-backup',version:1,envelope:snapshot.envelope,items:snapshot.items,settings:snapshot.settings},password)
 return {...result,brand:readInstanceBrand(snapshot.brand)}
}
