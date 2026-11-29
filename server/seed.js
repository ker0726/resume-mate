import { randomBytes } from 'node:crypto'
import db from './db.js'
import { hashPassword } from './auth.js'

const now = () => new Date().toISOString()

// 固定管理员账号：不存在时自动创建；密码优先取 ADMIN_PASSWORD，否则随机生成并打印到日志
export function ensureAdminAccount() {
  const nickname = (process.env.ADMIN_NICKNAME || 'admin').trim() || 'admin'
  const existing = db.prepare('SELECT id, role FROM users WHERE nickname = ?').get(nickname)

  if (existing) {
    if (existing.role !== 'admin') {
      db.prepare("UPDATE users SET role = 'admin', status = 'active' WHERE id = ?").run(existing.id)
    }
    return { nickname, created: false }
  }

  const password = process.env.ADMIN_PASSWORD || randomBytes(9).toString('base64url')
  const tx = db.transaction(() => {
    const info = db
      .prepare("INSERT INTO users (nickname, role, status, created_at) VALUES (?, 'admin', 'active', ?)")
      .run(nickname, now())
    db.prepare(
      'INSERT INTO user_credentials (user_id, password_hash, created_at) VALUES (?, ?, ?)'
    ).run(info.lastInsertRowid, hashPassword(password), now())
  })
  tx()

  console.log('==============================================')
  console.log(`[admin] 已创建管理员账号：${nickname}`)
  console.log(`[admin] 初始密码：${password}`)
  console.log('[admin] 登录后请在「管理后台」及时修改密码')
  console.log('==============================================')

  return { nickname, password, created: true }
}
