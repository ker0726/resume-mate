import { CATEGORIES } from '../constants.js'
import { TomatoIcon } from './TomatoArt.jsx'

export default function CategoryPicker({ onPick, onClose }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
      <button
        type="button"
        aria-label="关闭"
        onClick={onClose}
        className="absolute inset-0 bg-stone-900/25"
      />
      <div className="relative w-full max-w-2xl rounded-3xl bg-cream p-6 shadow-[0_20px_60px_rgba(80,50,40,0.18)] ring-1 ring-primary/10">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-stone-800">这颗新番茄属于哪一类？</h3>
            <p className="mt-1 text-xs text-stone-500">选一个分类，开始记录你的新经历。</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭分类选择"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-stone-400 transition-colors hover:bg-white hover:text-stone-600"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="mt-5 grid grid-cols-4 gap-3">
          {CATEGORIES.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => onPick(item.value)}
              className="group flex flex-col items-center rounded-2xl border border-primary/10 bg-white/80 px-3 py-4 text-center transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:bg-white hover:shadow-sm"
            >
              <TomatoIcon size={40} className="transition-transform group-hover:scale-110" />
              <span className="mt-1.5 text-sm font-medium text-stone-700">{item.label}</span>
              <span className="mt-0.5 text-[10px] text-stone-400">{item.hint}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
