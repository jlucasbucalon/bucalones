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
// --------------------------------------------------

// Último número conhecido (cache de 2026-12-31), usado como
// reserva quando a atualização não é possível.
const FALLBACK = {
  followers: { instagram: 103, tiktok: 170, youtube: 64 },
  total: 337,
  updatedAt: '2026-12-31T13:28:00.000Z',
  lastAttemptAt: '2026-12-29T01:52:00.000Z',
  usageMonth: '2026-12',
  monthlyRefreshes: 4,
  rateLimited: false,
}

const FRESH_CACHE_CONTROL =
  'public, max-age=0, s-maxage=3600, stale-while-revalidate=82800, stale-if-error=86400'
const STALE_CACHE_CONTROL =
  'public, max-age=0, s-maxage=300, stale-while-revalidate=3600, stale-if-error=86400'
// Não tentar atualizar de novo antes disso nesta instância,
// para não gastar cota da RapidAPI em caso de falha repetida.
const RETRY_AFTER_MS = 60 * 60 * 1000

let memoryCache = null
let lastAttemptAtMs = 0
let updateInFlight = null

function sendJson(req, res, status, payload, cacheControl) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', cacheControl)
  res.end(req.method === 'HEAD' ? undefined : JSON.stringify(payload))
}

function currentCache() {
  return memoryCache || FALLBACK
}

function isStale(cache) {
  const staleHours = parseInt(process.env.CACHE_STALE_HOURS || '24', 10)
  const updated = new Date(cache.updatedAt || 0).getTime()
  return Date.now() - updated > staleHours * 60 * 60 * 1000
}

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
    if (!response.ok) {
      throw new Error(`RapidAPI HTTP ${response.status}`)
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
    return followers
  } finally {
    clearTimeout(timer)
  }
}

async function refresh() {
  if (updateInFlight) return updateInFlight

  updateInFlight = (async () => {
    lastAttemptAtMs = Date.now()
    const profiles = [
      ['instagram', process.env.INSTAGRAM_URL],
      ['tiktok', process.env.TIKTOK_URL],
      ['youtube', process.env.YOUTUBE_URL],
    ]
    const followers = {}
    let total = 0
    for (const [name, url] of profiles) {
      followers[name] = await fetchFollowers(url)
      total += followers[name]
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
    const now = new Date()
    const previous = currentCache()
    const usageMonth = now.toISOString().slice(0, 7)
    memoryCache = {
      followers,
      total,
      updatedAt: now.toISOString(),
      lastAttemptAt: now.toISOString(),
      usageMonth,
      monthlyRefreshes:
        (previous.usageMonth === usageMonth
          ? previous.monthlyRefreshes || 0
          : 0) + 1,
      rateLimited: false,
    }
    return memoryCache
  })().finally(() => {
    updateInFlight = null
  })

  return updateInFlight
}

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
      try {
        const updated = await refresh()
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
          { error: 'refresh failed', ...currentCache() },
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

    const cache = currentCache()
    if (!isStale(cache)) {
      return sendJson(req, res, 200, cache, FRESH_CACHE_CONTROL)
    }

    if (Date.now() - lastAttemptAtMs < RETRY_AFTER_MS) {
      res.setHeader('X-Social-Stats-Stale', 'true')
      return sendJson(req, res, 200, cache, STALE_CACHE_CONTROL)
    }

    try {
      const updated = await refresh()
      return sendJson(req, res, 200, updated, FRESH_CACHE_CONTROL)
    } catch (error) {
      console.error(
        `[social-stats] Automatic refresh failed: ${
          error instanceof Error ? error.message : 'unknown error'
        }`
      )
      res.setHeader('X-Social-Stats-Stale', 'true')
      return sendJson(req, res, 200, currentCache(), STALE_CACHE_CONTROL)
    }
  } catch (error) {
    // Última linha de defesa: nunca devolver texto de erro.
    console.error(
      `[social-stats] Unexpected failure: ${
        error instanceof Error ? error.message : 'unknown error'
      }`
    )
    try {
      return sendJson(req, res, 200, currentCache(), STALE_CACHE_CONTROL)
    } catch {
      res.statusCode = 200
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify(FALLBACK))
    }
  }
}
