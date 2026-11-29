import { Router } from 'express'
import db from '../db.js'
import {
  hashPassword,
  verifyPassword,
  createSession,
  destroyCurrentSession,
  setSessionCookie,
  clearSessionCookie,
  requireAuth
} from '../auth.js'

const router = Router()

const now = () => new Date().toISOString()

const publicUser = (row) => ({
  id: row.id,
  nickname: row.nickname,
  role: row.role === 'admin' ? 'admin' : 'user',
  created_at: row.created_at
})

function validateRegister({ nickname, password }) {
  if (typeof nickname !== 'string' || !nickname.trim()) return '昵称不能为空'
  if (nickname.length > 20) return '昵称最长 20 个字符'
  if (typeof password !== 'string' || password.length < 6) return '密码至少 6 位'
  if (password.length > 32) return '密码最长 32 位'
  return null
}

router.post('/register', (req, res) => {
  const { nickname, password } = req.body || {}
  const err = validateRegister({ nickname, password })
  if (err) return res.status(400).json({ error: err })

  const name = nickname.trim()
  if (name.toLowerCase() === 'admin') {
    return res.status(409).json({ error: '该昵称已被系统保留，请换一个' })
  }
  const existing = db.prepare('SELECT id FROM users WHERE nickname = ?').get(name)
  if (existing) return res.status(409).json({ error: '该昵称已被注册' })

  let userId
  try {
    const tx = db.transaction(() => {
      const info = db
        .prepare('INSERT INTO users (nickname, created_at) VALUES (?, ?)')
        .run(name, now())
      userId = info.lastInsertRowid
      db.prepare(
        'INSERT INTO user_credentials (user_id, password_hash, created_at) VALUES (?, ?, ?)'
      ).run(userId, hashPassword(password), now())
    })
    tx()
  } catch (e) {
    console.error('[auth] register failed:', e.message)
    return res.status(500).json({ error: '注册失败，请稍后重试' })
  }

  const token = createSession(userId)
  setSessionCookie(res, token)
  const user = db.prepare('SELECT id, nickname, role, created_at FROM users WHERE id = ?').get(userId)
  res.status(201).json({ user: publicUser(user) })
})

router.post('/login', (req, res) => {
  const { nickname, password } = req.body || {}
  if (typeof nickname !== 'string' || !nickname.trim() || typeof password !== 'string') {
    return res.status(400).json({ error: '请输入昵称和密码' })
  }

  const row = db
    .prepare(
      `SELECT u.id, u.nickname, u.role, u.status, u.created_at, c.password_hash
       FROM users u
       JOIN user_credentials c ON c.user_id = u.id
       WHERE u.nickname = ?`
    )
    .get(nickname.trim())

  if (!row || !verifyPassword(password, row.password_hash)) {
    return res.status(401).json({ error: '昵称或密码错误' })
  }
  if (row.status !== 'active') {
    return res.status(403).json({ error: '账号已被禁用，请联系管理员' })
  }

  const token = createSession(row.id)
  setSessionCookie(res, token)
  res.json({ user: publicUser(row) })
})

router.post('/logout', (req, res) => {
  destroyCurrentSession(req)
  clearSessionCookie(res)
  res.json({ ok: true })
})

router.get('/me', requireAuth, (req, res) => {
  const user = db
    .prepare('SELECT id, nickname, role, created_at FROM users WHERE id = ?')
    .get(req.userId)
  if (!user) return res.status(401).json({ error: '用户不存在' })
  res.json({ user: publicUser(user) })
})

export default router
