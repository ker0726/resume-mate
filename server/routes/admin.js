import { Router } from 'express'
import db from '../db.js'
import { requireAdmin, hashPassword } from '../auth.js'
import { removeUpload, removeUploads } from '../uploads.js'

const router = Router()
router.use(requireAdmin)

const now = () => new Date().toISOString()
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
const MAX_TITLE = 60
const MAX_TEXT = 1000

const parseJson = (raw, fallback) => {
  try {
    const value = JSON.parse(raw || '')
    return value ?? fallback
  } catch {
    return fallback
  }
}

const toBaseTemplate = (row) => ({
  id: row.id,
  name: row.name,
  scene: row.scene,
  accent: row.accent,
  desc: row.description,
  sections: parseJson(row.sections, [])
})

const listBase = () =>
  db
    .prepare('SELECT * FROM base_templates ORDER BY sort_order, rowid')
    .all()
    .map(toBaseTemplate)

const proofsOf = (row) => {
  const proofs = parseJson(row.proofs, [])
  const urls = Array.isArray(proofs) ? proofs.map((item) => item?.url).filter(Boolean) : []
  if (row.file_url) urls.push(row.file_url)
  return urls
}

router.get('/overview', (req, res) => {
  const count = (sql) => db.prepare(sql).get().n
  res.json({
    overview: {
      users: count('SELECT count(*) AS n FROM users'),
      experiences: count('SELECT count(*) AS n FROM experiences'),
      resumes: count('SELECT count(*) AS n FROM resumes'),
      templates: count('SELECT count(*) AS n FROM resume_templates'),
      baseTemplates: count('SELECT count(*) AS n FROM base_templates'),
      photos: count('SELECT count(*) AS n FROM user_photos')
    }
  })
})

router.get('/users', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : ''
  const like = `%${q}%`
  const rows = db
    .prepare(
      `SELECT u.id, u.nickname, u.role, u.status, u.created_at,
        (SELECT count(*) FROM experiences e WHERE e.user_id = u.id) AS experience_count,
        (SELECT count(*) FROM resumes r WHERE r.user_id = u.id) AS resume_count
       FROM users u
       WHERE (? = '' OR u.nickname LIKE ?)
       ORDER BY u.id DESC`
    )
    .all(q, like)
  res.json({ users: rows })
})

router.patch('/users/:id', (req, res) => {
  const user = db.prepare('SELECT id, role FROM users WHERE id = ?').get(req.params.id)
  if (!user) return res.status(404).json({ error: '用户不存在' })
  if (user.role === 'admin') {
    return res.status(400).json({ error: '管理员账号不支持在此修改，请用管理员账号登录后改密码' })
  }

  const { password, status } = req.body || {}
  if (password !== undefined) {
    if (typeof password !== 'string' || password.length < 6 || password.length > 32) {
      return res.status(400).json({ error: '密码长度需为 6-32 位' })
    }
    db.prepare(
      `INSERT INTO user_credentials (user_id, password_hash, created_at) VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET password_hash = excluded.password_hash`
    ).run(user.id, hashPassword(password), now())
  }
  if (status !== undefined) {
    if (!['active', 'disabled'].includes(status)) {
      return res.status(400).json({ error: '账号状态不合法' })
    }
    db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, user.id)
  }
  if (password === undefined && status === undefined) {
    return res.status(400).json({ error: '没有需要修改的内容' })
  }

  const updated = db
    .prepare('SELECT id, nickname, role, status, created_at FROM users WHERE id = ?')
    .get(user.id)
  res.json({ user: updated })
})

router.delete('/users/:id', (req, res) => {
  const user = db.prepare('SELECT id, role FROM users WHERE id = ?').get(req.params.id)
  if (!user) return res.status(404).json({ error: '用户不存在' })
  if (user.role === 'admin') return res.status(400).json({ error: '不能删除管理员账号' })

  const experiences = db
    .prepare('SELECT proofs, file_url FROM experiences WHERE user_id = ?')
    .all(user.id)
  const photos = db.prepare('SELECT url FROM user_photos WHERE user_id = ?').all(user.id)
  const templates = db
    .prepare('SELECT url FROM resume_templates WHERE user_id = ?')
    .all(user.id)

  db.prepare('DELETE FROM users WHERE id = ?').run(user.id)

  for (const row of experiences) removeUploads(proofsOf(row))
  removeUploads(photos.map((row) => row.url))
  removeUploads(templates.map((row) => row.url))

  res.json({ ok: true })
})

router.get('/experiences', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : ''
  const like = `%${q}%`
  const rows = db
    .prepare(
      `SELECT e.id, e.title, e.category, e.situation, e.updated_at, u.id AS user_id, u.nickname
       FROM experiences e JOIN users u ON u.id = e.user_id
       WHERE (? = '' OR e.title LIKE ? OR u.nickname LIKE ?)
       ORDER BY e.updated_at DESC
       LIMIT 200`
    )
    .all(q, like, like)
  res.json({ experiences: rows })
})

router.patch('/experiences/:id', (req, res) => {
  const row = db.prepare('SELECT id FROM experiences WHERE id = ?').get(req.params.id)
  if (!row) return res.status(404).json({ error: '经历不存在' })

  const body = req.body || {}
  const updates = []
  const values = []

  if (body.title !== undefined) {
    const title = typeof body.title === 'string' ? body.title.trim() : ''
    if (!title) return res.status(400).json({ error: '经历名称不能为空' })
    if (title.length > MAX_TITLE) return res.status(400).json({ error: `经历名称最长 ${MAX_TITLE} 个字符` })
    updates.push('title = ?')
    values.push(title)
  }
  if (body.category !== undefined) {
    if (!CATEGORIES.includes(body.category)) return res.status(400).json({ error: '经历分类不合法' })
    updates.push('category = ?')
    values.push(body.category)
  }
  for (const field of ['situation', 'action', 'result', 'metrics', 'feelings']) {
    if (body[field] === undefined) continue
    const value = typeof body[field] === 'string' ? body[field] : ''
    if (value.length > MAX_TEXT) {
      return res.status(400).json({ error: `单项内容最长 ${MAX_TEXT} 个字符` })
    }
    updates.push(`${field} = ?`)
    values.push(value)
  }

  if (updates.length === 0) return res.status(400).json({ error: '没有需要修改的内容' })

  updates.push('updated_at = ?')
  values.push(now(), row.id)
  db.prepare(`UPDATE experiences SET ${updates.join(', ')} WHERE id = ?`).run(...values)

  const updated = db
    .prepare('SELECT id, title, category, situation, updated_at FROM experiences WHERE id = ?')
    .get(row.id)
  res.json({ experience: updated })
})

router.delete('/experiences/:id', (req, res) => {
  const row = db
    .prepare('SELECT id, proofs, file_url FROM experiences WHERE id = ?')
    .get(req.params.id)
  if (!row) return res.status(404).json({ error: '经历不存在' })

  db.prepare('DELETE FROM experiences WHERE id = ?').run(row.id)
  removeUploads(proofsOf(row))
  res.json({ ok: true })
})

router.get('/resumes', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : ''
  const like = `%${q}%`
  const rows = db
    .prepare(
      `SELECT r.id, r.scene_type, r.target_name, r.jd_text, r.result_json, r.created_at,
        u.nickname
       FROM resumes r JOIN users u ON u.id = r.user_id
       WHERE (? = '' OR u.nickname LIKE ? OR r.target_name LIKE ?)
       ORDER BY r.id DESC
       LIMIT 100`
    )
    .all(q, like, like)

  res.json({
    resumes: rows.map((row) => {
      const result = parseJson(row.result_json, {})
      return {
        id: row.id,
        nickname: row.nickname,
        scene_type: row.scene_type,
        target_name: row.target_name || '',
        created_at: row.created_at,
        matches: Array.isArray(result.matches) ? result.matches.length : 0,
        questions: Array.isArray(result.questions) ? result.questions.length : 0,
        jd: (row.jd_text || '').slice(0, 80)
      }
    })
  })
})

router.delete('/resumes/:id', (req, res) => {
  const info = db.prepare('DELETE FROM resumes WHERE id = ?').run(req.params.id)
  if (info.changes === 0) return res.status(404).json({ error: '诊断记录不存在' })
  res.json({ ok: true })
})

router.get('/templates', (req, res) => {
  const templates = db
    .prepare(
      `SELECT t.id, t.url, t.name, t.created_at, u.nickname
       FROM resume_templates t JOIN users u ON u.id = t.user_id
       ORDER BY t.id DESC`
    )
    .all()
  res.json({ templates, base: listBase() })
})

router.delete('/templates/:id', (req, res) => {
  const row = db.prepare('SELECT id, url FROM resume_templates WHERE id = ?').get(req.params.id)
  if (!row) return res.status(404).json({ error: '模板不存在' })
  db.prepare('DELETE FROM resume_templates WHERE id = ?').run(row.id)
  removeUpload(row.url)
  res.json({ ok: true })
})

const validateBase = (body) => {
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const scene = typeof body.scene === 'string' ? body.scene.trim() : ''
  const desc = typeof body.desc === 'string' ? body.desc.trim() : ''
  const accent = /^#[0-9a-fA-F]{6}$/.test(body.accent || '') ? body.accent : '#C9432E'
  const sections = Array.isArray(body.sections)
    ? body.sections.map((item) => String(item).trim()).filter(Boolean).slice(0, 8)
    : []

  if (!name) return { error: '模板名称不能为空' }
  if (name.length > 40) return { error: '模板名称最长 40 个字符' }
  if (!scene) return { error: '适用场景不能为空' }
  if (scene.length > 20) return { error: '适用场景最长 20 个字符' }
  if (desc.length > 200) return { error: '模板说明最长 200 个字符' }
  if (sections.length === 0) return { error: '请至少填写一个板块' }
  return { value: { name, scene, desc, accent, sections } }
}

router.get('/base-templates', (req, res) => {
  res.json({ base: listBase() })
})

router.post('/base-templates', (req, res) => {
  const result = validateBase(req.body || {})
  if (result.error) return res.status(400).json({ error: result.error })

  const maxOrder = db.prepare('SELECT coalesce(max(sort_order), 0) AS n FROM base_templates').get().n
  const id = `tpl-${Date.now().toString(36)}`
  db.prepare(
    `INSERT INTO base_templates (id, name, scene, accent, description, sections, sort_order, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    result.value.name,
    result.value.scene,
    result.value.accent,
    result.value.desc,
    JSON.stringify(result.value.sections),
    maxOrder + 1,
    now()
  )
  res.status(201).json({ base: listBase() })
})

router.put('/base-templates/:id', (req, res) => {
  const row = db.prepare('SELECT id FROM base_templates WHERE id = ?').get(req.params.id)
  if (!row) return res.status(404).json({ error: '模板不存在' })

  const result = validateBase(req.body || {})
  if (result.error) return res.status(400).json({ error: result.error })

  db.prepare(
    'UPDATE base_templates SET name = ?, scene = ?, accent = ?, description = ?, sections = ? WHERE id = ?'
  ).run(
    result.value.name,
    result.value.scene,
    result.value.accent,
    result.value.desc,
    JSON.stringify(result.value.sections),
    row.id
  )
  res.json({ base: listBase() })
})

router.delete('/base-templates/:id', (req, res) => {
  const info = db.prepare('DELETE FROM base_templates WHERE id = ?').run(req.params.id)
  if (info.changes === 0) return res.status(404).json({ error: '模板不存在' })
  res.json({ base: listBase() })
})

export default router
