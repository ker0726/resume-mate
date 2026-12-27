import { Router } from 'express'
import multer from 'multer'
import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import db from '../db.js'
import { requireAuth } from '../auth.js'
import { UPLOADS_DIR, resolveDataFile } from '../paths.js'
import { decodeFilename } from '../fileTypes.js'

const router = Router()

const uploadDir = UPLOADS_DIR
fs.mkdirSync(uploadDir, { recursive: true })

const now = () => new Date().toISOString()

const PROFILE_FIELDS = [
  'real_name',
  'birthday',
  'phone',
  'email',
  'gender',
  'identity',
  'student_no',
  'class_name',
  'major',
  'college'
]

const FIELD_LIMITS = {
  real_name: 20,
  phone: 11,
  email: 60,
  gender: 10,
  identity: 20,
  student_no: 30,
  class_name: 40,
  major: 40,
  college: 40
}

const PHOTO_MIME = new Set(['image/jpeg', 'image/png', 'image/webp'])
const MAX_PHOTOS = 8

const photoStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    // 扩展名按 MIME 推断，避免把中文文件名里的乱码带进路径
    const ext = file.mimetype === 'image/png' ? '.png' : file.mimetype === 'image/webp' ? '.webp' : '.jpg'
    cb(null, `photo-${Date.now()}-${randomBytes(4).toString('hex')}${ext}`)
  }
})

const uploadPhotos = multer({
  storage: photoStorage,
  limits: { fileSize: 5 * 1024 * 1024, files: MAX_PHOTOS },
  fileFilter: (req, file, cb) => {
    if (!PHOTO_MIME.has(file.mimetype)) return cb(new Error('UNSUPPORTED_PHOTO'))
    cb(null, true)
  }
}).array('photos', MAX_PHOTOS)

const runPhotoUpload = (req, res, next) => {
  uploadPhotos(req, res, (err) => {
    if (!err) return next()
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: '单张证件照不能超过 5MB' })
    }
    if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).json({ error: '一次最多上传 8 张证件照' })
    }
    if (err.message === 'UNSUPPORTED_PHOTO') {
      return res.status(400).json({ error: '证件照仅支持 JPG / PNG / WEBP' })
    }
    return res.status(400).json({ error: '证件照上传失败，请重试' })
  })
}

const toProfile = (row) => {
  const profile = { id: row.id, nickname: row.nickname, created_at: row.created_at }
  for (const field of PROFILE_FIELDS) profile[field] = row[field] || ''
  profile.privacy_agreed_at = row.privacy_agreed_at || null
  return profile
}

const listPhotos = (userId) =>
  db
    .prepare('SELECT id, url, name, created_at FROM user_photos WHERE user_id = ? ORDER BY id DESC')
    .all(userId)

router.get('/', requireAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId)
  if (!row) return res.status(404).json({ error: '用户不存在' })
  res.json({ profile: toProfile(row), photos: listPhotos(req.userId) })
})

router.put('/', requireAuth, (req, res) => {
  if (req.body?.privacy_agreed !== true) {
    return res.status(400).json({ error: '请先阅读并同意隐私说明，再保存个人信息' })
  }

  const values = {}
  for (const field of PROFILE_FIELDS) {
    const raw = req.body?.[field]
    if (raw === undefined) continue
    if (typeof raw !== 'string') return res.status(400).json({ error: '资料格式不正确' })
    const value = raw.trim()
    const limit = FIELD_LIMITS[field]
    if (limit && value.length > limit) {
      return res.status(400).json({ error: `「${field}」内容过长` })
    }
    values[field] = value
  }

  if (values.phone && !/^1\d{10}$/.test(values.phone)) {
    return res.status(400).json({ error: '请输入 11 位手机号' })
  }
  if (values.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(values.email)) {
    return res.status(400).json({ error: '请输入正确的邮箱地址' })
  }
  if (values.birthday && !/^\d{4}-\d{2}-\d{2}$/.test(values.birthday)) {
    return res.status(400).json({ error: '生日格式应为 YYYY-MM-DD' })
  }

  const assignments = PROFILE_FIELDS.filter((field) => field in values).map(
    (field) => `${field} = @${field}`
  )
  assignments.push('privacy_agreed_at = @privacy_agreed_at')

  db.prepare(
    `UPDATE users SET ${assignments.join(', ')} WHERE id = @id`
  ).run({ ...values, privacy_agreed_at: now(), id: req.userId })

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId)
  res.json({ profile: toProfile(row), photos: listPhotos(req.userId) })
})

router.post('/photos', requireAuth, runPhotoUpload, (req, res) => {
  const files = req.files || []
  if (files.length === 0) {
    return res.status(400).json({ error: '请选择要上传的证件照' })
  }

  const existing = db
    .prepare('SELECT count(*) AS n FROM user_photos WHERE user_id = ?')
    .get(req.userId).n
  if (existing + files.length > MAX_PHOTOS) {
    for (const file of files) fs.unlink(file.path, () => {})
    return res.status(400).json({ error: `最多保存 ${MAX_PHOTOS} 张证件照，请先删除旧照片` })
  }

  const insert = db.prepare(
    'INSERT INTO user_photos (user_id, url, name, created_at) VALUES (?, ?, ?, ?)'
  )
  for (const file of files) {
    insert.run(req.userId, `uploads/${file.filename}`, decodeFilename(file.originalname), now())
  }

  res.status(201).json({ photos: listPhotos(req.userId) })
})

router.delete('/photos/:id', requireAuth, (req, res) => {
  const row = db
    .prepare('SELECT id, url FROM user_photos WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.userId)
  if (!row) return res.status(404).json({ error: '证件照不存在' })

  db.prepare('DELETE FROM user_photos WHERE id = ?').run(row.id)
  const filePath = resolveDataFile(row.url)
  fs.unlink(filePath, () => {})

  res.json({ photos: listPhotos(req.userId) })
})

export default router
