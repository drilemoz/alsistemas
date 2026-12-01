import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { indexSiteDomains } from './project_inspector.js'
const root = '/var/www/projetos'
const allowed = ['nginx', 'php8.3-fpm', 'mariadb', 'alsistemas-vps']
const managedPrefix = '# AL-SISTEMAS-MANAGED-SITE'
const legacyPrefix = '# Gerenciado pelo AL Sistemas; não altera sites existentes.'

export function parseMeminfo(text) {
  const result = {}
  for (const line of text.split('\n')) {
    const match = /^([A-Za-z_]+):\s+(\d+) kB/.exec(line)
    if (match) result[match[1]] = Number(match[2]) * 1024
  }
  return result
}
export function monitor({ read = fs.readFileSync, statfs = fs.statfsSync, serviceStates } = {}) {
  let mem = {}
  let total = null, free = null, inodes = { total: null, free: null }
  try { mem = parseMeminfo(read('/proc/meminfo', 'utf8')) } catch { /* fallback para RAM */ }
  try {
    const disk = statfs('/')
    if (disk.blocks > 0 && disk.bsize > 0 && disk.bavail >= 0) {
      total = disk.blocks * disk.bsize
      free = disk.bavail * disk.bsize
    }
    if (Number.isSafeInteger(disk.files) && disk.files > 0 && Number.isSafeInteger(disk.ffree) && disk.ffree >= 0 && disk.ffree <= disk.files) inodes = { total: disk.files, free: disk.ffree }
  } catch { /* o restante da leitura continua disponível */ }
  const services = serviceStates ?? Object.fromEntries(allowed.map(name => {
    try {
      const status = execFileSync('/bin/systemctl', ['is-active', name], { timeout: 1500, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
      return [name, status]
    } catch { return [name, 'inactive/unknown'] }
  }))
  const load = os.loadavg()
  return {
    timestamp: new Date().toISOString(), hostname: os.hostname(),
    uptimeSeconds: Math.floor(os.uptime()), cpuCount: os.cpus().length,
    loadAverage: load, ram: { total: mem.MemTotal || os.totalmem(), available: mem.MemAvailable ?? os.freemem(), source: mem.MemAvailable != null ? 'available' : 'free' },
    swap: { total: mem.SwapTotal ?? null, free: mem.SwapFree ?? null },
    disk: { total, free, used: total === null ? null : total - free, inodes }, services,
  }
}
// Um único subprocesso assíncrono para o dashboard; estado ausente não é inferido.
export async function monitorServiceStates(exec = promisify(execFile)) {
  const states = Object.fromEntries(allowed.map(name => [name, 'inactive/unknown']))
  let raw
  try {
    const result = await exec('/bin/systemctl', ['show', '--property=Id,ActiveState,LoadState', '--no-pager', '--', ...allowed.map(name => name + '.service')],
      { timeout: 2000, encoding: 'utf8', maxBuffer: 16 * 1024 })
    raw = result.stdout
  } catch { return states }
  for (const block of String(raw).trim().split(/\n\s*\n/)) {
    const fields = Object.fromEntries(block.split('\n').filter(line => line.includes('=')).map(line => line.split(/=(.*)/, 2)))
    const name = typeof fields.Id === 'string' ? fields.Id.replace(/\.service$/, '') : ''
    if (Object.hasOwn(states, name) && fields.LoadState === 'loaded' && ['active','inactive','failed','activating','deactivating','reloading','refreshing','maintenance'].includes(fields.ActiveState)) states[name] = fields.ActiveState
  }
  return states
}
// Catálogo estritamente informativo. As autorizações continuam nas rotas e no helper.
export function discoverProjectDomain(folder, configDir = '/etc/nginx/sites-enabled') {
  return indexSiteDomains({ available: configDir, enabled: configDir })(folder).map(site => site.name)
}

export function projects(dir = root, { nginx, withDomains = true } = {}) {
  const findSites = withDomains ? indexSiteDomains(nginx) : () => []
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter(entry => entry.isDirectory() && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(entry.name) && !entry.name.startsWith('.'))
      .slice(0, 250)
      .map(entry => {
        const folder = path.join(dir, entry.name)
        let type = 'unknown'
        try {
          if (fs.lstatSync(folder).isSymbolicLink()) return null
          if (fs.existsSync(path.join(folder, 'public', 'index.php')) || fs.existsSync(path.join(folder, 'composer.json'))) type = 'php'
          else if (fs.existsSync(path.join(folder, 'package.json'))) type = 'node'
          else if (fs.existsSync(path.join(folder, 'public', 'index.html')) || fs.existsSync(path.join(folder, 'index.html'))) type = 'static'
        } catch { /* sem acesso ao conteúdo: exibir como desconhecido */ }
        let managed = false, managedDomain = null, enabled = null, backupEligible = false
        let displayName = null, hosting = false, hostingDomain = null, release = null
        // Metadados opcionais para projetos criados sem domínio; não autorizam operações.
        try {
          const metadata = path.join(folder, '.alsistemas.json')
          if (!fs.lstatSync(metadata).isSymbolicLink() && fs.statSync(metadata).uid === 0) {
            const stat = fs.statSync(metadata)
            if (stat.size <= 4096 && !(stat.mode & 0o022)) {
              const info = JSON.parse(fs.readFileSync(metadata, 'utf8'))
              managed = info.managedBy === 'AL Sistemas'
              const folderStat = fs.statSync(folder)
              const pubPath = path.join(folder, 'public')
              const pubStat = fs.statSync(pubPath)
              hosting = managed && info.hosting === true && ['php','static'].includes(info.type) && folderStat.uid === 0 && !(folderStat.mode & 0o022) && stat.uid === 0
              if (hosting) {
                hostingDomain = typeof info.domain === 'string' && /^[a-z0-9.-]+$/.test(info.domain) ? info.domain : null
                displayName = typeof info.displayName === 'string' ? info.displayName.slice(0,70) : null
                try {
                  const releaseFile = path.join(folder,'.als-release.json')
                  const rs = fs.lstatSync(releaseFile)
                  if (rs.isFile() && rs.uid === 0 && !(rs.mode & 0o022) && rs.size < 4096) {
                    const current = JSON.parse(fs.readFileSync(releaseFile,'utf8'))
                    if (Number.isInteger(current.files) && Number.isFinite(Date.parse(current.publishedAt))) release = { files:current.files, publishedAt:current.publishedAt }
                  }
                } catch { /* ainda não publicado */ }
              }
              backupEligible = managed && ['php', 'static'].includes(info.type) &&
                folderStat.uid === 0 && !(folderStat.mode & 0o022) &&
                pubStat.isDirectory() && !fs.lstatSync(pubPath).isSymbolicLink() && !(pubStat.mode & 0o022)
            }
          }
        } catch { /* projetos externos não precisam de metadados */ }
        // Só o helper privilegiado confirma se uma mudança é permitida.
        try {
          const config = `/etc/nginx/sites-available/als-${entry.name}.conf`
          if (fs.lstatSync(config).isFile() && fs.statSync(config).size <= 128 * 1024) {
            const raw = fs.readFileSync(config, 'utf8')
            if (raw.startsWith(managedPrefix) || raw.startsWith(legacyPrefix)) {
              const match = /^\s*server_name\s+([^;]+);/m.exec(raw)
              if (match) {
                const configuredDomain = match[1].trim()
                managedDomain = /^[a-z0-9.-]+$/i.test(configuredDomain) ? configuredDomain : null
                const link = `/etc/nginx/sites-enabled/als-${entry.name}.conf`
                let linkTarget = null
                try { linkTarget = fs.readlinkSync(link) } catch { /* desativado */ }
                enabled = linkTarget !== null && path.resolve(path.dirname(link), linkTarget) === config
                managed = true
              }
            }
          }
        } catch { /* não há configuração gerenciada */ }
        const sites = findSites(folder)
        const protectedProject = ['iguatama-teste', 'alsistemas'].includes(entry.name)
        const supportsFiles = !protectedProject && /^[a-z][a-z0-9-]{1,39}$/.test(entry.name) && !entry.name.includes('--')
        const capabilities = {
          files: supportsFiles, diagnostics: !protectedProject, hosting: supportsFiles && hosting,
          backups: !protectedProject && (entry.name === 'iguatamaonline' || (supportsFiles && backupEligible)),
          updates: entry.name === 'iguatamaonline',
          siteState: supportsFiles && managed && !!managedDomain && typeof enabled === 'boolean',
        }
        return {
          name: entry.name, displayName, hostingDomain, release, type, path: folder, managed, backupEligible, protected: protectedProject,
          capabilities, domain: sites[0]?.name || hostingDomain || null, domains: sites.map(site => site.name),
          sites, enabled,
        }
      }).filter(Boolean)
  } catch (e) { if (e.code === 'ENOENT') return []; throw e }
}


// Diagnóstico sob demanda, só unidades fixas. Não consulta logs ou executa comandos arbitrários.
export function serviceDiagnostics(exec = execFileSync) {
  const result = []
  for (const unit of allowed) {
    let state = 'unknown', substate = 'unknown', enabled = 'unknown'
    try {
      const raw = exec('/bin/systemctl', ['show', unit, '--property=ActiveState,SubState,UnitFileState', '--no-pager'],
        { timeout: 1800, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
      const data = Object.fromEntries(raw.trim().split('\n').map(line => line.split(/=(.*)/s).slice(0, 2)))
      state = data.ActiveState || 'unknown'
      substate = data.SubState || 'unknown'
      enabled = data.UnitFileState || 'unknown'
    } catch { /* sistema sem systemd ou unidade ausente */ }
    result.push({ unit, active: state, substate, enabled })
  }
  return { timestamp: new Date().toISOString(), services: result }
}
