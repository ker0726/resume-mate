import { useEffect, useMemo, useRef, useState } from 'react'
import { renderResumeHtml } from '../resumeRender.js'
import { SAMPLE_RESUME } from '../sampleResume.js'

// A4 在 96dpi 下约 794px 宽，缩略图按外层宽度等比缩放
const PAGE_W = 794
const PAGE_H = 1123

// 模板缩略图：直接渲染这份模板排版后的真实简历，再整体缩小
export default function TemplateThumb({ layout = 'classic', accent, ink, rail }) {
  const wrapRef = useRef(null)
  const [scale, setScale] = useState(0.26)

  useEffect(() => {
    const node = wrapRef.current
    if (!node) return
    const update = () => {
      const width = node.clientWidth || 200
      setScale(width / PAGE_W)
    }
    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const html = useMemo(
    () =>
      renderResumeHtml({
        resume: SAMPLE_RESUME,
        style: { layout, accent, ink: ink || '#2f2a26', rail: rail || '#F7F3EE' },
        preview: true
      }),
    [layout, accent, ink, rail]
  )

  return (
    <div
      ref={wrapRef}
      className="relative overflow-hidden rounded-[5px] border border-stone-200/80 bg-white"
      style={{ aspectRatio: '210 / 297' }}
    >
      <iframe
        title="模板预览"
        srcDoc={html}
        scrolling="no"
        tabIndex={-1}
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: PAGE_W,
          height: PAGE_H,
          border: 0,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          pointerEvents: 'none'
        }}
      />
    </div>
  )
}
