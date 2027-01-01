// --------------------------------------------------
// SOCIAL STATS (função da Vercel) — autossuficiente
// GET  /api/social-stats          -> JSON do contador
// POST /api/social-stats/refresh  -> força atualização (protegido)
//
// Sem imports externos de propósito: a versão anterior importava
// módulos de src/ e o axios, e a função quebrava ao carregar na
// Vercel (FUNCTION_INVOCATION_FAILED), devolvendo texto de erro
// para a página. Aqui, qualquer falha responde JSON válido com
// o último número conhecido — a página nunca vê erro de parse.
//
// Orçamento da RapidAPI (plano Basic grátis da Instagram
// Statistics API): 50 chamadas/mês, hard limit. Cada atualização
// gasta 3 chamadas (Instagram, TikTok, YouTube). Por isso:
//   - atualização automática no máximo a cada 72h
//     (10 atualizações/mês x 3 = 30 chamadas, com folga);
//   - teto real de 45 chamadas por ciclo, contado no cache;
//   - o cache guarda a data/hora exata da última leva de
//     requisições (lastRefreshAt) e quantas chamadas o ciclo já
//     gastou (callsThisCycle). Ao reiniciar (cold start), a
//     função lê o cache ANTES de chamar a API: se não deu o
//     tempo ou não há orçamento, não chama.
//
// Cache permanente: com UPSTASH_REDIS_REST_URL/TOKEN configurados
// na Vercel, o cache (com a data da última leva) fica no Upstash
// e sobrevive a qualquer reinício. Sem Upstash, vale a memória
// da instância + cache forte de CDN na resposta, e a semente
// abaixo segura as chamadas até a cota renovar.
// --------------------------------------------------

// Último número conhecido (2026-12-31), usado como reserva
// quando a atualização não é possível. A cota do ciclo foi
// consumida inteira em 2026-12-31/2027-01-01 (50/50 no painel
// da RapidAPI), então a semente já nasce em backoff: nenhuma
// chamada automática antes de 2027-01-04, para não bater no
// hard limit à toa enquanto a cota não renova. Depois dessa
// data, quem manda é a data gravada no cache a cada leva.
const FALLBACK = {
  followers: { instagram: 103, tiktok: 170, youtube: 64 },
  total: 337,
  updatedAt: '2026-12-31T13:28:00.000Z',
  lastRefreshAt: '2026-12-31T13:28:00.000Z',
  lastAttemptAt: '2027-01-01T18:33:00.000Z',
  nextAttemptAfter: '2027-01-04T00:00:00.000Z',
  // Ciclo de dezembro já estourado; em janeiro a contagem recomeça
  // e quem segura até a cota renovar é o backoff acima (se ainda
  // não tiver renovado, a primeira tentativa toma 429, gasta 1
  // chamada só e o backoff empurra a próxima por mais 72h).
  usageMonth: '2026-12',
  monthlyRefreshes: 4,
  callsThisCycle: 45,
  rateLimited: true,
  rateLimitRemaining: 0,
  rateLimitResetAt: null,
}

const NETWORKS = ['instagram', 'tiktok', 'youtube']
const CALLS_PER_REFRESH = NETWORKS.length
const CACHE_KEY = 'social-stats'

// CDN segura a resposta entre instâncias: 12h fresco e até 72h
// servindo o velho enquanto revalida em segundo plano. Assim a
// função (e a RapidAPI) quase nunca é acionada por visita.
const FRESH_CACHE_CONTROL =
  'public, max-age=0, s-maxage=43200, stale-while-revalidate=259200, stale-if-error=604800'
// Quando não deu para atualizar, o CDN segura 1h e revalida em
// segundo plano por até 24h — sem martelar a função nem a cota.
const STALE_CACHE_CONTROL =
  'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400, stale-if-error=604800'

let memoryCache = null
let updateInFlight = null

function config() {
  const intervalHours = parseInt(process.env.CACHE_STALE_HOURS || '72', 10)
  const callBudget = parseInt(
    process.env.SOCIAL_STATS_MONTHLY_CALL_LIMIT || '45',
    10
  )
  return {
    // Nunca menos de 48h entre levas automáticas: 48h já fecha
    // em 45 chamadas/mês, sem margem nenhuma.
    intervalMs:
      Math.max(Number.isFinite(intervalHours) ? intervalHours : 72, 48) *
      60 *
      60 *
      1000,
    callBudget:
      Number.isFinite(callBudget) && callBudget > 0 ? callBudget : 45,
  }
}

function sendJson(req, res, status, payload, cacheControl) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', cacheControl)
  res.end(req.method === 'HEAD' ? undefined : JSON.stringify(payload))
}

// ---------- cache permanente (Upstash, se configurado) ----------

function upstashConfigured() {
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL &&
      process.env.UPSTASH_REDIS_REST_TOKEN
  )
}

async function upstash(command, init = {}) {
  const base = process.env.UPSTASH_REDIS_REST_URL.replace(/\/+$/, '')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)
  try {
    const response = await fetch(`${base}/${command}/${CACHE_KEY}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`,
        ...init.headers,
      },
      signal: controller.signal,
    })
    if (!response.ok) throw new Error(`Upstash HTTP ${response.status}`)
    const payload = await response.json()
    if (payload.error) throw new Error('Upstash rejected the command')
    return payload.result
  } finally {
    clearTimeout(timer)
  }
}

async function readPersistentCache() {
  if (!upstashConfigured()) return null
  try {
    const result = await upstash('get', { method: 'GET' })
    if (result == null) return null
    return typeof result === 'string' ? JSON.parse(result) : result
  } catch (error) {
    console.warn(
      `[social-stats] Persistent cache read failed: ${
        error instanceof Error ? error.message : 'unknown error'
      }`
    )
    return null
  }
}

async function writePersistentCache(cache) {
  if (!upstashConfigured()) return
  try {
    await upstash('set', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cache),
    })
  } catch (error) {
    console.warn(
      `[social-stats] Persistent cache write failed: ${
        error instanceof Error ? error.message : 'unknown error'
      }`
    )
  }
}

function newestCache(a, b) {
  if (!a) return b
  if (!b) return a
  const timeA = new Date(a.lastRefreshAt || a.updatedAt || 0).getTime()
  const timeB = new Date(b.lastRefreshAt || b.updatedAt || 0).getTime()
  return timeA >= timeB ? a : b
}

// Cache atual: o mais novo entre memória, Upstash e a semente.
// É daqui que sai a data da última leva antes de qualquer chamada.
async function currentCache() {
  const persistent = await readPersistentCache()
  const cache = newestCache(newestCache(memoryCache, persistent), FALLBACK)
  memoryCache = cache
  return cache
}

// ---------- decisão: chamar a API ou não ----------

// Pura e testável. Só chama se TODAS valerem:
//   1. já passou o intervalo desde a última leva (lastRefreshAt);
//   2. não estamos em backoff (nextAttemptAfter, ex.: após 429);
//   3. o ciclo ainda tem orçamento para a leva inteira (3 chamadas).
export function decideRefresh(cache, nowMs = Date.now(), cfg = config()) {
  const lastRefreshMs = new Date(
    cache?.lastRefreshAt || cache?.updatedAt || 0
  ).getTime()
  if (nowMs - lastRefreshMs < cfg.intervalMs) {
    return { shouldRefresh: false, reason: 'interval' }
  }

  const nextAttemptMs = new Date(cache?.nextAttemptAfter || 0).getTime()
  if (nextAttemptMs > nowMs) {
    return { shouldRefresh: false, reason: 'backoff' }
  }

  const usageMonth = new Date(nowMs).toISOString().slice(0, 7)
  const callsThisCycle =
    cache?.usageMonth === usageMonth ? cache.callsThisCycle || 0 : 0
  if (callsThisCycle + CALLS_PER_REFRESH > cfg.callBudget) {
    return { shouldRefresh: false, reason: 'budget' }
  }

  return { shouldRefresh: true, reason: 'due' }
}

// ---------- chamada à RapidAPI ----------

async function fetchFollowers(profileUrl) {
  const key = process.env.RAPIDAPI_KEY
  const host = process.env.RAPIDAPI_HOST
  if (!key || !host || !profileUrl) {
    throw new Error('missing configuration')
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 10000)
  try {
    const url = `https://${host}/community?url=${encodeURIComponent(profileUrl)}`
    const response = await fetch(url, {
      headers: { 'x-rapidapi-key': key, 'x-rapidapi-host': host },
      signal: controller.signal,
    })

    const remaining = response.headers.get('x-ratelimit-requests-remaining')
    const reset = response.headers.get('x-ratelimit-requests-reset')
    const rateLimit = {
      remaining:
        remaining != null && Number.isFinite(Number(remaining))
          ? Number(remaining)
          : null,
      // O header de reset vem em segundos até renovar.
      resetAt:
        reset != null && Number.isFinite(Number(reset))
          ? new Date(Date.now() + Number(reset) * 1000).toISOString()
          : null,
    }

    if (!response.ok) {
      const error = new Error(`RapidAPI HTTP ${response.status}`)
      error.status = response.status
      error.rateLimit = rateLimit
      throw error
    }
    const data = await response.json()
    const raw =
      data?.followers ??
      data?.data?.followers ??
      data?.follower_count ??
      data?.followers_count
    const followers = Number(raw)
    if (!Number.isSafeInteger(followers) || followers < 0) {
      throw new Error('invalid follower count')
    }
    return { followers, rateLimit }
  } finally {
    clearTimeout(timer)
  }
}

// Uma leva de requisições. Salva resultado parcial por rede:
// se uma rede falhar, mantém o número anterior dela e não perde
// o que as outras trouxeram. Se vier 429, para na hora (não
// chama as redes restantes) e entra em backoff longo.
async function refresh(previous) {
  if (updateInFlight) return updateInFlight

  updateInFlight = (async () => {
    const profiles = [
      ['instagram', process.env.INSTAGRAM_URL],
      ['tiktok', process.env.TIKTOK_URL],
      ['youtube', process.env.YOUTUBE_URL],
    ]
    const now = new Date()
    const usageMonth = now.toISOString().slice(0, 7)
    const sameCycle = previous?.usageMonth === usageMonth

    const followers = { ...(previous?.followers || {}) }
    let callsSpent = 0
    let successes = 0
    let rateLimited = false
    let rateLimitRemaining = previous?.rateLimitRemaining ?? null
    let rateLimitResetAt = previous?.rateLimitResetAt ?? null
    let lastError = null

    for (const [name, url] of profiles) {
      try {
        callsSpent += 1
        const result = await fetchFollowers(url)
        followers[name] = result.followers
        successes += 1
        if (result.rateLimit.remaining != null) {
          rateLimitRemaining = result.rateLimit.remaining
        }
        if (result.rateLimit.resetAt) {
          rateLimitResetAt = result.rateLimit.resetAt
        }
      } catch (error) {
        lastError = error
        if (error?.rateLimit?.remaining != null) {
          rateLimitRemaining = error.rateLimit.remaining
        }
        if (error?.rateLimit?.resetAt) {
          rateLimitResetAt = error.rateLimit.resetAt
        }
        if (error?.status === 429) {
          rateLimited = true
          break
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 500))
    }

    const total = NETWORKS.reduce(
      (sum, name) => sum + (followers[name] || 0),
      0
    )
    const cfg = config()
    // Backoff: até o reset informado pela API, ou um intervalo
    // inteiro quando ela não informa. Nunca retentar em 1h.
    const nextAttemptAfter = rateLimited
      ? rateLimitResetAt &&
        new Date(rateLimitResetAt).getTime() > now.getTime()
        ? rateLimitResetAt
        : new Date(now.getTime() + cfg.intervalMs).toISOString()
      : successes === 0
        ? new Date(now.getTime() + cfg.intervalMs).toISOString()
        : null

    const cache = {
      followers,
      total,
      // updatedAt/lastRefreshAt só avançam se alguma rede respondeu;
      // numa leva toda falha, a data da última leva boa fica intacta
      // e quem segura a próxima tentativa é o backoff.
      updatedAt: successes > 0 ? now.toISOString() : previous.updatedAt,
      lastRefreshAt:
        successes > 0
          ? now.toISOString()
          : previous.lastRefreshAt || previous.updatedAt,
      lastAttemptAt: now.toISOString(),
      nextAttemptAfter,
      usageMonth,
      monthlyRefreshes:
        (sameCycle ? previous.monthlyRefreshes || 0 : 0) +
        (successes > 0 ? 1 : 0),
      callsThisCycle:
        (sameCycle ? previous.callsThisCycle || 0 : 0) + callsSpent,
      rateLimited,
      rateLimitRemaining,
      rateLimitResetAt,
    }

    memoryCache = cache
    await writePersistentCache(cache)

    if (successes === 0 && lastError) {
      const error = new Error(
        `refresh failed: ${
          lastError instanceof Error ? lastError.message : 'unknown error'
        }`
      )
      error.cache = cache
      throw error
    }
    return cache
  })().finally(() => {
    updateInFlight = null
  })

  return updateInFlight
}

// ---------- handler ----------

export default async function socialStatsHandler(req, res) {
  try {
    const url = req.url || ''
    const isRefresh =
      req.query?.refresh === '1' ||
      url.startsWith('/api/social-stats/refresh')

    if (req.method === 'POST' && isRefresh) {
      const token = process.env.REFRESH_SECRET_TOKEN
      if (!token || req.headers?.authorization !== `Bearer ${token}`) {
        return sendJson(req, res, 401, { error: 'unauthorized' }, 'no-store')
      }
      // Manual (protegido por token): ignora intervalo e backoff,
      // porque é decisão deliberada do Lucas — mas a leva continua
      // contando no orçamento gravado no cache.
      try {
        const updated = await refresh(await currentCache())
        return sendJson(req, res, 200, updated, 'no-store')
      } catch (error) {
        console.error(
          `[social-stats] Manual refresh failed: ${
            error instanceof Error ? error.message : 'unknown error'
          }`
        )
        return sendJson(
          req,
          res,
          502,
          { error: 'refresh failed', ...(error.cache || memoryCache || FALLBACK) },
          'no-store'
        )
      }
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD, POST')
      return sendJson(
        req,
        res,
        405,
        { error: 'method not allowed' },
        'no-store'
      )
    }

    // Antes de qualquer chamada: lê o cache (memória/Upstash/
    // semente), confere a data da última leva e o orçamento.
    const cache = await currentCache()
    const decision = decideRefresh(cache)
    if (!decision.shouldRefresh) {
      if (decision.reason !== 'interval') {
        res.setHeader('X-Social-Stats-Stale', 'true')
      }
      return sendJson(req, res, 200, cache, FRESH_CACHE_CONTROL)
    }

    try {
      const updated = await refresh(cache)
      return sendJson(req, res, 200, updated, FRESH_CACHE_CONTROL)
    } catch (error) {
      console.error(
        `[social-stats] Automatic refresh failed: ${
          error instanceof Error ? error.message : 'unknown error'
        }`
      )
      res.setHeader('X-Social-Stats-Stale', 'true')
      return sendJson(
        req,
        res,
        200,
        error.cache || memoryCache || FALLBACK,
        STALE_CACHE_CONTROL
      )
    }
  } catch (error) {
    // Última linha de defesa: nunca devolver texto de erro.
    console.error(
      `[social-stats] Unexpected failure: ${
        error instanceof Error ? error.message : 'unknown error'
      }`
    )
    try {
      return sendJson(
        req,
        res,
        200,
        memoryCache || FALLBACK,
        STALE_CACHE_CONTROL
      )
    } catch {
      res.statusCode = 200
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify(FALLBACK))
    }
  }
}
