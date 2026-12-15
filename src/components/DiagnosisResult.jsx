const COLUMNS = ['匹配度', 'JD 要求', '你的证据', '差距', '改写建议']
const KEYS = ['matchScore', 'jd_requirement', 'evidence', 'gap', 'rewrite']

const FALLBACK_ROWS = [
  {
    matchScore: null,
    jd_requirement: '待补充：JD 中的关键要求',
    evidence: '无证据',
    gap: '待补充',
    rewrite: '待补充'
  },
  {
    matchScore: null,
    jd_requirement: '待补充：JD 中的关键要求',
    evidence: '无证据',
    gap: '待补充',
    rewrite: '待补充'
  },
  {
    matchScore: null,
    jd_requirement: '待补充：JD 中的关键要求',
    evidence: '无证据',
    gap: '待补充',
    rewrite: '待补充'
  }
]

const scoreTone = (score) => {
  if (score === null || score === undefined) return 'bg-stone-100 text-stone-400'
  if (score >= 70) return 'bg-emerald-50 text-emerald-600'
  if (score >= 40) return 'bg-amber-50 text-amber-600'
  return 'bg-red-50 text-red-500'
}

export default function DiagnosisResult({ matches = [], fallback = false }) {
  const isFallback = fallback || matches.length === 0
  const rows = isFallback ? FALLBACK_ROWS : matches

  return (
    <div>
      {isFallback && (
        <div className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-700">
          AI 服务暂不可用，请检查网络或额度；下面是四列诊断表模板，可先对照填写。
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-white/80 bg-white/85 shadow-sm">
        <table className="w-full min-w-[840px] border-collapse text-xs">
          <thead>
            <tr className="bg-primary-light/40 text-left text-stone-500">
              {COLUMNS.map((label, index) => (
                <th
                  key={label}
                  className={`px-4 py-2.5 font-medium ${
                    index > 0 ? 'border-l border-slate-200' : ''
                  } ${label === '匹配度' ? 'w-20 text-center' : ''}`}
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
                  if (key === 'matchScore') {
                    const score =
                      typeof row.matchScore === 'number' && Number.isFinite(row.matchScore)
                        ? Math.round(row.matchScore)
                        : null
                    return (
                      <td
                        key={key}
                        className="border-l border-slate-200 px-3 py-3 text-center first:border-l-0"
                      >
                        <span
                          className={`inline-block min-w-[44px] rounded-full px-2 py-0.5 text-[11px] font-medium ${scoreTone(
                            score
                          )}`}
                        >
                          {score === null ? '—' : `${score}`}
                        </span>
                      </td>
                    )
                  }

                  const value = row[key] || '—'
                  const noEvidence = key === 'evidence' && value.includes('无证据')
                  return (
                    <td
                      key={key}
                      className={`px-4 py-3 leading-relaxed ${
                        colIndex > 0 ? 'border-l border-slate-200' : ''
                      } ${
                        isFallback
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
