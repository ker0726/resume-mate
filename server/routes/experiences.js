import { Router } from 'express'
import multer from 'multer'
import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import db from '../db.js'
import { requireAuth } from '../auth.js'
import { tagExperience } from '../ai.js'
import { isAllowedFile, decodeFilename, SUPPORTED_HINT } from '../fileTypes.js'
import { UPLOADS_DIR, removeDataFile } from '../paths.js'

const router = Router()

const uploadDir = UPLOADS_DIR
fs.mkdirSync(uploadDir, { recursive: true })

const CATEGORIES = [
  'competition',
  'internship',
  'hobby',
  'study',
  'sports',
  'practice',
  'project',
  'other'
]
// 不限制证明材料个数，仅保留一个足够大的技术上限
const MAX_FILES = 50
const MAX_FILE_SIZE = 200 * 1024 * 1024
const MAX_TITLE = 60
const MAX_TEXT = 1000

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase()
    cb(null, `${Date.now()}-${randomBytes(4).toString('hex')}${ext}`)
  }
})

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE, files: MAX_FILES },
  fileFilter: (req, file, cb) => {
    if (!isAllowedFile(file)) {
      return cb(new Error('UNSUPPORTED_FILE_TYPE'))
    }
    cb(null, true)
  }
})

const uploadProofs = (req, res, next) => {
  upload.array('files', MAX_FILES)(req, res, (err) => {
    if (!err) return next()
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: '单个文件过大（超过 200MB），请压缩后再上传' })
    }
    if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).json({ error: `一次最多上传 ${MAX_FILES} 个文件` })
    }
    if (err.message === 'UNSUPPORTED_FILE_TYPE') {
      return res.status(400).json({ error: `${SUPPORTED_HINT}；可执行文件不支持上传` })
    }
    return res.status(400).json({ error: '证明材料上传失败，请重试' })
  })
}

const cleanupFiles = (files) => {
  for (const file of files || []) fs.unlink(file.path, () => {})
}

const now = () => new Date().toISOString()

const parseTags = (raw) => {
  try {
    const value = JSON.parse(raw || '[]')
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}

const parseProofs = (raw) => {
  try {
    const value = JSON.parse(raw || '[]')
    if (!Array.isArray(value)) return []
    return value.filter((item) => item && typeof item.url === 'string')
  } catch {
    return []
  }
}

const toExperience = (row) => {
  const proofs = parseProofs(row.proofs)
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    tags: parseTags(row.tags),
    situation: row.situation || '',
    action: row.action || '',
    result: row.result || '',
    metrics: row.metrics || '',
    feelings: row.feelings || '',
    proofs,
    file_url: proofs[0]?.url || row.file_url || null,
    detail_notes: row.detail_notes || '',
    created_at: row.created_at,
    updated_at: row.updated_at
  }
}

function validate(body) {
  const title = typeof body.title === 'string' ? body.title.trim() : ''
  if (!title) return '经历名称不能为空'
  if (title.length > MAX_TITLE) return `经历名称最长 ${MAX_TITLE} 个字符`
  if (!CATEGORIES.includes(body.category)) return '请选择有效的经历分类'
  for (const field of ['situation', 'action', 'result', 'metrics', 'feelings']) {
    const value = body[field]
    if (typeof value === 'string' && value.length > MAX_TEXT) {
      return `单项内容最长 ${MAX_TEXT} 个字符`
    }
  }
  return null
}

const SELECT_FIELDS = `id, title, category, tags, situation, action, result, metrics, feelings,
 proofs, file_url, detail_notes, created_at, updated_at`

const SELECT_STMT = `SELECT ${SELECT_FIELDS} FROM experiences WHERE id = ?`

router.get('/', requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT ${SELECT_FIELDS} FROM experiences WHERE user_id = ? ORDER BY updated_at DESC`
    )
    .all(req.userId)
  res.json({ experiences: rows.map(toExperience) })
})

const applyTags = async (experience) => {
  const tagged = await tagExperience(experience)
  if (tagged.fallback || tagged.tags.length === 0) {
    return { fallback: true }
  }
  db.prepare('UPDATE experiences SET tags = ?, updated_at = ? WHERE id = ?').run(
    JSON.stringify(tagged.tags),
    now(),
    experience.id
  )
  const updated = db.prepare(SELECT_STMT).get(experience.id)
  return { fallback: false, row: updated }
}

router.post('/', requireAuth, uploadProofs, async (req, res) => {
  const fail = (status, message) => {
    cleanupFiles(req.files)
    return res.status(status).json({ error: message })
  }

  const err = validate(req.body || {})
  if (err) return fail(400, err)
  if (!req.files || req.files.length === 0) {
    return fail(400, '请上传证明材料，之后写简历时可以直接取用')
  }

  const { category } = req.body
  const title = req.body.title.trim()
  const situation = (req.body.situation || '').trim()
  const action = (req.body.action || '').trim()
  const result = (req.body.result || '').trim()
  const metrics = (req.body.metrics || '').trim()
  const feelings = (req.body.feelings || '').trim()
  const proofs = (req.files || []).map((file) => ({
    url: `uploads/${file.filename}`,
    name: decodeFilename(file.originalname)
  }))
  const timestamp = now()

  let experience
  try {
    const info = db
      .prepare(
        `INSERT INTO experiences
           (user_id, title, category, tags, situation, action, result, metrics, feelings, proofs, file_url, detail_notes, created_at, updated_at)
         VALUES (?, ?, ?, '[]', ?, ?, ?, ?, ?, ?, ?, '', ?, ?)`
      )
      .run(
        req.userId,
        title,
        category,
        situation,
        action,
        result,
        metrics,
        feelings,
        JSON.stringify(proofs),
        proofs[0].url,
        timestamp,
        timestamp
      )

    const row = db.prepare(SELECT_STMT).get(info.lastInsertRowid)
    experience = toExperience(row)
  } catch (e) {
    cleanupFiles(req.files)
    console.error('[experiences] save failed:', e.message)
    return res.status(500).json({ error: '保存失败，请稍后重试' })
  }

  // 保存后调用 AI 打标签；失败不影响已保存的数据
  try {
    const applied = await applyTags(experience)
    if (applied.row) experience = toExperience(applied.row)
    return res.status(201).json({ experience, fallback: applied.fallback })
  } catch (e) {
    console.error('[experiences] tag failed:', e.message)
    return res.status(201).json({ experience, fallback: true })
  }
})

router.patch('/:id', requireAuth, (req, res) => {
  const old = db
    .prepare('SELECT * FROM experiences WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.userId)
  if (!old) return res.status(404).json({ error: '经历不存在' })

  const assignments = []
  const values = {}
  let needsRevision = false

  if (req.body?.title !== undefined) {
    const title = typeof req.body.title === 'string' ? req.body.title.trim() : ''
    if (!title) return res.status(400).json({ error: '小番茄名称不能为空' })
    if (title.length > MAX_TITLE) {
      return res.status(400).json({ error: `小番茄名称最长 ${MAX_TITLE} 个字符` })
    }
    assignments.push('title = @title')
    values.title = title
  }

  if (req.body?.situation !== undefined) {
    if (typeof req.body.situation !== 'string') {
      return res.status(400).json({ error: '情境内容格式不正确' })
    }
    if (req.body.situation.length > MAX_TEXT) {
      return res.status(400).json({ error: `情境最长 ${MAX_TEXT} 个字符` })
    }
    assignments.push('situation = @situation')
    values.situation = req.body.situation.trim()
    needsRevision = true
  }

  if (assignments.length === 0) {
    return res.status(400).json({ error: '没有需要更新的内容' })
  }

  if (needsRevision) saveRevision(old)
  db.prepare(
    `UPDATE experiences SET ${assignments.join(', ')}, updated_at = @updated_at WHERE id = @id`
  ).run({ ...values, updated_at: now(), id: old.id })

  const row = db.prepare(SELECT_STMT).get(old.id)
  return res.json({ experience: toExperience(row) })
})

// 手动重新生成标签：保存时 AI 打标签失败后可在这里重试
router.post('/:id/retag', requireAuth, async (req, res) => {
  const row = db
    .prepare('SELECT id FROM experiences WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.userId)
  if (!row) return res.status(404).json({ error: '经历不存在' })

  try {
    const current = db.prepare(SELECT_STMT).get(row.id)
    const applied = await applyTags(toExperience(current))
    if (applied.fallback) {
      return res.status(502).json({ error: '标签生成失败，请稍后再试' })
    }
    return res.json({ experience: toExperience(applied.row) })
  } catch (e) {
    console.error('[experiences] retag failed:', e.message)
    return res.status(502).json({ error: '标签生成失败，请稍后再试' })
  }
})

router.delete('/:id', requireAuth, (req, res) => {
  const row = db
    .prepare('SELECT id, file_url, proofs FROM experiences WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.userId)
  if (!row) return res.status(404).json({ error: '经历不存在' })

  db.prepare('DELETE FROM experiences WHERE id = ?').run(row.id)

  const urls = new Set(parseProofs(row.proofs).map((item) => item.url))
  if (row.file_url) urls.add(row.file_url)
  for (const url of urls) {
    removeDataFile(url)
  }

  res.json({ ok: true })
})

// 保存修改前的版本，不限制次数，方便随时回看自己补过什么
const saveRevision = (row) => {
  db.prepare(
    `INSERT INTO experience_revisions
       (experience_id, user_id, title, category, situation, action, result, metrics, feelings, file_url, proofs, saved_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    row.id,
    row.user_id,
    row.title,
    row.category,
    row.situation || '',
    row.action || '',
    row.result || '',
    row.metrics || '',
    row.feelings || '',
    row.file_url || null,
    row.proofs || '[]',
    row.updated_at
  )
}

router.put('/:id', requireAuth, uploadProofs, (req, res) => {
  const fail = (status, message) => {
    cleanupFiles(req.files)
    return res.status(status).json({ error: message })
  }

  const old = db
    .prepare('SELECT * FROM experiences WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.userId)
  if (!old) return fail(404, '经历不存在')

  const err = validate({
    title: req.body.title ?? old.title,
    category: req.body.category ?? old.category,
    situation: req.body.situation,
    action: req.body.action,
    result: req.body.result,
    metrics: req.body.metrics,
    feelings: req.body.feelings
  })
  if (err) return fail(400, err)

  // 保留用户没有删除的旧证明材料，再合并本次新上传的
  const keptProofs = parseProofs(req.body.proofs ?? old.proofs)
  const addedProofs = (req.files || []).map((file) => ({
    url: `uploads/${file.filename}`,
    name: decodeFilename(file.originalname)
  }))
  const proofs = [...keptProofs, ...addedProofs]
  if (proofs.length === 0) {
    return fail(400, '请至少保留一份证明材料，之后写简历时可以直接取用')
  }

  const next = {
    title: String(req.body.title ?? old.title).trim(),
    category: req.body.category ?? old.category,
    situation: (req.body.situation ?? old.situation ?? '').trim(),
    action: (req.body.action ?? old.action ?? '').trim(),
    result: (req.body.result ?? old.result ?? '').trim(),
    metrics: (req.body.metrics ?? old.metrics ?? '').trim(),
    feelings: (req.body.feelings ?? old.feelings ?? '').trim(),
    proofs
  }

  // 标签可由用户手动勾选；未传时保留原有标签
  let tags = parseTags(old.tags)
  if (req.body.tags !== undefined) {
    let raw
    try {
      raw = JSON.parse(req.body.tags)
    } catch {
      return fail(400, '标签格式不正确')
    }
    if (!Array.isArray(raw)) return fail(400, '标签格式不正确')
    tags = [...new Set(raw.map((tag) => String(tag).trim()).filter(Boolean))]
    if (tags.some((tag) => tag.length > 20)) return fail(400, '单个标签最长 20 个字符')
  }

  try {
    const timestamp = now()
    saveRevision(old)
    db.prepare(
      `UPDATE experiences
          SET title = ?, category = ?, tags = ?, situation = ?, action = ?, result = ?,
              metrics = ?, feelings = ?, proofs = ?, file_url = ?, updated_at = ?
        WHERE id = ? AND user_id = ?`
    ).run(
      next.title,
      next.category,
      JSON.stringify(tags),
      next.situation,
      next.action,
      next.result,
      next.metrics,
      next.feelings,
      JSON.stringify(next.proofs),
      next.proofs[0].url,
      timestamp,
      old.id,
      req.userId
    )
    const row = db.prepare(SELECT_STMT).get(old.id)
    return res.json({ experience: toExperience(row) })
  } catch (e) {
    cleanupFiles(req.files)
    console.error('[experiences] update failed:', e.message)
    return res.status(500).json({ error: '保存失败，请稍后重试' })
  }
})

router.get('/:id/revisions', requireAuth, (req, res) => {
  const exists = db
    .prepare('SELECT id FROM experiences WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.userId)
  if (!exists) return res.status(404).json({ error: '经历不存在' })

  const rows = db
    .prepare(
      `SELECT title, category, situation, action, result, metrics, feelings, file_url, proofs, saved_at
         FROM experience_revisions
        WHERE experience_id = ?
        ORDER BY id DESC`
    )
    .all(req.params.id)

  res.json({
    revisions: rows.map((row) => ({
      ...row,
      situation: row.situation || '',
      action: row.action || '',
      result: row.result || '',
      metrics: row.metrics || '',
      feelings: row.feelings || '',
      proofs: parseProofs(row.proofs)
    }))
  })
})

router.post('/:id/retag', requireAuth, async (req, res) => {
  const row = db
    .prepare(`${SELECT_STMT} AND user_id = ?`)
    .get(req.params.id, req.userId)
  if (!row) return res.status(404).json({ error: '经历不存在' })

  const experience = toExperience(row)
  try {
    const applied = await applyTags(experience)
    if (applied.row) {
      return res.json({ experience: toExperience(applied.row), fallback: false })
    }
    return res.json({ experience, fallback: true })
  } catch (e) {
    console.error('[experiences] retag failed:', e.message)
    return res.json({ experience, fallback: true })
  }
})

export default router
