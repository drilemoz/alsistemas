// Limites em memória por processo; não substituem os locks dos workers.
export function createRateLimiter({ maxEntries = 1000, windowMs = 15 * 60_000, now = Date.now } = {}) {
  const entries = new Map()
  return {
    allow(key, max) {
      const time = now()
      let entry = entries.get(key)
      if (entry && entry.until <= time) { entries.delete(key); entry = undefined }
      if (!entry) {
        if (entries.size >= maxEntries) {
          for (const [id, value] of entries) if (value.until <= time) entries.delete(id)
          if (entries.size >= maxEntries) return false // Não zerar bloqueios ativos.
        }
        entry = { count: 0, until: time + windowMs }
        entries.set(key, entry)
      }
      if (entry.count >= max) return false
      entry.count++
      return true
    },
    reset(key) { entries.delete(key) },
  }
}

// Une consultas simultâneas e reutiliza somente respostas bem-sucedidas.
// Não serve para autorizar alterações nem para verificar locks.
export function createReadCache(load, ttlMs, now = Date.now) {
  let pending, cached, until = 0
  return async () => {
    if (pending) return structuredClone(await pending)
    if (until > now()) return structuredClone(cached)
    pending = Promise.resolve().then(load).then(value => {
      cached = structuredClone(value)
      until = now() + ttlMs
      return cached
    }).finally(() => { pending = undefined })
    return structuredClone(await pending)
  }
}
