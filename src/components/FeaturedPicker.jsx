import { categoryLabel } from '../constants.js'
import { TomatoIcon } from './TomatoArt.jsx'

export default function FeaturedPicker({
  experiences,
  featuredId,
  onSelect,
  onClose,
  onGoLibrary
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
      <button
        type="button"
        aria-label="关闭"
        onClick={onClose}
        className="absolute inset-0 bg-stone-900/25"
      />
      <div className="relative flex max-h-[78vh] w-full max-w-md flex-col rounded-3xl bg-cream p-6 shadow-[0_20px_60px_rgba(80,50,40,0.18)] ring-1 ring-primary/10">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-stone-800">更换我的展示番茄</h3>
            <p className="mt-1 text-xs text-stone-500">
              选一件让你最自豪的经历，它会成为中间的番茄。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭选择"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-stone-400 transition-colors hover:bg-white hover:text-stone-600"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {experiences.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-primary/25 bg-white/70 p-8 text-center">
            <TomatoIcon size={40} muted className="mx-auto" />
            <p className="mt-2 text-sm text-stone-600">还没有可展示的经历</p>
            <button
              type="button"
              onClick={onGoLibrary}
              className="mt-4 rounded-full bg-primary px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-primary-dark"
            >
              去经历库记录
            </button>
          </div>
        ) : (
          <ul className="mt-4 space-y-2 overflow-y-auto pr-1">
            {experiences.map((exp) => {
              const active = exp.id === featuredId
              return (
                <li key={exp.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(exp.id)}
                    className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors ${
                      active
                        ? 'bg-primary-light ring-1 ring-primary/30'
                        : 'bg-white/70 hover:bg-white'
                    }`}
                  >
                    <TomatoIcon size={30} muted={!active} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-stone-700">{exp.title}</span>
                      <span className="mt-0.5 block text-[11px] text-stone-400">
                        {categoryLabel(exp.category)}
                      </span>
                    </span>
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                        active ? 'border-primary bg-primary' : 'border-stone-300 bg-white'
                      }`}
                    >
                      {active && (
                        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                          <path d="M1.5 5l2.3 2.3L8.5 2.5" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}

        <p className="mt-4 text-center text-[11px] text-stone-400">选择后会立即更新中间的展示番茄</p>
      </div>
    </div>
  )
}
