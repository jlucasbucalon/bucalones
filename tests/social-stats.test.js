import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const profileUrls = [
  'https://instagram.example/profile',
  'https://tiktok.example/profile',
  'https://youtube.example/channel',
]

const environment = {
  RAPIDAPI_KEY: 'test-key-not-for-network',
  RAPIDAPI_HOST: 'rapidapi.example.invalid',
  INSTAGRAM_URL: profileUrls[0],
  TIKTOK_URL: profileUrls[1],
  YOUTUBE_URL: profileUrls[2],
  CACHE_STALE_HOURS: '24',
  UPSTASH_REDIS_REST_URL: '',
  UPSTASH_REDIS_REST_TOKEN: '',
  VERCEL: '0',
}

const previousEnvironment = Object.fromEntries(
  Object.keys(environment).map((key) => [key, process.env[key]])
)

Object.assign(process.env, environment)

const {
  fetchSocialStats,
  readCache,
  updateCache,
} = await import(
  new URL(
    `../src/modules/core/social-stats.js?test=${Date.now()}`,
    import.meta.url
  )
)

for (const [key, value] of Object.entries(previousEnvironment)) {
  if (value === undefined) {
    delete process.env[key]
  } else {
    process.env[key] = value
  }
}

test('reads the cache file from the repository root', async () => {
  const { cache } = await readCache()

  assert.ok(cache)
  assert.equal(typeof cache.total, 'number')
})

test('sends a community request through the injected client', async () => {
  const requests = []
  const client = {
    get: async (...args) => {
      requests.push(args)
      return { data: { followers: '42' } }
    },
  }

  const result = await fetchSocialStats(profileUrls[0], client)

  assert.deepEqual(requests, [
    ['/community', { params: { url: profileUrls[0] } }],
  ])
  assert.deepEqual(result, { success: true, followers: 42 })
})

test('rejects API responses without a supported follower field', async () => {
  const client = {
    get: async () => ({
      data: { community: { followers: 42 }, username: 'profile' },
    }),
  }

  const result = await fetchSocialStats(profileUrls[0], client)

  assert.deepEqual(result, {
    success: false,
    error: 'missing_follower_count',
    responseKeys: ['community', 'username'],
  })
})

test('rejects invalid follower counts instead of converting them to zero', async () => {
  const client = {
    get: async () => ({ data: { followers: 'unknown' } }),
  }

  const result = await fetchSocialStats(profileUrls[0], client)

  assert.deepEqual(result, {
    success: false,
    error: 'invalid_follower_count',
  })
})

test('attempts each configured profile and writes the refreshed cache', async () => {
  const temporaryDirectory = await mkdtemp(
    path.join(os.tmpdir(), 'social-stats-test-')
  )
  const cachePath = path.join(
    temporaryDirectory,
    'nested',
    'api-contador-seguidores.json'
  )
  const requestedProfiles = []
  const loggedMessages = []
  const originalInfo = console.info
  const originalWarn = console.warn
  console.info = (...args) => loggedMessages.push(args.join(' '))
  console.warn = (...args) => loggedMessages.push(args.join(' '))

  try {
    const updated = await updateCache({
      fetchProfile: async (url) => {
        requestedProfiles.push(url)
        return {
          success: true,
          followers: (requestedProfiles.length) * 10,
        }
      },
      cachePath,
      delay: 0,
    })
    const writtenCache = JSON.parse(
      await readFile(cachePath, 'utf8')
    )

    assert.deepEqual(requestedProfiles, profileUrls)
    assert.equal(updated.total, 60)
    assert.ok(
      profileUrls.every((_, index) =>
        loggedMessages.some((message) =>
          message.includes(
            ['instagram', 'tiktok', 'youtube'][index]
          )
        )
      )
    )
    assert.ok(
      loggedMessages.every(
        (message) => !message.includes(environment.RAPIDAPI_KEY)
      )
    )
    assert.deepEqual(writtenCache.followers, {
      instagram: 10,
      tiktok: 20,
      youtube: 30,
    })
  } finally {
    console.info = originalInfo
    console.warn = originalWarn
    await rm(temporaryDirectory, { recursive: true, force: true })
  }
})

test('preserves the previous cache when a profile request fails', async () => {
  const temporaryDirectory = await mkdtemp(
    path.join(os.tmpdir(), 'social-stats-failure-test-')
  )
  const cachePath = path.join(
    temporaryDirectory,
    'api-contador-seguidores.json'
  )
  const previousCache = JSON.stringify({
    followers: { instagram: 1, tiktok: 2, youtube: 3 },
    total: 6,
    updatedAt: '2026-01-01T00:00:00.000Z',
  })
  await writeFile(cachePath, previousCache)

  const originalInfo = console.info
  const originalWarn = console.warn
  console.info = () => {}
  console.warn = () => {}

  try {
    let requestCount = 0
    await assert.rejects(
      updateCache({
        fetchProfile: async () => {
          requestCount += 1
          return requestCount === 1
            ? { success: true, followers: 100 }
            : { success: false, error: 'network error' }
        },
        cachePath,
        delay: 0,
      }),
      /RapidAPI request failed for tiktok/
    )

    assert.equal(requestCount, 2)
    assert.equal(await readFile(cachePath, 'utf8'), previousCache)
  } finally {
    console.info = originalInfo
    console.warn = originalWarn
    await rm(temporaryDirectory, { recursive: true, force: true })
  }
})

test('does not call RapidAPI on Vercel without persistent storage', async () => {
  const previousEnvironment = {
    VERCEL: process.env.VERCEL,
    UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
    UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
  }
  process.env.VERCEL = '1'
  process.env.UPSTASH_REDIS_REST_URL = ''
  process.env.UPSTASH_REDIS_REST_TOKEN = ''

  const { updateCache: updateServerlessCache } = await import(
    new URL(
      `../src/modules/core/social-stats.js?vercel=${Date.now()}`,
      import.meta.url
    )
  )

  for (const [key, value] of Object.entries(previousEnvironment)) {
    if (value === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = value
    }
  }

  let requestCount = 0
  await assert.rejects(
    updateServerlessCache({
      fetchProfile: async () => {
        requestCount += 1
        return { success: true, followers: 1 }
      },
    }),
    /Persistent cache is not configured for Vercel/
  )
  assert.equal(requestCount, 0)
})
