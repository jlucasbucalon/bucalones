import fs from 'node:fs'
import path from 'node:path'

const CACHE_KEY = 'social-stats'

export function createCacheStore({
  cachePath,
  redisUrl = process.env.UPSTASH_REDIS_REST_URL,
  redisToken = process.env.UPSTASH_REDIS_REST_TOKEN,
  isVercel = process.env.VERCEL === '1',
  fetchImpl = globalThis.fetch,
  timeout = 5000,
} = {}) {
  const hasRedis = Boolean(redisUrl && redisToken)
  const baseUrl = redisUrl?.replace(/\/+$/, '')

  function readFallback(fallbackPath) {
    try {
      return JSON.parse(fs.readFileSync(fallbackPath, 'utf8'))
    } catch (error) {
      if (error.code !== 'ENOENT') {
        console.warn('[social-stats] Could not read the JSON cache fallback')
      }
      return null
    }
  }

  async function sendCommand(command, init) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeout)

    try {
      const response = await fetchImpl(
        `${baseUrl}/${command}/${CACHE_KEY}`,
        {
          ...init,
          headers: {
            Authorization: `Bearer ${redisToken}`,
            ...init.headers,
          },
          signal: controller.signal,
        }
      )

      if (!response.ok) {
        throw new Error(`Cache storage returned HTTP ${response.status}`)
      }

      const payload = await response.json()
      if (payload.error) {
        throw new Error('Cache storage rejected the command')
      }
      return payload.result
    } finally {
      clearTimeout(timer)
    }
  }

  async function read(fallbackPath = cachePath) {
    const fallback = readFallback(fallbackPath)

    if (!hasRedis) {
      return { cache: fallback, canRefresh: !isVercel }
    }

    try {
      const result = await sendCommand('get', { method: 'GET' })
      const cache = result == null
        ? fallback
        : typeof result === 'string'
          ? JSON.parse(result)
          : result

      return { cache, canRefresh: true }
    } catch {
      console.warn(
        '[social-stats] Persistent cache unavailable; using JSON fallback'
      )
      return { cache: fallback, canRefresh: !isVercel }
    }
  }

  async function write(cache, outputPath = cachePath) {
    if (hasRedis) {
      try {
        const result = await sendCommand('set', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(cache),
        })

        if (result !== 'OK') {
          throw new Error('Cache storage did not confirm the update')
        }

        if (isVercel) return

        try {
          fs.mkdirSync(path.dirname(outputPath), { recursive: true })
          fs.writeFileSync(outputPath, JSON.stringify(cache, null, 2))
        } catch {
          console.warn(
            '[social-stats] Persistent cache updated; JSON fallback could not be refreshed'
          )
        }
        return
      } catch {
        if (isVercel) {
          throw new Error('Persistent cache update failed')
        }
        console.warn(
          '[social-stats] Persistent cache update failed; updating local JSON fallback'
        )
      }
    } else if (isVercel) {
      throw new Error('Persistent cache is not configured for Vercel')
    }

    fs.mkdirSync(path.dirname(outputPath), { recursive: true })
    fs.writeFileSync(outputPath, JSON.stringify(cache, null, 2))
  }

  return {
    read,
    write,
    canRefresh: () => !isVercel || hasRedis,
  }
}
