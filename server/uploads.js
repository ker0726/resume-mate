import fs from 'node:fs'
import path from 'node:path'

const uploadDir = path.join(import.meta.dirname, 'uploads')

// 删除 uploads 目录下的文件，url 形如 uploads/xxx.png
export function removeUpload(url) {
  if (!url) return
  const name = String(url).replace(/^uploads\//, '')
  if (!name || name.includes('..') || name.includes('/') || name.includes('\\')) return
  fs.unlink(path.join(uploadDir, name), () => {})
}

export function removeUploads(urls) {
  for (const url of urls || []) removeUpload(url)
}
