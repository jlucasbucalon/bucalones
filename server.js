import express from 'express'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const app = express()
const PORT = process.env.PORT || 3000

app.use(express.static(path.join(__dirname)))

app.get('/api/social-stats', (req, res) => {
  const cachePath = path.join(__dirname, 'cache', 'api-contador-seguidores.json')
  if (fs.existsSync(cachePath)) {
    res.type('json').send(fs.readFileSync(cachePath, 'utf8'))
  } else {
    res.status(404).json({ error: 'cache not found' })
  }
})

app.use((req, res) => {
  if (
    req.method !== 'GET' ||
    path.extname(req.path) ||
    req.path.startsWith('/api/')
  ) {
    return res.sendStatus(404)
  }

  res.sendFile(path.join(__dirname, 'index.html'))
})

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`)
})