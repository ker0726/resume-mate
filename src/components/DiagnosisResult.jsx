const COLUMNS = ['JD 要求', '你的证据', '差距', '改写建议']
const KEYS = ['jd_requirement', 'evidence', 'gap', 'rewrite']

const FALLBACK_ROWS = [
  {
    jd_requirement: '待补充：JD 中的关键要求',
    evidence: '暂无数据',
    gap: '待补充',
    rewrite: '待补充'
  },
  {
    jd_requirement: '待补充：JD 中的关键要求',
    evidence: '暂无数据',
    gap: '待补充',
    rewrite: '待补充'
  },
  {
    jd_requirement: '待补充：JD 中的关键要求',
    evidence: '暂无数据',
    gap: '待补充',
    rewrite: '待补充'
  }
]

export default function DiagnosisResult({ matches = [], fallback = false }) {
  const isFallback = fallback || matches.length === 0
  const rows = isFallback ? FALLBACK_ROWS : matches

  return (
    <div>
      {isFallback && (
        <div className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-700">
          AI 诊断暂不可用，以下为四列诊断表模板。你可以先对照填写，稍后重新诊断。
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-white/80 bg-white/85 shadow-sm">
        <table className="w-full min-w-[760px] border-collapse text-xs">
          <thead>
            <tr className="bg-primary-light/40 text-left text-stone-500">
              {COLUMNS.map((label, index) => (
                <th
                  key={label}
                  className={`px-4 py-2.5 font-medium ${
                    index > 0 ? 'border-l border-slate-200' : ''
                  }`}
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="border-t border-slate-200 align-top">
                {KEYS.map((key, colIndex) => {
                  const value = row[key] || '—'
                  const isPlaceholder = isFallback
                  const noEvidence = key === 'evidence' && value.includes('暂无素材支撑')
                  return (
                    <td
                      key={key}
                      className={`px-4 py-3 leading-relaxed ${
                        colIndex > 0 ? 'border-l border-slate-200' : ''
                      } ${
                        isPlaceholder
                          ? 'text-slate-400'
                          : noEvidence
                            ? 'text-amber-600'
                            : key === 'rewrite'
                              ? 'text-slate-700'
                              : 'text-slate-600'
                      }`}
                    >
                      {value}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
