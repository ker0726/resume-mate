// 桌面端一键打包：自动处理 better-sqlite3 的 Electron 驱动、图标与 NSIS 安装包
// 用法：npm run desktop:build
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const SQLITE_VERSION = '12.11.1'
const ELECTRON_ABI = '130' // Electron 33
const CACHE_DIR = path.join(ROOT, 'node_modules', '.cache', 'rm-electron-binding')
const TARGET_NODE = path.join(ROOT, 'node_modules', 'better-sqlite3', 'build', 'Release', 'better_sqlite3.node')

const run = (cmd, args, options = {}) =>
  execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit', ...options })

const findFile = (dir, name) => {
  if (!fs.existsSync(dir)) return null
  for (const entry of fs.readdirSync(dir)) {
    const full = path.join(dir, entry)
    const stat = fs.statSync(full)
    if (stat.isDirectory()) {
      const hit = findFile(full, name)
      if (hit) return hit
    } else if (entry === name) {
      return full
    }
  }
  return null
}

// 1. 准备 Electron ABI 的 better-sqlite3 驱动（Node 版跑不了打包后的应用）
async function ensureElectronBinding() {
  const cached = path.join(CACHE_DIR, 'better_sqlite3.node')
  if (fs.existsSync(cached)) return cached

  fs.mkdirSync(CACHE_DIR, { recursive: true })
  const fileName = `better-sqlite3-v${SQLITE_VERSION}-electron-v${ELECTRON_ABI}-win32-x64.tar.gz`
  const archive = path.join(CACHE_DIR, fileName)

  const release = await fetch(
    `https://api.github.com/repos/WiseLibs/better-sqlite3/releases/tags/v${SQLITE_VERSION}`,
    { headers: { 'User-Agent': 'resume-mate-build' } }
  ).then((res) => res.json())
  const asset = release.assets?.find((item) => item.name === fileName)
  if (!asset) throw new Error(`未找到预编译驱动 ${fileName}`)

  const res = await fetch(asset.url, {
    headers: { Accept: 'application/octet-stream', 'User-Agent': 'resume-mate-build' }
  })
  if (!res.ok) throw new Error(`下载驱动失败 ${res.status}`)
  fs.writeFileSync(archive, Buffer.from(await res.arrayBuffer()))

  run('tar.exe', ['-xzf', archive, '-C', CACHE_DIR])
  const binding = findFile(CACHE_DIR, 'better_sqlite3.node')
  if (!binding) throw new Error('解压后未找到 better_sqlite3.node')
  fs.copyFileSync(binding, cached)
  return cached
}

const electronBinding = await ensureElectronBinding()
const backup = `${TARGET_NODE}.node-abi-backup`
fs.copyFileSync(TARGET_NODE, backup)
fs.copyFileSync(electronBinding, TARGET_NODE)
console.log('[desktop] 已切换为 Electron 驱动')

try {
  run('node', [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'build'])
  run('node', [path.join(ROOT, 'node_modules', 'electron-builder', 'cli.js'), '--win', '--dir', '--x64'])

  // 2. 给 exe 写图标与版本信息（需要 winCodeSign 缓存里的 rcedit）
  const rcedit = findFile(
    path.join(process.env.LOCALAPPDATA || '', 'electron-builder', 'Cache', 'winCodeSign'),
    'rcedit-x64.exe'
  )
  const exe = path.join(ROOT, 'release', 'win-unpacked', 'ResumeMate.exe')
  if (rcedit && fs.existsSync(exe)) {
    run(rcedit, [
      exe,
      '--set-icon',
      path.join(ROOT, 'build', 'icon.ico'),
      '--set-version-string',
      'ProductName',
      'ResumeMate',
      '--set-version-string',
      'FileDescription',
      'ResumeMate · 大学生经历库与简历助手',
      '--set-version-string',
      'CompanyName',
      'ResumeMate',
      '--set-file-version',
      '0.1.0',
      '--set-product-version',
      '0.1.0'
    ])
    console.log('[desktop] 图标与版本信息已写入')
  } else {
    console.warn('[desktop] 未找到 rcedit，跳过图标写入（安装包仍可用）')
  }

  // 3. 用已打包目录生成 NSIS 安装包
  run('node', [
    path.join(ROOT, 'node_modules', 'electron-builder', 'cli.js'),
    '--win',
    'nsis',
    '--x64',
    '--prepackaged',
    'release/win-unpacked'
  ])
  console.log('[desktop] 安装包输出目录：release/')
} finally {
  fs.copyFileSync(backup, TARGET_NODE)
  fs.rmSync(backup, { force: true })
  console.log('[desktop] 已还原 Node 驱动（本地网页版不受影响）')
}
