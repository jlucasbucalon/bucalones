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

app.get('/src/main.js', (req, res) => {
  res.type('application/javascript')
  res.sendFile(path.join(__dirname, 'src', 'main.js'))
})

app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'))
})

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`)
})