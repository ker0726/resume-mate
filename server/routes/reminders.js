import { Router } from 'express'
import db from '../db.js'
import { requireAuth } from '../auth.js'

const router = Router()
const now = () => new Date().toISOString()

const toReminder = (row) => ({
  id: row.id,
  resume_id: row.resume_id,
  fire_at: row.fire_at,
  ten_min_fired: Boolean(row.ten_min_fired),
  due_fired: Boolean(row.due_fired),
  target_name: row.target_name || '',
  created_at: row.created_at
})

const SELECT_REMINDER = `SELECT r.*, s.target_name FROM reminders r
  LEFT JOIN resumes s ON s.id = r.resume_id`

// 列表：支持只取待触发（status=pending）与按简历过滤
router.get('/', requireAuth, (req, res) => {
  const resumeId = Number(req.query.resume_id)
  let sql = `${SELECT_REMINDER} WHERE r.user_id = ?`
  const params = [req.userId]

  if (req.query.status === 'pending') {
    sql += ' AND (r.ten_min_fired = 0 OR r.due_fired = 0)'
  }
  if (Number.isInteger(resumeId) && resumeId > 0) {
    sql += ' AND r.resume_id = ?'
    params.push(resumeId)
  }
  sql += ' ORDER BY r.fire_at ASC LIMIT 50'

  res.json({ reminders: db.prepare(sql).all(...params).map(toReminder) })
})

// 设置提醒：同一份简历只保留一条，重复设置即更新触发时间并重置已发标记
router.post('/', requireAuth, (req, res) => {
  const resumeId = Number(req.body?.resume_id)
  const fireAt = typeof req.body?.fire_at === 'string' ? req.body.fire_at.trim() : ''

  if (!Number.isInteger(resumeId) || resumeId <= 0) {
    return res.status(400).json({ error: '请选择关联的简历' })
  }
  const resume = db
    .prepare('SELECT id FROM resumes WHERE id = ? AND user_id = ?')
    .get(resumeId, req.userId)
  if (!resume) return res.status(404).json({ error: '简历不存在' })

  const time = new Date(fireAt).getTime()
  if (!fireAt || Number.isNaN(time)) {
    return res.status(400).json({ error: '提醒时间格式不正确' })
  }
  if (time <= Date.now()) {
    return res.status(400).json({ error: '提醒时间需要晚于当前时间' })
  }

  const existing = db
    .prepare('SELECT id FROM reminders WHERE user_id = ? AND resume_id = ?')
    .get(req.userId, resumeId)

  if (existing) {
    db.prepare(
      'UPDATE reminders SET fire_at = ?, ten_min_fired = 0, due_fired = 0 WHERE id = ?'
    ).run(fireAt, existing.id)
  } else {
    db.prepare(
      'INSERT INTO reminders (user_id, resume_id, fire_at, created_at) VALUES (?, ?, ?, ?)'
    ).run(req.userId, resumeId, fireAt, now())
  }

  const row = db
    .prepare(`${SELECT_REMINDER} WHERE r.resume_id = ? AND r.user_id = ?`)
    .get(resumeId, req.userId)
  res.status(201).json({ reminder: toReminder(row) })
})

// 标记已触发：ten_min（提前 10 分钟）或 due（准时）
router.post('/:id/fired', requireAuth, (req, res) => {
  const kind = req.body?.kind === 'ten_min' ? 'ten_min_fired' : 'due_fired'
  const row = db
    .prepare('SELECT id FROM reminders WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.userId)
  if (!row) return res.status(404).json({ error: '提醒不存在' })

  db.prepare(`UPDATE reminders SET ${kind} = 1 WHERE id = ?`).run(row.id)
  res.json({ ok: true })
})

// 手动关闭提醒
router.delete('/:id', requireAuth, (req, res) => {
  const info = db
    .prepare('DELETE FROM reminders WHERE id = ? AND user_id = ?')
    .run(req.params.id, req.userId)
  if (info.changes === 0) return res.status(404).json({ error: '提醒不存在' })
  res.json({ ok: true })
})

export default router
