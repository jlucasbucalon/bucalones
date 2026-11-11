import 'dotenv/config'
import axios from 'axios'
import compression from 'compression'
import express from 'express'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const app = express()
const port = Number(process.env.PORT || 3000)
const apiUrl = 'https://instagram-statistics-api.p.rapidapi.com/community'
const apiHost = 'instagram-statistics-api.p.rapidapi.com'
const refreshIntervalMs = 22.5 * 60 * 60 * 1000
const maxRefreshesPerMonth = 33
const cacheFile = path.join(__dirname, 'cache', 'api-contador-seguidores.json')
let statsCache = null
let refreshInProgress = null

function getFollowerCount(payload) {
  const count = Number(payload?.data?.usersCount ?? payload?.usersCount)
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new Error('A API não retornou uma contagem de seguidores válida.')
  }
  return count
}

async function getSocialFollowers(platform, profileUrl, apiKey) {
  const response = await axios.get(apiUrl, {
    params: { url: profileUrl },
    headers: {
      'x-rapidapi-key': apiKey,
      'x-rapidapi-host': apiHost,
    },
    timeout: 15000,
  })

  if (response.data?.meta?.code && response.data.meta.code !== 200) {
    throw new Error(response.data.meta.message || 'A API recusou a consulta.')
  }

  try {
    return getFollowerCount(response.data)
  } catch (error) {
    throw new Error(`${platform}: ${error.message}`)
  }
}

function isValidStatsCache(value) {
  const followers = value?.followers
  const counts = ['instagram', 'tiktok', 'youtube'].map(
    (platform) => followers?.[platform]
  )

  return (
    counts.every((count) => Number.isSafeInteger(count) && count >= 0) &&
    Number.isSafeInteger(value.total) &&
    value.total === counts.reduce((sum, count) => sum + count, 0) &&
    typeof value.updatedAt === 'string' &&
    Number.isFinite(Date.parse(value.updatedAt))
  )
}

function hasValidLastAttempt(value) {
  return (
    typeof value?.lastAttemptAt === 'string' &&
    Number.isFinite(Date.parse(value.lastAttemptAt))
  )
}

function getCurrentUsageMonth() {
  return new Date().toISOString().slice(0, 7)
}

function getMonthlyRefreshCount(month = getCurrentUsageMonth()) {
  const count = statsCache?.monthlyRefreshes
  return statsCache?.usageMonth === month &&
    Number.isSafeInteger(count) &&
    count >= 0
    ? count
    : 0
}

async function loadStatsCache() {
  try {
    const contents = await readFile(cacheFile, 'utf8')
    if (!contents.trim()) return

    const cachedValue = JSON.parse(contents)
    if (!isValidStatsCache(cachedValue) && !hasValidLastAttempt(cachedValue)) {
      throw new Error('O arquivo de cache contém dados inválidos.')
    }

    statsCache = cachedValue
  } catch (error) {
    if (error.code === 'ENOENT') return
    console.error('Erro ao carregar o cache de seguidores:', error.message)
  }
}

async function saveStatsCache(value) {
  await mkdir(path.dirname(cacheFile), { recursive: true })
  await writeFile(cacheFile, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

async function refreshSocialStats() {
  if (refreshInProgress) return refreshInProgress

  refreshInProgress = (async () => {
    const apiKey = process.env.RAPIDAPI_KEY?.trim()
    if (!apiKey) {
      console.error(
        'Não foi possível atualizar os seguidores: configure RAPIDAPI_KEY no arquivo .env.'
      )
      return
    }

    const lastAttemptAt = Date.parse(statsCache?.lastAttemptAt || '')
    if (
      Number.isFinite(lastAttemptAt) &&
      Date.now() - lastAttemptAt < refreshIntervalMs
    ) {
      return
    }

    const usageMonth = getCurrentUsageMonth()
    const monthlyRefreshes = getMonthlyRefreshCount(usageMonth)
    if (monthlyRefreshes >= maxRefreshesPerMonth) {
      console.log('Limite mensal de atualizações atingido; aguardando o próximo mês.')
      return
    }

    const attemptCache = {
      ...(statsCache || {}),
      lastAttemptAt: new Date().toISOString(),
      usageMonth,
      monthlyRefreshes: monthlyRefreshes + 1,
    }
    await saveStatsCache(attemptCache)
    statsCache = attemptCache

    const profiles = {
      instagram:
        process.env.INSTAGRAM_URL || 'https://www.instagram.com/bucalones',
      tiktok:
        process.env.TIKTOK_URL || 'https://www.tiktok.com/@bucalones',
      youtube:
        process.env.YOUTUBE_URL || 'https://www.youtube.com/@bucalones',
    }

    try {
      const entries = await Promise.all(
        Object.entries(profiles).map(async ([platform, profileUrl]) => [
          platform,
          await getSocialFollowers(platform, profileUrl, apiKey),
        ])
      )
      const followers = Object.fromEntries(entries)
      const updatedCache = {
        followers,
        total: Object.values(followers).reduce((sum, count) => sum + count, 0),
        updatedAt: new Date().toISOString(),
        lastAttemptAt: attemptCache.lastAttemptAt,
      }

      await saveStatsCache(updatedCache)
      statsCache = updatedCache
      console.log('Cache de seguidores atualizado.')
    } catch (error) {
      const status = error.response?.status
      const detail = status
        ? `RapidAPI respondeu HTTP ${status}.`
        : error.message
      console.error('Erro ao atualizar o cache de seguidores:', detail)
    }
  })()

  try {
    await refreshInProgress
  } catch (error) {
    console.error('Erro ao salvar o cache de seguidores:', error.message)
  } finally {
    refreshInProgress = null
  }
}

app.use(compression())
app.use(express.static(__dirname, { index: false }))

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'))
})

app.get('/api/social-stats', (_request, response) => {
  if (!isValidStatsCache(statsCache)) {
    return response.status(503).json({
      error: 'As estatísticas ainda não estão disponíveis. Tente novamente mais tarde.',
    })
  }

  return response.json({
    followers: statsCache.followers,
    total: statsCache.total,
    updatedAt: statsCache.updatedAt,
  })
})

app.use((req, res, next) => {
  if (req.path.startsWith('/api/')) return next()
  res.sendFile(path.join(__dirname, 'index.html'))
})

await loadStatsCache()
app.listen(port, () => {
  console.log(`Servidor disponível em http://localhost:${port}`)
})

const scheduleRefresh = (initial = false) => {
  const now = Date.now()
  let delay

  if (getMonthlyRefreshCount() >= maxRefreshesPerMonth) {
    const nextMonth = new Date()
    nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1, 1)
    nextMonth.setUTCHours(0, 0, 0, 0)
    delay = nextMonth.getTime() - now
  } else {
    const lastAttemptAt = Date.parse(statsCache?.lastAttemptAt || '')
    delay = Number.isFinite(lastAttemptAt)
      ? Math.max(lastAttemptAt + refreshIntervalMs - now, 0)
      : initial
        ? 0
        : refreshIntervalMs
  }

  const timer = setTimeout(async () => {
    await refreshSocialStats()
    scheduleRefresh()
  }, delay)
  timer.unref()
}

scheduleRefresh(true)
