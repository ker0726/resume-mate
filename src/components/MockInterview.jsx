import { useState } from 'react'
import { apiFetch } from '../api.js'
import { showError, showSuccess } from './Toast.js'

// AI 模拟面试：按目标要求出题 → 用户作答 → AI 点评，记录保存在对应的简历主题下
export default function MockInterview({ topic, demo, onClose, onSaved }) {
  const [questions, setQuestions] = useState([])
  const [answers, setAnswers] = useState([])
  const [feedback, setFeedback] = useState(null)
  const [interviewId, setInterviewId] = useState(null)
  const [starting, setStarting] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const start = async () => {
    if (demo) {
      setError('演示模式下不调用模拟面试接口')
      return
    }
    setStarting(true)
    setError('')
    try {
      const data = await apiFetch(`/api/topics/${topic.id}/interview`, { method: 'POST' })
      setQuestions(data.interview.questions || [])
      setAnswers((data.interview.questions || []).map(() => ''))
      setInterviewId(data.interview.id)
      onSaved?.()
    } catch (err) {
      setError(err.message || '出题失败，请稍后重试')
      showError(err.message || '出题失败，请稍后重试')
    } finally {
      setStarting(false)
    }
  }

  const submit = async () => {
    if (!interviewId) return
    if (answers.every((item) => !item.trim())) {
      setError('至少回答一道题再提交')
      return
    }
    setSubmitting(true)
    setError('')
    try {
      const data = await apiFetch(`/api/topics/${topic.id}/interview/${interviewId}/submit`, {
        method: 'POST',
        body: JSON.stringify({ answers })
      })
      setFeedback(data.interview.feedback || {})
      showSuccess('点评已生成并保存')
      onSaved?.()
    } catch (err) {
      setError(err.message || '点评生成失败，请稍后重试')
      showError(err.message || '点评生成失败，请稍后重试')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-6">
      <button
        type="button"
        aria-label="关闭模拟面试"
        onClick={onClose}
        className="fixed inset-0 bg-stone-900/30"
      />
      <div className="relative my-4 w-full max-w-2xl rounded-2xl border border-primary/10 bg-[#FFFBF2] p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-serif text-lg font-medium text-stone-800">AI 模拟面试</h2>
            <p className="mt-1 text-[11px] leading-relaxed text-stone-500">
              目标：{topic.name} · 题目会紧扣目标要求出，回答后给出点评，记录会留在这份简历下。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="flex h-7 w-7 items-center justify-center rounded-full text-stone-400 hover:bg-white hover:text-stone-600"
          >
            ×
          </button>
        </div>

        {questions.length === 0 && !starting && (
          <div className="mt-5 rounded-xl border border-primary/10 bg-white p-4">
            <p className="text-[11px] leading-[1.8] text-stone-600">
              面试官会先问你对这个目标的理解，再追问经历细节，最后给一道情景题。建议每题写 3-5 句，尽量带上数字和结果。
            </p>
            <button
              type="button"
              onClick={start}
              className="mt-3 rounded-full bg-primary px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-primary-dark"
            >
              开始面试
            </button>
          </div>
        )}

        {starting && (
          <p className="mt-5 text-[11px] text-stone-400">面试官正在准备题目…</p>
        )}

        {questions.length > 0 && !feedback && (
          <div className="mt-4 space-y-3">
            {questions.map((item, index) => (
              <div key={index} className="rounded-xl border border-primary/10 bg-white p-3.5">
                <p className="text-[11px] font-medium tracking-[0.04em] text-stone-700">
                  第 {index + 1} 题
                </p>
                <p className="mt-1 text-[13px] leading-[1.8] text-stone-800">{item.question}</p>
                {item.focus && (
                  <p className="mt-1 text-[10px] text-stone-400">考察点：{item.focus}</p>
                )}
                <textarea
                  value={answers[index] || ''}
                  rows={3}
                  onChange={(event) =>
                    setAnswers((prev) => {
                      const next = [...prev]
                      next[index] = event.target.value
                      return next
                    })
                  }
                  placeholder="写下你的回答…"
                  className="mt-2 w-full resize-y rounded-lg border border-primary/15 bg-white px-3 py-2 text-[12px] leading-[1.8] outline-none focus:border-primary focus:ring-2 focus:ring-primary/10"
                />
              </div>
            ))}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-primary/20 px-4 py-2 text-[13px] text-stone-500 hover:bg-white"
              >
                稍后再答
              </button>
              <button
                type="button"
                onClick={submit}
                disabled={submitting}
                className="rounded-full bg-primary px-4 py-2 text-[13px] font-medium text-white hover:bg-primary-dark disabled:opacity-60"
              >
                {submitting ? 'AI 正在点评…' : '提交并获取点评'}
              </button>
            </div>
          </div>
        )}

        {feedback && (
          <div className="mt-4">
            <div className="rounded-xl bg-primary-light/30 px-3 py-2.5">
              <div className="flex items-center gap-3">
                <span className="font-serif text-2xl font-medium text-primary">
                  {feedback.score ?? '—'}
                </span>
                <span className="text-[11px] leading-relaxed text-stone-600">
                  {feedback.overall || '暂无整体评价'}
                </span>
              </div>
              {feedback.scoreBasis && (
                <p className="mt-1.5 border-t border-primary/10 pt-1.5 text-[11px] leading-[1.8] text-stone-600">
                  {feedback.scoreBasis}
                </p>
              )}
            </div>
            <div className="mt-3 space-y-2.5">
              {(feedback.rubric || []).length > 0 && (
                <div className="rounded-xl border border-primary/10 bg-white p-3.5">
                  <p className="text-[10px] tracking-[0.16em] text-stone-400">
                    评分标准（能力维度，参考）
                  </p>
                  <ul className="mt-1.5 space-y-1">
                    {feedback.rubric.map((rule, index) => (
                      <li key={index} className="text-[10px] leading-[1.8] text-stone-500">
                        {rule.name}（{rule.weight}%）· {rule.criteria}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1.5 rounded-lg bg-primary-light/20 px-2.5 py-2 text-[10.5px] leading-[1.8] text-stone-600">
                    每题按「切题 40%、证据与结果 40%、表达 20%」折算成百分制，再按题数均分成满分
                    （{feedback.maxPerQuestion ? `每题 ${feedback.maxPerQuestion} 分` : '百分制'}），
                    逐题相加即为总分。
                  </p>
                </div>
              )}
              {(feedback.dimensions || []).length > 0 && (
                <div className="rounded-xl border border-primary/10 bg-white p-3.5">
                  <p className="text-[10px] tracking-[0.16em] text-stone-400">打分依据</p>
                  <ul className="mt-2 space-y-2">
                    {feedback.dimensions.map((dim, index) => (
                      <li key={index}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-stone-700">
                            {dim.name}
                            {dim.weight ? (
                              <span className="ml-1 text-[9.5px] font-normal text-stone-400">
                                权重 {dim.weight}%
                              </span>
                            ) : null}
                          </span>
                          <span className="text-[10px] text-primary">{dim.score ?? '—'} / 100</span>
                        </div>
                        <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-cream">
                          <div
                            className="h-1 rounded-full bg-primary/60"
                            style={{ width: `${Math.max(0, Math.min(100, dim.score || 0))}%` }}
                          />
                        </div>
                        <p className="mt-1 text-[10.5px] leading-[1.7] text-stone-500">{dim.reason}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {(feedback.items || []).length > 0 && (
                <div className="rounded-xl border border-primary/10 bg-white p-3.5">
                  <p className="text-[10px] tracking-[0.16em] text-stone-400">逐题得分与理由</p>
                  <ul className="mt-2 space-y-2">
                    {feedback.items.map((item, index) => {
                      const points =
                        item.points != null
                          ? item.points
                          : item.score != null && feedback.maxPerQuestion
                            ? Math.round(((item.score / 100) * feedback.maxPerQuestion) * 10) / 10
                            : null
                      return (
                        <li
                          key={index}
                          className="rounded-lg border border-primary/10 bg-cream/50 px-2.5 py-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-medium text-stone-700">
                              第 {index + 1} 题
                              <span className="ml-1 text-[10px] font-normal text-stone-500">
                                {item.score != null ? `（百分制 ${item.score}）` : ''}
                              </span>
                            </span>
                            <span className="text-[12px] text-primary">
                              {points != null
                                ? feedback.maxPerQuestion
                                  ? `${points} / ${feedback.maxPerQuestion} 分`
                                  : `${points} / 100 分`
                                : '未评分'}
                            </span>
                          </div>
                          <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white">
                            <div
                              className="h-1 rounded-full bg-primary/50"
                              style={{
                                width: `${Math.max(0, Math.min(100, item.score || 0))}%`
                              }}
                            />
                          </div>
                          {item.comment && (
                            <p className="mt-1.5 text-[10.5px] leading-[1.8] text-stone-600">
                              <span className="text-stone-400">得分理由：</span>
                              {item.comment}
                            </p>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
              {feedback.delivery && (
                <div className="rounded-xl border border-primary/10 bg-white p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[10px] tracking-[0.16em] text-stone-400">非语言表现</p>
                    <span className="text-[10.5px] text-primary">
                      {feedback.delivery.score != null ? `${feedback.delivery.score} 分` : '—'}
                    </span>
                  </div>
                  {feedback.delivery.summary && (
                    <p className="mt-1 text-[10.5px] leading-[1.8] text-stone-500">
                      {feedback.delivery.summary}
                    </p>
                  )}
                  <ul className="mt-1.5 space-y-1.5">
                    {(feedback.delivery.items || []).map((item, index) => (
                      <li key={index} className="rounded-lg bg-cream/70 px-2.5 py-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10.5px] text-stone-700">{item.name}</span>
                          <span className="text-[10px] text-primary">{item.score ?? '—'}/100</span>
                        </div>
                        <p className="mt-0.5 text-[10px] leading-[1.8] text-stone-500">{item.comment}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {(feedback.items || []).map((item, index) => (
                <div key={index} className="rounded-xl border border-primary/10 bg-white p-3.5">
                  <p className="text-[11px] font-medium text-stone-800">
                    第 {index + 1} 题 · {item.question}
                  </p>
                  {item.better && (
                    <p className="mt-1 text-[11px] leading-[1.8] text-stone-500">
                      可以这样说：{item.better}
                    </p>
                  )}
                </div>
              ))}
            </div>
            {(feedback.next_steps || []).length > 0 && (
              <div className="mt-3 rounded-xl bg-cream/70 px-3 py-2.5">
                <p className="text-[10px] tracking-[0.14em] text-stone-400">AI 建议</p>
                <ul className="mt-1 space-y-1">
                  {feedback.next_steps.map((item, index) => (
                    <li key={index} className="text-[11px] leading-[1.8] text-stone-600">
                      {index + 1}. {item}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full bg-primary px-4 py-2 text-[13px] font-medium text-white hover:bg-primary-dark"
              >
                完成
              </button>
            </div>
          </div>
        )}

        {error && <p className="mt-3 text-[11px] text-red-600">{error}</p>}
      </div>
    </div>
  )
}
