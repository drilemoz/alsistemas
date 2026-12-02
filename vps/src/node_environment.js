// Read-only hosting preflight. No package scripts, installation or privilege escalation.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readFile, statfs } from 'node:fs/promises'
import os from 'node:os'
const exec = promisify(execFile)
const MiB = 1024 ** 2
export const BUILD_GUIDANCE = Object.freeze({availableMemoryMiB:768,freeDiskMiB:2048})
const versionPattern = /^v?(\d{1,9})\.(\d{1,9})\.(\d{1,9})$/
const parse = v => typeof v === 'string' && versionPattern.test(v) ? v.replace(/^v/,'').split('.').map(Number) : null
const compare = (a,b) => a[0]-b[0] || a[1]-b[1] || a[2]-b[2]
// Deliberately limited subset of npm semver. Unknown syntax is never marked compatible.
export function nodeCompatibility(version, requirement) {
  if (!requirement) return 'unspecified'
  const actual = parse(version)
  if (!actual || typeof requirement !== 'string' || requirement.length > 80) return 'unknown'
  const expression = requirement.trim()
  if (expression === '*' || /^[xX]$/.test(expression)) return 'compatible'
  const match = /^(>=|>|<=|<|=|\^|~)?\s*v?(\d{1,9})(?:\.(\d{1,9}|[xX*]))?(?:\.(\d{1,9}|[xX*]))?$/.exec(expression)
  if (!match) return 'unknown'
  const [,op,major,minor,patch] = match
  const numeric = value => /^\d+$/.test(value || '')
  if (minor && !numeric(minor) && patch) return 'unknown'
  // Accept only unambiguous partial comparators, not arbitrary npm range syntax.
  if (op && !(numeric(minor) && numeric(patch)) &&
      !(['>=','<'].includes(op) && (!minor || numeric(minor)) && (!patch || numeric(patch)))) return 'unknown'
  const target = [Number(major),numeric(minor)?Number(minor):0,numeric(patch)?Number(patch):0]
  const c = compare(actual,target)
  let result
  if (op === '>=') result = c >= 0
  else if (op === '>') result = c > 0
  else if (op === '<=') result = c <= 0
  else if (op === '<') result = c < 0
  else if (op === '^') result = c >= 0 && (target[0] ? actual[0] === target[0] : target[1] ? actual[0] === 0 && actual[1] === target[1] : c === 0)
  else if (op === '~') result = c >= 0 && actual[0] === target[0] && actual[1] === target[1]
  else result = actual[0] === target[0] && (!numeric(minor) || actual[1] === target[1]) && (!numeric(patch) || actual[2] === target[2])
  return result ? 'compatible' : 'incompatible'
}
async function probe(command, runner) {
  try {
    const {stdout} = await runner(command,['--version'],{cwd:'/',timeout:2500,maxBuffer:8192,encoding:'utf8',env:{PATH:'/usr/bin:/bin',LC_ALL:'C',HOME:'/nonexistent',NPM_CONFIG_USERCONFIG:'/dev/null',NPM_CONFIG_GLOBALCONFIG:'/dev/null',NPM_CONFIG_UPDATE_NOTIFIER:'false'}})
    const value = String(stdout).trim()
    return parse(value) ? {state:'ready',version:value.replace(/^v/,'')} : {state:'unavailable',version:null}
  } catch (error) { return {state:error.code === 'ENOENT' ? 'missing' : 'unavailable',version:null} }
}
export function memoryInventory(text) {
  const read = key => {
    const match = new RegExp('^'+key+':\\s+(\\d+) kB$', 'm').exec(text)
    return match && Number.isSafeInteger(Number(match[1])) ? Math.floor(Number(match[1])/1024) : null
  }
  return {totalMiB:read('MemTotal'),availableMiB:read('MemAvailable'),swapTotalMiB:read('SwapTotal'),swapFreeMiB:read('SwapFree')}
}
export async function nodeEnvironment({runner=exec,read=readFile,disk=statfs}={}) {
  const [node,npm,memory,storage] = await Promise.all([
    probe('/usr/bin/node',runner),probe('/usr/bin/npm',runner),
    Promise.resolve().then(()=>read('/proc/meminfo','utf8')).then(memoryInventory).catch(()=>memoryInventory('')),
    Promise.resolve().then(()=>disk('/var/www/projetos',{bigint:true})).then(s=>({freeMiB:Number((s.bavail*s.bsize)/BigInt(MiB))})).catch(()=>({freeMiB:null}))
  ])
  return {node,npm,memory,storage,architecture:os.arch(),cpus:os.availableParallelism(),guidance:BUILD_GUIDANCE,checkedAt:new Date().toISOString()}
}
export function environmentAssessment(inventory,requirement=null) {
  const compatibility = nodeCompatibility(inventory.node.version,requirement)
  const reasons = []
  if (inventory.node.state !== 'ready') reasons.push('Node.js do sistema indisponível.')
  if (inventory.npm.state !== 'ready') reasons.push('npm do sistema indisponível.')
  if (compatibility === 'incompatible') reasons.push('A versão instalada não atende à exigência do projeto.')
  if (compatibility === 'unknown') reasons.push('Não foi possível confirmar a faixa de versões solicitada.')
  if (inventory.memory.availableMiB === null) reasons.push('Memória disponível não identificada.')
  else if (inventory.memory.availableMiB < BUILD_GUIDANCE.availableMemoryMiB) reasons.push('Memória disponível abaixo da referência de compilação.')
  if (inventory.storage.freeMiB === null) reasons.push('Espaço livre dos projetos não identificado.')
  else if (inventory.storage.freeMiB < BUILD_GUIDANCE.freeDiskMiB) reasons.push('Espaço livre abaixo da referência de compilação.')
  return {...inventory,requirement,compatibility,reasons,state:reasons.length?'attention':'preflight-ok',deploymentSupported:false}
}
