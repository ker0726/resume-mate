import { useEffect, useState } from 'react'

export default function MergeSituationModal({ items, saving, onCancel, onConfirm }) {
  const [drafts, setDrafts] = useState([])

  useEffect(() => {
    setDrafts(items ? items.map((item) => ({ ...item, text: item.suggestion })) : [])
  }, [items])

  if (!items || items.length === 0) return null

  const update = (index, text) => {
    setDrafts((prev) => prev.map((item, i) => (i === index ? { ...item, text } : item)))
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
      <button
        type="button"
        aria-label="关闭"
        onClick={onCancel}
        className="absolute inset-0 bg-stone-900/30"
      />
      <div className="relative max-h-[86vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-cream p-6 shadow-[0_20px_60px_rgba(80,50,40,0.2)] ring-1 ring-primary/10">
        <h3 className="text-base font-semibold text-stone-800">把刚才的补充整理进情境？</h3>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          我们根据你的回答整理了一版更完整的情境描述。确认后会自动填入对应经历，之后写简历时细节会更充分。
        </p>

        <div className="mt-4 space-y-4">
          {drafts.map((item, index) => (
            <div key={`${item.experience_id}-${index}`} className="rounded-2xl bg-white/80 p-3">
              <div className="flex items-center gap-2">
                <span className="rounded bg-primary-light px-2 py-0.5 text-[11px] text-primary">
                  {item.title}
                </span>
              </div>
              {item.situation && (
                <p className="mt-2 text-[11px] leading-relaxed text-stone-400">
                  原情境：{item.situation}
                </p>
              )}
              <textarea
                value={item.text}
                rows={3}
                maxLength={1000}
                onChange={(event) => update(index, event.target.value)}
                className="mt-2 w-full resize-y rounded-xl border border-primary/15 bg-white px-3 py-2 text-sm leading-relaxed text-stone-700 outline-none focus:border-primary focus:ring-1 focus:ring-primary"
              />
              <div className="mt-1 text-right text-[11px] text-stone-400">
                {item.text.length}/1000
              </div>
            </div>
          ))}
        </div>

        <div className="mt-5 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-full border border-primary/20 px-4 py-2 text-xs text-stone-500 transition-colors hover:bg-white"
          >
            暂不填充
          </button>
          <button
            type="button"
            onClick={() => onConfirm(drafts)}
            disabled={saving}
            className="rounded-full bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? '正在填入…' : '填入情境'}
          </button>
        </div>
      </div>
    </div>
  )
}
