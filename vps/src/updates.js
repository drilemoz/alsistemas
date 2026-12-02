import { readJson, writeJson } from './store.js'

export const DEFAULT_REPO = 'drilemoz/alsistemas'
export const validateRepo = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,38}\/[A-Za-z0-9_.-]{1,100}$/.test(value) && !value.includes('..') && !value.endsWith('.git')
export function configureRepo(repo) {
  if (!validateRepo(repo)) throw new Error('Repositório GitHub inválido')
  writeJson('updates-config.json', { repo })
}
export function compareVersion(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !/^\d{1,9}\.\d{1,9}\.\d{1,9}$/.test(a) || !/^\d{1,9}\.\d{1,9}\.\d{1,9}$/.test(b)) return null
  const x = a.split('.').map(Number), y = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return Math.sign(x[i] - y[i])
  return 0
}
const ACTIVE = new Set(['queued', 'checking', 'downloading', 'validating', 'backup', 'installing', 'verifying', 'rolling_back'])
export function updateInfo(version) {
  const config = readJson('updates-config.json')
  const repo = validateRepo(config?.repo) ? config.repo : DEFAULT_REPO
  let status = null
  try { status = readJson('update-status.json') } catch { /* estado ainda não disponível */ }
  if (status && ACTIVE.has(status.stage)) {
    const when = Date.parse(status.time)
    if (Number.isFinite(when) && Date.now() - when > 15 * 60_000)
      status = { ...status, stage: 'stalled', message: 'Não houve atualização do status por 15 minutos. Verifique o serviço do atualizador e os logs antes de tentar novamente.' }
  }
  return { installed: version, repo, status }
}
// Fetch real fornece ReadableStream. Limita bytes efetivamente recebidos, mesmo sem Content-Length.
export async function readReleaseBytes(response, limit, { prefix = false } = {}) {
  if (!prefix && Number(response.headers?.get('content-length') || 0) > limit)
    throw new Error('Resposta grande demais')
  const reader = response.body?.getReader()
  if (!reader) throw new Error('Resposta sem corpo legível')
  const chunks = []; let total = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      const remaining = limit - total
      if (value.byteLength > remaining && !prefix) throw new Error('Resposta grande demais')
      const part = value.subarray(0, remaining)
      chunks.push(Buffer.from(part)); total += part.byteLength
      if (prefix && total >= limit) break
    }
    return Buffer.concat(chunks, total)
  } finally { await reader.cancel().catch(() => {}) }
}
// Documentação pública é informativa. Leia o início, mesmo se o histórico completo for grande.
async function releaseDocument(repo, tag, file, fetcher) {
  if (!['README.md', 'CHANGELOG.md'].includes(file)) return null
  const url = `https://raw.githubusercontent.com/${repo}/${tag}/${file}`
  try {
    const response = await fetcher(url, { signal: AbortSignal.timeout(6000), redirect: 'error' })
    if (!response.ok) return null
    const bytes = await readReleaseBytes(response, 32768, { prefix: true })
    return bytes.toString('utf8').trim().slice(0, 4500) || null
  } catch { return null }
}

export async function checkRelease(version, fetcher = fetch, repo = updateInfo(version).repo) {
  if (!repo) return { installed: version, available: false, message: 'Configure o repositório GitHub autorizado.' }
  const controller = AbortSignal.timeout(10000)
  const response = await fetcher(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: { 'Accept': 'application/vnd.github+json', 'User-Agent': 'AL-Sistemas-VPS' }, signal: controller, redirect: 'error'
  })
  // O GitHub responde 404 quando não há Release estável, mas também para repositório
  // inexistente/privado. Confirme a existência antes de diagnosticar a causa.
  if (response.status === 404) {
    const repository = await fetcher(`https://api.github.com/repos/${repo}`, {
      headers: { 'Accept': 'application/vnd.github+json', 'User-Agent': 'AL-Sistemas-VPS' },
      signal: controller, redirect: 'error'
    })
    if (repository.ok) return {
      installed: version, repo, available: false, assetsReady: false,
      repoAccessible: true, releaseStatus: 'no_stable_release',
      message: 'Repositório encontrado, mas ainda não há Release estável pública. Envie a próxima versão ao GitHub. O workflow deve publicar automaticamente ZIP e manifesto SHA-256; confira a aba Actions se a Release não aparecer.'
    }
    if (repository.status === 404) return {
      installed: version, repo, available: false, assetsReady: false,
      repoAccessible: false, releaseStatus: 'repo_unavailable',
      message: 'Repositório não encontrado ou privado. Confira o endereço em Configurações e o acesso público às Releases.'
    }
    if (repository.status === 403 && repository.headers?.get('x-ratelimit-remaining') === '0') {
      throw Object.assign(new Error('Limite de consultas públicas do GitHub atingido. Tente novamente após a renovação da cota.'), { status: 502 })
    }
    throw Object.assign(new Error(`GitHub: HTTP ${repository.status}. Não foi possível verificar o repositório.`), { status: 502 })
  }
  if (response.status === 403 && response.headers?.get('x-ratelimit-remaining') === '0') {
    throw Object.assign(new Error('Limite de consultas públicas do GitHub atingido. Tente novamente após a renovação da cota.'), { status: 502 })
  }
  if (!response.ok) throw Object.assign(new Error(`GitHub: HTTP ${response.status}. Falha na consulta de Releases.`), { status: 502 })
  let release
  try { release = JSON.parse((await readReleaseBytes(response, 1048576)).toString('utf8')) }
  catch { throw Object.assign(new Error('Metadados da Release inválidos ou acima do limite.'), { status: 502 }) }
  if (!release || typeof release !== 'object' || Array.isArray(release) || release.draft || release.prerelease)
    throw Object.assign(new Error('Release não é uma versão estável.'), { status: 502 })
  const target = String(release.tag_name || '').replace(/^v/, '')
  const order = compareVersion(target, version)
  if (order === null) throw Object.assign(new Error('Tag da Release não é uma versão estável x.y.z'), { status: 502 })
  const assets = Array.isArray(release.assets) ? release.assets.filter(a => a && typeof a.name === 'string').map(a => a.name) : []
  const expected = [`AL-Sistemas-v${target}-VPS.zip`, 'update-manifest.json']
  const assetsReady = expected.every(name => assets.filter(asset => asset === name).length === 1)
  const releaseNotes = typeof release.body === 'string' ? release.body.slice(0, 4000).trim() : ''
  const [readme, changelogText] = await Promise.all([
    releaseDocument(repo, `v${target}`, 'README.md', fetcher),
    releaseDocument(repo, `v${target}`, 'CHANGELOG.md', fetcher)
  ])
  let changes = null
  if (changelogText) {
    // Exibe somente o bloco da versão, sem misturar mudanças de releases antigas.
    const lines = changelogText.split('\n')
    const header = new RegExp(`^#{1,3}\\s+\\[?v?${target.replaceAll('.', '\\.')}\\]?\\b`, 'i')
    const start = lines.findIndex(line => header.test(line))
    if (start !== -1) {
      const end = lines.findIndex((line, idx) => idx > start && /^#{1,3}\s+/.test(line))
      changes = lines.slice(start, end === -1 ? undefined : end).join('\n').trim().slice(0, 2500)
    }
  }
  return {
    installed: version, latest: target, repo, available: order > 0,
    assetsReady, repoAccessible: true, releaseStatus: 'published',
    publishedAt: Number.isFinite(Date.parse(release.published_at)) ? release.published_at : null,
    releaseNotes, changes, readme, readmeUrl: readme ? `https://github.com/${repo}/blob/v${target}/README.md` : null,
    message: order > 0 ? (assetsReady ? 'Pacote disponível. SHA-256 e estrutura serão conferidos antes de instalar.' : 'Release sem ZIP e manifesto SHA-256 necessários para atualização.') : 'Nenhuma versão mais recente encontrada.'
  }
}

// Coalesce concurrent tabs. Short error TTL still lets GitHub recover and prevents a retry storm.
export function createReleaseCache({ load = checkRelease, now = Date.now } = {}) {
  let entry = null
  function invalidate() { entry = null }
  async function read(version, repo, { force = false } = {}) {
    const key = version + '|' + repo
    if (entry?.key === key) {
      if (entry.pending) return entry.pending
      const ttl = entry.value?.checkError ? 60_000 : (force ? 60_000 : 30 * 60_000)
      if (now() - entry.done < ttl) return entry.value
    }
    const candidate = { key, done: 0, value: null, pending: null }
    entry = candidate
    candidate.pending = Promise.resolve().then(() => load(version, undefined, repo)).then(
      result => ({...result, checkedAt: new Date(now()).toISOString(), checkError: false}),
      error => ({installed: version, repo, checkedAt: new Date(now()).toISOString(), checkError: true,
        available: false, assetsReady: false, message: error?.status === 502 ? error.message : 'Não foi possível consultar o GitHub agora.'})
    ).then(value => {
      candidate.value = value
      candidate.done = now()
      candidate.pending = null
      return value
    })
    return candidate.pending
  }
  return { read, invalidate }
}

// Contrato de descoberta para clientes externos; as rotas existentes continuam válidas.
// Cada alvo conserva sua própria política de validação e executor privilegiado.
export function updateTargets(version, portalRepo) {
  const core = updateInfo(version)
  const rawProject = readJson('project-update-status.json')
  const project = rawProject?.project === 'iguatamaonline' ? rawProject : null
  const normalize = (state, idKey, timeKey) => {
    if (!state) return null
    const stage = state.stage === 'complete' ? 'completed' : state.stage
    return {
      operationId: state[idKey] || null, stage,
      terminal: ['completed', 'failed', 'up_to_date', 'cancelled'].includes(stage),
      updatedAt: state[timeKey] || null, message: state.message || null,
      version: state.target || state.version || state.installed || null
    }
  }
  const prefix = '/api/projects/iguatamaonline/update'
  return { schema: 1, maxUploadBytes: 32 * 1024 * 1024, targets: [
    { id: 'al-sistemas-vps', installed: version, repo: core.repo,
      routes: { release: '/api/updates/availability', github: '/api/updates/apply', upload: '/api/updates/upload', status: '/api/updates', history: '/api/updates/history', control:'/api/updates/control', cancel:'/api/updates/cancel' },
      status: normalize(core.status, 'id', 'time') },
    { id: 'iguatamaonline', repo: portalRepo,
      routes: { release: `${prefix}/release`, github: `${prefix}/github`, upload: `${prefix}/upload`, status: `${prefix}/status`, history: '/api/updates/history' },
      status: normalize(project, 'operationId', 'updatedAt') }
  ] }
}
