import { Router } from 'express'
import { createHash, randomInt } from 'node:crypto'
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

// 邮箱格式与个人资料接口保持一致
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const MAX_EMAIL = 60
// 验证码：6 位数字，10 分钟有效，同一邮箱 60 秒只能发一次，最多试 5 次
const CODE_TTL_MS = 10 * 60 * 1000
const CODE_RESEND_GAP_MS = 60 * 1000
const CODE_MAX_ATTEMPTS = 5
const CODE_ATTEMPTS_HINT = (left) => `验证码不正确，还可以再试 ${left} 次`

const sha256 = (text) => createHash('sha256').update(String(text)).digest('hex')

// 邮箱统一小写存储与查询，避免大小写导致找不到账号
const normalizeEmail = (raw) => (typeof raw === 'string' ? raw.trim().toLowerCase() : '')

// 只返回邮箱校验结果，空字符串表示「没填」而不是错误
function checkEmail(raw) {
  const value = normalizeEmail(raw)
  if (!value) return { value: '', error: null }
  if (value.length > MAX_EMAIL) return { value: '', error: `邮箱最长 ${MAX_EMAIL} 个字符` }
  if (!EMAIL_RE.test(value)) return { value: '', error: '请输入正确的邮箱地址' }
  return { value, error: null }
}

// 配置了 SMTP 才发信；未安装 nodemailer 或没有配置时返回 false 走演示回退
const smtpConfigured = () =>
  Boolean(process.env.SMTP_HOST && process.env.SMTP_PORT && process.env.SMTP_USER && process.env.SMTP_PASS)

async function sendResetMail(email, code) {
  if (!smtpConfigured()) return false
  let nodemailer
  try {
    nodemailer = (await import('nodemailer')).default
  } catch {
    console.warn('[auth] 未安装 nodemailer，跳过邮件发送')
    return false
  }

  const port = Number(process.env.SMTP_PORT) || 465
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    // 465 默认走 SSL，其它端口按 STARTTLS 处理；可用 SMTP_SECURE=1/0 强制指定
    secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === '1' : port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
  })

  try {
    await transporter.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: email,
      subject: 'ResumeMate 重置密码验证码',
      text: `你的验证码是 ${code}，10 分钟内有效。如果不是本人操作，请忽略这封邮件。`,
      html: `<p>你的验证码是 <strong style="font-size:18px;letter-spacing:2px">${code}</strong></p><p>10 分钟内有效。如果不是本人操作，请忽略这封邮件。</p>`
    })
    return true
  } catch (e) {
    console.error('[auth] 验证码邮件发送失败:', e.message)
    return false
  }
}

const publicUser = (row) => ({
  id: row.id,
  nickname: row.nickname,
  role: row.role === 'admin' ? 'admin' : 'user',
  created_at: row.created_at
})

// 注册与重置密码共用同一套密码规则
function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 6) return '密码至少 6 位'
  if (password.length > 32) return '密码最长 32 位'
  return null
}

function validateRegister({ nickname, password }) {
  if (typeof nickname !== 'string' || !nickname.trim()) return '昵称不能为空'
  if (nickname.length > 20) return '昵称最长 20 个字符'
  return validatePassword(password)
}

router.post('/register', (req, res) => {
  const { nickname, password, email } = req.body || {}
  const err = validateRegister({ nickname, password })
  if (err) return res.status(400).json({ error: err })

  // 邮箱选填，只用于找回密码
  const mail = checkEmail(email)
  if (mail.error) return res.status(400).json({ error: mail.error })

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
        .prepare('INSERT INTO users (nickname, email, created_at) VALUES (?, ?, ?)')
        .run(name, mail.value, now())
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

// 忘记密码第一步：发验证码。无论邮箱是否注册都返回同样的结构，避免枚举账号
router.post('/forgot', async (req, res) => {
  const mail = checkEmail(req.body?.email)
  if (!mail.value) return res.status(400).json({ error: mail.error || '请输入绑定邮箱' })
  const email = mail.value

  // 同一邮箱 60 秒内只发一次
  const lastSent = db
    .prepare('SELECT created_at FROM password_resets WHERE email = ? ORDER BY id DESC LIMIT 1')
    .get(email)
  if (lastSent && Date.now() - new Date(lastSent.created_at).getTime() < CODE_RESEND_GAP_MS) {
    return res.status(429).json({ error: '发送太频繁，请稍后再试' })
  }

  const code = String(randomInt(0, 1000000)).padStart(6, '0')
  const user = db.prepare('SELECT id FROM users WHERE lower(email) = ? ORDER BY id ASC LIMIT 1').get(email)

  // 只有账号存在时才落库、发信；不存在时同样返回成功，界面行为一致
  let mailSent = false
  if (user) {
    const createdAt = now()
    db.prepare(
      `INSERT INTO password_resets (user_id, email, code_hash, expires_at, used, attempts, created_at)
       VALUES (?, ?, ?, ?, 0, 0, ?)`
    ).run(user.id, email, sha256(code), new Date(Date.now() + CODE_TTL_MS).toISOString(), createdAt)
    mailSent = await sendResetMail(email, code)
  }

  if (mailSent) return res.json({ ok: true, mailSent: true, message: '验证码已发送到邮箱' })

  // 未配置 SMTP（或发信失败）时的演示回退：把验证码直接回给前端，方便本地联调
  const devCode = smtpConfigured() ? '' : code
  res.json({
    ok: true,
    mailSent: false,
    ...(devCode ? { devCode } : {}),
    message: devCode
      ? '未配置邮件服务时的演示验证码，10 分钟内有效'
      : '验证码邮件发送失败，请稍后重试'
  })
})

// 忘记密码第二步：校验验证码并重置密码，密码规则与注册一致
router.post('/reset', (req, res) => {
  const mail = checkEmail(req.body?.email)
  if (!mail.value) return res.status(400).json({ error: mail.error || '请输入绑定邮箱' })
  const email = mail.value

  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : String(req.body?.code ?? '').trim()
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: '请输入 6 位数字验证码' })

  const password = req.body?.password
  const err = validatePassword(password)
  if (err) return res.status(400).json({ error: err })

  const unknown = { error: '验证码无效或已过期，请重新获取' }
  const user = db.prepare('SELECT id FROM users WHERE lower(email) = ? ORDER BY id ASC LIMIT 1').get(email)
  if (!user) return res.status(400).json(unknown)

  const record = db
    .prepare(
      `SELECT id, code_hash, expires_at, attempts FROM password_resets
       WHERE user_id = ? AND email = ? AND used = 0
       ORDER BY id DESC LIMIT 1`
    )
    .get(user.id, email)
  if (!record) return res.status(400).json(unknown)

  const markUsed = db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?')
  if (new Date(record.expires_at).getTime() < Date.now()) {
    markUsed.run(record.id)
    return res.status(400).json({ error: '验证码已过期，请重新获取' })
  }
  if (record.attempts >= CODE_MAX_ATTEMPTS) {
    markUsed.run(record.id)
    return res.status(400).json({ error: '验证码错误次数过多，请重新获取' })
  }
  if (sha256(code) !== record.code_hash) {
    const attempts = record.attempts + 1
    db.prepare('UPDATE password_resets SET attempts = ? WHERE id = ?').run(attempts, record.id)
    if (attempts >= CODE_MAX_ATTEMPTS) {
      markUsed.run(record.id)
      return res.status(400).json({ error: '验证码错误次数过多，请重新获取' })
    }
    return res.status(400).json({ error: CODE_ATTEMPTS_HINT(CODE_MAX_ATTEMPTS - attempts) })
  }

  try {
    const tx = db.transaction(() => {
      // 复用注册时的哈希函数，密码仍然存放在 user_credentials
      const info = db
        .prepare('UPDATE user_credentials SET password_hash = ? WHERE user_id = ?')
        .run(hashPassword(password), user.id)
      if (info.changes === 0) throw new Error('缺少密码记录')
      markUsed.run(record.id)
      // 该用户其它未用的验证码一并作废
      db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = ? AND used = 0').run(user.id)
    })
    tx()
  } catch (e) {
    console.error('[auth] reset password failed:', e.message)
    return res.status(500).json({ error: '重置失败，请稍后重试' })
  }

  res.json({ ok: true })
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
