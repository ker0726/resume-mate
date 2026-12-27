// 星形图形：金黄色渐变 + 白色高光 + 星芒，柔和的质感沿用原稿的渐变与描边方式
// 组件名与参数保持不变，避免影响调用处的交互与布局

export function TomatoIcon({ size = 48, muted = false, className = '' }) {
  const body = muted ? '#F8E7C0' : '#F5B942'
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M32 11L37 26.1L52.9 26.2L40.1 35.6L44.9 50.8L32 41.5L19.1 50.8L23.9 35.6L11.1 26.2L27 26.1Z"
        fill={body}
        stroke={body}
        strokeWidth="5"
        strokeLinejoin="round"
      />
      {!muted && (
        <>
          <ellipse cx="24" cy="29.5" rx="5.6" ry="3.2" fill="#FFFFFF" opacity="0.45" />
          <ellipse cx="39" cy="44" rx="5" ry="2.8" fill="#B97708" opacity="0.12" />
        </>
      )}
    </svg>
  )
}

// 中心星周边的细碎星芒，位置沿用原来的刻度环，改成金黄柔光
const TICKS = Array.from({ length: 12 }).map((_, index) => {
  const angle = ((index * 30 - 90) * Math.PI) / 180
  return {
    x1: 120 + 98 * Math.cos(angle),
    y1: 128 + 98 * Math.sin(angle),
    x2: 120 + 108 * Math.cos(angle),
    y2: 128 + 108 * Math.sin(angle)
  }
})

// 四角星芒，用于星旁的小闪光
const GLINT = 'M0 -7L1.9 -1.9L7 0L1.9 1.9L0 7L-1.9 1.9L-7 0L-1.9 -1.9Z'
const GLINTS = [
  { x: 46, y: 58, scale: 1.15, opacity: 0.95 },
  { x: 196, y: 120, scale: 0.85, opacity: 0.85 },
  { x: 160, y: 44, scale: 0.6, opacity: 0.7 }
]

export function TomatoPlus({ className = '' }) {
  return (
    <svg viewBox="0 0 240 240" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="starBody" cx="36%" cy="26%" r="80%">
          <stop offset="0%" stopColor="#FFE9A6" />
          <stop offset="45%" stopColor="#F9C63F" />
          <stop offset="100%" stopColor="#E09A12" />
        </radialGradient>
      </defs>

      {TICKS.map((tick, index) => (
        <line
          key={index}
          x1={tick.x1}
          y1={tick.y1}
          x2={tick.x2}
          y2={tick.y2}
          stroke="#E0A21D"
          strokeOpacity="0.3"
          strokeWidth="5"
          strokeLinecap="round"
        />
      ))}

      <path
        d="M120 36L142.3 97.3L207.5 99.6L156.1 139.7L174.1 202.4L120 166L65.9 202.4L83.9 139.7L32.5 99.6L97.7 97.3Z"
        fill="url(#starBody)"
        stroke="url(#starBody)"
        strokeWidth="14"
        strokeLinejoin="round"
      />

      <ellipse cx="86" cy="112" rx="22" ry="12" fill="#FFFFFF" opacity="0.38" />
      <ellipse cx="140" cy="158" rx="16" ry="10" fill="#B97708" opacity="0.12" />

      <g className="star-twinkle" fill="#FFFDF2">
        {GLINTS.map((glint, index) => (
          <path
            key={index}
            d={GLINT}
            opacity={glint.opacity}
            transform={`translate(${glint.x} ${glint.y}) scale(${glint.scale})`}
          />
        ))}
      </g>

      <g fill="#FFFFFF">
        <rect x="103" y="101" width="34" height="62" rx="12" />
        <rect x="89" y="115" width="62" height="34" rx="12" />
      </g>
    </svg>
  )
}
