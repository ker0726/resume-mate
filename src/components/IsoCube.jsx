// 等轴测 3D 立方体：四面各一个大字，顶面是星星，缓慢自转 + 轻微浮动
// 视觉参考「立体结构 + 大字」的进入动画，配色沿用产品的奶油底与番茄红
const FACES = [
  { key: 'front', glyph: '历', label: '经历', caption: 'RECORD' },
  { key: 'right', glyph: '诊', label: '诊断', caption: 'DIAGNOSE' },
  { key: 'back', glyph: '简', label: '简历', caption: 'RESUME' },
  { key: 'left', glyph: '星', label: '星图', caption: 'STARMAP' }
]

function StarGlyph() {
  return (
    <svg viewBox="0 0 48 48" className="iso-top-star" aria-hidden="true">
      <path
        d="M24 3l4.6 15.6L44 24l-15.4 5.4L24 45l-4.6-15.6L4 24l15.4-5.4z"
        fill="#FFFDF5"
      />
      <path
        d="M24 3l4.6 15.6L44 24l-15.4 5.4L24 45l-4.6-15.6L4 24l15.4-5.4z"
        fill="none"
        stroke="rgba(255,255,255,.55)"
        strokeWidth="0.8"
      />
    </svg>
  )
}

export default function IsoCube({ size = 210 }) {
  const half = Math.round(size / 2)
  return (
    <div className="iso-stage" style={{ width: size, height: size }}>
      <span className="iso-shadow" aria-hidden="true" />
      <div className="iso-float">
        <div
          className="iso-cube"
          style={{ width: size, height: size, '--half': `${half}px` }}
          aria-hidden="true"
        >
          {FACES.map((face) => (
            <div key={face.key} className={`iso-face iso-${face.key}`}>
              <span className="iso-glyph">{face.glyph}</span>
              <span className="iso-caption">
                {face.label}
                <i>{face.caption}</i>
              </span>
            </div>
          ))}
          <div className="iso-face iso-top">
            <StarGlyph />
            <span className="iso-top-word">ResumeMate</span>
          </div>
        </div>
      </div>
    </div>
  )
}
