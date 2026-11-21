const keyOf = (item) => `${item.experience_id}::${item.question}`

export default function FollowUpQuestions({
  questions,
  experienceTitles,
  answers,
  onChange,
  onSubmit,
  submitting,
  demo
}) {
  if (!questions || questions.length === 0) return null

  const ready = questions.every((item) => (answers[keyOf(item)] || '').trim())

  return (
    <div className="mt-6 rounded-2xl border border-white/80 bg-white/85 p-5 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-stone-800">追问补全</h3>
          <p className="mt-1 text-xs text-slate-500">
            回答会直接补充到原经历的细节里，不新建记录；补全后同类场景不再重复提问。
          </p>
        </div>
        <span className="shrink-0 rounded bg-primary-light px-2 py-0.5 text-[11px] text-primary">
          {questions.length} 个问题
        </span>
      </div>

      <ul className="mt-4 space-y-4">
        {questions.map((item, index) => {
          const key = keyOf(item)
          const value = answers[key] || ''
          return (
            <li key={key}>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-400">{index + 1}.</span>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-600">
                  {experienceTitles[item.experience_id] || `经历 #${item.experience_id}`}
                </span>
              </div>
              <p className="mt-1.5 text-sm text-slate-700">{item.question}</p>
              <textarea
                value={value}
                maxLength={500}
                onChange={(event) => onChange(key, event.target.value)}
                placeholder="补充具体做法、工具、规模或结果"
                rows={2}
                className="mt-2 w-full resize-y rounded-xl border border-primary/15 bg-white/90 px-3 py-2 text-sm outline-none transition-colors focus:border-primary focus:ring-1 focus:ring-primary"
              />
              <div className="mt-1 text-right text-[11px] text-slate-400">
                {value.length}/500
              </div>
            </li>
          )
        })}
      </ul>

      <div className="mt-4 flex items-center justify-end gap-3">
        {demo && <span className="text-[11px] text-amber-600">演示模式：不会保存</span>}
        <button
          type="button"
          onClick={onSubmit}
          disabled={!ready || submitting}
          className="rounded-full bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? '正在写入…' : '提交回答并更新标签'}
        </button>
      </div>
    </div>
  )
}
