export function TomatoIcon({ size = 48, muted = false, className = '' }) {
  const body = muted ? '#F7E7E0' : '#E4573D'
  const leaf = muted ? '#CFE3D3' : '#7FA96E'
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={className}
      aria-hidden="true"
    >
      <ellipse cx="32" cy="38" rx="21" ry="18" fill={body} />
      <ellipse cx="24" cy="33" rx="6" ry="4" fill="#FFFFFF" opacity="0.22" />
      <path
        d="M32 20l4 8 9-2-5 7 7 6-9-1-3 8-3-8-9 1 7-6-5-7 9 2z"
        fill={leaf}
      />
    </svg>
  )
}

const TICKS = Array.from({ length: 12 }).map((_, index) => {
  const angle = ((index * 30 - 90) * Math.PI) / 180
  return {
    x1: 120 + 82 * Math.cos(angle),
    y1: 128 + 82 * Math.sin(angle),
    x2: 120 + 92 * Math.cos(angle),
    y2: 128 + 92 * Math.sin(angle)
  }
})

export function TomatoPlus({ className = '' }) {
  return (
    <svg viewBox="0 0 240 240" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="tomatoBody" cx="38%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#F4785C" />
          <stop offset="55%" stopColor="#E4573D" />
          <stop offset="100%" stopColor="#C9432E" />
        </radialGradient>
      </defs>

      <ellipse cx="120" cy="130" rx="94" ry="88" fill="url(#tomatoBody)" />
      <ellipse cx="78" cy="106" rx="26" ry="16" fill="#FFFFFF" opacity="0.14" />
      <ellipse cx="168" cy="168" rx="30" ry="16" fill="#A63625" opacity="0.12" />
      <ellipse cx="92" cy="182" rx="20" ry="10" fill="#A63625" opacity="0.08" />

      {TICKS.map((tick, index) => (
        <line
          key={index}
          x1={tick.x1}
          y1={tick.y1}
          x2={tick.x2}
          y2={tick.y2}
          stroke="#FFFFFF"
          strokeOpacity="0.7"
          strokeWidth="5"
          strokeLinecap="round"
        />
      ))}

      <g fill="#7FA96E">
        <polygon
          points="120,14 134,56 178,42 148,78 192,92 146,100 158,146 122,118 100,158 92,112 46,120 84,88 40,68 92,68"
          opacity="0.96"
        />
      </g>
      <circle cx="120" cy="92" r="14" fill="#C9432E" opacity="0.9" />

      <g fill="#FFFFFF">
        <rect x="103" y="112" width="34" height="62" rx="12" />
        <rect x="89" y="126" width="62" height="34" rx="12" />
      </g>
    </svg>
  )
}
