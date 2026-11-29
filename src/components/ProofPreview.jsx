import { useEffect } from 'react'
import { fileUrl } from '../api.js'

const IMAGE_RE = /\.(png|jpe?g|gif|webp|bmp)$/i
const PDF_RE = /\.pdf($|\?)/i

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
              <a
                href={src}
                target="_blank"
                rel="noreferrer"
                className="text-[11px] text-primary hover:underline"
              >
                新窗口打开
              </a>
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
