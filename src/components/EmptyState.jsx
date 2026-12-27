// 统一空状态：所有列表 / 详情区的空态都走这里，避免白屏
// size="sm" 用于表单内小块区域（如附件区）
export default function EmptyState({ icon = null, title, desc, actions = [], size = 'md' }) {
  const compact = size === 'sm'
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-2xl border border-dashed border-primary/20 bg-white/70 text-center ${
        compact ? 'px-4 py-5' : 'px-6 py-12'
      }`}
    >
      <div
        className={`flex items-center justify-center rounded-full bg-primary-light/70 text-primary ${
          compact ? 'h-9 w-9' : 'h-14 w-14'
        }`}
      >
        {icon || (
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M5 4.5h9.5L19 9v10.5H5V4.5Z"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <path d="M14 4.5V9h4.5" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
            <path d="M8.5 13.5h7M8.5 16.5h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        )}
      </div>

      <h3 className={`font-semibold text-stone-700 ${compact ? 'mt-2 text-xs' : 'mt-4 text-sm'}`}>
        {title}
      </h3>
      {desc && (
        <p
          className={`max-w-sm leading-relaxed text-stone-500 ${
            compact ? 'mt-1 text-[11px]' : 'mt-1.5 text-xs'
          }`}
        >
          {desc}
        </p>
      )}

      {actions.length > 0 && (
        <div className={`flex flex-wrap items-center justify-center gap-2 ${compact ? 'mt-3' : 'mt-5'}`}>
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              onClick={action.onClick}
              disabled={action.disabled}
              className={`rounded-full px-4 py-1.5 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                action.variant === 'ghost'
                  ? 'border border-primary/25 text-primary hover:bg-primary-light/50'
                  : 'bg-primary text-white shadow-sm hover:bg-primary-dark'
              }`}
            >
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
