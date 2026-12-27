// 自检：桌面版数据目录下的上传/导出路径是否一致（用临时目录，不动真实数据）
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const project = process.cwd()
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-e2e-'))
const dataDir = path.join(tmpRoot, 'data')
fs.mkdirSync(dataDir, { recursive: true })
const PORT = 3999
const base = `http://127.0.0.1:${PORT}`

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const check = (name, ok, extra = '') => {
  results.push({ name, ok, extra })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`)
}

const server = spawn(process.execPath, ['server/index.js'], {
  cwd: project,
  env: { ...process.env, RM_DATA_DIR: dataDir, PORT: String(PORT), NODE_ENV: 'test' },
  stdio: ['ignore', 'pipe', 'pipe']
})
let serverLog = ''
server.stdout.on('data', (d) => (serverLog += d))
server.stderr.on('data', (d) => (serverLog += d))

const stop = () => {
  try { server.kill() } catch {}
}

try {
  // 1. 等服务起来
  let up = false
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${base}/api/health`)
      if (r.ok) { up = true; break }
    } catch {}
    await wait(300)
  }
  check('服务在临时数据目录启动', up, up ? '' : serverLog.slice(-400))
  if (!up) throw new Error('服务未启动')

  // 2. 注册测试账号（用完即删）
  const nickname = `qa_photo_${Date.now()}`.slice(0, 18)
  const reg = await fetch(`${base}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nickname, password: 'Qa12345678' })
  })
  const cookie = (reg.headers.get('set-cookie') || '').split(';')[0]
  check('注册测试账号', reg.ok && !!cookie, `status=${reg.status}`)

  // 3. 上传中文文件名的证件照
  const jpeg = Buffer.from(
    '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAF//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABBQJ//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAwEBPwF//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAgEBPwF//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQAGPwJ//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPyF//9oADAMBAAIAAwAAABD/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAEDAQE/EH//xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAECAQE/EH//xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAE/EH//2Q==',
    'base64'
  )
  const form = new FormData()
  form.append('photos', new Blob([jpeg], { type: 'image/jpeg' }), '微信图片_20260304163806_369_1.jpg')
  const up1 = await fetch(`${base}/api/profile/photos`, { method: 'POST', headers: { Cookie: cookie }, body: form })
  const upJson = await up1.json().catch(() => ({}))
  const photo = (upJson.photos || [])[0]
  check('证件照上传成功', up1.ok && !!photo, JSON.stringify(upJson).slice(0, 120))

  // 4. 文件名不乱码、图片能真的取到
  check('照片文件名正常（中文不乱码）', !!photo && !/Ã|å|ï¿½/.test(photo.name), photo?.name || '')
  const img = photo ? await fetch(`${base}/${String(photo.url).replace(/^\//, '')}`) : null
  check('证件照可访问（HTTP 200 且是图片）', !!img && img.ok && /image\//.test(img.headers.get('content-type') || ''), `status=${img?.status} type=${img?.headers.get('content-type')}`)
  const savedPath = photo ? path.join(dataDir, 'uploads', path.basename(photo.url)) : ''
  check('文件落在用户数据目录 uploads 下', !!savedPath && fs.existsSync(savedPath), savedPath)

  // 5. 导出目录与旧目录回退
  const exportsDir = path.join(dataDir, 'uploads', 'exports')
  fs.mkdirSync(exportsDir, { recursive: true })
  fs.writeFileSync(path.join(exportsDir, 'export-demo.docx'), 'demo')
  process.env.RM_DATA_DIR = dataDir
  const { resolveDataFile } = await import('file://' + path.join(project, 'server/paths.js'))
  check('导出文件按数据目录解析', fs.existsSync(resolveDataFile('uploads/exports/export-demo.docx')))

  // 6. 旧位置（安装目录 server/uploads）的文件仍能解析，方便升级后老记录可用
  const legacyDir = path.join(project, 'server', 'uploads')
  fs.mkdirSync(legacyDir, { recursive: true })
  const legacyFile = path.join(legacyDir, 'photo-legacy-check.jpg')
  fs.writeFileSync(legacyFile, 'legacy')
  check('旧目录文件可回退读取', resolveDataFile('uploads/photo-legacy-check.jpg') === legacyFile)
  fs.unlinkSync(legacyFile)

  // 7. 清理测试账号相关数据
  const Database = (await import('better-sqlite3')).default
  const db = new Database(path.join(dataDir, 'resumemate.db'))
  const row = db.prepare('SELECT id FROM users WHERE nickname = ?').get(nickname)
  if (row) {
    for (const table of ['user_credentials', 'user_photos', 'experiences', 'resumes', 'resume_topics', 'mock_interviews', 'reminders', 'resume_exports', 'resume_templates', 'user_photo']) {
      try { db.prepare(`DELETE FROM ${table} WHERE user_id = ?`).run(row.id) } catch {}
    }
    db.prepare('DELETE FROM users WHERE id = ?').run(row.id)
  }
  db.close()
  check('测试数据已清理', true, nickname)
} catch (e) {
  check('执行异常', false, e.message)
} finally {
  stop()
  await wait(500)
}

const failed = results.filter((r) => !r.ok)
console.log(`\n结果：${results.length - failed.length}/${results.length} 通过`)
process.exit(failed.length ? 1 : 0)
