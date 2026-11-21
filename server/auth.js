import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto'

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
  req.userId = session.userId
  next()
}

export function setSessionCookie(res, token) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 1000 * 60 * 60 * 24 * 7
  })
}

export function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'lax', path: '/' })
}
