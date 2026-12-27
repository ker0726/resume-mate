import { useEffect } from 'react'
import { fileUrl } from '../api.js'
import { showError } from './Toast.js'

const IMAGE_RE = /\.(png|jpe?g|gif|webp|bmp)$/i
const PDF_RE = /\.pdf($|\?)/i

const escapeHtml = (value) =>
  String(value || '').replace(/[&<>"]/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;'
  })[char])

export const isImageProof = (proof) => IMAGE_RE.test(proof?.url || proof?.name || '')
export const isPdfProof = (proof) => PDF_RE.test(proof?.url || proof?.name || '')

export const proofSrc = (proof) => {
  const url = proof?.url || proof?.previewUrl
  if (!url) return ''
  if (url.startsWith('blob:') || url.startsWith('http')) return url
  return fileUrl(url)
}

export default function ProofPreview({ proof, onClose }) {
  useEffect(() => {
    if (!proof) return undefined
    const handler = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [proof, onClose])

  if (!proof) return null

  const src = proofSrc(proof)

  // 新窗口查看：用 Blob 地址打开自带「返回」按钮的页面，避免空白页与无法返回
  const handleOpenWindow = () => {
    if (!src) return
    const name = escapeHtml(proof.name || '证明材料')
    const media = isImageProof(proof)
      ? `<img src="${escapeHtml(src)}" alt="${name}" />`
      : `<iframe src="${escapeHtml(src)}" title="${name}"></iframe>`
    const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>${name} · ResumeMate</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #f7f3ec; color: #44403c; font-family: -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif; }
  header { position: sticky; top: 0; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 16px; background: #fff; border-bottom: 1px solid #eee7dc; }
  header span { font-size: 12px; color: #78716c; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  button { border: 0; border-radius: 999px; padding: 6px 14px; font-size: 12px; color: #fff; background: #c9432e; cursor: pointer; }
  main { display: flex; align-items: center; justify-content: center; padding: 16px; min-height: calc(100vh - 50px); }
  img { max-width: 100%; max-height: calc(100vh - 82px); border-radius: 8px; }
  iframe { width: 100%; height: calc(100vh - 82px); border: 0; border-radius: 8px; background: #fff; }
</style>
</head>
<body>
<header>
  <span>${name}</span>
  <button onclick="if (window.opener) { window.close() } else if (history.length > 1) { history.back() } else { location.replace('/') }">返回 ResumeMate</button>
</header>
<main>${media}</main>
</body>
</html>`
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }))
    const win = window.open(url, '_blank')
    if (!win) {
      URL.revokeObjectURL(url)
      showError('浏览器拦截了新窗口，请允许弹窗后重试')
      return
    }
    win.focus()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-6">
      <button
        type="button"
        aria-label="关闭预览"
        onClick={onClose}
        className="absolute inset-0 bg-stone-900/50"
      />
      <div className="relative flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-[0_20px_60px_rgba(40,30,25,0.28)]">
        <div className="flex items-center justify-between gap-3 border-b border-primary/10 px-4 py-2.5">
          <p className="min-w-0 flex-1 truncate text-xs text-stone-600">
            {proof.name || '证明材料'}
          </p>
          <div className="flex items-center gap-2">
            {src && (
              <button
                type="button"
                onClick={handleOpenWindow}
                className="text-[11px] text-primary hover:underline"
              >
                新窗口打开
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭预览"
              className="flex h-7 w-7 items-center justify-center rounded-full text-stone-400 transition-colors hover:bg-stone-100 hover:text-stone-600"
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-stone-50 p-3">
          {src && isImageProof(proof) && (
            <img src={src} alt={proof.name || '证明材料'} className="mx-auto max-h-[70vh] rounded-lg" />
          )}
          {src && isPdfProof(proof) && (
            <iframe title={proof.name || '证明材料'} src={src} className="h-[70vh] w-full rounded-lg border-0" />
          )}
          {src && !isImageProof(proof) && !isPdfProof(proof) && (
            <div className="py-12 text-center text-xs text-stone-500">
              该格式暂不支持在线预览，请点击右上角「新窗口打开」查看或下载。
            </div>
          )}
          {!src && (
            <div className="py-12 text-center text-xs text-stone-500">
              演示模式下只记录文件名，无法查看文件本身。
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
