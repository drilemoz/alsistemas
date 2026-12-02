import fs from 'node:fs'
import { dataPath } from './store.js'
const files = { 'al-sistemas-vps': 'core-update-history.json', iguatamaonline: 'project-update-history.json' }
const maxBytes = 256 * 1024
const stages = new Set(['queued','checking','downloading','validating','backup','installing','verifying','migrating','rolling_back','completed','failed','up_to_date','cancelled'])
const textFields = {
  operationId: /^[a-f0-9]{24}$/, updatedAt: /^[0-9T:.+Z-]{19,40}$/, startedAt: /^[0-9T:.+Z-]{19,40}$/,
  mode: /^(file|github)$/, installedBefore: /^\d{1,9}(\.\d{1,9}){2}$/, targetVersion: /^\d{1,9}(\.\d{1,9}){2}$/, installed: /^\d{1,9}(\.\d{1,9}){2}$/,
  backupSnapshot: /^(pre-update-\d{8}T\d{6}Z-\d{1,12}|code-\d{8}T\d{6}Z-[a-f0-9]{8})$/,
  backupState: /^(creating|ready|removed|unconfirmed)$/, recovery: /^(attempted|confirmed|unconfirmed|assisted_required)$/,
  errorType: /^[A-Za-z][A-Za-z0-9_]{0,59}$/, reasonCode: /^(integrity|compatibility|concurrency|capacity|download|health|migration|backup|installation|validation|startup|unknown)$/
}
function safeFields(raw) {
  const row = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return row
  for (const [key, pattern] of Object.entries(textFields)) if (typeof raw[key] === 'string' && raw[key].length <= 80 && pattern.test(raw[key])) row[key] = raw[key]
  for (const key of ['stage','failedStage']) if (stages.has(raw[key])) row[key] = raw[key]
  for (const key of ['schemaFrom','schemaTo','installerExitCode']) if (Number.isInteger(raw[key]) && Math.abs(raw[key]) <= 2147483648) row[key] = raw[key]
  if (typeof raw.databaseBackup === 'boolean') row.databaseBackup = raw.databaseBackup
  return row
}
function readTarget(id) {
  let fd
  try {
    fd = fs.openSync(dataPath(files[id]), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
    const stat = fs.fstatSync(fd)
    if (!stat.isFile() || stat.size > maxBytes) throw new Error('Invalid history')
    const buffer = Buffer.alloc(maxBytes + 1)
    let bytes = 0
    while (bytes < buffer.length) {
      const n = fs.readSync(fd, buffer, bytes, buffer.length - bytes, null)
      if (!n) break
      bytes += n
    }
    if (bytes > maxBytes) throw new Error('History too large')
    const data = JSON.parse(buffer.subarray(0, bytes).toString('utf8'))
    if (data?.schema !== 1 || !Array.isArray(data.operations)) throw new Error('Invalid history schema')
    const operations = data.operations.slice(0, 30).flatMap(raw => {
      const row = safeFields(raw)
      if (!row.operationId || !row.stage || !row.startedAt || !row.updatedAt) return []
      row.steps = Array.isArray(raw.steps) ? raw.steps.slice(-20).map(safeFields).filter(s => s.stage && s.updatedAt) : []
      return [row]
    })
    return { id, available: true, operations }
  } catch (error) { return { id, available: error.code === 'ENOENT', operations: [] } }
  finally { if (fd !== undefined) fs.closeSync(fd) }
}
export function updateHistory() {
  return { schema: 1, retentionPerTarget: 30, targets: Object.keys(files).map(readTarget) }
}
