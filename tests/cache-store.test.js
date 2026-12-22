import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createCacheStore } from '../src/modules/core/cache-store.js'

function response(payload) {
  return {
    ok: true,
    status: 200,
    json: async () => payload,
  }
}

test('uses Redis for durable reads and writes in serverless mode', async () => {
  const temporaryDirectory = await mkdtemp(
    path.join(os.tmpdir(), 'social-cache-store-test-')
  )
  const cachePath = path.join(temporaryDirectory, 'fallback.json')
  const storedCache = { total: 321, followers: { instagram: 321 } }
  let redisValue = JSON.stringify(storedCache)
  const requests = []

  const store = createCacheStore({
    cachePath,
    redisUrl: 'https://redis.example.invalid',
    redisToken: 'test-token-not-for-network',
    isVercel: true,
    fetchImpl: async (url, init) => {
      requests.push({ url, init })
      if (init.method === 'GET') {
        return response({ result: redisValue })
      }

      redisValue = init.body
      return response({ result: 'OK' })
    },
  })

  try {
    const snapshot = await store.read()
    const updatedCache = { total: 654, followers: { tiktok: 654 } }

    await store.write(updatedCache)

    assert.deepEqual(snapshot, { cache: storedCache, canRefresh: true })
    assert.deepEqual(JSON.parse(redisValue), updatedCache)
    assert.deepEqual(
      requests.map(({ url, init }) => [url, init.method]),
      [
        ['https://redis.example.invalid/get/social-stats', 'GET'],
        ['https://redis.example.invalid/set/social-stats', 'POST'],
      ]
    )
    assert.ok(
      requests.every(
        ({ init }) =>
          init.headers.Authorization === 'Bearer test-token-not-for-network'
      )
    )
    await assert.rejects(readFile(cachePath), { code: 'ENOENT' })
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true })
  }
})

test('serves the JSON fallback and blocks refresh when Redis is unavailable on Vercel', async () => {
  const temporaryDirectory = await mkdtemp(
    path.join(os.tmpdir(), 'social-cache-fallback-test-')
  )
  const cachePath = path.join(temporaryDirectory, 'fallback.json')
  const fallbackCache = { total: 123, followers: { youtube: 123 } }
  await writeFile(cachePath, JSON.stringify(fallbackCache))

  const store = createCacheStore({
    cachePath,
    redisUrl: 'https://redis.example.invalid',
    redisToken: 'test-token-not-for-network',
    isVercel: true,
    fetchImpl: async () => {
      throw new Error('simulated Redis outage')
    },
  })
  const originalWarn = console.warn
  console.warn = () => {}

  try {
    const snapshot = await store.read()

    assert.deepEqual(snapshot, {
      cache: fallbackCache,
      canRefresh: false,
    })
    assert.equal(
      await readFile(cachePath, 'utf8'),
      JSON.stringify(fallbackCache)
    )
    await assert.rejects(
      store.write({ total: 999 }),
      /Persistent cache update failed/
    )
  } finally {
    console.warn = originalWarn
    await rm(temporaryDirectory, { recursive: true, force: true })
  }
})
