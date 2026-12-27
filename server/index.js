import './env.js'
import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import db from './db.js'
import authRouter from './routes/auth.js'
import experiencesRouter from './routes/experiences.js'
import resumesRouter from './routes/resumes.js'
import profileRouter from './routes/profile.js'
import templatesRouter from './routes/templates.js'
import remindersRouter from './routes/reminders.js'
import adminRouter from './routes/admin.js'
import ocrRouter from './routes/ocr.js'
import insightRouter from './routes/insight.js'
import topicsRouter from './routes/topics.js'
import { ensureAdminAccount } from './seed.js'

const app = express()
const PORT = Number(process.env.PORT) || 3000
const distDir = path.join(import.meta.dirname, '..', 'dist')
const uploadsDir = process.env.RM_DATA_DIR
  ? path.join(path.resolve(process.env.RM_DATA_DIR), 'uploads')
  : path.join(import.meta.dirname, 'uploads')

fs.mkdirSync(uploadsDir, { recursive: true })
ensureAdminAccount()

// 前后端分离部署（GitHub Pages + Render）时，按白名单放行跨域并允许携带 Cookie
const corsOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean)

if (corsOrigins.length > 0) {
  app.use((req, res, next) => {
    const origin = req.headers.origin
    if (origin && corsOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Access-Control-Allow-Credentials', 'true')
      res.setHeader('Vary', 'Origin')
    }
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS')
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
      return res.sendStatus(204)
    }
    next()
  })
}

app.use(express.json({ limit: '1mb' }))
app.use('/uploads', express.static(uploadsDir))

app.use('/api/auth', authRouter)
app.use('/api/experiences', experiencesRouter)
app.use('/api/resumes', resumesRouter)
app.use('/api/profile', profileRouter)
app.use('/api/templates', templatesRouter)
app.use('/api/reminders', remindersRouter)
app.use('/api/admin', adminRouter)
app.use('/api/ocr', ocrRouter)
app.use('/api/insight', insightRouter)
app.use('/api/topics', topicsRouter)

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
