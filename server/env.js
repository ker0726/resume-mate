import fs from 'node:fs'
import path from 'node:path'

// 极简 .env 加载：只在进程启动时读取一次，已存在的环境变量优先
// 桌面版会把配置文件指到用户目录（RM_ENV_FILE），网页版仍读项目根目录的 .env
const envPaths = [process.env.RM_ENV_FILE, path.join(import.meta.dirname, '..', '.env')].filter(
  Boolean
)

for (const envPath of envPaths) {
  if (!fs.existsSync(envPath)) continue
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/)
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const index = trimmed.indexOf('=')
    if (index === -1) continue
    const key = trimmed.slice(0, index).trim()
    let value = trimmed.slice(index + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    if (key && process.env[key] === undefined) process.env[key] = value
  }
}
