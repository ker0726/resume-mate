const DOTS = [
  { left: '9%', top: '24%', size: 6, color: '#F3C7C2' },
  { left: '16%', top: '62%', size: 4, color: '#CFE3D3' },
  { left: '23%', top: '14%', size: 5, color: '#F6E3B0' },
  { left: '31%', top: '78%', size: 3, color: '#F3C7C2' },
  { left: '38%', top: '9%', size: 4, color: '#CFE3D3' },
  { left: '44%', top: '88%', size: 6, color: '#F6E3B0' },
  { left: '52%', top: '18%', size: 3, color: '#F3C7C2' },
  { left: '58%', top: '70%', size: 5, color: '#CFE3D3' },
  { left: '64%', top: '34%', size: 4, color: '#F6E3B0' },
  { left: '71%', top: '82%', size: 3, color: '#F3C7C2' },
  { left: '76%', top: '12%', size: 5, color: '#CFE3D3' },
  { left: '83%', top: '48%', size: 4, color: '#F6E3B0' },
  { left: '89%', top: '72%', size: 6, color: '#F3C7C2' },
  { left: '94%', top: '28%', size: 3, color: '#CFE3D3' },
  { left: '6%', top: '86%', size: 5, color: '#F6E3B0' },
  { left: '68%', top: '56%', size: 3, color: '#F3C7C2' }
]

const STAR = 'M12 0l2.6 8.4L23 11l-8.4 2.6L12 22l-2.6-8.4L1 11l8.4-2.6z'

function Sparkle({ className, color, size = 26 }) {
  return (
    <svg
      className={`absolute ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={color}
      aria-hidden="true"
    >
      <path d={STAR} />
    </svg>
  )
}

export default function TomatoBackground() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden bg-cream">
      <div
        className="absolute -left-40 -top-44 h-[440px] w-[440px] bg-blush/60"
        style={{ borderRadius: '52% 48% 60% 40% / 55% 42% 58% 45%' }}
      />
      <div
        className="absolute -right-36 -top-32 h-[380px] w-[380px] bg-mint/70"
        style={{ borderRadius: '46% 54% 44% 56% / 52% 46% 54% 48%' }}
      />
      <div
        className="absolute -bottom-44 -left-32 h-[380px] w-[380px] bg-mint/60"
        style={{ borderRadius: '56% 44% 52% 48% / 46% 56% 44% 54%' }}
      />
      <div
        className="absolute -bottom-36 -right-28 h-[340px] w-[340px] bg-blush/50"
        style={{ borderRadius: '48% 52% 58% 42% / 54% 44% 56% 46%' }}
      />
      <div
        className="absolute left-[8%] top-[38%] h-[180px] w-[180px] bg-butter/50"
        style={{ borderRadius: '58% 42% 50% 50% / 48% 54% 46% 52%' }}
      />

      {DOTS.map((dot, index) => (
        <span
          key={index}
          className="absolute rounded-full"
          style={{
            left: dot.left,
            top: dot.top,
            width: dot.size,
            height: dot.size,
            backgroundColor: dot.color
          }}
        />
      ))}

      <Sparkle className="left-[6%] top-[9%]" color="#F1D9C6" size={30} />
      <Sparkle className="right-[9%] top-[16%]" color="#E4D6C8" size={22} />
      <Sparkle className="bottom-[12%] left-[14%]" color="#E7C7A6" size={24} />
      <Sparkle className="bottom-[18%] right-[12%]" color="#F1D9C6" size={30} />
    </div>
  )
}
