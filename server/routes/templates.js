import { Router } from 'express'
import multer from 'multer'
import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import db from '../db.js'
import { requireAuth } from '../auth.js'

const router = Router()

const uploadDir = path.join(import.meta.dirname, '..', 'uploads')
fs.mkdirSync(uploadDir, { recursive: true })

const now = () => new Date().toISOString()

const ALLOWED = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
])

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase()
      cb(null, `tpl-${Date.now()}-${randomBytes(4).toString('hex')}${ext}`)
    }
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED.has(file.mimetype)) return cb(new Error('UNSUPPORTED_TEMPLATE'))
    cb(null, true)
  }
}).single('file')

const runUpload = (req, res, next) => {
  upload(req, res, (err) => {
    if (!err) return next()
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: '模板文件不能超过 10MB' })
    }
    if (err.message === 'UNSUPPORTED_TEMPLATE') {
      return res.status(400).json({ error: '模板仅支持 PDF / JPG / PNG / DOC / DOCX' })
    }
    return res.status(400).json({ error: '模板上传失败，请重试' })
  })
}

const list = (userId) =>
  db
    .prepare('SELECT id, url, name, created_at FROM resume_templates WHERE user_id = ? ORDER BY id DESC')
    .all(userId)

const listBase = () =>
  db
    .prepare('SELECT * FROM base_templates ORDER BY sort_order, rowid')
    .all()
    .map((row) => {
      let sections = []
      try {
        const value = JSON.parse(row.sections || '[]')
        sections = Array.isArray(value) ? value : []
      } catch {
        sections = []
      }
      return {
        id: row.id,
        name: row.name,
        scene: row.scene,
        accent: row.accent,
        desc: row.description,
        sections
      }
    })

router.get('/', requireAuth, (req, res) => {
  res.json({ templates: list(req.userId), base: listBase() })
})

router.post('/', requireAuth, runUpload, (req, res) => {
  if (!req.file) return res.status(400).json({ error: '请选择简历模板文件' })

  const count = db
    .prepare('SELECT count(*) AS n FROM resume_templates WHERE user_id = ?')
    .get(req.userId).n
  if (count >= 5) {
    fs.unlink(req.file.path, () => {})
    return res.status(400).json({ error: '最多保存 5 份简历模板，请先删除旧模板' })
  }

  db.prepare(
    'INSERT INTO resume_templates (user_id, url, name, created_at) VALUES (?, ?, ?, ?)'
  ).run(req.userId, `uploads/${req.file.filename}`, req.file.originalname, now())

  res.status(201).json({ templates: list(req.userId) })
})

router.delete('/:id', requireAuth, (req, res) => {
  const row = db
    .prepare('SELECT id, url FROM resume_templates WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.userId)
  if (!row) return res.status(404).json({ error: '模板不存在' })

  db.prepare('DELETE FROM resume_templates WHERE id = ?').run(row.id)
  const filePath = path.join(import.meta.dirname, '..', row.url.replace(/^uploads\//, ''))
  fs.unlink(filePath, () => {})

  res.json({ templates: list(req.userId) })
})

export default router
