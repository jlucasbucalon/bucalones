import express from 'express'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'
import dotenv from 'dotenv'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

dotenv.config({ path: path.join(__dirname, '.env') })

const { updateCache, isCacheStale, readCache } =
  await import('./src/modules/core/social-stats.js')

const app = express()
const PORT = process.env.PORT || 3000
const isDev =
  process.argv.includes('--dev') ||
  (!process.argv.includes('--production') &&
    process.env.NODE_ENV === 'development')
const REFRESH_SECRET_TOKEN =
  process.env.REFRESH_SECRET_TOKEN

// --------------------------------------------------
// GET /api/social-stats — Retorna cache, atualiza se estiver desatualizado
// --------------------------------------------------

app.get('/api/social-stats', async (req, res) => {
  const { cache, canRefresh } = await readCache()

  if (cache && !isCacheStale(cache)) {
    return res.type('json').send(JSON.stringify(cache))
  }

  if (!canRefresh) {
    console.warn(
      '[social-stats] Refresh skipped; persistent cache is unavailable'
    )
    if (cache) {
      return res.type('json').send(JSON.stringify(cache))
    }
    return res
      .status(503)
      .json({ error: 'persistent cache unavailable' })
  }

  // Cache está desatualizado ou não existe: tenta atualizar
  try {
    const updated = await updateCache()
    return res.type('json').send(JSON.stringify(updated))
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'unknown error'
    console.error(
      `[social-stats] Automatic refresh failed: ${message}`
    )

    // Se falhar completamente, serve o cache antigo se existir
    if (cache) {
      res.set('X-Social-Stats-Stale', 'true')
      return res.type('json').send(JSON.stringify(cache))
    }
    return res
      .status(500)
      .json({ error: 'cache not available', details: message })
  }
})

// --------------------------------------------------
// POST /api/social-stats/refresh — Força atualização do cache (protegido)
// --------------------------------------------------

app.post('/api/social-stats/refresh', async (req, res) => {
  const authHeader = req.headers['authorization']
  const expected = `Bearer ${REFRESH_SECRET_TOKEN}`

  if (!REFRESH_SECRET_TOKEN || authHeader !== expected) {
    return res.status(401).json({ error: 'unauthorized' })
  }

  try {
    const { canRefresh } = await readCache()
    if (!canRefresh) {
      return res
        .status(503)
        .json({ error: 'persistent cache unavailable' })
    }

    const cache = await updateCache()
    return res.type('json').send(JSON.stringify(cache))
  } catch (error) {
    return res
      .status(500)
      .json({ error: error.message || 'refresh failed' })
  }
})

// --------------------------------------------------
// Favicon — evita 500 quando navegador solicita /favicon.ico
// --------------------------------------------------

app.get('/favicon.ico', (req, res) => {
  res.status(204).end()
})

// --------------------------------------------------
// DEV: middleware do Vite (pula rotas /api/)
// --------------------------------------------------

if (isDev) {
  const { createServer: createViteServer } =
    await import('vite')
  const vite = await createViteServer({
    server: { middlewareMode: 'html' },
  })
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/')) {
      return next()
    }
    return vite.middlewares(req, res, next)
  })
} else {
  app.use(express.static(path.join(__dirname, 'dist')))
  app.use((req, res) => {
    if (
      req.method !== 'GET' ||
      path.extname(req.path) ||
      req.path.startsWith('/api/')
    ) {
      return res.sendStatus(404)
    }

    try {
      res.sendFile(
        path.join(__dirname, 'dist', 'index.html')
      )
    } catch {
      res.status(404).json({ error: 'not found' })
    }
  })
}

// --------------------------------------------------
// Middleware de erro global — nunca retorna 500 vazio
// --------------------------------------------------

app.use((err, req, res, next) => {
  console.error('Erro não tratado:', err)
  res.status(500).json({ error: 'internal server error' })
})

app.listen(PORT, () => {
  console.log(
    `Server running on port ${PORT} (${isDev ? 'dev' : 'prod'})`
  )
})
