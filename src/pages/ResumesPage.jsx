import { useEffect, useState } from 'react'
import { apiFetch } from '../api.js'
import { DELIVERY_STATUSES, DELIVERY_TONE, SCENE_TYPES, formatDateTime } from '../constants.js'
import { removeReminder } from '../reminders.js'
import EmptyState from '../components/EmptyState.jsx'
import DeliveryModal from '../components/DeliveryModal.jsx'
import MockInterview from '../components/MockInterview.jsx'
import VideoInterview from '../components/VideoInterview.jsx'
import ExportResumeModal from '../components/ExportResumeModal.jsx'
import AdminDialog from '../components/AdminDialog.jsx'
import LoadState from '../components/LoadState.jsx'
import { showError, showSuccess } from '../components/Toast.js'

const sceneLabel = (value) => SCENE_TYPES.find((item) => item.value === value)?.label || value

// 演示模式下的简历主题样例
const DEMO_TOPICS = [
  {
    id: 'demo-topic-1',
    name: '某互联网公司数据分析实习',
    scene_type: 'internship',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    resume_count: 2,
    interview_count: 1
  },
  {
    id: 'demo-topic-2',
    name: '数学建模竞赛校队选拔',
    scene_type: 'competition',
    created_at: new Date(Date.now() - 86400000).toISOString(),
    updated_at: new Date(Date.now() - 86400000).toISOString(),
    resume_count: 1,
    interview_count: 0
  }
]

export default function ResumesPage({ demo, onNavigate }) {
  const [topics, setTopics] = useState(demo ? DEMO_TOPICS : [])
  const [loading, setLoading] = useState(!demo)
  const [error, setError] = useState('')
  const [keyword, setKeyword] = useState('')
  const [activeTopic, setActiveTopic] = useState(null)
  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [menu, setMenu] = useState(null)
  const [renaming, setRenaming] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)
  const [interviewTopic, setInterviewTopic] = useState(null)
  const [videoTopic, setVideoTopic] = useState(null)
  const [rescoring, setRescoring] = useState(null)
  const [exportNotes, setExportNotes] = useState({})
  const [exportBusy, setExportBusy] = useState(null)
  const [openRevise, setOpenRevise] = useState(null)
  const [deliveryRecord, setDeliveryRecord] = useState(null)
  const [exportTarget, setExportTarget] = useState(null)
  const [reminders, setReminders] = useState([])

  const loadReminders = () => {
    if (demo) return
    apiFetch('/api/reminders?status=pending')
      .then((data) => setReminders(data.reminders || []))
      .catch(() => {})
  }

  const handleCancelReminder = async (id) => {
    try {
      await removeReminder(id)
      loadReminders()
    } catch (err) {
      showError(err.message || '取消提醒失败')
    }
  }

  const load = () => {
    if (demo) return
    setLoading(true)
    setError('')
    apiFetch('/api/topics')
      .then((data) => setTopics(data.topics || []))
      .catch((err) => {
        setError(err.message || '简历目录加载失败')
        showError(err.message || '简历目录加载失败')
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    load()
    loadReminders()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo])

  // 右键菜单：点击空白处关闭
  useEffect(() => {
    if (!menu) return undefined
    const close = () => setMenu(null)
    window.addEventListener('click', close)
    window.addEventListener('scroll', close, true)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [menu])

  const loadDetail = (topic) => {
    setActiveTopic(topic)
    if (demo) {
      setDetail({ topic, resumes: [], interviews: [] })
      return
    }
    setDetailLoading(true)
    setDetailError('')
    apiFetch(`/api/topics/${topic.id}`)
      .then((data) => setDetail(data))
      .catch((err) => {
        const message = err.message || '加载记录失败'
        setDetailError(message)
        showError(message)
      })
      .finally(() => setDetailLoading(false))
  }

  const markExportSatisfied = async (item) => {
    if (demo) {
      showError('演示模式下不调用接口')
      return
    }
    setExportBusy(item.id)
    try {
      await apiFetch(`/api/resumes/${item.resume_id}/exports/${item.id}/satisfaction`, {
        method: 'POST',
        body: JSON.stringify({ satisfied: true })
      })
      showSuccess('已记录：对这份简历满意')
      loadDetail(activeTopic)
    } catch (err) {
      showError(err.message || '记录失败，请稍后重试')
    } finally {
      setExportBusy(null)
    }
  }

  // 不满意：带上用户的要求按原模板重新生成一份，旧文件自动标记为不满意
  const reviseExport = async (item) => {
    const notes = String(exportNotes[item.id] || '').trim()
    if (!notes) {
      showError('先写下希望改的地方，比如「亮点 2 再具体一点」')
      return
    }
    if (!item.template_id) {
      showError('这份文件缺少模板信息，请用「导出简历」重新生成一次')
      return
    }
    setExportBusy(item.id)
    try {
      const res = await fetch(`/api/resumes/${item.resume_id}/export-file`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_template_id: item.template_id,
          revision_notes: notes,
          satisfaction_of: item.id
        })
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || 'AI 修改失败，请稍后重试')
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = item.file_name || `简历.${item.ext}`
      link.click()
      URL.revokeObjectURL(url)
      showSuccess('已按你的意见重新生成，新版本已保存到列表')
      loadDetail(activeTopic)
    } catch (err) {
      showError(err.message || '修改失败，请稍后重试')
    } finally {
      setExportBusy(null)
    }
  }

  // 老记录只有总分、没有打分依据，可以按当时保存的回答重新点评一次
  const rescoreInterview = async (interview) => {
    if (demo || !activeTopic) {
      showError('演示模式下不调用 AI')
      return
    }
    setRescoring(interview.id)
    try {
      await apiFetch(`/api/topics/${activeTopic.id}/interview/${interview.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({})
      })
      showSuccess('已重新点评，打分依据已更新')
      loadDetail(activeTopic)
    } catch (err) {
      showError(err.message || '重新点评失败，请稍后重试')
    } finally {
      setRescoring(null)
    }
  }

  const handleRename = async (values) => {
    const name = (values.name || '').trim()
    if (!name) return
    setBusy(true)
    try {
      await apiFetch(`/api/topics/${renaming.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name })
      })
      showSuccess('已重命名')
      setRenaming(null)
      load()
      if (activeTopic?.id === renaming.id) {
        setActiveTopic({ ...activeTopic, name })
        setDetail((prev) => (prev ? { ...prev, topic: { ...prev.topic, name } } : prev))
      }
    } catch (err) {
      showError(err.message || '重命名失败')
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async () => {
    setBusy(true)
    try {
      await apiFetch(`/api/topics/${deleting.id}`, { method: 'DELETE' })
      showSuccess('已删除该简历目录')
      if (activeTopic?.id === deleting.id) {
        setActiveTopic(null)
        setDetail(null)
      }
      setDeleting(null)
      load()
    } catch (err) {
      showError(err.message || '删除失败')
    } finally {
      setBusy(false)
    }
  }

  const filtered = topics.filter((item) =>
    keyword.trim() ? (item.name || '').includes(keyword.trim()) : true
  )

  return (
    <div>
      <div className="flex items-end justify-between gap-4 border-b border-primary/10 pb-4">
        <div>
          <h1 className="font-serif text-[22px] font-medium tracking-[0.02em] text-stone-800">
            我的简历
          </h1>
          <p className="mt-1.5 text-[13px] leading-[1.8] text-stone-500">
            同一个目标的所有诊断都会收在同一个目录里；右键目录可以重命名或删除。
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate?.('generate')}
          className="shrink-0 rounded-full bg-primary px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-primary-dark"
        >
          去生成简历
        </button>
      </div>

      {demo && (
        <div className="mt-4 rounded-xl bg-amber-50/80 px-3 py-2 text-[11px] leading-relaxed text-amber-700">
          演示模式：以下为预置目录，模拟面试等操作不会调用接口。
        </div>
      )}

      {!demo && (
        <div className="mt-4 rounded-2xl border border-primary/10 bg-white/70 p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] font-medium tracking-[0.08em] text-stone-600">提醒中心</h2>
            <span className="text-[11px] text-stone-400">
              {reminders.length > 0 ? `${reminders.length} 条待办` : ''}
            </span>
          </div>
          {reminders.length === 0 ? (
            <p className="mt-1.5 text-[11px] leading-[1.8] text-stone-400">
              暂无待办提醒。在简历里设置跟进时间后，这里会显示提醒任务。
            </p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {reminders.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-lg bg-cream/70 px-3 py-2 text-[11px]"
                >
                  <span className="min-w-0 truncate text-stone-600">
                    {item.target_name || '未命名目标'} · {formatDateTime(item.fire_at)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCancelReminder(item.id)}
                    className="shrink-0 text-stone-400 transition-colors hover:text-red-500"
                  >
                    取消提醒
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
          placeholder="搜索目标名称"
          className="w-52 rounded-full border border-stone-200 bg-white/90 px-3 py-1.5 text-[12px] text-stone-700 outline-none focus:border-primary/50"
        />
        {keyword && (
          <button
            type="button"
            onClick={() => setKeyword('')}
            className="text-[11px] text-primary underline-offset-4 hover:underline"
          >
            清除
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (demo) {
              load()
              return
            }
            setLoading(true)
            setError('')
            apiFetch('/api/topics')
              .then((data) => {
                setTopics(data.topics || [])
                showSuccess('简历目录已刷新')
              })
              .catch((err) => {
                const message = err.message || '刷新失败'
                setError(message)
                showError(message)
              })
              .finally(() => setLoading(false))
          }}
          disabled={loading}
          className="ml-auto rounded-full border border-primary/20 bg-white px-3 py-1.5 text-[11px] text-primary hover:bg-primary-light/40 disabled:opacity-50"
        >
          {loading ? '刷新中…' : '刷新'}
        </button>
      </div>

      <div className="mt-4">
        <LoadState loading={loading} error={error} onRetry={load} skeletonRows={2}>
          {topics.length === 0 ? (
          <EmptyState
            title="还没有生成过简历"
            desc="先去经历库准备好素材，再开始诊断"
            actions={[
              { label: '去添加经历', onClick: () => onNavigate?.('library') },
              { label: '开始诊断', onClick: () => onNavigate?.('generate'), variant: 'ghost' }
            ]}
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="没有匹配的简历目录"
            desc="换个关键词试试"
            actions={[{ label: '清除', onClick: () => setKeyword(''), variant: 'ghost' }]}
          />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {filtered.map((topic) => {
              const active = activeTopic?.id === topic.id
              return (
                <li key={topic.id}>
                  <button
                    type="button"
                    onClick={() => loadDetail(topic)}
                    onContextMenu={(event) => {
                      event.preventDefault()
                      setMenu({ x: event.clientX, y: event.clientY, topic })
                    }}
                    className={`flex w-full flex-col rounded-xl border p-4 text-left transition-colors ${
                      active
                        ? 'border-primary/50 bg-primary-light/20'
                        : 'border-primary/10 bg-white hover:border-primary/30'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-2 font-serif text-[15px] font-medium leading-[1.45] text-stone-800">
                        {topic.name || '未命名简历'}
                      </p>
                      <span className="shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-[10px] text-stone-500">
                        {sceneLabel(topic.scene_type)}
                      </span>
                    </div>
                    <p className="mt-2 text-[11px] text-stone-400">
                      诊断 {topic.resume_count} 次 · 模拟面试 {topic.interview_count} 次
                    </p>
                    <p className="mt-0.5 text-[10px] text-stone-400">
                      最近更新 {formatDateTime(topic.updated_at)}
                    </p>
                  </button>
                </li>
              )
            })}
          </ul>
          )}
        </LoadState>
      </div>

      {activeTopic && (
        <div className="mt-5 rounded-2xl border border-primary/10 bg-white/70 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-serif text-base font-medium text-stone-800">
                {activeTopic.name}
              </h2>
              <p className="mt-1 text-[11px] text-stone-400">
                历次诊断与模拟面试都会留在这个目录里，不需要重复诊断也可以直接查看。
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const latest = (detail?.resumes || [])[0]
                  if (!latest) {
                    showError('这个目录还没有诊断记录，先做一次诊断再导出')
                    return
                  }
                  setExportTarget({ id: latest.id, name: activeTopic.name })
                }}
                className="rounded-full border border-primary/25 bg-white px-3 py-1.5 text-[11px] text-primary hover:bg-primary-light/40"
              >
                导出简历
              </button>
              <button
                type="button"
                onClick={() => onNavigate?.('generate')}
                className="rounded-full border border-primary/20 bg-white px-3 py-1.5 text-[11px] text-primary hover:bg-primary-light/40"
              >
                再做一次诊断
              </button>
              <button
                type="button"
                onClick={() => setInterviewTopic(activeTopic)}
                className="rounded-full bg-primary px-3 py-1.5 text-[11px] font-medium text-white hover:bg-primary-dark"
              >
                AI 模拟面试
              </button>
              <button
                type="button"
                onClick={() => setVideoTopic(activeTopic)}
                className="rounded-full border border-primary/25 bg-white px-3 py-1.5 text-[11px] text-primary hover:bg-primary-light/40"
              >
                视频面试
              </button>
            </div>
          </div>

          {detailLoading || detailError ? (
            <div className="mt-4">
              <LoadState
                loading={detailLoading}
                error={detailError}
                skeletonRows={2}
                onRetry={() => activeTopic && loadDetail(activeTopic)}
              />
            </div>
          ) : (
            <>
              <div className="mt-4">
                <p className="text-[10px] tracking-[0.16em] text-stone-400">诊断记录</p>
                {(detail?.resumes || []).length === 0 ? (
                  <p className="mt-2 text-[11px] leading-[1.8] text-stone-500">
                    这里还没有诊断记录，点「再做一次诊断」开始。
                  </p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {detail.resumes.map((item, index) => (
                      <li
                        key={item.id}
                        className="rounded-xl border border-primary/10 bg-white p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[11px] font-medium tracking-[0.04em] text-stone-600">
                            第 {detail.resumes.length - index} 次诊断 · {formatDateTime(item.created_at)}
                          </p>
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] ${
                                DELIVERY_TONE[item.deliveryStatus || '未投递']
                              }`}
                            >
                              {item.deliveryStatus || '未投递'}
                            </span>
                            <button
                              type="button"
                              onClick={() => setDeliveryRecord(item)}
                              className="text-[10px] text-primary hover:underline"
                            >
                              投递追踪
                            </button>
                          </div>
                        </div>
                        {item.jd_text && (
                          <p className="mt-1.5 line-clamp-2 text-[11px] leading-[1.7] text-stone-500">
                            {item.jd_text}
                          </p>
                        )}
                        <div className="mt-2 flex flex-wrap gap-3 text-[10px] text-stone-400">
                          <span>诊断要点 {(item.matches || []).length} 条</span>
                          <span>补充回答 {(item.answers || []).length} 条</span>
                        </div>
                        {(item.matches || []).length > 0 && (
                          <details className="mt-2">
                            <summary className="cursor-pointer text-[11px] text-primary">
                              查看诊断要点
                            </summary>
                            <ul className="mt-1.5 space-y-1.5">
                              {item.matches.map((match, matchIndex) => (
                                <li key={matchIndex} className="text-[11px] leading-[1.8] text-stone-600">
                                  <span className="text-stone-400">[{match.matchScore ?? '-'}分]</span>{' '}
                                  {match.jd_requirement}
                                  {match.rewrite && (
                                    <span className="mt-0.5 block text-stone-500">
                                      可用句：{match.rewrite}
                                    </span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}
                        {(item.answers || []).length > 0 && (
                          <details className="mt-1.5">
                            <summary className="cursor-pointer text-[11px] text-primary">
                              查看补充回答
                            </summary>
                            <ul className="mt-1.5 space-y-1.5">
                              {item.answers.map((answer, answerIndex) => (
                                <li
                                  key={answerIndex}
                                  className="rounded-lg bg-cream/70 px-2.5 py-2 text-[11px] leading-[1.8] text-stone-600"
                                >
                                  <span className="text-stone-400">问：</span>
                                  {answer.question}
                                  <span className="mt-0.5 block">
                                    <span className="text-stone-400">答：</span>
                                    {answer.answer}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="mt-4 border-t border-primary/10 pt-3">
                <p className="text-[10px] tracking-[0.16em] text-stone-400">已导出简历</p>
                {(detail?.exports || []).length === 0 ? (
                  <p className="mt-2 text-[11px] leading-[1.8] text-stone-500">
                    还没有导出记录，点右上角「导出简历」生成后会自动存在这里，随时可以打开。
                  </p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {(detail.exports || []).map((item) => (
                      <li
                        key={item.id}
                        className="rounded-xl border border-primary/10 bg-white p-3.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="text-[11px] font-medium text-stone-700">
                              {item.file_name || `简历.${item.ext}`}
                            </p>
                            <p className="mt-0.5 text-[10px] text-stone-400">
                              {item.template_name || '我的模板'} · {formatDateTime(item.created_at)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[10px] text-primary underline decoration-dotted"
                            >
                              打开
                            </a>
                            <a
                              href={`${item.url}?download=1`}
                              className="text-[10px] text-primary underline decoration-dotted"
                            >
                              下载
                            </a>
                          </div>
                        </div>

                        {item.revision_notes && (
                          <p className="mt-1.5 text-[10px] leading-[1.8] text-stone-400">
                            按意见修改：{item.revision_notes}
                          </p>
                        )}

                        {item.satisfaction === 'satisfied' ? (
                          <p className="mt-1.5 text-[10px] text-emerald-600">已确认满意，可直接投递</p>
                        ) : (
                          <div className="mt-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[10px] text-stone-400">
                                {item.satisfaction === 'unsatisfied'
                                  ? '这份还不满意？'
                                  : '对这份简历满意吗？'}
                              </span>
                              <button
                                type="button"
                                onClick={() => markExportSatisfied(item)}
                                disabled={exportBusy === item.id}
                                className="rounded-full border border-primary/25 bg-white px-2.5 py-1 text-[10px] text-stone-600 hover:bg-primary-light/40 disabled:opacity-50"
                              >
                                满意
                              </button>
                              <button
                                type="button"
                                onClick={() => setOpenRevise(openRevise === item.id ? null : item.id)}
                                className="rounded-full border border-primary/25 bg-white px-2.5 py-1 text-[10px] text-stone-600 hover:bg-primary-light/40"
                              >
                                不满意，提要求
                              </button>
                            </div>
                            {(openRevise === item.id || item.satisfaction === 'unsatisfied') && (
                              <div className="mt-2">
                                <textarea
                                  value={exportNotes[item.id] || ''}
                                  onChange={(event) =>
                                    setExportNotes((prev) => ({ ...prev, [item.id]: event.target.value }))
                                  }
                                  rows={2}
                                  maxLength={300}
                                  placeholder="例如：亮点 2 再具体一点，把实习渠道写清楚；加入原因压到三四句"
                                  className="w-full resize-none rounded-lg border border-primary/15 bg-white px-2.5 py-2 text-[10.5px] leading-relaxed text-stone-700 outline-none focus:border-primary"
                                />
                                <button
                                  type="button"
                                  onClick={() => reviseExport(item)}
                                  disabled={exportBusy === item.id}
                                  className="mt-1.5 rounded-full bg-primary px-3 py-1.5 text-[10px] font-medium text-white hover:bg-primary-dark disabled:opacity-60"
                                >
                                  {exportBusy === item.id ? 'AI 正在按意见修改…' : '按意见修改并重新导出'}
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="mt-4 border-t border-primary/10 pt-3">
                <p className="text-[10px] tracking-[0.16em] text-stone-400">模拟面试</p>
                {(detail?.interviews || []).length === 0 ? (
                  <p className="mt-2 text-[11px] leading-[1.8] text-stone-500">
                    还没有模拟面试记录，点右上角「AI 模拟面试」开始一次。
                  </p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {detail.interviews.map((item, index) => {
                      const fbItems = item.feedback?.items || []
                      const dims = item.feedback?.dimensions || []
                      const steps = item.feedback?.next_steps || []
                      return (
                      <li
                        key={item.id}
                        className="rounded-xl border border-primary/10 bg-white p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[11px] font-medium tracking-[0.04em] text-stone-600">
                            第 {detail.interviews.length - index} 次 · {formatDateTime(item.created_at)}
                            <span className="ml-1.5 rounded-full bg-primary-light/40 px-1.5 py-0.5 text-[9px] font-normal text-stone-500">
                              {item.mode === 'video' ? '视频面试' : '文字面试'}
                            </span>
                          </p>
                          <span className="text-[11px] text-primary">
                            {item.score != null ? `${item.score} 分` : '待点评'}
                          </span>
                          {item.status === 'completed' && (
                            <button
                              type="button"
                              onClick={() => rescoreInterview(item)}
                              disabled={rescoring === item.id}
                              className="text-[10px] text-stone-400 underline decoration-dotted hover:text-primary disabled:opacity-50"
                            >
                              {rescoring === item.id ? '重新点评中…' : '重新点评'}
                            </button>
                          )}
                        </div>
                        {item.feedback?.overall && (
                          <p className="mt-1 text-[11px] leading-[1.8] text-stone-500">
                            {item.feedback.overall}
                          </p>
                        )}
                        {dims.length > 0 && (
                          <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                            {dims.map((dim, dimIndex) => (
                              <div key={dimIndex} className="rounded-lg bg-cream/70 px-2 py-1.5">
                                <p className="text-[9.5px] text-stone-400">
                                  {dim.name}
                                  {dim.weight ? ` ${dim.weight}%` : ''}
                                </p>
                                <p className="text-[12px] font-medium text-stone-700">
                                  {dim.score ?? '—'}
                                  <span className="text-[9px] font-normal text-stone-400"> /100</span>
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                        {item.feedback?.scoreBasis && (
                          <p className="mt-1 rounded-lg bg-primary-light/20 px-2.5 py-1.5 text-[10px] leading-[1.8] text-stone-600">
                            {item.feedback.scoreBasis}
                          </p>
                        )}
                        {fbItems.length > 0 &&
                          (fbItems.every((fbItem) => fbItem.score == null) ? (
                            <p className="mt-1.5 text-[10px] leading-[1.8] text-stone-400">
                              这条记录生成于旧版，没有逐题得分。点右上角「重新点评」会按每题满分补齐。
                            </p>
                          ) : (
                            <ul className="mt-2 space-y-1.5">
                              {fbItems.map((fbItem, fbIndex) => {
                                const maxPer = item.feedback?.maxPerQuestion
                                const points =
                                  fbItem.points != null
                                    ? fbItem.points
                                    : fbItem.score != null && maxPer
                                      ? Math.round(((fbItem.score / 100) * maxPer) * 10) / 10
                                      : null
                                return (
                                  <li
                                    key={fbIndex}
                                    className="rounded-lg border border-primary/10 bg-cream/40 px-2.5 py-2"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[10.5px] font-medium text-stone-700">
                                        第 {fbIndex + 1} 题
                                        {fbItem.score != null && (
                                          <span className="ml-1 text-[9.5px] font-normal text-stone-400">
                                            百分制 {fbItem.score}
                                          </span>
                                        )}
                                      </span>
                                      <span className="text-[11px] text-primary">
                                        {points != null
                                          ? maxPer
                                            ? `${points} / ${maxPer} 分`
                                            : `${points} / 100 分`
                                          : '未评分'}
                                      </span>
                                    </div>
                                    {fbItem.comment && (
                                      <p className="mt-0.5 text-[10px] leading-[1.8] text-stone-500">
                                        <span className="text-stone-400">得分理由：</span>
                                        {fbItem.comment}
                                      </p>
                                    )}
                                  </li>
                                )
                              })}
                            </ul>
                          ))}
                        {item.feedback?.delivery && (
                          <details className="mt-1.5">
                            <summary className="cursor-pointer text-[11px] text-primary">
                              查看非语言表现（
                              {item.feedback.delivery.score != null
                                ? `${item.feedback.delivery.score} 分`
                                : '—'}
                              ）
                            </summary>
                            {item.feedback.delivery.summary && (
                              <p className="mt-1.5 text-[10.5px] leading-[1.8] text-stone-500">
                                {item.feedback.delivery.summary}
                              </p>
                            )}
                            <ul className="mt-1.5 space-y-1.5">
                              {(item.feedback.delivery.items || []).map((delivery, deliveryIndex) => (
                                <li
                                  key={deliveryIndex}
                                  className="rounded-lg bg-cream/70 px-2.5 py-2 text-[10.5px] leading-[1.8] text-stone-600"
                                >
                                  <span className="text-stone-700">{delivery.name}</span>
                                  <span className="ml-1 text-primary">{delivery.score ?? '—'}/100</span>
                                  <span className="mt-0.5 block text-stone-500">{delivery.comment}</span>
                                </li>
                              ))}
                            </ul>
                            {item.metrics?.summary && (
                              <p className="mt-1.5 text-[10px] leading-[1.8] text-stone-400">
                                采集数据：语速 {item.metrics.summary.wordCount} 字/
                                {item.metrics.summary.durationSec} 秒 · 停顿{' '}
                                {item.metrics.summary.pauses} 次 · 面部可见{' '}
                                {Math.round((item.metrics.summary.faceRate || 0) * 100)}%
                              </p>
                            )}
                          </details>
                        )}
                        {dims.length > 0 && (
                          <details className="mt-1.5">
                            <summary className="cursor-pointer text-[11px] text-primary">
                              查看打分依据（{dims.map((dim) => `${dim.name} ${dim.score ?? '—'}`).join(' · ')}）
                            </summary>
                            {item.feedback?.scoreBasis && (
                              <p className="mt-1.5 rounded-lg bg-primary-light/20 px-2.5 py-2 text-[10.5px] leading-[1.8] text-stone-600">
                                {item.feedback.scoreBasis}
                              </p>
                            )}
                            {(item.feedback?.rubric || []).length > 0 && (
                              <ul className="mt-1.5 space-y-1">
                                {item.feedback.rubric.map((rule, ruleIndex) => (
                                  <li
                                    key={ruleIndex}
                                    className="text-[10px] leading-[1.8] text-stone-400"
                                  >
                                    评分标准 · {rule.name}（{rule.weight}%）：{rule.criteria}
                                  </li>
                                ))}
                              </ul>
                            )}
                            <ul className="mt-1.5 space-y-1.5">
                              {dims.map((dim, dimIndex) => (
                                <li
                                  key={dimIndex}
                                  className="rounded-lg bg-cream/70 px-2.5 py-2 text-[11px] leading-[1.8] text-stone-600"
                                >
                                  <span className="text-stone-700">{dim.name}</span>
                                  <span className="ml-1 text-[9.5px] text-stone-400">
                                    （{dim.weight ? `权重 ${dim.weight}%` : '维度'}）
                                  </span>
                                  <span className="ml-1 text-primary">{dim.score ?? '—'}/100</span>
                                  <span className="mt-0.5 block text-stone-500">{dim.reason}</span>
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}
                        {steps.length > 0 && (
                          <details className="mt-1.5" open>
                            <summary className="cursor-pointer text-[11px] text-primary">
                              AI 建议（{steps.length} 条）
                            </summary>
                            <ul className="mt-1.5 space-y-1">
                              {steps.map((step, stepIndex) => (
                                <li key={stepIndex} className="text-[11px] leading-[1.8] text-stone-600">
                                  {stepIndex + 1}. {step}
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}
                        {(item.questions || []).length > 0 && (
                          <details className="mt-1.5">
                            <summary className="cursor-pointer text-[11px] text-primary">
                              查看题目与回答
                            </summary>
                            <ul className="mt-1.5 space-y-1.5">
                              {item.questions.map((question, qIndex) => (
                                <li
                                  key={qIndex}
                                  className="rounded-lg bg-cream/70 px-2.5 py-2 text-[11px] leading-[1.8] text-stone-600"
                                >
                                  <span className="text-stone-400">问：</span>
                                  {question.question}
                                  <span className="mt-0.5 block">
                                    <span className="text-stone-400">答：</span>
                                    {(item.answers || [])[qIndex] || '（未回答）'}
                                  </span>
                                  {fbItems[qIndex]?.comment && (
                                    <span className="mt-1 block text-stone-500">
                                      <span className="text-stone-400">点评：</span>
                                      {fbItems[qIndex].comment}
                                    </span>
                                  )}
                                  {fbItems[qIndex]?.better && (
                                    <span className="mt-0.5 block text-stone-500">
                                      <span className="text-stone-400">可以这样说：</span>
                                      {fbItems[qIndex].better}
                                    </span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}
                      </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {menu && (
        <div
          className="fixed z-[55] w-36 overflow-hidden rounded-xl border border-primary/10 bg-white py-1 shadow-lg"
          style={{ left: menu.x, top: menu.y }}
          onClick={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => {
              setRenaming(menu.topic)
              setMenu(null)
            }}
            className="block w-full px-3 py-1.5 text-left text-[12px] text-stone-600 hover:bg-primary-light/40"
          >
            重命名
          </button>
          <button
            type="button"
            onClick={() => {
              setDeleting(menu.topic)
              setMenu(null)
            }}
            className="block w-full px-3 py-1.5 text-left text-[12px] text-red-600 hover:bg-red-50"
          >
            删除目录
          </button>
        </div>
      )}

      <AdminDialog
        open={Boolean(renaming)}
        title="重命名简历目录"
        description="只改这个目录的名字，里面的诊断记录都会保留。"
        fields={[{ name: 'name', label: '目录名称', value: renaming?.name || '' }]}
        confirmText="保存"
        submitting={busy}
        onCancel={() => setRenaming(null)}
        onConfirm={handleRename}
      />

      <AdminDialog
        open={Boolean(deleting)}
        title="删除这个简历目录？"
        description={
          deleting
            ? `「${deleting.name}」下的诊断记录和模拟面试记录都会一并删除，且无法恢复。`
            : ''
        }
        confirmText="删除"
        danger
        submitting={busy}
        onCancel={() => setDeleting(null)}
        onConfirm={handleDelete}
      />

      {interviewTopic && (
        <MockInterview
          topic={interviewTopic}
          demo={demo}
          onClose={() => setInterviewTopic(null)}
          onSaved={() => {
            if (activeTopic?.id === interviewTopic.id) loadDetail(activeTopic)
          }}
        />
      )}

      {videoTopic && (
        <VideoInterview
          topic={videoTopic}
          demo={demo}
          onClose={() => {
            setVideoTopic(null)
            if (activeTopic) loadDetail(activeTopic)
          }}
          onSaved={() => {
            if (activeTopic) loadDetail(activeTopic)
          }}
        />
      )}

      {exportTarget && (
        <ExportResumeModal
          resumeId={exportTarget.id}
          targetName={exportTarget.name}
          demo={demo}
          onClose={() => {
            setExportTarget(null)
            // 导出后文件会存到「已导出简历」，关掉弹窗时刷新主题页让新文件立刻出现
            if (activeTopic) loadDetail(activeTopic)
          }}
        />
      )}

      {deliveryRecord && (
        <DeliveryModal
          resume={deliveryRecord}
          demo={demo}
          onClose={() => setDeliveryRecord(null)}
          onSaved={() => {
            setDeliveryRecord(null)
            loadReminders()
            if (activeTopic) loadDetail(activeTopic)
          }}
        />
      )}
    </div>
  )
}
