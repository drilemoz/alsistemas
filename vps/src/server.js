import http from 'node:http'
import { createTerminalManager } from './terminal.js'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createRateLimiter, createReadCache } from './runtime_limits.js'
import { findTrusted, rememberDevice, revokeDevice, revokeAllDevices, trustedDevices, TRUST_MS } from './trusted.js'
import { updateInfo, checkRelease, createReleaseCache, compareVersion, validateRepo, configureRepo, updateTargets } from './updates.js'
import { updateHistory } from './update_history.js'
import { lookupProjectRelease, PORTAL_REPO } from './project_release.js'
import { audit, dataPath, lastAudit, readJson, writeJson } from './store.js'
import { base32, constantEquals, hashPassword, matchingTotpStep, randomToken, strongPassword, verifyPassword, verifyTotp } from './security.js'
import { projects, serviceDiagnostics } from './monitor.js'
import { projectOverview, projectActivities, probeProjectWebsite } from './project_overview.js'
import { hostOverview, hostRebootStatus, rebootPending, hostSites } from './host_dashboard.js'
import { createEc2Reader, createEbsSnapshots } from './aws_ec2.js'
import { serviceInventory, validServiceAction } from './service_inventory.js'
import { timerInventory } from './timer_inventory.js'
import { projectLogs } from './project_logs.js'
import { dependencyInfo, packageProgress, packageHistory, validPackageId } from './dependencies.js'
import crypto from 'node:crypto'
import { spaceshipStatus, saveSpaceship, removeSpaceship, listSpaceshipDns } from './integrations.js'

import { listDomains, getDomain, changeDomainSettings, changeDnsLocked, changePointer, domainHost, redirectSource, redirectDiagnostics } from './domains.js'

import { dnsDiagnostics, recordHost } from './dns_diagnostics.js'
import { createTlsInventory } from './tls_inventory.js'
import { hostingWorkflow, ipv4Hint, validateHosting } from './hosting.js'
import { nodeEnvironment, environmentAssessment } from './node_environment.js'
import { connectivity } from './node_connectivity.js'

import { listProjects as listDevelopmentProjects, getProject as getDevelopmentProject, saveProject as saveDevelopmentProject, removeProject as removeDevelopmentProject, lookupCatalogRelease } from './catalog/index.js'
import { listGithubFavorites, saveGithubFavorite } from './catalog/github-favorites.js'
import { createVault } from './vault/index.js'
import { getPersonalVault, savePersonalVault, MAX_VAULT_BYTES } from './vault/personal.js'
import { createPortalServer, getContent, saveContent, PORTAL_HOST, PORTAL_PORT } from './portal/index.js'

const VERSION = '3.0.91'
const PORT = Number(process.env.ALS_PORT || 8181)
const HOST = '127.0.0.1' // Nunca expor Node diretamente à Internet.
const origin = process.env.ALS_ORIGIN || 'http://localhost:8181'
const panelHost = new URL(origin).hostname.toLowerCase()
const publicDir = fileURLToPath(new URL('../public/', import.meta.url))
const attempts = createRateLimiter()
const challenges = new Map()
const csrfSafe = new Set(['GET', 'HEAD'])

function json(res, status, data, headers = {}) {
  const payload = JSON.stringify(data)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers })
  res.end(payload)
}
function fail(res, code, reason) { json(res, code, { error: reason }) }
function cookies(req) {
  const out = {}
  for (const item of (req.headers.cookie || '').split(';')) {
    const index = item.indexOf('=')
    if (index > 0) out[item.slice(0, index).trim()] = item.slice(index + 1).trim()
  }
  return out
}
function setSession(res, token) {
  const secure = origin.startsWith('https://') ? '; Secure' : ''
  res.setHeader('set-cookie', `als_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${secure}`)
}
function setTrustedCookie(res, token) {
  const secure = origin.startsWith('https://') ? '; Secure' : ''
  const existing = res.getHeader('set-cookie') || []
  const previous = Array.isArray(existing) ? existing : [existing]
  res.setHeader('set-cookie', [...previous, `als_trusted=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${TRUST_MS / 1000}${secure}`])
}
function removeTrustedCookie(res) {
  const secure = origin.startsWith('https://') ? '; Secure' : ''
  res.setHeader('set-cookie', `als_trusted=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure}`)
}
// Sessões são armazenadas apenas por hash do token, com expiração e CSRF.
// Persistir em /var/lib/alsistemas (0600) evita logout involuntário quando
 // o próprio atualizador reinicia o processo Node.js.
const SESSION_TTL_MS = 8 * 3600000
function activeSessions() {
  const saved = readJson('sessions.json')
  const entries = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
  const current = Date.now()
  return Object.fromEntries(Object.entries(entries).filter(([key, value]) =>
    /^[0-9a-f]{64}$/.test(key) && value && typeof value.csrf === 'string' &&
    /^[0-9a-f]{64}$/.test(value.csrf) && Number.isSafeInteger(value.expires) && value.expires > current))
}
function sessionFrom(req) {
  const token = cookies(req).als_session
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null
  const key = crypto.createHash('sha256').update(token).digest('hex')
  const entry = activeSessions()[key]
  return entry ? { key, csrf: entry.csrf, expires: entry.expires } : null
}
function newSession(res) {
  const token = randomToken()
  const key = crypto.createHash('sha256').update(token).digest('hex')
  const csrf = randomToken()
  const sessions = activeSessions()
  sessions[key] = { csrf, expires: Date.now() + SESSION_TTL_MS }
  const ordered = Object.entries(sessions).sort((a, b) => b[1].expires - a[1].expires).slice(0, 256)
  writeJson('sessions.json', Object.fromEntries(ordered))
  setSession(res, token)
  return { csrf }
}
function invalidateSession(key) {
  const entries = activeSessions()
  delete entries[key]
  writeJson('sessions.json', entries)
}
async function body(req, maximum = 8192) {
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw Object.assign(new Error('Content-Type JSON obrigatório'), { status: 415 })
  let size = 0; const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > maximum) throw Object.assign(new Error(maximum === 8192 ? 'Corpo excede 8 KiB' : 'Corpo excede o limite permitido'), { status: 413 })
    chunks.push(chunk)
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error()
    return value
  } catch { throw Object.assign(new Error('JSON inválido'), { status: 400 }) }
}
const HOSTING_MAX_ZIP = 128 * 1024 * 1024
async function uploadZip(req, onPercent = () => {}, min = 512, maximum = 32 * 1024 * 1024) {
  // Content-Length conhecido, tamanho rígido e fluxo sem carregar dezenas de MB na RAM.
  const length = Number(req.headers['content-length'])
  if (!Number.isSafeInteger(length) || length < min || length > maximum)
    throw Object.assign(new Error(`ZIP vazio ou acima do limite de ${maximum / (1024 * 1024)} MiB`), { status: 413 })
  if (req.headers['content-type'] !== 'application/zip' && req.headers['content-type'] !== 'application/octet-stream')
    throw Object.assign(new Error('Tipo de arquivo inválido; selecione um ZIP'), { status: 415 })
  const name = `upload-${crypto.randomBytes(12).toString('hex')}.zip`
  const dest = dataPath(name)
  const output = await fs.promises.open(dest, 'wx', 0o600)
  let completed = false
  let count = 0
  const digest = crypto.createHash('sha256')
  try {
    for await (const chunk of req) {
      count += chunk.length
      if (count > maximum || count > length)
        throw Object.assign(new Error('Upload excede o limite informado'), { status: 413 })
      digest.update(chunk)
      await output.writeFile(chunk)
    }
    if (count !== length) throw Object.assign(new Error('Upload incompleto'), { status: 400 })
    await output.close()
    completed = true
    return { name, sha256: digest.digest('hex') }
  } finally {
    if (!completed) {
      try { await output.close() } finally { await fs.promises.rm(dest, { force: true }) }
    }
  }
}
function limit(ip, name, max = 5) {
  return attempts.allow(`${ip}:${name}`, max)
}
function clientIp(req) {
  // Usa o endereço do socket: X-Real-IP pode ser forjado por processos locais.
  return String(req.socket.remoteAddress || '').slice(0, 64)
}
function acceptedOrigin(req) {
  if (req.headers.origin !== origin) return false
  const fetchSite = req.headers['sec-fetch-site']
  return !fetchSite || fetchSite === 'same-origin'
}
function serveUi(req, res) {
  const pathname = new URL(req.url, 'http://localhost').pathname
  const paths = { '/': ['index.html', 'text/html; charset=utf-8'], '/app.js': ['app.js', 'text/javascript; charset=utf-8'], '/sync-qr.js': ['sync-qr.js','text/javascript; charset=utf-8'], '/atlas-import.js': ['atlas-import.js', 'text/javascript; charset=utf-8'], '/terminal-screen.js': ['terminal-screen.js','text/javascript; charset=utf-8'], '/integrations.js': ['integrations.js', 'text/javascript; charset=utf-8'], '/domains.js': ['domains.js', 'text/javascript; charset=utf-8'], '/hosting.js': ['hosting.js', 'text/javascript; charset=utf-8'], '/style.css': ['style.css', 'text/css; charset=utf-8'], '/tutorial-instalacao.html': ['tutorial-instalacao.html', 'text/html; charset=utf-8'] }
  Object.assign(paths, { '/maintenance-worker.js':['maintenance-worker.js','text/javascript; charset=utf-8'], '/maintenance-offline.html':['maintenance-offline.html','text/html; charset=utf-8'], '/maintenance-offline.js':['maintenance-offline.js','text/javascript; charset=utf-8'], '/maintenance-offline.css':['maintenance-offline.css','text/css; charset=utf-8'] })
  paths['/personal-vault.html']=['personal-vault.html','text/html; charset=utf-8']
  for (const name of ['app','crypto-client','portable-backup','email-catalog','instance-brand','security-records','managers','atlas-migration','browser-passwords','env-import','password-audit','import-tools','preferences']) paths['/personal-vault/'+name+'.js']=['personal-vault/'+name+'.js','text/javascript; charset=utf-8']
  paths['/personal-vault/style.css']=['personal-vault/style.css','text/css; charset=utf-8']
  const asset = paths[pathname]
  if (!Object.hasOwn(paths, pathname)) return fail(res, 404, 'Não encontrado')
  const source = path.join(publicDir, asset[0])
  res.writeHead(200, { 'content-type': asset[1], 'x-content-type-options': 'nosniff', 'cache-control': 'no-store',
    'content-security-policy': pathname === '/tutorial-instalacao.html' ? "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'" : "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY' })
  if (req.method === 'HEAD') return res.end()
  const stream = fs.createReadStream(source)
  stream.on('error', () => res.destroy())
  res.on('close', () => stream.destroy())
  stream.pipe(res)
}
function runTask(task) {
  return new Promise((resolve, reject) => {
    const proc = spawn('/usr/bin/sudo', ['-n', '/usr/local/libexec/alsistemas-helper'], { stdio: ['pipe', 'pipe', 'pipe'], shell: false, detached: true })
    const killSubprocessGroup = () => { try { process.kill(-proc.pid, 'SIGKILL') } catch { try { proc.kill('SIGKILL') } catch { /* sem permissão para sinalizar */ } } }
    let output = ''; let error = ''; let overflow = false
    const outputLimit = task.action === 'inspect_project_zip' ? 2200000 : ['node_dependencies_logs','node_build_logs','node_process_logs'].includes(task.action) ? 131072 : ['project_file_explorer','project_diagnostics','database_inventory'].includes(task.action) ? 262144 : ['list_backups','inspect_external_project','portal_backup_inventory'].includes(task.action) ? 65536 : task.action === 'list_domain_redirects' ? 98304 : task.action === 'other_project_permissions' ? 65536 : 8192
    let outputBytes = 0, errorBytes = 0
    const deadline = ['inspect_project_zip','prepare_node_zip','publish_project_zip'].includes(task.action) ? 240000 : task.action.startsWith('node_proxy_') ? 150000 : ['enable_project_tls','institutional_portal'].includes(task.action) ? 130000 : task.action.endsWith('_domain_redirect') ? 60000 : task.action === 'backup_project' ? 120000 : ['restore_project_code', 'backup_external_code'].includes(task.action) ? 120000 : 45000
    const timer = setTimeout(() => { killSubprocessGroup(); reject(new Error('Tarefa excedeu limite de execução')) }, deadline)
    proc.stdout.setEncoding('utf8'); proc.stderr.setEncoding('utf8')
    function tooMuch() { if (!overflow) { overflow = true; killSubprocessGroup() } }
    proc.stdout.on('data', c => { if (!overflow) { outputBytes += Buffer.byteLength(c); if (outputBytes > outputLimit) tooMuch(); else output += c } })
    proc.stderr.on('data', c => { if (!overflow) { errorBytes += Buffer.byteLength(c); if (errorBytes > 8192) tooMuch(); else error += c } })
    proc.stdin.on('error', () => { /* EPIPE: close/error do processo informa o resultado. */ })
    proc.on('error', err => { clearTimeout(timer); reject(err) })
    proc.on('close', code => {
      clearTimeout(timer)
      if (overflow) return reject(new Error('Resposta do executor excedeu o limite permitido.'))
      try {
        const result = JSON.parse(output)
        if (code !== 0 || !result.ok) reject(new Error(result.error || 'Erro na tarefa'))
        else resolve(result)
      } catch {
        const kind = error.match(/(?:^|\n)([A-Za-z]+(?:Error|Exception)):/g)?.at(-1)?.trim().replace(/:$/, '')
        console.error('[executor restrito]', task.action, 'código', code, kind || 'resposta inválida')
        reject(new Error('Falha interna no executor restrito' + (kind ? ` (${kind})` : '') + '. Consulte o histórico e os logs do serviço AL Sistemas.'))
      }
    })
    proc.stdin.end(JSON.stringify(task))
  })
}

const snapshotMessages={
  cli_missing:'Instale a AWS CLI v2 no servidor.',
  role_missing:'A instância não tem um perfil IAM disponível.',
  access_denied:'O perfil IAM não tem permissão para a operação de snapshot.',
  no_root:'Não foi possível identificar um único disco raiz EBS conectado.',
  metadata_unavailable:'Não foi possível identificar a instância da AWS.',
  pending:'Já existe um snapshot em andamento para o disco raiz.',
  busy:'Já existe uma solicitação recente. Consulte a lista antes de tentar novamente.',
  unconfirmed:'A AWS não confirmou a criação. Confira a lista de snapshots antes de tentar novamente.',
  unavailable:'Não foi possível consultar os snapshots na AWS agora.'
}
export function createServer({ taskRunner = runTask, spaceshipOptions, diagnosticOptions,
  hostingCatalog = () => projects(undefined,{withDomains:false}), retryDelay,
  hostStatus = hostRebootStatus, hostMonitor = hostOverview, siteHealth = hostSites, releaseLookup = checkRelease, projectReleaseLookup = lookupProjectRelease,
  ec2Reader = createEc2Reader(), ebsSnapshots = createEbsSnapshots({readEc2:ec2Reader}), terminalOptions = {}, timersReader = timerInventory, tlsInventory = createTlsInventory(), nodeEnvironmentReader = nodeEnvironment, catalogReleaseLookup = lookupCatalogRelease, vault = createVault() } = {}) {
  const releaseCache = createReleaseCache({load:releaseLookup})
  const readHost = createReadCache(() => hostMonitor({transfers:0}), 3000)
  const readSites = createReadCache(siteHealth, 10000)
  const readTlsInventory = createReadCache(tlsInventory.list, 10000)
  const readTimers = createReadCache(timersReader, 5000)
  const readNodeEnvironment = createReadCache(nodeEnvironmentReader, 10000)
  let rebootRequesting = false, activeTransfers = 0, activeTasks = 0, connectivityBusy = false
  const executeTask = taskRunner
  taskRunner = async task => {
    if (task.action !== 'schedule_host_reboot' && (rebootRequesting || rebootPending(hostStatus())))
      throw new Error('Há um reinício solicitado. Aguarde a VPS voltar.')
    if (task.action !== 'schedule_host_reboot' && activeTasks >= 2)
      throw Object.assign(new Error('Limite de tarefas simultâneas atingido. Aguarde a conclusão e tente novamente.'), {status: 429})
    if (task.action !== 'schedule_host_reboot') activeTasks++
    try { return await executeTask(task) }
    finally { if (task.action !== 'schedule_host_reboot') activeTasks-- }
  }
  const readDatabase = createReadCache(() => taskRunner({action:'database_inventory'}), 10000)
  spaceshipOptions = {credentialsReader:()=>vault.spaceshipCredentials(), ...spaceshipOptions}
  const hostingProvider = { ...spaceshipOptions, panelHost }
  const hosting = hostingWorkflow({runner:taskRunner, provider:hostingProvider, diagnosticOptions, catalog:hostingCatalog, note:audit, retryDelay})
  const terminal = createTerminalManager({...terminalOptions,isSessionActive:key=>!!activeSessions()[key],audit})
  const server = http.createServer(async (req, res) => {
    res.setHeader('x-content-type-options', 'nosniff')
    res.setHeader('referrer-policy', 'no-referrer')
    res.setHeader('x-frame-options', 'DENY')
    const ip = clientIp(req)
    let transferTracked = false
    try {
      const path = new URL(req.url || '/', 'http://localhost').pathname
      if (String(req.headers.host || '').toLowerCase().split(':')[0].replace(/\.$/, '') === PORTAL_HOST) return fail(res, 404, 'Não encontrado')
      if (!path.startsWith('/api/')) {
        if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405, 'Método não permitido')
        return serveUi(req, res)
      }
      // Native device endpoint: exact route, bearer only, no cookie or browser origin.
      if (['/api/sync/v1/report','/api/sync/v1/pair','/api/sync/v1/preferences/pull','/api/sync/v1/preferences/push','/api/sync/v1/capabilities'].includes(path)) {
        if(req.method!=='POST')return fail(res,405,'Método não permitido.')
        if(req.headers.origin||req.headers.cookie||req.headers['sec-fetch-site'])return fail(res,403,'Use a API nativa do dispositivo.')
        const pairing=path.endsWith('/pair')
        if(!limit(ip,pairing?'sync-pair':'sync-report',pairing?30:180))return fail(res,429,'Limite de relatórios atingido.')
        if(!pairing&&!/^Bearer [a-f0-9]{32}\.[a-f0-9]{64}$/.test(req.headers.authorization||''))return fail(res,401,'Credencial de dispositivo necessária.')
        try{const input=await body(req,path.endsWith('/report')?32768:2048);const method=path.endsWith('/preferences/pull')?'pullPreferences':path.endsWith('/preferences/push')?'pushPreferences':path.endsWith('/capabilities')?'capabilities':'report';return json(res,200,pairing?await vault.sync.pair(input):await vault.sync[method](req.headers.authorization,input))}catch(e){return fail(res,e.status||503,e.status?e.message:'Sincronização indisponível.')}
      }
      if (!csrfSafe.has(req.method) && !acceptedOrigin(req)) return fail(res, 403, 'Origem não autorizada')
      if (path === '/api/status' && req.method === 'GET') return json(res, 200, { version: VERSION, configured: !!readJson('admin.json'), totpRequired: true, trustedDevice: !!findTrusted(cookies(req).als_trusted) })
      if (path === '/api/health' && req.method === 'GET') return json(res, 200, { ok: true, version: VERSION })
      if (path === '/api/setup/begin' && req.method === 'POST') {
        if (readJson('admin.json')) return fail(res, 409, 'Painel já configurado')
        if (!limit(ip, 'setup', 8)) return fail(res, 429, 'Muitas tentativas')
        const input = await body(req)
        const expected = fs.readFileSync(dataPath('bootstrap-token'), 'utf8').trim()
        if (!constantEquals(input.bootstrap, expected)) { audit('setup_rejected', { ip }); return fail(res, 401, 'Código de instalação inválido') }
        const secret = base32(crypto.randomBytes(20))
        const id = randomToken()
        challenges.set(id, { secret, expires: Date.now() + 10 * 60000 })
        return json(res, 200, { challenge: id, secret, otpUrl: `otpauth://totp/AL%20Sistemas:admin?secret=${secret}&issuer=AL%20Sistemas&algorithm=SHA1&digits=6&period=30` })
      }
      if (path === '/api/setup/finish' && req.method === 'POST') {
        if (readJson('admin.json')) return fail(res, 409, 'Painel já configurado')
        if (!limit(ip, 'finish', 8)) return fail(res, 429, 'Muitas tentativas')
        const input = await body(req)
        const expected = fs.readFileSync(dataPath('bootstrap-token'), 'utf8').trim()
        const challenge = challenges.get(input.challenge)
        if (!constantEquals(input.bootstrap, expected) || !challenge || challenge.expires < Date.now() || !strongPassword(input.password) || !verifyTotp(challenge.secret, input.otp)) {
          audit('setup_rejected', { ip }); return fail(res, 400, 'Código, senha ou TOTP inválido')
        }
        writeJson('admin.json', { passwordHash: hashPassword(input.password), totpSecret: challenge.secret, createdAt: new Date().toISOString() })
        fs.unlinkSync(dataPath('bootstrap-token'))
        challenges.clear()
        audit('setup_complete', { success: true, ip })
        return json(res, 200, { ok: true })
      }
      if (path === '/api/login' && req.method === 'POST') {
        if (!limit(ip, 'login', 8)) return fail(res, 429, 'Acesso temporariamente limitado')
        const input = await body(req)
        const admin = readJson('admin.json')
        const trusted = findTrusted(cookies(req).als_trusted)
        // Um dispositivo confiável dispensa TOTP neste login. Ignorar um eventual
        // código antigo preenchido pelo gerenciador de senhas ou enviado por um
        // navegador com cache, sem reduzir a exigência de senha correta.
        const step = !trusted && admin && typeof input.otp === 'string' ? matchingTotpStep(admin.totpSecret, input.otp) : null
        const totpValid = step !== null && step > (admin?.lastTotpStep ?? -1)
        if (!admin || !verifyPassword(input.password, admin.passwordHash) || (!trusted && !totpValid)) {
          audit('login_failed', { ip }); return fail(res, 401, 'Senha ou código TOTP inválido')
        }
        if (totpValid) writeJson('admin.json', { ...admin, lastTotpStep: step })
        attempts.reset(`${ip}:login`)
        const info = newSession(res)
        if (input.trustDevice === true && totpValid) {
          const device = rememberDevice(req.headers['user-agent'])
          setTrustedCookie(res, device.token)
          audit('device_trusted', { ip, success: true })
        }
        audit('login_success', { ip, success: true })
        return json(res, 200, { ...info, trustedDevice: !!trusted || (input.trustDevice === true && totpValid) })
      }
      const sess = sessionFrom(req)
      if (!sess) return fail(res, 401, 'Autenticação necessária')
      if (!csrfSafe.has(req.method) && !constantEquals(req.headers['x-csrf-token'], sess.csrf)) return fail(res, 403, 'CSRF inválido')
      if (path.startsWith('/api/sync/admin/')) {
        if(!limit(ip,'sync-admin',80))return fail(res,429,'Limite de operações atingido.')
        try {
          if(path==='/api/sync/admin/overview'&&req.method==='GET')return json(res,200,await vault.sync.list())
          if(path==='/api/sync/admin/diagnosis'&&req.method==='GET')return json(res,200,await vault.sync.diagnosis(new URL(req.url,'http://localhost').searchParams.get('deviceId')))
          if(path==='/api/sync/admin/device-sample'&&req.method==='GET'){const q=new URL(req.url,'http://localhost').searchParams;return json(res,200,await vault.sync.deviceSample(q.get('deviceId'),q.get('category')))}
          if(path==='/api/sync/admin/history'&&req.method==='GET')return json(res,200,await vault.sync.history(new URL(req.url,'http://localhost').searchParams.get('deviceId')))
          if(path==='/api/sync/admin/backups'&&req.method==='GET')return json(res,200,await vault.sync.backups(new URL(req.url,'http://localhost').searchParams.get('appId')))
          const operations={'/api/sync/admin/backups/create':'createBackup','/api/sync/admin/backups/restore':'restoreBackup','/api/sync/admin/backups/delete':'deleteBackup','/api/sync/admin/invites':'invite','/api/sync/admin/applications':'register','/api/sync/admin/devices':'enroll','/api/sync/admin/revoke':'revoke','/api/sync/admin/alert-preferences':'saveAlertPreferences'}
          if(req.method!=='POST'||!Object.hasOwn(operations,path))return fail(res,405,'Operação não permitida.')
          const op=operations[path], result=await vault.sync[op](await body(req,2048))
          audit('sync_'+op,{ip,success:true});return json(res,['revoke','restoreBackup','deleteBackup','saveAlertPreferences'].includes(op)?200:201,result)
        }catch(e){return fail(res,e.status||503,e.status?e.message:'Central de Sincronização indisponível.')}
      }
      if (path === '/api/development/github-favorites') {
        if(!limit(ip,'github-favorites',80))return fail(res,429,'Limite de operações atingido.')
        try {
          if(req.method==='GET')return json(res,200,{favorites:listGithubFavorites()})
          if(req.method==='PUT')return json(res,200,saveGithubFavorite(await body(req,1024)))
          return fail(res,405,'Operação não permitida.')
        }catch(e){return fail(res,e.status||503,e.status?e.message:'Favoritos indisponíveis.')}
      }
      if (path === '/api/development/projects' && req.method === 'GET') return json(res,200,listDevelopmentProjects())
      if (path === '/api/development/projects' && req.method === 'POST') {
        if (!limit(ip,'development-write',40)) return fail(res,429,'Limite de alterações atingido.')
        const saved=saveDevelopmentProject(await body(req)); audit('development_project_created',{ip,name:saved.name,success:true}); return json(res,201,saved)
      }
      const developmentRoute=/^\/api\/development\/projects\/([a-f0-9]{24})(\/release)?$/.exec(path)
      if (developmentRoute) {
        const [,id,release]=developmentRoute
        if (release && req.method==='GET') {
          if (!limit(ip,'development-release',20)) return fail(res,429,'Limite de consultas atingido.')
          const project=getDevelopmentProject(id)
          try {return json(res,200,await catalogReleaseLookup(project))} catch(error){return fail(res,error.status||502,error.status?error.message:'Não foi possível consultar o GitHub.')}
        }
        if (!release && ['PUT','DELETE'].includes(req.method)) {
          if (!limit(ip,'development-write',40)) return fail(res,429,'Limite de alterações atingido.')
          if(req.method==='PUT'){const saved=saveDevelopmentProject(await body(req),id);audit('development_project_updated',{ip,name:saved.name,success:true});return json(res,200,saved)}
          const project=getDevelopmentProject(id);removeDevelopmentProject(id);audit('development_project_removed',{ip,name:project.name,success:true});return json(res,200,{ok:true})
        }
        return fail(res,405,'Método não permitido')
      }
      if (path.startsWith('/api/vercel/')) {
        const op=path.slice('/api/vercel/'.length),write=['cancel','redeploy'].includes(op)
        if(!(write?req.method==='POST':req.method==='GET'))return fail(res,405,'Método não permitido.')
        if(!limit(ip,write?'vercel-write':'vercel-read',write?12:80))return fail(res,429,'Limite de operações Vercel atingido.')
        try{const result=await vault.vercel(op,new URL(req.url,origin).searchParams,write?await body(req):undefined);if(write)audit('vercel_'+op,{ip,success:true});return json(res,200,result,{'cache-control':'no-store'})}catch(e){return fail(res,e.status||502,e.status?e.message:'Operação Vercel indisponível.')}
      }
      if (path.startsWith('/api/github/')) {
        const q=new URL(req.url,origin).searchParams,repo=q.get('repo'),op=path.slice('/api/github/'.length)
        if(!validateRepo(repo))return fail(res,400,'Repositório inválido.')
        if(!limit(ip,op==='source-status'?'github-poll':'github-manager',op==='source-status'?240:60))return fail(res,429,'Limite de operações GitHub atingido.')
        try{
          const manager=vault.github
          if(op==='source-preview'&&req.method==='POST'){
            if(!limit(ip,'github-upload',5))return fail(res,429,'Limite de uploads atingido.')
            const uploaded=await uploadZip(req,()=>{},22)
            let result;try{result=await manager.preview(repo,sess.key,q.get('branch'),dataPath(uploaded.name),q.get('strip')==='1')}finally{await fs.promises.rm(dataPath(uploaded.name),{force:true})}return json(res,200,result)
          }
          if(op==='path-preview'&&req.method==='POST'){if(!limit(ip,'github-text-preview',12))return fail(res,429,'Limite de prévias atingido.');return json(res,200,await manager.previewPath(repo,sess.key,await body(req)),{'cache-control':'no-store'})}
          if(op==='file-at-commit'&&req.method==='GET')return json(res,200,await manager.fileAtCommit(repo,q.get('commit'),q.get('path')),{'cache-control':'no-store'})
          if(op==='text-preview'&&req.method==='POST'){if(!limit(ip,'github-text-preview',12))return fail(res,429,'Limite de prévias atingido.');return json(res,200,await manager.previewText(repo,sess.key,await body(req,400*1024)),{'cache-control':'no-store'})}
          if(op==='source-commit'&&req.method==='POST'){const result=manager.start(repo,sess.key,await body(req));audit('github_source_requested',{ip,name:repo,success:true});return json(res,202,result)}
          if(op==='source-status'&&req.method==='GET')return json(res,200,manager.status(repo,sess.key,q.get('id')))
          if(op==='info'&&req.method==='GET')return json(res,200,await manager.info(repo,q.get('page')||'1'))
          if(op==='tree'&&req.method==='GET')return json(res,200,await manager.tree(repo,q.get('branch'),q.get('sha')),{'cache-control':'no-store'})
          if(op==='file'&&req.method==='GET')return json(res,200,await manager.file(repo,q.get('sha')),{'cache-control':'no-store'})
          if(op==='file-download'&&req.method==='GET'){
            const bytes=await manager.fileDownload(repo,q.get('sha')),name=q.get('name')||'arquivo';
            const safe=name.replace(/[^a-zA-Z0-9._-]/g,'_').slice(0,150).replace(/^\.+/,'')||'arquivo';
            res.writeHead(200,{'content-type':'application/octet-stream','content-disposition':`attachment; filename="${safe}"`,'content-length':bytes.length,'cache-control':'no-store','x-content-type-options':'nosniff'});return res.end(bytes)
          }
          if(op==='commits'&&req.method==='GET')return json(res,200,await manager.commits(repo,q.get('branch'),q.get('page')||'1'),{'cache-control':'no-store'})
          if(op==='branches'&&req.method==='POST'){const r=await manager.branch(repo,await body(req));audit('github_branch_created',{ip,name:repo,success:true});return json(res,201,r)}
          if(op==='releases'&&req.method==='GET')return json(res,200,await manager.releases(repo,q.get('page')||'1'))
          if(op==='artifacts'&&req.method==='GET')return json(res,200,await manager.artifacts(repo,Number(q.get('run'))))
          if(op==='remove'&&req.method==='POST'){const r=await manager.remove(repo,await body(req));audit('github_item_removed',{ip,name:repo,success:true});return json(res,200,r)}
          if(op==='download'&&req.method==='GET'){
            const kind=q.get('kind'),id=Number(q.get('id')),r=kind==='source'?await manager.sourceDownload(repo,q.get('ref')):await manager.download(repo,kind,id)
            if(r.location){res.writeHead(302,{location:r.location,'cache-control':'no-store','referrer-policy':'no-referrer'});return res.end()}
            const source=r.response;res.writeHead(200,{'content-type':'application/octet-stream','content-disposition':`attachment; filename="github-${kind}-${kind==='source'?'source':id}${kind==='asset'?'.bin':'.zip'}"`,'cache-control':'no-store'});await pipeline(Readable.fromWeb(source.body),res);return
          }
          return fail(res,405,'Operação não permitida.')
        }catch(e){if(res.headersSent){res.destroy();return}return fail(res,e.status||502,e.status?e.message:'Operação GitHub indisponível.')}
      }
      if (path.startsWith('/api/mongo/')) {
        if(!['GET','POST'].includes(req.method))return fail(res,405,'Operação não permitida.');
        if(!limit(ip,'mongo-browser',80))return fail(res,429,'Limite de consultas atingido.');
        try{if(path==='/api/mongo/mutate'&&req.method==='POST'){if(!limit(ip,'mongo-write',20))return fail(res,429,'Limite de alterações atingido.');const result=await vault.mongoMutate(await body(req,60*1024));audit('mongo_changed',{ip,success:true});return json(res,200,result)}if(req.method!=='GET')return fail(res,405,'Operação não permitida.');if(path==='/api/mongo/databases')return json(res,200,{databases:await vault.mongoDatabases()});if(path==='/api/mongo/collections')return json(res,200,await vault.mongoCollections(new URL(req.url,origin).searchParams.get('database')));if(path==='/api/mongo/inspect')return json(res,200,await vault.mongoInspect(new URL(req.url,origin).searchParams));return fail(res,404,'Operação desconhecida.')}catch(e){return fail(res,e.status||503,e.status?e.message:'MongoDB indisponível.')}
      }
      if (path.startsWith('/api/personal-vault')) {
        if(!limit(ip,'personal-vault-access',100))return fail(res,429,'Limite de consultas atingido.');
        try {
          const atlas=vault.personalAtlas;
          if(path==='/api/personal-vault/settings'&&req.method==='GET')return json(res,200,atlas.settings());
          if(path==='/api/personal-vault/settings'&&req.method==='POST')return json(res,200,await atlas.configure(await body(req,4096)));
          if(path==='/api/personal-vault/source'&&req.method==='GET')return json(res,200,await atlas.source(new URL(req.url,origin).searchParams.get('kind')));
          if(path==='/api/personal-vault'&&req.method==='GET')return json(res,200,atlas?.enabled()?await atlas.get():getPersonalVault());
          if(path==='/api/personal-vault'&&req.method==='POST'){if(!limit(ip,'personal-vault-write',60))return fail(res,429,'Limite de alterações atingido.');const input=await body(req,MAX_VAULT_BYTES+1024);const result=atlas?.enabled()?await atlas.save(input):savePersonalVault(input);audit('personal_vault_saved',{ip,success:true});return json(res,200,result)}
          return fail(res,405,'Método não permitido');
        }catch(e){return fail(res,e.status||503,e.status?e.message:'Armazenamento do cofre indisponível. Nenhum retorno automático ao arquivo local.')}
      }
      if (path.startsWith('/api/vault/')) {
        if (!limit(ip,'api-vault',100)) return fail(res,429,'Limite de consultas do cofre atingido.')
        try {
          if(path==='/api/vault/status' && req.method==='GET') return json(res,200,vault.status())
          if(path==='/api/vault/overview' && req.method==='GET') return json(res,200,vault.overview())
          if(path==='/api/vault/check' && req.method==='POST'){if(Object.keys(await body(req)).length)return fail(res,400,'Operação inválida');return json(res,200,await vault.check())}
          if(path==='/api/vault/disconnect' && req.method==='POST'){const result=vault.disconnect(await body(req));audit('api_vault_disconnected',{ip,success:true});return json(res,200,result)}
          if(path==='/api/vault/driver' && req.method==='GET') return json(res,200,await taskRunner({action:'mongo_driver_status'}))
          if(path==='/api/vault/driver' && req.method==='POST'){if(Object.keys(await body(req)).length)return fail(res,400,'Operação inválida');if(vault.status().driver)return fail(res,409,'Driver já instalado');return json(res,202,await taskRunner({action:'mongo_driver_install'}))}
          if(path==='/api/vault/github/repos' && req.method==='GET'){const page=new URL(req.url,origin).searchParams.get('page')||'1';return json(res,200,await vault.githubRepos(page))}
          const gitProject=path.match(/^\/api\/vault\/github\/projects\/([a-f0-9]{24})\/(actions|dispatch|release|cancel)$/)
          const directRepo=path.match(/^\/api\/vault\/github\/repositories\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/(actions|dispatch|release|cancel)$/)
          if(gitProject||directRepo){
            const project=gitProject?getDevelopmentProject(gitProject[1]):{repo:directRepo[1]+'/'+directRepo[2],name:directRepo[2].slice(0,80),type:'other',packageId:'',installed:'',channel:'preview'}, operation=gitProject?gitProject[2]:directRepo[3]
            if(!validateRepo(project.repo))return fail(res,400,'Repositório inválido.')
            if(operation==='actions'&&req.method==='GET')return json(res,200,await vault.githubActions(project.repo))
            if(operation==='release'&&req.method==='GET')return json(res,200,await vault.githubRelease(project))
            if(operation==='cancel'&&req.method==='POST'){if(!limit(ip,'github-cancel',10))return fail(res,429,'Limite de cancelamentos atingido.');const result=await vault.githubCancel(project.repo,await body(req));audit('github_workflow_cancelled',{ip,name:project.repo,success:true});return json(res,202,result)}
            if(operation==='dispatch'&&req.method==='POST'){
              if(!limit(ip,'github-dispatch',5))return fail(res,429,'Limite de disparos atingido.')
              const result=await vault.githubDispatch(project.repo,await body(req));audit('github_workflow_dispatched',{ip,name:project.repo,success:true});return json(res,202,result)
            }
            return fail(res,405,'Operação não permitida')
          }
          if(path==='/api/vault/configure' && req.method==='POST'){const result=await vault.configure(await body(req));audit('api_vault_configured',{ip,success:true});return json(res,200,result)}
          if(path==='/api/vault/credentials' && req.method==='GET')return json(res,200,await vault.list())
          if(path==='/api/vault/providers' && req.method==='GET')return json(res,200,await vault.providerOverview())
          if(path==='/api/vault/provider/check' && req.method==='POST'){if(!limit(ip,'vault-provider-check',30))return fail(res,429,'Limite de verificações atingido.');return json(res,200,await vault.providerCheck(await body(req)))}
          if(path==='/api/vault/provider/disconnect' && req.method==='POST'){if(!limit(ip,'vault-provider-disconnect',10))return fail(res,429,'Limite de alterações atingido.');const result=await vault.providerDisconnect(await body(req));audit('api_vault_disconnected',{ip,name:result.provider,success:true});return json(res,200,result)}
          if(path==='/api/vault/import/preview' && req.method==='POST'){const input=await body(req,140*1024);if(Object.keys(input).join(',')!=='text')return fail(res,400,'Campos inválidos.');return json(res,200,await vault.importPreview(input.text))}
          if(path==='/api/vault/import' && req.method==='POST'){if(!limit(ip,'vault-import',32))return fail(res,429,'Limite de importações atingido.');const result=await vault.importEnv(await body(req,140*1024));for(const item of result.results)audit('api_vault_imported',{ip,name:item.provider,success:item.saved});return json(res,200,result)}
          if(['/api/vault/recovery/export','/api/vault/recovery/preview','/api/vault/recovery/restore'].includes(path)&&req.method==='POST'){
            if(!limit(ip,'vault-recovery',8))return fail(res,429,'Limite de operações de recuperação atingido.');const input=await body(req,32*1024),admin=readJson('admin.json'),exporting=path.endsWith('/export'),preview=path.endsWith('/preview');
            const expected=exporting?'backupPassword,confirm,password':'backupPassword,confirm,file,password';
            if(Object.keys(input).sort().join(',')!==expected||input.confirm!==(exporting?'EXPORTAR':preview?'VERIFICAR':'RESTAURAR')||!verifyPassword(input.password,admin?.passwordHash)){audit('api_vault_recovery_rejected',{ip,success:false});return fail(res,403,'Confirmação ou senha administrativa inválida.')}
            if(exporting){const file=await vault.exportRecovery(input.backupPassword);audit('api_vault_recovery_exported',{ip,success:true});return json(res,200,file)}
            const result=await vault.restoreRecovery(input.file,input.backupPassword,preview);audit(preview?'api_vault_recovery_checked':'api_vault_recovery_restored',{ip,success:true});return json(res,200,result)
          }
          if(path==='/api/vault/export' && req.method==='POST'){
            if(!limit(ip,'vault-export',5))return fail(res,429,'Limite de exportações atingido.');const input=await body(req);const admin=readJson('admin.json');
            if(Object.keys(input).sort().join(',')!=='confirm,password'||input.confirm!=='EXPORTAR'||!verifyPassword(input.password,admin?.passwordHash)){audit('api_vault_export_rejected',{ip,success:false});return fail(res,403,'Confirmação ou senha administrativa inválida.')}
            const file=await vault.exportEnv();audit('api_vault_exported',{ip,success:true});res.writeHead(200,{'content-type':'application/octet-stream','content-disposition':'attachment; filename="alsistemas-credenciais.env"','cache-control':'no-store, private','pragma':'no-cache'});return res.end(file)
          }
          if(path==='/api/vault/personal-transfer' && req.method==='POST'){if(!limit(ip,'vault-personal-transfer',10))return fail(res,429,'Limite de transferências atingido.');const result=await vault.personalTransfer(await body(req,16*1024));audit('api_vault_personal_transfer',{ip,name:result.provider,success:true});return json(res,200,result)}
          if(path==='/api/vault/credentials' && req.method==='POST'){if(!limit(ip,'vault-provider-save',30))return fail(res,429,'Limite de alterações atingido.');const result=await vault.providerSave(await body(req,32*1024));audit('api_vault_saved',{ip,name:result.provider,success:true});return json(res,200,result)}
          return fail(res,405,'Operação não permitida')
        }catch(e){return fail(res,e.status||503,e.status?e.message:'Cofre indisponível.')}
      }
      if (path === '/api/institutional/content' && req.method === 'GET') return json(res,200,getContent())
      if (path === '/api/institutional/content' && req.method === 'POST') {
        const content = saveContent(await body(req, 60 * 1024)); audit('institutional_content_saved',{ip,success:true}); return json(res,200,content)
      }
      if (path === '/api/institutional/publication' && ['GET','POST'].includes(req.method)) {
        const input = req.method === 'POST' ? await body(req) : {}
        if (req.method === 'POST' && (Object.keys(input).join(',') !== 'operation' || !['prepare','publish','migrate'].includes(input.operation))) return fail(res,400,'Operação inválida')
        if (req.method === 'POST' && !limit(ip,'institutional-publication',6)) return fail(res,429,'Limite de tentativas atingido')
        try { const result = await taskRunner({action:'institutional_portal',operation:input.operation || 'status'}); if(req.method==='POST') audit('institutional_publication',{ip,action:input.operation,success:true}); return json(res,200,result) }
        catch(error) { return fail(res,422,error.message) }
      }
      if (path === '/api/session' && req.method === 'GET') return json(res, 200, { ok: true, csrf: sess.csrf, expires: sess.expires })
      if (path === '/api/logout' && req.method === 'POST') {
        terminal.closeOwner(sess.key); invalidateSession(sess.key); res.setHeader('set-cookie', `als_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${origin.startsWith('https://') ? '; Secure' : ''}`)
        audit('logout', { ip }); return json(res, 200, { ok: true })
      }
      if (path === '/api/host/ec2' && req.method === 'GET') {
        if (new URL(req.url,'http://localhost').search) return fail(res,400,'A consulta usa somente a instância local.')
        if (!limit(ip,'ec2-status',60)) return fail(res,429,'Aguarde antes de atualizar a consulta da AWS.')
        return json(res,200,await ec2Reader())
      }
      if (path === '/api/host/reboot' && req.method === 'GET') return json(res,200,hostStatus())
      if (path === '/api/host/reboot' && req.method === 'POST') {
        if (!limit(ip,'host-reboot',5)) return fail(res,429,'Muitas tentativas de reinício.')
        const input=await body(req)
        if (Object.keys(input).length!==1 || input.confirm!=='REINICIAR') return fail(res,400,'Digite REINICIAR para confirmar.')
        const baseline = hostStatus()
        if (!baseline.canCheckBoot) return fail(res,503,'Identificador de boot indisponível.')
        if (rebootRequesting || rebootPending(baseline)) return fail(res,409,'Já existe um reinício solicitado.')
        if (activeTransfers || activeTasks) return fail(res,409,'Aguarde os envios e tarefas administrativas em andamento.')
        rebootRequesting=true
        try {
          await taskRunner({action:'schedule_host_reboot'})
          audit('host_reboot_requested',{ip,success:true})
          const state=hostStatus()
          return json(res,202,rebootPending(state)?state:{state:'scheduled',canCheckBoot:true})
        } catch(error) {
          audit('host_reboot_rejected',{ip,reason:error.message,success:false})
          return fail(res,409,error.message)
        } finally {rebootRequesting=false}
      }
      if (!csrfSafe.has(req.method) && (rebootRequesting || rebootPending(hostStatus())))
        return fail(res,409,'Há um reinício solicitado. Aguarde a VPS voltar antes de fazer alterações.')
      // Todas as operações, inclusive leitura de saída, exigem origem, sessão e CSRF.
      if (path.startsWith('/api/terminal/')) {
        if (req.method !== 'POST') return fail(res,405,'Método não permitido.')
        if (!origin.startsWith('https://')) return fail(res,403,'O terminal exige o painel configurado com HTTPS.')
        const input=await body(req)
        if (path === '/api/terminal/open') {
          if(Object.keys(input).length!==1||input.confirm!=='ABRIR') return fail(res,400,'Confirme a abertura do terminal.')
          if(!limit(ip,'terminal-open',12)) return fail(res,429,'Muitas aberturas de terminal.')
          return json(res,200,await terminal.open(sess.key,sess.expires))
        }
        const match=/^\/api\/terminal\/([a-f0-9]{48})\/(poll|input|resize|close)$/.exec(path)
        if(!match) return fail(res,404,'Rota de terminal inválida.')
        const [,id,op]=match
        if(op==='poll'&&Object.keys(input).length===1) return json(res,200,terminal.poll(sess.key,id,input.cursor))
        if(op==='input'&&Object.keys(input).length===1) return json(res,200,terminal.input(sess.key,id,input.value))
        if(op==='resize'&&Object.keys(input).length===2) return json(res,200,terminal.resize(sess.key,id,input.cols,input.rows))
        if(op==='close'&&!Object.keys(input).length) return json(res,200,terminal.close(sess.key,id))
        return fail(res,400,'Parâmetros inválidos.')
      }
      if (path === '/api/host/ec2/snapshots' && ['GET','POST'].includes(req.method)) {
        if (new URL(req.url,'http://localhost').search) return fail(res,400,'A operação usa somente o disco raiz local.')
        const create=req.method==='POST'
        if (!limit(ip,create?'ec2-snapshot-create':'ec2-snapshot-list',create?8:90))
          return fail(res,429,'Muitas solicitações de snapshot. Aguarde antes de tentar novamente.')
        if (!create) {
          const result=await ebsSnapshots.list()
          return json(res,200,result.state==='ok'?result:{...result,error:snapshotMessages[result.state]||snapshotMessages.unavailable})
        }
        const input=await body(req)
        if (Object.keys(input).length!==1 || input.confirm!=='CRIAR_SNAPSHOT') return fail(res,400,'Confirme a criação do snapshot.')
        if (rebootRequesting || rebootPending(hostStatus()) || activeTransfers || activeTasks)
          return fail(res,409,'Aguarde a transferência, reinício ou tarefa administrativa em andamento.')
        activeTasks++
        try {
          const result=await ebsSnapshots.create()
          if(result.state==='accepted'){
            audit('ec2_snapshot_requested',{ip,snapshotId:result.snapshot.id,success:true})
            return json(res,202,result)
          }
          audit('ec2_snapshot_rejected',{ip,result:result.state,success:false})
          const status=['busy','pending','no_root'].includes(result.state)?409:result.state==='access_denied'?403:503
          return json(res,status,{state:result.state,error:snapshotMessages[result.state]||snapshotMessages.unavailable})
        } finally {activeTasks--}
      }
      if (req.method==='POST' && (path==='/api/updates/upload' || path==='/api/projects/iguatamaonline/update/upload' ||
          /^\/api\/projects\/[a-z][a-z0-9-]{1,39}\/hosting\/(?:upload|inspect|node-prepare)$/.test(path))) {
        if (activeTransfers >= 2) return fail(res,429,'Limite de uploads simultâneos atingido. Aguarde os envios em andamento.')
        activeTransfers++
        transferTracked = true
      }
      if (path === '/api/security/devices' && req.method === 'GET') return json(res, 200, { devices: trustedDevices(), currentId: findTrusted(cookies(req).als_trusted)?.id || null })
      if (path === '/api/security/forget-device' && req.method === 'POST') {
        await body(req)
        revokeDevice(cookies(req).als_trusted)
        removeTrustedCookie(res)
        audit('device_revoked', { ip })
        return json(res, 200, { ok: true })
      }
      if (path === '/api/security/revoke-all' && req.method === 'POST') {
        if (!limit(ip, 'security', 8)) return fail(res, 429, 'Muitas tentativas')
        const input = await body(req)
        if (Object.keys(input).length !== 0) return fail(res, 400, 'Parâmetros inesperados')
        // A sessão autenticada + origem + CSRF autorizam a revogação.
        revokeAllDevices()
        terminal.closeAll()
        writeJson('sessions.json', {}) // Revogação geral invalida também sessões persistidas.
        const secure = origin.startsWith('https://') ? '; Secure' : ''
        res.setHeader('set-cookie', [
          `als_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure}`,
          `als_trusted=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure}`
        ])
        audit('all_devices_revoked', { ip })
        return json(res, 200, { ok: true })
      }
      if (path === '/api/integrations' && req.method === 'GET') {const central=!!vault.spaceshipCentral?.();return json(res,200,{spaceship:{...spaceshipStatus(),...(central?{configured:true,central:true}:{})}})}
      if (path === '/api/integrations/spaceship' && req.method === 'POST') {
        if(vault.spaceshipCentral?.())return fail(res,409,'A Spaceship é gerenciada na Central de APIs.')
        if (!limit(ip, 'integrations', 10)) return fail(res, 429, 'Muitas tentativas')
        const input = await body(req)
        try {
          const result = saveSpaceship(input)
          audit('integration_saved', { name: 'spaceship', ip })
          return json(res, 200, result)
        } catch (e) { return fail(res, 400, e.message) }
      }
      if (path === '/api/integrations/spaceship' && req.method === 'DELETE') {
        if(vault.spaceshipCentral?.())return fail(res,409,'A Spaceship é gerenciada na Central de APIs.')
        if (!limit(ip, 'integrations', 10)) return fail(res, 429, 'Muitas tentativas')
        const result = removeSpaceship()
        audit('integration_removed', { name: 'spaceship', ip })
        return json(res, 200, result)
      }
      if (path === '/api/integrations/spaceship/dns' && req.method === 'GET') {
        if (!limit(ip, 'integrations_dns', 20)) return fail(res, 429, 'Muitas consultas')
        try {
          const domain = new URL(req.url, 'http://localhost').searchParams.get('domain')
          return json(res, 200, { records: await listSpaceshipDns(domain, spaceshipOptions) })
        } catch (e) { return fail(res, e.status || 400, e.message) }
      }
      if (path === '/api/integrations/spaceship/dns/change' && req.method === 'POST') {
        if (!limit(ip, 'integrations_dns_write', 8)) return fail(res, 429, 'Muitas operações DNS. Tente novamente mais tarde.')
        const input = await body(req)
        if (Object.keys(input).sort().join(',') !== 'command,domain') return fail(res, 400, 'Parâmetros inválidos')
        // Edição de DNS requer sessão válida, mesma origem e CSRF, sem senha repetida.
        try {
          const result = await changeDnsLocked(input.domain, input.command, spaceshipOptions)
          audit('dns_write_accepted', { ip, provider: 'spaceship', action: result.action, domain: result.domain, type: result.type, name: result.name, success: true })
          return json(res, 200, result)
        } catch (error) {
          audit('dns_write_failed', { ip, provider: 'spaceship', success: false })
          return fail(res, error.status || 400, error.message)
        }
      }
      if (path === '/api/web/inventory' || path === '/api/web/certificate') {
        if (req.method !== 'GET') return fail(res,405,'Método não permitido.')
        const query=new URL(req.url,origin).searchParams
        if (!limit(ip,'web-diagnostics',40)) return fail(res,429,'Muitas consultas de hospedagem.')
        if (path === '/api/web/inventory') {
          if ([...query].length) return fail(res,400,'Consulta inválida.')
          return json(res,200,await readTlsInventory())
        }
        if ([...query].length !== 1 || !query.has('host')) return fail(res,400,'Informe somente o domínio.')
        return json(res,200,await tlsInventory.check(query.get('host')))
      }
      if (path === '/api/domains' && req.method === 'GET') {
        if (!limit(ip, 'domains_list', 25)) return fail(res, 429, 'Muitas consultas de domínios.')
        const query = new URL(req.url, 'http://localhost').searchParams
        if ([...query.keys()].some(key => key !== 'skip') || query.getAll('skip').length > 1 ||
            (query.has('skip') && !/^\d{1,5}$/.test(query.get('skip')))) return fail(res, 400, 'Página inválida.')
        return json(res, 200, await listDomains(Number(query.get('skip') ?? 0), spaceshipOptions))
      }
      const domainRoute = /^\/api\/domains\/([a-z0-9.-]{4,253})\/(dns|diagnose|settings|pointer|redirects|redirect-check)$/.exec(path)
      if (domainRoute) {
        const zone = domainHost(domainRoute[1])
        const resource = domainRoute[2]
        const allowed = { dns:['GET'], diagnose:['GET'], settings:['POST'], pointer:['POST'], redirects:['GET','POST','DELETE'], 'redirect-check':['POST'] }
        if (!allowed[resource].includes(req.method)) return fail(res, 405, 'Método não permitido.')
        if (!limit(ip, 'domains_' + resource + '_' + req.method, req.method === 'GET' ? 30 : 8))
          return fail(res, 429, 'Muitas operações de domínio.')
        const provider = { ...spaceshipOptions, panelHost }
        const listed = { action:'list_domain_redirects', zone }
        if (req.method === 'GET') {
          if (resource === 'diagnose') {
            const query = new URL(req.url,origin).searchParams
            if ([...query.keys()].some(key => !['type','name','mode'].includes(key)) || [...query.keys()].some(key=>query.getAll(key).length !== 1))
              return fail(res,400,'Consulta DNS inválida.')
            await getDomain(zone,provider)
            const servers = query.get('mode') === 'servers'
            const host = servers ? zone : recordHost(zone,query.get('name') || '@')
            const type = servers ? 'NS' : query.get('type') || 'A'
            return json(res,200,await dnsDiagnostics(zone,{host,type,mode:servers ? 'servers' : 'record'},diagnosticOptions))
          }
          if (resource === 'dns') return json(res, 200, { records:await listSpaceshipDns(zone, provider) })
          try { return json(res, 200, await taskRunner(listed)) } catch (error) { return fail(res, error.status || 422, error.message) }
        }
        const input = await body(req)
        if (resource === 'pointer' || resource === 'settings') {
          const result = resource === 'pointer' ? await changePointer(zone, input, provider) : await changeDomainSettings(zone, input, provider)
          audit('domain_change', { ip, name:zone, action:resource === 'pointer' ? 'apontamento' : input.action, success:true })
          return json(res, 200, result)
        }
        if (resource === 'redirect-check') {
          if (Object.keys(input).sort().join(',') !== 'host,ip') return fail(res, 400, 'Parâmetros do diagnóstico inválidos.')
          const {host} = redirectSource(zone, input.host, panelHost)
          let rules
          try { rules = await taskRunner(listed) } catch (error) { return fail(res, error.status || 422, error.message) }
          const rule = rules.items.find(item => item.host === host)
          if (!rule) return fail(res, 404, 'Redirecionamento não encontrado no painel.')
          return json(res, 200, await redirectDiagnostics(rule, input.ip))
        }
        const saving = req.method === 'POST'
        if (Object.keys(input).sort().join(',') !== (saving ? 'host,revision,rule' : 'host,revision') ||
            (input.revision !== null && (typeof input.revision !== 'string' || !/^[a-f0-9]{64}$/.test(input.revision))))
          return fail(res, 400, 'Campos do redirecionamento inválidos.')
        const {host} = redirectSource(zone, input.host, panelHost)
        const task = { action:saving ? 'save_domain_redirect' : 'delete_domain_redirect', zone, host, revision:input.revision }
        if (saving) {
          const rule = input.rule
          if (!rule || typeof rule !== 'object' || Object.keys(rule).sort().join(',') !== 'code,destination,enabled,https,preserve' ||
              typeof rule.destination !== 'string' || rule.destination.length > 1100 || ![301,302].includes(rule.code) ||
              ['enabled','https','preserve'].some(key => typeof rule[key] !== 'boolean'))
            return fail(res, 400, 'Configuração de redirecionamento inválida.')
          if (input.revision === null || rule.enabled) await getDomain(zone, provider)
          task.rule = rule
        }
        try {
          const result = await taskRunner(task)
          audit('domain_redirect_change', { ip, name:host, action:saving ? 'salvar' : 'excluir', success:true })
          return json(res, 200, result)
        } catch (error) {
          audit('domain_redirect_change', { ip, name:host, action:saving ? 'salvar' : 'excluir', success:false })
          return fail(res, error.status || 422, error.message)
        }
      }
      if (path === '/api/updates/history' && req.method === 'GET') return json(res, 200, updateHistory())
      if (path === '/api/updates/targets' && req.method === 'GET') return json(res, 200, updateTargets(VERSION, PORTAL_REPO))
      if (path === '/api/updates' && req.method === 'GET') return json(res, 200, updateInfo(VERSION))
      if (path === '/api/updates/availability' && req.method === 'GET') {
        if (!limit(ip, 'update-availability', 180)) return fail(res, 429, 'Muitas consultas')
        return json(res, 200, await releaseCache.read(VERSION,updateInfo(VERSION).repo))
      }
      if (path === '/api/updates/check' && req.method === 'POST') {
        const input = await body(req)
        if (Object.keys(input).length) return fail(res, 400, 'Parâmetros não permitidos')
        if (!limit(ip, 'update-check', 12)) return fail(res, 429, 'Muitas consultas')
        return json(res, 200, await releaseCache.read(VERSION,updateInfo(VERSION).repo,{force:true}))
      }
      if (path === '/api/updates/configure' && req.method === 'POST') {
        if (!limit(ip, 'update-configure', 8)) return fail(res, 429, 'Muitas tentativas')
        const input = await body(req)
        if (Object.keys(input).sort().join(',') !== 'repo' || !validateRepo(input.repo)) return fail(res, 400, 'Repositório inválido')
        configureRepo(input.repo)
        releaseCache.invalidate()
        audit('update_repo_configured', { ip })
        return json(res, 200, updateInfo(VERSION))
      }
      if (path === '/api/updates/control' && req.method === 'GET') {
        if (!limit(ip,'update-control',180)) return fail(res,429,'Muitas consultas')
        try { return json(res,200,await taskRunner({action:'update_control_status'})) }
        catch(error) { return fail(res,503,error.message) }
      }
      if (path === '/api/updates/cancel' && req.method === 'POST') {
        if (!limit(ip,'update-cancel',10)) return fail(res,429,'Muitas tentativas')
        const input=await body(req)
        if (Object.keys(input).join(',')!=='id' || typeof input.id!=='string' || !/^[a-f0-9]{24}$/.test(input.id)) return fail(res,400,'Operação inválida')
        try {
          const result=await taskRunner({action:'cancel_update',id:input.id})
          audit('update_cancel_requested',{ip,id:input.id,pending:result.pending})
          return json(res,202,result)
        } catch(error) { audit('update_cancel_failed',{ip,id:input.id}); return fail(res,409,error.message) }
      }
      if (path === '/api/updates/apply' && req.method === 'POST') {
        if (!limit(ip, 'update-apply', 5)) return fail(res, 429, 'Muitas tentativas')
        const input = await body(req)
        // Sessão válida e token CSRF já foram verificados acima.
        // Para atualizar o núcleo, não exigir novamente a senha do login.
        const keys=Object.keys(input)
        if (keys.length && (keys.join(',') !== 'version' || typeof input.version !== 'string' || compareVersion(input.version,VERSION)!==1))
          return fail(res, 400, 'Versão de atualização inválida.')
        const repo=updateInfo(VERSION).repo
        if (!repo) return fail(res, 409, 'Configure o repositório autorizado no GitHub')
        // O arquivo de progresso não é fonte de exclusão: o helper root confirma Systemd e locks.
        try {
          if (input.version) {
            const release=await releaseCache.read(VERSION,repo)
            if (release.checkError || !release.assetsReady || release.latest!==input.version || updateInfo(VERSION).repo!==repo)
              return fail(res,409,'A versão disponível mudou ou não pôde ser verificada. Confira a Release novamente.')
          }
          const result = await taskRunner({ action: 'start_update', ...(input.version ? {version:input.version,repo} : {}) })
          audit('update_requested', { ip })
          return json(res, 202, result)
        } catch (error) {
          // Mostra o motivo real do executor restrito em vez de mascarar como "Falha interna".
          if (error.code === 'ENOENT') throw error
          audit('update_failed', { ip, reason: error.message })
          return fail(res, error.status || 422, error.message)
        }
      }
      if (path === '/api/updates/upload' && req.method === 'POST') {
        if (!limit(ip, 'update-upload', 5)) return fail(res, 429, 'Muitas tentativas de envio')
        // Upload requer sessão autenticada + mesma origem + CSRF,
        // sem credenciais repetidas em cabeçalhos HTTP.
        // A decisão de exclusão pertence ao helper root, não ao progresso antigo.
        let saved
        try {
          saved = await uploadZip(req)
          const result = await taskRunner({ action: 'start_update', upload: saved.name, sha256: saved.sha256 })
          audit('update_requested', { ip })
          return json(res, 202, result)
        } catch (error) {
          if (error.code === 'ENOENT') throw error
          audit('update_failed', { ip, reason: error.message })
          return fail(res, error.status || 422, error.message)
        } finally {
          if (saved) fs.rmSync(dataPath(saved.name), { force: true })
        }
      }
      if (path === '/api/dependencies' && req.method === 'GET') return json(res, 200, dependencyInfo())
      if (path === '/api/dependencies/status' && req.method === 'GET') return json(res,200,{status:packageProgress()})
      if (path === '/api/dependencies/history' && req.method === 'GET') {
        const query = new URL(req.url,origin).searchParams
        if ([...query.keys()].some(name=>name!=='job') || query.getAll('job').length>1 || (query.has('job') && !/^[a-f0-9]{24}$/.test(query.get('job'))))
          return fail(res,400,'Identificador de histórico inválido.')
        const job = query.get('job')
        const result = packageHistory(job)
        if (job && !result) return fail(res,404,'Operação não encontrada no histórico.')
        return json(res,200,job?{record:result}:{history:result})
      }
      if (path === '/api/dependencies/cancel' && req.method === 'POST') {
        const input = await body(req)
        if (Object.keys(input).sort().join(',') !== 'job' || typeof input.job !== 'string' || !/^[a-f0-9]{24}$/.test(input.job)) return fail(res,400,'Operação inválida')
        if (!limit(ip,'dependency-cancel',10)) return fail(res,429,'Muitas tentativas')
        try { return json(res,202,await taskRunner({action:'cancel_package',job:input.job})) }
        catch(error) { return fail(res,409,error.message) }
      }
      if (['/api/dependencies/install','/api/dependencies/remove'].includes(path) && req.method === 'POST') {
        const operation = path.endsWith('/remove') ? 'remove' : 'install'
        if (!limit(ip, 'dependency-install', 6)) return fail(res, 429, 'Muitas tentativas')
        const input = await body(req)
        if (Object.keys(input).sort().join(',') !== 'package' || !validPackageId(input.package)) return fail(res, 400, 'Pacote ou parâmetros não autorizados')
        try {
          const result = await taskRunner({ action: operation === 'remove' ? 'remove_package' : 'install_package', package: input.package })
          audit('package_' + operation + '_requested', { ip, package: input.package })
          return json(res, 202, result)
        } catch (error) {
          audit('package_' + operation + '_rejected', { ip, package: input.package })
          return fail(res, error.status || 422, error.message)
        }
      }
      if (path === '/api/monitor' && req.method === 'GET') {
        if (!limit(ip,'host-monitor',240)) return fail(res,429,'Muitas consultas de monitoramento. Aguarde e tente novamente.')
        const sample = await readHost()
        if (sample.reboot) sample.reboot = hostStatus()
        if (sample.maintenance) {
          if (activeTransfers>0) sample.maintenance.busy.push('Transferência de arquivo pelo painel')
          if (activeTasks>0) sample.maintenance.busy.push('Tarefa administrativa em andamento')
        }
        return json(res,200,sample)
      }
      if (path === '/api/host/sites' && req.method === 'GET') {
        if (!limit(ip,'host-sites',45)) return fail(res,429,'Muitas consultas de sites.')
        return json(res,200,await readSites())
      }
      if (path === '/api/services' && req.method === 'GET') return json(res, 200, serviceDiagnostics())
      if (path === '/api/services/inventory' && req.method === 'GET') {
        if (!limit(ip,'services-inventory',120)) return fail(res,429,'Muitas consultas')
        return json(res,200,serviceInventory())
      }
      if (path === '/api/database/inventory') {
        if (req.method !== 'GET') return fail(res,405,'Método não permitido')
        if (new URL(req.url,origin).search) return fail(res,400,'Consulta inválida')
        if (!limit(ip,'database-inventory',20)) return fail(res,429,'Muitas consultas ao MariaDB')
        try { return json(res,200,await readDatabase()) }
        catch (error) { return fail(res,error.status || 503,'Consulta MariaDB indisponível. Tente novamente.') }
      }
      if (path === '/api/services/timers') {
        if (req.method !== 'GET') return fail(res,405,'Método não permitido')
        if (!limit(ip,'services-timers',60)) return fail(res,429,'Muitas consultas de tarefas agendadas')
        return json(res,200,await readTimers())
      }
      if (path === '/api/services/action' && req.method === 'POST') {
        if (!limit(ip,'services-control',24)) return fail(res,429,'Muitas operações')
        const input=await body(req)
        if (Object.keys(input).sort().join(',') !== 'operation,unit' || !validServiceAction(input.unit,input.operation))
          return fail(res,400,'Serviço ou ação não permitida.')
        try {
          const result=await taskRunner({action:'control_service',unit:input.unit,operation:input.operation})
          audit('service_action',{ip,name:input.unit,action:input.operation,success:true})
          return json(res,202,result)
        } catch (error) { return fail(res,error.status || 422,error.message) }
      }
      if (path === '/api/backups/portal') {
        if (!['GET', 'POST'].includes(req.method)) return fail(res, 405, 'Método não permitido')
        if (!limit(ip, 'portal-backups', 12)) return fail(res, 429, 'Muitas consultas de backup')
        const task = { action: 'portal_backup_inventory' }
        if (req.method === 'POST') {
          const input = await body(req)
          if (Object.keys(input).join(',') !== 'backup' || typeof input.backup !== 'string' || !/^code-\d{8}T\d{6}Z-[0-9a-f]{8}$/.test(input.backup))
            return fail(res, 400, 'Identificador de backup inválido')
          task.backup = input.backup
        }
        try {
          const result = await taskRunner(task)
          if (task.backup) audit('portal_backup_verified', { ip, integrity: result.integrity })
          return json(res, 200, result)
        } catch (error) { return fail(res, error.status || 422, error.message) }
      }
      if (path === '/api/backups' && req.method === 'GET') {
        try { return json(res, 200, await taskRunner({ action: 'list_backups' })) }
        catch (err) { return fail(res, 503, 'Inventário de backups indisponível: ' + err.message) }
      }
      const projectBackupRoute = /^\/api\/projects\/([a-z][a-z0-9-]{1,39})\/backups(?:\/(verify))?$/.exec(path)
      if (projectBackupRoute) {
        const [, name, operation] = projectBackupRoute
        if (name.includes('--') || ['iguatama-teste', 'alsistemas', 'iguatamaonline'].includes(name) ||
            !projects(undefined, { withDomains: false }).some(item => item.name === name && item.backupEligible))
          return fail(res, 404, 'Backup de projeto não autorizado')
        if (!operation && req.method === 'GET') {
          if (!limit(ip, 'backup-list-project', 30)) return fail(res, 429, 'Muitas consultas de backup')
          try { return json(res, 200, await taskRunner({ action: 'list_backups', name })) }
          catch (error) { return fail(res, 503, 'Inventário de backups indisponível') }
        }
        if (operation !== 'verify' || req.method !== 'POST') return fail(res, 405, 'Método não permitido')
        if (!limit(ip, 'backup-verify', 12)) return fail(res, 429, 'Muitas verificações de backup')
        const input = await body(req)
        if (Object.keys(input).sort().join(',') !== 'archive' || typeof input.archive !== 'string' ||
            !new RegExp('^' + name + '-\\d{8}T\\d{6}Z-[a-f0-9]{8}\\.tar\\.gpg$').test(input.archive))
          return fail(res, 400, 'Nome de backup inválido')
        try {
          const result = await taskRunner({ action: 'verify_backup', name, archive: input.archive })
          audit('project_backup_verified', { ip, name, integrity: result.integrity })
          return json(res, 200, result)
        } catch (error) { return fail(res, error.status || 422, error.message) }
      }
      // Diagnóstico e histórico por projeto: consulta autenticada e somente leitura.
      // Não fornece terminal, não lê .env e não confunde configuração HTTPS com teste público.
      const projectInfoRoute = /^\/api\/projects\/([A-Za-z0-9][A-Za-z0-9._-]{0,79})\/(overview|activity|probe|logs)$/.exec(path)
      if (projectInfoRoute) {
        if (req.method !== 'GET') return fail(res, 405, 'Método não permitido')
        const [, name, section] = projectInfoRoute
        if (!limit(ip, section === 'probe' ? 'project-probe' : 'project-insights', section === 'probe' ? 12 : 90)) return fail(res, 429, 'Muitas consultas')
        try {
          if (section === 'overview') return json(res, 200, await projectOverview(name))
          if (section === 'logs') return json(res, 200, projectLogs(name))
          if (section === 'probe') return json(res, 200, await probeProjectWebsite(name))
          // Não expor IPs, motivos de erro ou eventos de outros projetos.
          const result = projectActivities(name, lastAudit(250), readJson('project-update-status.json'))
          return json(res, 200, result)
        } catch (error) { return fail(res, error.status || 503, error.status ? error.message : 'Diagnóstico indisponível') }
      }
      // Explorador com modos UNIX: somente dentro do projeto e sem seguir links.
      const explorerRoute = /^\/api\/projects\/([a-z][a-z0-9-]{1,39})\/files(?:\/(mode))?$/.exec(path)
      if (explorerRoute && ['GET', 'POST'].includes(req.method)) {
        const [, name, section] = explorerRoute
        if (['iguatama-teste', 'alsistemas'].includes(name) || name.includes('--'))
          return fail(res, 404, 'Projeto não autorizado')
        if (!limit(ip, 'file-explorer', req.method === 'POST' ? 18 : 180)) return fail(res, 429, 'Muitas consultas')
        let task
        if (req.method === 'GET' && !section) {
          const params = new URL(req.url, 'http://localhost').searchParams
          if ([...params.keys()].some(key => !['dir', 'offset', 'q', 'sort', 'kind'].includes(key))) return fail(res, 400, 'Parâmetros inesperados')
          const directory = params.get('dir') || ''
          const offset = Number(params.get('offset') || '0')
          if (directory.length > 512 || !Number.isSafeInteger(offset) || offset < 0 || offset > 4000)
            return fail(res, 400, 'Caminho ou página inválida')
          task = { action: 'project_file_explorer', name, mode: 'browse', directory, offset }
          if (['q', 'sort', 'kind'].some(key => params.has(key))) {
            const query = params.get('q') ?? '', sort = params.get('sort') ?? 'name', kind = params.get('kind') ?? 'all'
            if (query.length > 100 || /[\x00-\x1f]/.test(query) || !['name', 'modified', 'size'].includes(sort) || !['all', 'directory', 'file', 'other'].includes(kind))
              return fail(res, 400, 'Filtro de arquivos inválido')
            Object.assign(task, { query, sort, kind })
          }
        } else if (req.method === 'POST' && section === 'mode') {
          const input = await body(req)
          if (Object.keys(input).sort().join(',') !== 'expectedMode,inode,newMode,path' ||
              typeof input.path !== 'string' || input.path.length > 512 ||
              typeof input.inode !== 'string' || !/^[0-9]{1,24}$/.test(input.inode) ||
              !Number.isInteger(input.expectedMode) || input.expectedMode < 0 || input.expectedMode > 511 ||
              !Number.isInteger(input.newMode) || input.newMode < 0 || input.newMode > 511)
            return fail(res, 400, 'Informações de permissão inválidas')
          task = { action: 'project_file_explorer', name, mode: 'chmod', path: input.path,
                   newMode: input.newMode, expectedMode: input.expectedMode, inode: input.inode }
        } else return fail(res, 405, 'Método não permitido')
        try {
          const result = await taskRunner(task)
          if (task.mode === 'chmod') audit('project_file_mode_changed', { ip, name, path: task.path,
            previousMode: task.expectedMode.toString(8), mode: task.newMode.toString(8) })
          return json(res, 200, result)
        } catch (error) {
          if (task.mode === 'chmod') audit('project_file_mode_failed', { ip, name, path: task.path })
          return fail(res, error.status || 422, error.message)
        }
      }
      // Gerenciador de arquivos do projeto: leitura e configuração por helper privilegiado.
      // Nunca aceita caminhos absolutos ou operações fora de /var/www/projetos.
      const generalPermission = /^\/api\/projects\/([a-z][a-z0-9-]{1,39})\/permissions(?:\/(catalog|profile))?$/.exec(path)
      if (generalPermission && ['GET', 'POST'].includes(req.method)) {
        const [, name, section] = generalPermission
        if (['iguatama-teste', 'alsistemas'].includes(name) || name.includes('--'))
          return fail(res, 404, 'Projeto não disponível para esta operação')
        if (!limit(ip, 'other-project-permissions', req.method === 'POST' ? 16 : 40)) return fail(res, 429, 'Muitas consultas')
        let task
        if (req.method === 'GET') {
          if (section === 'profile') return fail(res, 405, 'Método não permitido')
          task = { action: 'other_project_permissions', name, mode: section === 'catalog' ? 'discover' : 'inspect' }
        } else if (section === 'profile') {
          const input = await body(req)
          if (Object.keys(input).sort().join(',') !== 'files,phpUser' || !Array.isArray(input.files) ||
              !input.files.length || input.files.length > 12 ||
              !input.files.every(p => typeof p === 'string' && p.length <= 180) ||
              typeof input.phpUser !== 'string' || !/^[a-z_][a-z0-9_-]{0,31}$/.test(input.phpUser))
            return fail(res, 400, 'Escolha arquivos válidos e um usuário PHP.')
          task = { action: 'other_project_permissions', name, mode: 'configure', files: input.files, phpUser: input.phpUser }
        } else if (!section) {
          const input = await body(req)
          if (Object.keys(input).sort().join(',') !== 'mode' || !['allow', 'restore'].includes(input.mode))
            return fail(res, 400, 'Parâmetros não permitidos')
          task = { action: 'other_project_permissions', name, mode: input.mode }
        } else return fail(res, 405, 'Método não permitido')
        try {
          const result = await taskRunner(task)
          if (req.method === 'POST') audit('project_permissions', { ip, name, mode: task.mode, fileCount: task.files?.length })
          return json(res, 200, result)
        } catch (error) {
          if (req.method === 'POST') audit('project_permissions_failed', { ip, name, mode: task.mode })
          return fail(res, error.status || 422, error.message)
        }
      }
      // Manutenção de projeto externo: escopo fixo, nunca aceita caminhos do navegador.
      if (path === '/api/projects/iguatamaonline/maintenance' && req.method === 'GET') {
        if (!limit(ip, 'external-inspect', 24)) return fail(res, 429, 'Limite de inspeções excedido')
        try { return json(res, 200, await taskRunner({ action: 'inspect_external_project', name: 'iguatamaonline' })) }
        catch (error) { return fail(res, error.status || 422, error.message) }
      }
      if (path === '/api/projects/iguatamaonline/update/status' && req.method === 'GET') {
        const result = readJson('project-update-status.json')
        return json(res, 200, { status: result && result.project === 'iguatamaonline' ? result : null })
      }
      if (path === '/api/projects/iguatamaonline/maintenance' && req.method === 'POST') {
        if (!limit(ip, 'external-repair', 8)) return fail(res, 429, 'Muitas solicitações de manutenção')
        const input = await body(req)
        if (!['allow', 'restore', 'restore_code', 'backup_code'].includes(input.mode) ||
            Object.keys(input).sort().join(',') !== (input.mode === 'restore_code' ? 'backup,mode' : 'mode') ||
            (input.mode === 'restore_code' && (typeof input.backup !== 'string' || !/^code-\d{8}T\d{6}Z-[0-9a-f]{8}$/.test(input.backup))))
          return fail(res, 400, 'Parâmetros de manutenção inválidos')
        const task = input.mode === 'restore_code'
          ? { action: 'restore_project_code', name: 'iguatamaonline', backup: input.backup }
          : input.mode === 'backup_code'
            ? { action: 'backup_external_code', name: 'iguatamaonline' }
            : { action: 'project_permissions', name: 'iguatamaonline', mode: input.mode }
        audit('task_requested', { ip, action: task.action, name: task.name })
        try {
          const result = await taskRunner(task)
          audit('task_success', { ip, action: task.action, name: task.name })
          return json(res, 200, result)
        } catch (error) {
          audit('task_failed', { ip, action: task.action, name: task.name, reason: error.message })
          return fail(res, error.status || 422, error.message)
        }
      }
      if (path === '/api/projects/iguatamaonline/update/release' && req.method === 'GET') {
        if (!limit(ip, 'external-release', 30)) return fail(res, 429, 'Limite de consultas ao GitHub excedido.')
        const repo = new URL(req.url, origin).searchParams.get('repo') || PORTAL_REPO
        if (!validateRepo(repo)) return fail(res, 400, 'Repositório inválido.')
        try { return json(res, 200, await projectReleaseLookup(repo)) }
        catch (error) { return fail(res, 422, error.message || 'Consulta indisponível.') }
      }
      if (path === '/api/projects/iguatamaonline/update/github' && req.method === 'POST') {
        if (!limit(ip, 'external-github', 5)) return fail(res, 429, 'Limite de atualizações excedido')
        const input = await body(req)
        if (!['repo', 'expectedVersion,repo'].includes(Object.keys(input).sort().join(',')) || !validateRepo(input.repo) ||
            ('expectedVersion' in input && (typeof input.expectedVersion !== 'string' || !/^[0-9]{1,9}\.[0-9]{1,9}\.[0-9]{1,9}$/.test(input.expectedVersion))))
          return fail(res, 400, 'Repositório ou parâmetros inválidos')
        try {
          const result = await taskRunner({ action: 'start_project_update', name: 'iguatamaonline', mode: 'github', repo: input.repo, ...(input.expectedVersion ? { expectedVersion: input.expectedVersion } : {}) })
          audit('task_requested', { ip, action: 'start_project_update', name: 'iguatamaonline' })
          return json(res, 202, result)
        } catch (error) { audit('task_failed', { ip, action: 'start_project_update', name: 'iguatamaonline', reason: error.message }); return fail(res, error.status || 422, error.message) }
      }
      if (path === '/api/projects/iguatamaonline/update/upload' && req.method === 'POST') {
        if (!limit(ip, 'external-upload', 5)) return fail(res, 429, 'Limite de uploads excedido')
        // Upload também depende da sessão, origem e CSRF verificados acima.
        let saved
        try {
          saved = await uploadZip(req)
          const result = await taskRunner({ action: 'start_project_update', name: 'iguatamaonline', mode: 'file', upload: saved.name, sha256: saved.sha256 })
          audit('task_requested', { ip, action: 'start_project_update', name: 'iguatamaonline' })
          return json(res, 202, result)
        } catch (error) {
          audit('task_failed', { ip, action: 'start_project_update', name: 'iguatamaonline', reason: error.message }); return fail(res, error.status || 422, error.message)
        } finally { if (saved) fs.rmSync(dataPath(saved.name), { force: true }) }
      }
      if (path === '/api/hosting/ipv4' && req.method === 'GET') {
        if (!limit(ip,'hosting-ipv4',30)) return fail(res,429,'Muitas consultas de IPv4.')
        const zone = new URL(req.url,origin).searchParams.get('zone')
        return json(res,200,await ipv4Hint(zone,hostingProvider))
      }
      if (path === '/api/hosting/projects' && req.method === 'POST') {
        if (!limit(ip,'hosting-create',10)) return fail(res,429,'Muitas solicitações de criação.')
        const plan = validateHosting(await body(req),panelHost)
        return json(res,201,await hosting.create(plan,ip))
      }
      const managedHostingRoute = /^\/api\/projects\/([a-z][a-z0-9-]{1,39})\/hosting(?:\/(dns|retry|upload|inspect|node-environment|node-prepare|node-dependencies|node-runtime|node-dependencies-logs|node-build|node-build-logs|node-process|node-process-logs|node-proxy|node-config|node-connectivity|node-deploy))?$/.exec(path)
      if (managedHostingRoute) {
        const [,name,operation] = managedHostingRoute
        if (name.includes('--') || !hosting.eligible(name)) return fail(res,404,'Projeto não disponível para publicação.')
        if (!operation && req.method === 'GET') return json(res,200,hosting.status(name))
        if (operation === 'node-deploy' && ['GET','POST'].includes(req.method)) {
          const start=req.method==='POST'
          if (!limit(ip,start?'hosting-node-deploy-start':'hosting-node-deploy-status',start?6:40)) return fail(res,429,'Muitas consultas de implantação.')
          if (new URL(req.url,'http://localhost').search) return fail(res,400,'Consulta inválida.')
          const input=start?await body(req):{}
          if (start && (!input || Object.keys(input).join(',')!=='sha256' || typeof input.sha256!=='string' || !/^[a-f0-9]{64}$/.test(input.sha256))) return fail(res,400,'Candidato inválido.')
          try {
            const result=await taskRunner({action:start?'node_deploy_start':'node_deploy_status',name,...(start?{sha256:input.sha256}:{})})
            if(start) audit('node_deploy_start',{name,ip,success:true})
            return json(res,start?202:200,result)
          } catch(error) {
            if(start) audit('node_deploy_start',{name,ip,success:false})
            return fail(res,error.status || 422,error.message)
          }
        }
        if (operation === 'node-environment' && req.method === 'GET') {
          if (!limit(ip,'hosting-node-environment',30)) return fail(res,429,'Muitas consultas do ambiente Node.js.')
          const params = new URL(req.url,'http://localhost').searchParams
          const requirement = params.get('node')
          if ([...params.keys()].some(key=>key!=='node') || params.getAll('node').length>1 || (requirement !== null && !/^[0-9xXv.*<>=~^| -]{1,80}$/.test(requirement))) return fail(res,400,'Versão Node.js inválida.')
          return json(res,200,environmentAssessment(await readNodeEnvironment(),requirement))
        }
        if (operation === 'dns' && req.method === 'GET') {
          if (!limit(ip,'hosting-dns',20)) return fail(res,429,'Muitas consultas DNS.')
          return json(res,200,await hosting.test(name))
        }
        if (operation === 'retry' && req.method === 'POST') {
          if (!limit(ip,'hosting-retry',12)) return fail(res,429,'Muitas tentativas de publicação.')
          if (Object.keys(await body(req)).length) return fail(res,400,'Parâmetros inválidos.')
          return json(res,202,hosting.retry(name))
        }
        if (['node-runtime','node-dependencies-logs','node-build-logs'].includes(operation) && req.method === 'GET') {
          if (!limit(ip,'hosting-'+operation,20)) return fail(res,429,'Muitas consultas Node.js.')
          if (new URL(req.url,'http://localhost').search) return fail(res,400,'Consulta inválida.')
          try { return json(res,200,await taskRunner({action:operation==='node-runtime'?'node_runtime_inventory':operation==='node-build-logs'?'node_build_logs':'node_dependencies_logs',name})) }
          catch(error) { return fail(res,error.status || 422,error.message) }
        }
        if (operation === 'node-dependencies' && ['GET','POST'].includes(req.method)) {
          if (!limit(ip,'hosting-node-dependencies',req.method==='POST'?6:30)) return fail(res,429,'Muitas consultas ou instalações Node.js.')
          if (new URL(req.url,'http://localhost').search || (req.method==='POST' && Object.keys(await body(req)).length)) return fail(res,400,'Parâmetros inválidos.')
          const start=req.method==='POST'
          try {
            const result=await taskRunner({action:start?'node_dependencies_start':'node_dependencies_status',name})
            if(start) audit('node_dependencies_start',{name,ip,success:true})
            return json(res,start?202:200,result)
          } catch(error) {
            if(start) audit('node_dependencies_start',{name,ip,success:false})
            return fail(res,error.status || 422,error.message)
          }
        }
        if (operation === 'node-build' && ['GET','POST'].includes(req.method)) {
          if (!limit(ip,'hosting-node-build',req.method==='POST'?6:30)) return fail(res,429,'Muitas consultas ou compilações Node.js.')
          if (new URL(req.url,'http://localhost').search || (req.method==='POST' && Object.keys(await body(req)).length)) return fail(res,400,'Parâmetros inválidos.')
          const start=req.method==='POST'
          try {
            const result=await taskRunner({action:start?'node_build_start':'node_build_status',name})
            if(start) audit('node_build_start',{name,ip,success:true})
            return json(res,start?202:200,result)
          } catch(error) {
            if(start) audit('node_build_start',{name,ip,success:false})
            return fail(res,error.status || 422,error.message)
          }
        }
        if (operation === 'node-connectivity' && req.method === 'POST') {
          if (!limit(ip,'hosting-node-connectivity',6)) return fail(res,429,'Muitas consultas de conectividade.')
          if (new URL(req.url,'http://localhost').search) return fail(res,400,'Consulta inválida.')
          const input=await body(req)
          if (!input || typeof input!=='object' || Array.isArray(input) || Object.keys(input).length) return fail(res,400,'Consulta inválida.')
          if (connectivityBusy) return fail(res,429,'Já há um diagnóstico de conectividade em andamento.')
          connectivityBusy=true
          try {
            const result=await taskRunner({action:'node_connectivity_target',name})
            return json(res,200,await connectivity(result.atlas))
          } catch(error) { return fail(res,error.status || 422,'Não foi possível consultar a conectividade do projeto.') }
          finally { connectivityBusy=false }
        }
        if (operation === 'node-config' && ['GET','POST'].includes(req.method)) {
          const mutate=req.method==='POST'
          if (!limit(ip,'hosting-node-config',mutate?20:30)) return fail(res,429,'Muitas operações de configuração.')
          if (new URL(req.url,'http://localhost').search) return fail(res,400,'Consulta inválida.')
          const input=mutate?await body(req):{}
          const op=mutate?input.operation:'status'
          if (mutate && (!['set','remove'].includes(op) || Object.keys(input).sort().join(',')!==(op==='set'?'key,operation,value':'key,operation') || typeof input.key!=='string' || !/^[A-Z][A-Z0-9_]{0,63}$/.test(input.key) || (op==='set' && (typeof input.value!=='string' || !input.value || Buffer.byteLength(input.value)>1536 || /[\x00-\x1f\x7f]/.test(input.value))))) return fail(res,400,'Variável ou valor inválido.')
          const action='node_config_'+op
          const task={action,name,...(mutate?{key:input.key}:{}),...(op==='set'?{value:input.value}:{})}
          if(Buffer.byteLength(JSON.stringify(task))>4096) return fail(res,400,'Configuração acima do limite.')
          try {
            const result=await taskRunner(task)
            if(mutate) audit(action,{name,ip,success:true})
            return json(res,200,result)
          } catch(error) {
            if(mutate) audit(action,{name,ip,success:false})
            return fail(res,error.status || 422,'Não foi possível acessar ou alterar as variáveis. Confira o nome, os limites, o formato e se a prévia está parada e o site restaurado.')
          }
        }
        if (operation === 'node-proxy' && ['GET','POST'].includes(req.method)) {
          const mutate=req.method==='POST'
          if (!limit(ip,'hosting-node-proxy',mutate?6:30)) return fail(res,429,'Muitas operações de proxy.')
          if (new URL(req.url,'http://localhost').search) return fail(res,400,'Parâmetros inválidos.')
          const input=mutate?await body(req):{}
          if (mutate && (Object.keys(input).join(',')!=='operation' || !['publish','restore'].includes(input.operation))) return fail(res,400,'Operação inválida.')
          const action=mutate?'node_proxy_'+input.operation:'node_proxy_status'
          try {
            const result=await taskRunner({action,name})
            if(mutate) audit(action,{name,ip,success:true})
            return json(res,200,result)
          } catch(error) {
            if(mutate) audit(action,{name,ip,success:false})
            return fail(res,error.status || 422,error.message)
          }
        }
        if (operation === 'node-process-logs' && req.method === 'GET') {
          if (!limit(ip,'hosting-node-process-logs',20)) return fail(res,429,'Muitas consultas de logs.')
          if (new URL(req.url,'http://localhost').search) return fail(res,400,'Consulta inválida.')
          try { return json(res,200,await taskRunner({action:'node_process_logs',name})) }
          catch(error) { return fail(res,error.status || 422,error.message) }
        }
        if (operation === 'node-process' && ['GET','POST'].includes(req.method)) {
          const mutate=req.method==='POST'
          if (!limit(ip,'hosting-node-process',mutate?8:30)) return fail(res,429,'Muitas operações de prévia.')
          if (new URL(req.url,'http://localhost').search) return fail(res,400,'Parâmetros inválidos.')
          const input=mutate?await body(req):{}
          if (mutate && (Object.keys(input).join(',')!=='operation' || !['start','stop','restart'].includes(input.operation))) return fail(res,400,'Operação inválida.')
          const action=mutate?'node_process_'+input.operation:'node_process_status'
          try {
            const result=await taskRunner({action,name})
            if(mutate) audit(action,{name,ip,success:true})
            return json(res,mutate?202:200,result)
          } catch(error) {
            if(mutate) audit(action,{name,ip,success:false})
            return fail(res,error.status || 422,error.message)
          }
        }
        if (operation === 'node-prepare' && req.method === 'GET') {
          if (!limit(ip,'hosting-node-candidate',30)) return fail(res,429,'Muitas consultas do projeto Node.js.')
          if (new URL(req.url,'http://localhost').search) return fail(res,400,'Consulta inválida.')
          try { return json(res,200,await taskRunner({action:'node_candidate_status',name})) } catch(error) { return fail(res,error.status || 422,error.message) }
        }
        if (['upload','inspect','node-prepare'].includes(operation) && req.method === 'POST') {
          if (!limit(ip,'hosting-upload',12)) return fail(res,429,'Muitos envios de ZIP.')
          let saved
          try {
            saved = await uploadZip(req,undefined,22,HOSTING_MAX_ZIP)
            const result = await taskRunner({action:operation === 'inspect' ? 'inspect_project_zip' : operation === 'node-prepare' ? 'prepare_node_zip' : 'publish_project_zip',name,upload:saved.name,sha256:saved.sha256})
            audit(operation === 'inspect' ? 'project_zip_inspected' : operation === 'node-prepare' ? 'node_candidate_prepared' : 'project_files_published',{name,ip,success:true})
            return json(res,200,result)
          } catch (error) {
            audit(operation === 'inspect' ? 'project_zip_inspected' : operation === 'node-prepare' ? 'node_candidate_prepared' : 'project_files_published',{name,ip,success:false})
            return fail(res,error.status || 422,error.message)
          } finally { if (saved) fs.rmSync(dataPath(saved.name),{force:true}) }
        }
        return fail(res,405,'Método não permitido.')
      }
      const diagnosticRoute = /^\/api\/projects\/([A-Za-z0-9][A-Za-z0-9._-]{0,79})\/diagnostics(?:\/(repair))?$/.exec(path)
      if (diagnosticRoute) {
        const [,name,repair] = diagnosticRoute
        if (['alsistemas','iguatama-teste'].includes(name)) return fail(res,404,'Projeto protegido.')
        if (!limit(ip,'project-diagnostics',30)) return fail(res,429,'Muitas consultas.')
        if (repair ? req.method !== 'POST' : req.method !== 'GET') return fail(res,405,'Método não permitido.')
        const params = new URL(req.url,'http://localhost').searchParams
        const group = params.get('group') || 'all'
        if ([...params.keys()].some(k=>k!=='group') || !['all','files','services','web','database','host','deploy','health'].includes(group)) return fail(res,400,'Consulta inválida.')
        const input = repair ? await body(req) : {}
        const operation = input.repair ?? 'deploy-timer'
        if (repair && (Object.keys(input).some(k=>k!=='repair') || !['deploy-timer','nginx-start','php-start','mariadb-start','terminal-start','inbox-start','nginx-reload','php-reload','deploy-control-permissions','deploy-backup-permissions'].includes(operation) || (operation.startsWith('deploy-') && name!=='iguatamaonline'))) return fail(res,400,'Reparo inválido.')
        try {
          const task = repair ? {action:'project_diagnostic_repair',name,repair:operation} : {action:'project_diagnostics',name,group}
          const result = await taskRunner(task)
          if (repair) audit('project_diagnostic_repair',{name,ip,repair:operation,success:true})
          return json(res,200,result)
        } catch (error) {
          if (repair) audit('project_diagnostic_repair',{name,ip,repair:operation,success:false})
          return fail(res,error.status || 422,error.message)
        }
      }
      const uploadLimitsRoute = /^\/api\/projects\/([a-z][a-z0-9-]{1,39})\/upload-limits$/.exec(path)
      if (uploadLimitsRoute && ['GET','POST'].includes(req.method)) {
        if (!limit(ip,'upload-limits',30)) return fail(res,429,'Muitas consultas.')
        const name = uploadLimitsRoute[1]
        const task = {action:'project_upload_limits',name,mode:'inspect'}
        if (req.method === 'POST') {
          const input = await body(req)
          if (!input || Object.keys(input).length !== 3 || !['nginx','upload','post'].every(k=>Number.isInteger(input[k]) && input[k]>=1 && input[k]<=320)) return fail(res,400,'Limites inválidos.')
          Object.assign(task,{mode:'apply',nginx:input.nginx,upload:input.upload,post:input.post})
        }
        try { const result = await taskRunner(task); if (req.method==='POST') audit('project_upload_limits',{ip,name,success:true}); return json(res,200,result) }
        catch (error) { return fail(res,error.status || 422,error.message) }
      }
      if (path === '/api/projects' && req.method === 'GET') return json(res, 200, { projects: projects() })
      if (path === '/api/audit' && req.method === 'GET') return json(res, 200, { events: lastAudit() })
      if (path === '/api/tasks' && req.method === 'POST') {
        if (!limit(ip, 'task', 30)) return fail(res, 429, 'Limite de tarefas excedido')
        const input = await body(req)
        const nameOk = typeof input.name === 'string' && /^[a-z][a-z0-9-]{1,39}$/.test(input.name)
        let task
        if (input.action === 'create_project' && nameOk && ['static', 'php'].includes(input.type) && (input.domain == null || (typeof input.domain === 'string' && input.domain.length <= 253)) && Object.keys(input).every(k => ['action', 'name', 'type', 'domain'].includes(k))) {
          task = { action: 'create_project', name: input.name, type: input.type, domain: input.domain || null }
        } else if (input.action === 'set_site_state' && nameOk && typeof input.enabled === 'boolean' && Object.keys(input).every(k => ['action', 'name', 'enabled'].includes(k))) {
          task = { action: 'set_site_state', name: input.name, enabled: input.enabled }
        } else if (input.action === 'validate_nginx' && Object.keys(input).length === 1) {
          task = { action: 'validate_nginx' }
        } else if (input.action === 'backup_project' && nameOk && typeof input.passphrase === 'string' && input.passphrase.length >= 16 && input.passphrase.length <= 128 && !/[\x00-\x1f]/.test(input.passphrase) && Object.keys(input).length === 3 && Object.keys(input).every(k => ['action', 'name', 'passphrase'].includes(k))) {
          task = { action: 'backup_project', name: input.name, passphrase: input.passphrase }
        } else {
          return fail(res, 400, 'Tarefa não permitida ou parâmetros inválidos')
        }
        const taskDetails = task.action === 'set_site_state' ? { enabled: task.enabled } : {}
        audit('task_requested', { ip, action: task.action, name: task.name, ...taskDetails })
        try {
          const result = await taskRunner(task)
          audit('task_success', { ip, action: task.action, name: task.name, success: true, ...taskDetails })
          return json(res, 200, result)
        } catch (err) {
          audit('task_failed', { ip, action: task.action, name: task.name, reason: err.message, ...taskDetails })
          return fail(res, err.status || 422, err.message)
        }
      }
      return fail(res, 404, 'Rota não encontrada')
    } catch (err) {
      if (err.code === 'ENOENT') return fail(res, 503, 'Instalação incompleta: execute o instalador')
      console.error('[AL Sistemas]', err.message)
      return fail(res, err.status || 500, err.status ? err.message : 'Falha interna')
    } finally {
      if (transferTracked) activeTransfers--
    }
  })
  server.on('close',()=>terminal.dispose())
  return server
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  createServer().listen(PORT, HOST, () => console.log(`AL Sistemas ${VERSION} em ${HOST}:${PORT}`))
  const portal = createPortalServer()
  portal.on('error', error => console.error('[portal institucional]', error.code || 'falha de inicialização'))
  portal.listen(PORTAL_PORT, HOST, () => console.log(`Portal institucional em ${HOST}:${PORTAL_PORT}`))
}
