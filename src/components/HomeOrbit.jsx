import { TomatoIcon, TomatoPlus } from './TomatoArt.jsx'

const SLOT_COUNT = 10
const RING_RADIUS = 42

export default function HomeOrbit({
  experiences = [],
  featured,
  matchedIds,
  onOpen,
  onEmpty,
  onOpenFeatured,
  onStarContext
}) {
  const slots = Array.from({ length: SLOT_COUNT }).map((_, index) => {
    const angle = ((index * 36 - 90) * Math.PI) / 180
    return {
      left: 50 + RING_RADIUS * Math.cos(angle),
      top: 50 + RING_RADIUS * Math.sin(angle),
      experience: experiences[index] || null
    }
  })

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[480px]">
      <div className="absolute inset-[8%] rounded-full border-2 border-primary/25" />
      <div className="absolute inset-[17%] rounded-full border border-dashed border-primary/15" />

      <div className="orbit-rotate absolute inset-0">
        {slots.map((slot, index) => {
          const exp = slot.experience
          const dimmed = matchedIds && exp && !matchedIds.has(exp.id)
          const isFeatured = exp && featured && exp.id === featured.id
          return (
            <div
              key={index}
              className="absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${slot.left}%`, top: `${slot.top}%` }}
            >
              <div className="orbit-item-fix">
                <button
                  type="button"
                  onClick={() => (exp ? onOpen(exp) : onEmpty())}
                  onContextMenu={(event) => {
                    if (!exp) return
                    event.preventDefault()
                    onStarContext?.(event, exp)
                  }}
                  aria-label={exp ? `查看经历：${exp.title}` : '记录一条新经历'}
                  title={exp ? exp.title : '这颗星还空着，去记录一条经历'}
                  className={`relative flex h-[52px] w-[52px] items-center justify-center rounded-full bg-white/90 shadow-[0_4px_12px_rgba(224,154,18,0.18)] ring-1 transition duration-200 hover:scale-110 ${
                    isFeatured ? 'ring-2 ring-primary/70' : 'ring-primary/10'
                  } ${dimmed ? 'pointer-events-none opacity-25' : 'opacity-100'}`}
                >
                  <TomatoIcon size={38} muted={!exp} />
                  {!exp && (
                    <span className="absolute bottom-0 right-0 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-white">
                      +
                    </span>
                  )}
                  {isFeatured && (
                    <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[9px] text-white">
                      ✦
                    </span>
                  )}
                </button>
              </div>
            </div>
          )
        })}
      </div>

      <div className="absolute left-1/2 top-1/2 w-[42%] -translate-x-1/2 -translate-y-1/2">
        <button
          type="button"
          onClick={onOpenFeatured}
          aria-label="点加号记录一条新经历"
          className="block w-full rounded-full transition duration-300 hover:scale-[1.03] focus:outline-none focus:ring-2 focus:ring-primary/30"
        >
          <TomatoPlus className="w-full drop-shadow-[0_14px_22px_rgba(224,154,18,0.28)]" />
        </button>
      </div>
    </div>
  )
}
