import { useState } from 'react'

export default function RenameModal({ initialTitle, saving, error, onClose, onSubmit }) {
  const [title, setTitle] = useState(initialTitle || '')

  const handleSubmit = (event) => {
    event.preventDefault()
    const value = title.trim()
    if (!value) return
    onSubmit(value)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
      <button
        type="button"
        aria-label="关闭"
        onClick={onClose}
        className="absolute inset-0 bg-stone-900/25"
      />
      <form
        onSubmit={handleSubmit}
        className="relative w-full max-w-sm rounded-3xl bg-cream p-6 shadow-[0_20px_60px_rgba(80,50,40,0.18)] ring-1 ring-primary/10"
      >
        <h3 className="text-base font-semibold text-stone-800">给这颗小番茄起个名字</h3>
        <p className="mt-1 text-xs text-stone-500">
          比如「2025-2026 学年综合绩点」或「商业精英挑战赛国家一等奖」。
        </p>

        <input
          autoFocus
          value={title}
          maxLength={60}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="输入小番茄名称"
          className="mt-4 w-full rounded-xl border border-primary/15 bg-white/90 px-3 py-2 text-sm outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/15"
        />
        <div className="mt-1 text-right text-[11px] text-stone-400">{title.length}/60</div>

        {error && <p className="mt-1 text-xs text-red-600">{error}</p>}

        <div className="mt-4 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-primary/20 px-4 py-2 text-sm text-stone-500 transition-colors hover:bg-white"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={saving || !title.trim()}
            className="rounded-full bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? '保存中…' : '保存名字'}
          </button>
        </div>
      </form>
    </div>
  )
}
