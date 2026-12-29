// --------------------------------------------------
// SOCIAL STATS HANDLER (função da Vercel)
// GET  /api/social-stats          -> cache + CDN
// POST /api/social-stats/refresh  -> força atualização (protegido)
//
// Sem cache permanente configurado, a atualização fica em memória
// nesta instância e a resposta ganha cache de CDN. Com Upstash
// configurado (variáveis UPSTASH_REDIS_REST_URL/TOKEN), o
// updateCache existente grava de forma permanente.
// --------------------------------------------------

import {
  fetchSocialStats,
  isCacheStale,
  readCache,
  updateCache,
} from './social-stats.js'

const FRESH_CACHE_CONTROL =
  'public, max-age=0, s-maxage=3600, stale-while-revalidate=82800, stale-if-error=86400'
const STALE_CACHE_CONTROL =
  'public, max-age=0, s-maxage=300, stale-while-revalidate=3600, stale-if-error=86400'

const PROFILES = [
  { name: 'instagram', url: process.env.INSTAGRAM_URL },
  { name: 'tiktok', url: process.env.TIKTOK_URL },
  { name: 'youtube', url: process.env.YOUTUBE_URL },
]

let memoryCache = null
let updateInFlight = null

function sendJson(res, status, payload, cacheControl) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', cacheControl)
  res.end(JSON.stringify(payload))
}

function isRefreshRequest(req) {
  const url = req.url || ''
  return (
    req.query?.refresh === '1' ||
    url.startsWith('/api/social-stats/refresh')
  )
}

function newestCache(a, b) {
  if (!a) return b
  if (!b) return a
  return new Date(a.updatedAt || 0) >= new Date(b.updatedAt || 0)
    ? a
    : b
}

function monthlyLimitReached(cache) {
  const limit = parseInt(
    process.env.SOCIAL_STATS_MONTHLY_REFRESH_LIMIT || '40',
    10
  )
  if (!Number.isFinite(limit) || limit <= 0 || !cache) return false
  const usageMonth = new Date().toISOString().slice(0, 7)
  return (
    cache.usageMonth === usageMonth &&
    (cache.monthlyRefreshes || 0) >= limit
  )
}

async function refreshInMemory(previousCache) {
  const now = new Date()
  const usageMonth = now.toISOString().slice(0, 7)
  const results = {}
  let total = 0

  for (const profile of PROFILES) {
    const result = await fetchSocialStats(profile.url)
    if (!result?.success) {
      throw new Error(
        `RapidAPI request failed for ${profile.name} (${
          result?.error || 'network error'
        })`
      )
    }
    results[profile.name] = result.followers
    total += result.followers
    await new Promise((resolve) => setTimeout(resolve, 500))
  }

  const monthlyRefreshes =
    (previousCache?.usageMonth === usageMonth
      ? previousCache.monthlyRefreshes || 0
      : 0) + 1

  memoryCache = {
    followers: results,
    total,
    updatedAt: now.toISOString(),
    lastAttemptAt: now.toISOString(),
    usageMonth,
    monthlyRefreshes,
    rateLimited: false,
  }
  return memoryCache
}

async function refreshOnce(previousCache) {
  if (updateInFlight) return updateInFlight

  updateInFlight = (async () => {
    try {
      const updated = await updateCache()
      memoryCache = updated
      return updated
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'unknown error'
      // Sem cache permanente, updateCache recusa antes de gastar cota;
      // nesse caso atualizamos só em memória nesta instância.
      if (message.includes('Persistent cache is not configured')) {
        return refreshInMemory(previousCache)
      }
      throw error
    }
  })().finally(() => {
    updateInFlight = null
  })

  return updateInFlight
}

export default async function socialStatsHandler(req, res) {
  if (req.method === 'POST' && isRefreshRequest(req)) {
    const refreshToken = process.env.REFRESH_SECRET_TOKEN
    const authHeader = req.headers?.authorization

    if (!refreshToken || authHeader !== `Bearer ${refreshToken}`) {
      return sendJson(res, 401, { error: 'unauthorized' }, 'no-store')
    }

    const { cache } = await readCache()
    const current = newestCache(memoryCache, cache)

    if (monthlyLimitReached(current)) {
      return sendJson(
        res,
        429,
        { error: 'monthly refresh limit reached' },
        'no-store'
      )
    }

    try {
      const updated = await refreshOnce(current)
      return sendJson(res, 200, updated, 'no-store')
    } catch (error) {
      console.error(
        `[social-stats] Manual refresh failed: ${
          error instanceof Error ? error.message : 'unknown error'
        }`
      )
      return sendJson(res, 500, { error: 'refresh failed' }, 'no-store')
    }
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD, POST')
    return sendJson(res, 405, { error: 'method not allowed' }, 'no-store')
  }

  const { cache } = await readCache()
  const current = newestCache(memoryCache, cache)

  if (current && !isCacheStale(current)) {
    return sendJson(res, 200, current, FRESH_CACHE_CONTROL)
  }

  if (monthlyLimitReached(current)) {
    if (current) {
      res.setHeader('X-Social-Stats-Stale', 'true')
      return sendJson(res, 200, current, STALE_CACHE_CONTROL)
    }
    return sendJson(res, 503, { error: 'cache not available' }, 'no-store')
  }

  try {
    const updated = await refreshOnce(current)
    return sendJson(res, 200, updated, FRESH_CACHE_CONTROL)
  } catch (error) {
    console.error(
      `[social-stats] Automatic refresh failed: ${
        error instanceof Error ? error.message : 'unknown error'
      }`
    )

    if (current) {
      res.setHeader('X-Social-Stats-Stale', 'true')
      return sendJson(res, 200, current, STALE_CACHE_CONTROL)
    }

    return sendJson(res, 503, { error: 'cache not available' }, 'no-store')
  }
}
