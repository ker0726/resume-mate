import fs from 'node:fs'
import path from 'node:path'

// 数据根目录：桌面版由主进程通过 RM_DATA_DIR 指向用户目录，网页版回落到 server 目录
export const DATA_DIR = process.env.RM_DATA_DIR
  ? path.resolve(process.env.RM_DATA_DIR)
  : import.meta.dirname

export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads')
export const EXPORTS_DIR = path.join(UPLOADS_DIR, 'exports')

// 早期桌面版把上传文件、导出文件写进安装目录（server/uploads）和用户目录旁的 uploads，
// 升级后安装目录会被整体替换、静态目录也换到了 data/uploads，所以这里列出旧位置做一次性搬运
const LEGACY_UPLOADS_DIRS = [
  path.join(import.meta.dirname, 'uploads'),
  path.join(DATA_DIR, '..', 'uploads')
].filter((dir) => path.resolve(dir) !== path.resolve(UPLOADS_DIR))

// 统一解析「uploads/xxx」这类相对地址，优先新位置，找不到再回退旧位置
export function resolveDataFile(relPath) {
  const clean = String(relPath || '').replace(/^\//, '')
  const primary = path.join(DATA_DIR, clean)
  if (fs.existsSync(primary)) return primary
  for (const legacyDir of LEGACY_UPLOADS_DIRS) {
    const candidate = path.join(legacyDir, clean.replace(/^uploads\//, ''))
    if (fs.existsSync(candidate)) return candidate
  }
  return primary
}

// 把旧目录里的文件搬到当前数据目录，避免升级后历史附件、导出记录全部失效
export function migrateLegacyUploads() {
  const walk = (from, to) => {
    fs.mkdirSync(to, { recursive: true })
    for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
      const src = path.join(from, entry.name)
      const dst = path.join(to, entry.name)
      if (entry.isDirectory()) walk(src, dst)
      else if (!fs.existsSync(dst)) {
        try {
          fs.copyFileSync(src, dst)
        } catch (e) {
          console.warn('[paths] 旧文件迁移失败', src, e.message)
        }
      }
    }
  }
  for (const legacyDir of LEGACY_UPLOADS_DIRS) {
    if (!fs.existsSync(legacyDir)) continue
    try {
      walk(legacyDir, UPLOADS_DIR)
      console.log('[paths] 已从旧目录迁移文件:', legacyDir)
    } catch (e) {
      console.warn('[paths] 旧目录迁移失败', legacyDir, e.message)
    }
  }
}

// 删除 uploads/xxx 形式的文件，越界路径直接忽略
export function removeDataFile(relPath) {
  const clean = String(relPath || '').replace(/^\//, '')
  if (!clean.startsWith('uploads/')) return
  const name = clean.replace(/^uploads\//, '')
  if (!name || name.includes('..')) return
  for (const base of [DATA_DIR, ...LEGACY_UPLOADS_DIRS]) {
    const target = path.join(base, 'uploads', name)
    fs.unlink(target, () => {})
  }
}
