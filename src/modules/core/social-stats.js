// --------------------------------------------------
// SOCIAL STATS - Contador de seguidores
// Busca dados da RapidAPI e mantém cache atualizado
// --------------------------------------------------

import axios from 'axios'
import path from 'path'
import { fileURLToPath } from 'url'
import { createCacheStore } from './cache-store.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const RAPIDAPI_KEY = process.env.RAPIDAPI_KEY
const RAPIDAPI_HOST = process.env.RAPIDAPI_HOST
const CACHE_STALE_HOURS = parseInt(process.env.CACHE_STALE_HOURS || '24', 10)
const CACHE_PATH = path.resolve(
  __dirname,
  '../../../cache/api-contador-seguidores.json'
)
const cacheStore = createCacheStore({ cachePath: CACHE_PATH })

const PROFILES = [
  { name: 'instagram', url: process.env.INSTAGRAM_URL },
  { name: 'tiktok', url: process.env.TIKTOK_URL },
  { name: 'youtube', url: process.env.YOUTUBE_URL },
]

const axiosInstance = axios.create({
  baseURL: `https://${RAPIDAPI_HOST}`,
  headers: {
    'x-rapidapi-key': RAPIDAPI_KEY,
    'x-rapidapi-host': RAPIDAPI_HOST,
  },
  timeout: 15000,
})

// --------------------------------------------------
// BUSCA SEGUIDORES DE UM PERFIL
// --------------------------------------------------

export async function fetchSocialStats(
  profileUrl,
  client = axiosInstance
) {
  if (!RAPIDAPI_KEY || !RAPIDAPI_HOST) {
    return { success: false, error: 'missing_rapidapi_config' }
  }

  if (!profileUrl) {
    return { success: false, error: 'missing_profile_url' }
  }

  try {
    const response = await client.get('/community', {
      params: { url: profileUrl },
    })

    const data = response.data

    // O endpoint /community retorna informações completas do perfil.
    // Assumir que o campo de seguidores pode estar em data.followers ou diretamente followers.
    const followers =
      data.followers ??
      data.data?.followers ??
      data.follower_count ??
      data.followers_count ??
      0

    return { success: true, followers: Number(followers) || 0 }
  } catch (error) {
    if (error.response && error.response.status === 429) {
      return { success: false, error: 'rate_limited', status: 429 }
    }
    return { success: false, error: error.message, status: error.response?.status }
  }
}

// --------------------------------------------------
// ATUALIZA CACHE COM DADOS DE TODOS OS PERFIS
// --------------------------------------------------

export async function updateCache({
  fetchProfile = fetchSocialStats,
  cachePath = CACHE_PATH,
  delay = 500,
} = {}) {
  if (!cacheStore.canRefresh()) {
    throw new Error('Persistent cache is not configured for Vercel')
  }

  const now = new Date()
  const results = {}
  let total = 0
  let rateLimited = false
  let lastAttemptAt = now.toISOString()

  // Ler mês atual para controle de refreshes mensais
  let usageMonth = now.toISOString().slice(0, 7) // YYYY-MM
  let monthlyRefreshes = 0

  // Ler cache existente para preservar monthlyRefreshes se não mudou o mês
  let existingCache = {}
  try {
    const stored = await cacheStore.read(cachePath)
    existingCache = stored.cache || {}
    if (existingCache.usageMonth === usageMonth) {
      monthlyRefreshes = existingCache.monthlyRefreshes || 0
    }
  } catch {}

  for (const profile of PROFILES) {
    console.info(
      `[social-stats] Requesting follower stats for ${profile.name}`
    )
    const result = await fetchProfile(profile.url)

    if (!result.success) {
      const reason =
        result.error === 'missing_rapidapi_config'
          ? 'missing RapidAPI configuration'
          : result.error === 'missing_profile_url'
            ? 'missing profile URL'
            : result.status
              ? `HTTP ${result.status}`
              : 'network error'
      console.warn(
        `[social-stats] ${profile.name} request failed (${reason})`
      )
      throw new Error(
        `RapidAPI request failed for ${profile.name} (${reason})`
      )
    }

    console.info(
      `[social-stats] ${profile.name} request succeeded`
    )

    results[profile.name] = result.followers || 0
    total += result.followers || 0

    // Pequena pausa entre requisições para evitar rate limit
    await new Promise((resolve) => setTimeout(resolve, delay))
  }

  monthlyRefreshes += 1

  const cacheData = {
    followers: results,
    total,
    updatedAt: now.toISOString(),
    lastAttemptAt,
    usageMonth,
    monthlyRefreshes,
    rateLimited,
  }

  await cacheStore.write(cacheData, cachePath)

  return cacheData
}

// --------------------------------------------------
// VERIFICA SE O CACHE ESTÁ DESATUALIZADO (> 24h)
// --------------------------------------------------

export function isCacheStale(cacheData) {
  if (!cacheData || !cacheData.updatedAt) return true

  const updated = new Date(cacheData.updatedAt)
  const now = new Date()
  const hoursDiff = (now - updated) / (1000 * 60 * 60)

  return hoursDiff > CACHE_STALE_HOURS
}

// --------------------------------------------------
// LÊ O CACHE ATUAL
// --------------------------------------------------

export async function readCache() {
  return cacheStore.read()
}
