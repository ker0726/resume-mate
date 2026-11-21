import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import db from './db.js'
import authRouter from './routes/auth.js'
import experiencesRouter from './routes/experiences.js'
import resumesRouter from './routes/resumes.js'
import profileRouter from './routes/profile.js'
import templatesRouter from './routes/templates.js'

const app = express()
const PORT = Number(process.env.PORT) || 3000
const distDir = path.join(import.meta.dirname, '..', 'dist')
const uploadsDir = path.join(import.meta.dirname, 'uploads')

fs.mkdirSync(uploadsDir, { recursive: true })

app.use(express.json({ limit: '1mb' }))
app.use('/uploads', express.static(uploadsDir))

app.use('/api/auth', authRouter)
app.use('/api/experiences', experiencesRouter)
app.use('/api/resumes', resumesRouter)
app.use('/api/profile', profileRouter)
app.use('/api/templates', templatesRouter)

app.get('/api/health', (req, res) => {
  const row = db
    .prepare("SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .get()
  res.json({ ok: true, tables: row.n, time: new Date().toISOString() })
})

if (fs.existsSync(distDir)) {
  app.use(express.static(distDir))
  app.get('*', (req, res) => {
    res.sendFile(path.join(distDir, 'index.html'))
  })
}

app.use((err, req, res, next) => {
  console.error('[server]', err.message)
  res.status(500).json({ error: '服务器内部错误' })
})

app.listen(PORT, () => {
  console.log(`ResumeMate server: http://localhost:${PORT}`)
})
