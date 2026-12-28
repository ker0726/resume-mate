import { Router } from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { requireAuth } from '../auth.js'

// AI 服务配置：桌面版把 Key 写进用户目录的 .env（RM_ENV_FILE），网页版写项目根目录
// 只读写这一个文件，不回显明文 Key
const router = Router()
const ENV_FILE = process.env.RM_ENV_FILE || path.join(import.meta.dirname, '..', '..', '.env')

const maskKey = (key) => (key ? `${key.slice(0, 4)}****${key.slice(-4)}` : '')

const readLines = () => {
  if (!fs.existsSync(ENV_FILE)) return []
  return fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)
}

const writeKey = (key) => {
  const lines = readLines()
  let replaced = false
  const next = lines.map((line) => {
    if (/^\s*TOKEN_PLAN_API_KEY\s*=/.test(line)) {
      replaced = true
      return `TOKEN_PLAN_API_KEY=${key}`
    }
    return line
  })
  if (!replaced) next.push(`TOKEN_PLAN_API_KEY=${key}`)
  fs.mkdirSync(path.dirname(ENV_FILE), { recursive: true })
  fs.writeFileSync(ENV_FILE, next.filter((line, i) => line !== '' || i < next.length - 1).join('\n'))
}

router.get('/', requireAuth, (req, res) => {
  const key = process.env.TOKEN_PLAN_API_KEY || ''
  res.json({
    configured: !!key,
    keyHint: maskKey(key),
    model: process.env.TOKEN_PLAN_MODEL || 'qwen3.8-max',
    baseUrl: process.env.TOKEN_PLAN_BASE_URL || 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    editable: true
  })
})

router.post('/', requireAuth, (req, res) => {
  const key = String(req.body?.apiKey || '').trim()
  if (!key) return res.status(400).json({ error: '请填写 API Key' })
  if (!/^[A-Za-z0-9_.-]{10,200}$/.test(key)) {
    return res.status(400).json({ error: 'API Key 格式不对，请复制完整的 Key（只含字母、数字、横线、下划线、点）' })
  }
  try {
    writeKey(key)
    process.env.TOKEN_PLAN_API_KEY = key
    res.json({ ok: true, configured: true, keyHint: maskKey(key) })
  } catch (e) {
    console.error('[ai-settings] 写入失败', e.message)
    res.status(500).json({ error: `保存失败：${e.message}` })
  }
})

export default router
