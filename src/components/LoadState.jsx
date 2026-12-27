// 列表类页面的统一状态：加载骨架、失败可重试、加载成功后直接渲染内容
// 用法：<LoadState loading={loading} error={error} onRetry={load}>{列表}</LoadState>
export default function LoadState({ loading, error, onRetry, skeletonRows = 3, children }) {
  if (loading) {
    return (
      <div aria-busy="true" className="space-y-2">
        {Array.from({ length: skeletonRows }).map((_, index) => (
          <div
            key={index}
            className="animate-pulse rounded-xl border border-primary/10 bg-white/70 p-4"
          >
            <div className="h-3 w-1/3 rounded bg-stone-200/80" />
            <div className="mt-2 h-2.5 w-2/3 rounded bg-stone-200/60" />
            <div className="mt-1.5 h-2.5 w-1/2 rounded bg-stone-200/50" />
          </div>
        ))}
        <p className="pt-1 text-center text-[10px] text-stone-400">正在加载…</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200/70 bg-red-50/60 px-4 py-6 text-center">
        <p className="text-[11px] leading-[1.8] text-red-600">{error}</p>
        <p className="mt-1 text-[10px] text-red-400">
          如果是网络问题，恢复网络后点重试即可，已填写的内容不会丢失。
        </p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-2.5 rounded-full border border-red-300 bg-white px-3.5 py-1.5 text-[10px] text-red-600 hover:bg-red-100"
          >
            重试
          </button>
        )}
      </div>
    )
  }

  return children
}
