import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto'
import db from './db.js'

const SESSION_COOKIE = 'rm_session'
// 进程内会话存储：重启后失效（课程项目可接受，单服务单进程）
const sessions = new Map()

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 64).toString('hex')
  return `${salt}:${hash}`
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false
  const [salt, hash] = stored.split(':')
  try {
    const buf = scryptSync(password, salt, 64)
    return timingSafeEqual(Buffer.from(hash, 'hex'), buf)
  } catch {
    return false
  }
}

export function createSession(userId) {
  const token = randomBytes(32).toString('hex')
  sessions.set(token, { userId, createdAt: Date.now() })
  return token
}

export function readSessionToken(req) {
  const raw = req.headers.cookie || ''
  const match = raw.match(/(?:^|;\s*)rm_session=([^;]+)/)
  return match ? decodeURIComponent(match[1]) : null
}

export function getSession(req) {
  const token = readSessionToken(req)
  if (!token) return null
  return sessions.get(token) || null
}

export function destroyCurrentSession(req) {
  const token = readSessionToken(req)
  if (token) sessions.delete(token)
}

export const requireAuth = (req, res, next) => {
  const session = getSession(req)
  if (!session) return res.status(401).json({ error: '请先登录' })

  const user = db
    .prepare('SELECT id, nickname, role, status FROM users WHERE id = ?')
    .get(session.userId)
  if (!user) {
    destroyCurrentSession(req)
    return res.status(401).json({ error: '账号不存在，请重新登录' })
  }
  if (user.status !== 'active') {
    return res.status(403).json({ error: '账号已被禁用，请联系管理员' })
  }

  req.userId = user.id
  req.user = user
  next()
}

export const requireAdmin = (req, res, next) => {
  requireAuth(req, res, () => {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: '仅管理员可访问该功能' })
    }
    next()
  })
}

const cookieOptions = () => ({
  httpOnly: true,
  sameSite: process.env.COOKIE_SAMESITE || 'lax',
  secure: process.env.COOKIE_SECURE === '1',
  path: '/'
})

export function setSessionCookie(res, token) {
  res.cookie(SESSION_COOKIE, token, {
    ...cookieOptions(),
    maxAge: 1000 * 60 * 60 * 24 * 7
  })
}

export function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE, cookieOptions())
}
