import { useEffect, useMemo, useRef, useState } from 'react'
import { apiFetch, fileUrl } from '../api.js'
import { ERR } from '../errors.js'
import { SCENE_TYPES } from '../constants.js'
import { BASE_TEMPLATES } from '../resumeTemplates.js'
import { mockDiagnose } from '../mock/aiMock.js'
import { getUiState, setUiState } from '../db.js'
import DiagnosisResult from '../components/DiagnosisResult.jsx'
import FollowUpQuestions from '../components/FollowUpQuestions.jsx'
import EmptyState from '../components/EmptyState.jsx'
import { showError, showInfo, showSuccess } from '../components/Toast.js'

const MAX_JD = 3000

const TONE_CLASS = {
  amber: 'bg-amber-50 text-amber-700',
  green: 'bg-emerald-50 text-emerald-700',
  red: 'bg-red-50 text-red-600'
}

const DEMO_FEEDBACK_OPTIONS = [
  {
    id: 'demo-feedback-1',
    label: '某互联网公司数据分析实习 · 已面试',
    text: '面试官反馈：项目细节讲得不够具体，缺少数据支撑'
  },
  {
    id: 'demo-feedback-2',
    label: '某快消公司市场部实习 · 已拒绝',
    text: '反馈：沟通表达需要更简洁，案例描述太长'
  }
]

export default function DiagnosePage({
  demo,
  demoFail = false,
  demoExperiences = [],
  onDemoExperiencesChange
}) {
  const [sceneType, setSceneType] = useState('internship')
  const [targetName, setTargetName] = useState('')
  const [jdText, setJdText] = useState('')
  const [experiences, setExperiences] = useState(demo ? demoExperiences : [])
  const [expLoading, setExpLoading] = useState(!demo)
  const [diagnosing, setDiagnosing] = useState(false)
  const [formError, setFormError] = useState('')
  const [result, setResult] = useState(null)
  const [resumeId, setResumeId] = useState(null)
  const [fallback, setFallback] = useState(false)
  const [answers, setAnswers] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [notice, setNotice] = useState(null)
  const [templates, setTemplates] = useState([])
  const [baseTemplates, setBaseTemplates] = useState(demo ? BASE_TEMPLATES : [])
  const [selectedTemplate, setSelectedTemplate] = useState('')
  const [templateNotice, setTemplateNotice] = useState('')
  const [uploadingTemplate, setUploadingTemplate] = useState(false)
  const [photos, setPhotos] = useState([])
  const [selectedPhoto, setSelectedPhoto] = useState('')
  const [feedbackOptions, setFeedbackOptions] = useState(demo ? DEMO_FEEDBACK_OPTIONS : [])
  const [selectedFeedbacks, setSelectedFeedbacks] = useState([])
  const [selectedExpIds, setSelectedExpIds] = useState([])
  const [skipConfirm, setSkipConfirm] = useState(false)
  const [pendingConfirm, setPendingConfirm] = useState(null)
  const [confirmNoMore, setConfirmNoMore] = useState(false)
  // 目标要求：文件导入 + 岗位洞察
  const [jdBusy, setJdBusy] = useState(false)
  const [jdDragging, setJdDragging] = useState(false)
  const [jdHint, setJdHint] = useState('')
  const [insight, setInsight] = useState(null)
  const [insightBusy, setInsightBusy] = useState(false)
  const [insightError, setInsightError] = useState('')
  const abortRef = useRef(null)
  const templateInputRef = useRef(null)
  const jdFileRef = useRef(null)

  useEffect(() => {
    if (demo) return
    let cancelled = false
    apiFetch('/api/experiences')
      .then((data) => {
        if (!cancelled) setExperiences(data.experiences || [])
      })
      .catch(() => {
        if (!cancelled) setExperiences([])
      })
      .finally(() => {
        if (!cancelled) setExpLoading(false)
      })
    return () => {
      cancelled = true
      abortRef.current?.abort()
    }
  }, [demo])

  useEffect(() => {
    if (demo) return
    let cancelled = false
    apiFetch('/api/templates')
      .then((data) => {
        if (!cancelled) {
          setTemplates(data.templates || [])
          if (Array.isArray(data.base) && data.base.length > 0) setBaseTemplates(data.base)
        }
      })
      .catch(() => {})
    apiFetch('/api/profile')
      .then((data) => {
        if (!cancelled) setPhotos(data.photos || [])
      })
      .catch(() => {})
    // 历史投递反馈：取最近 20 条填了反馈的简历，供勾选反哺诊断
    apiFetch('/api/resumes')
      .then((data) => {
        if (cancelled) return
        const options = (data.resumes || [])
          .filter((item) => (item.feedbackNotes || '').trim())
          .slice(0, 20)
          .map((item) => ({
            id: item.id,
            label: `${item.target_name || '未命名目标'} · ${item.deliveryStatus || '未投递'}`,
            text: item.feedbackNotes.trim()
          }))
        setFeedbackOptions(options)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [demo])

  useEffect(() => {
    if (demo) setExperiences(demoExperiences)
  }, [demo, demoExperiences])

  // 经历默认全选；列表变化时重新同步
  useEffect(() => {
    setSelectedExpIds(experiences.map((item) => item.id))
  }, [experiences])

  // 读取「不再提示发送确认」开关
  useEffect(() => {
    getUiState('skipSendConfirm')
      .then((value) => setSkipConfirm(Boolean(value)))
      .catch(() => {})
  }, [])


  const titles = useMemo(
    () => Object.fromEntries(experiences.map((item) => [item.id, item.title])),
    [experiences]
  )

  const handleDiagnose = () => {
    const jd = jdText.trim()
    if (jd.length === 0) {
      setFormError('请先输入要求并选择经历')
      showError(ERR.EMPTY_INPUT)
      return
    }
    if (jd.length < 20) {
      setFormError('请先输入要求（至少 20 字）再开始诊断')
      return
    }
    if (jd.length > MAX_JD) {
      setFormError(`目标 JD 最长 ${MAX_JD} 个字符，请精简后再诊断`)
      return
    }
    // 离线时不发请求，直接提示
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setFormError('当前处于离线状态，请连接网络后重试')
      showError(ERR.OFFLINE)
      return
    }
    if (experiences.length === 0) {
      setFormError('经历库还是空的，请先录入经历素材')
      return
    }
    const targets = experiences.filter((item) => selectedExpIds.includes(item.id))
    if (targets.length === 0) {
      setFormError('请至少选择一条要发送的经历')
      showError('请先选择要发送的经历')
      return
    }

    // 隐私确认：默认先展示「本次将发送」，勾过「不再提示」才直接请求
    if (!skipConfirm) {
      setPendingConfirm({
        jd,
        ids: targets.map((item) => item.id),
        titles: targets.map((item) => item.title || '未命名经历'),
        feedbackCount: feedbackOptions.filter((item) => selectedFeedbacks.includes(item.id)).length
      })
      return
    }
    doDiagnose(jd, targets.map((item) => item.id))
  }

  const handleConfirmSend = (noMore) => {
    if (!pendingConfirm) return
    if (noMore) {
      setSkipConfirm(true)
      setUiState('skipSendConfirm', true).catch(() => {})
    }
    const { jd, ids } = pendingConfirm
    setPendingConfirm(null)
    doDiagnose(jd, ids)
  }

  const doDiagnose = async (jd, experienceIds) => {
    setFormError('')
    setNotice(null)
    setAnswers({})

    if (demo) {
      // 演示模式走本地 mock：延迟 800ms，可通过角标切换成模拟失败
      setDiagnosing(true)
      try {
        const data = await mockDiagnose({ fail: demoFail })
        setResult(data.result)
        setResumeId(data.resume_id)
        setFallback(false)
      } catch (err) {
        setFormError(err.message)
        showError(err.code === ERR.NETWORK ? ERR.NETWORK : err.message)
      } finally {
        setDiagnosing(false)
      }
      return
    }

    const controller = new AbortController()
    abortRef.current = controller
    setDiagnosing(true)
    try {
      const data = await apiFetch('/api/resumes/diagnose', {
        method: 'POST',
        body: JSON.stringify({
          scene_type: sceneType,
          target_name: targetName.trim(),
          jd_text: jd,
          // 只发送用户勾选的经历，与隐私说明保持一致
          experience_ids: experienceIds,
          // 勾选的历史投递反馈，随诊断请求传给 AI 作为额外上下文
          feedbacks: feedbackOptions
            .filter((item) => selectedFeedbacks.includes(item.id))
            .map((item) => item.text)
        }),
        signal: controller.signal
      })
      setResult(data.result)
      setResumeId(data.resume_id)
      setFallback(Boolean(data.fallback))
      if (data.fallback) {
        setNotice({ tone: 'amber', text: 'AI 服务暂不可用，已先展示四列空模板，可点「重试诊断」。' })
        showError('AI 服务暂不可用，请检查网络或额度后重试')
      }
    } catch (err) {
      if (err.name === 'AbortError') {
        setNotice({ tone: 'amber', text: '已取消本次诊断。' })
      } else {
        // 失败时 JD 与场景选择保持原样，按钮变为「重试诊断」
        setFormError(err.message || 'AI 服务暂不可用，请检查网络或额度后重试')
        showError(err.message || 'AI 服务暂不可用，请检查网络或额度后重试')
      }
    } finally {
      setDiagnosing(false)
      abortRef.current = null
    }
  }

  const handleCancel = () => {
    abortRef.current?.abort()
  }

  // 从招聘截图 / 宣讲 PPT / JD 文档里提取目标要求，追加到输入框
  const handleJdFile = async (file) => {
    if (!file) return
    setJdHint('')
    if (demo) {
      setJdHint('演示模式下不调用识别接口，可以直接粘贴要求文字')
      return
    }
    setJdBusy(true)
    try {
      const body = new FormData()
      body.append('file', file)
      const data = await apiFetch('/api/insight/extract', { method: 'POST', body })
      const text = (data.text || '').trim()
      if (!text) {
        setJdHint('这个文件里没有识别到文字，可以直接粘贴要求')
      } else {
        setJdText((prev) => {
          const merged = prev.trim() ? `${prev.trim()}\n\n${text}` : text
          return merged.slice(0, MAX_JD)
        })
        setJdHint(`已从「${file.name}」提取要求，可继续手动编辑`)
        showSuccess('已提取文件中的要求')
      }
    } catch (err) {
      setJdHint(err.message || '文件识别失败，请直接粘贴要求')
      showError(err.message || '文件识别失败，请直接粘贴要求')
    } finally {
      setJdBusy(false)
    }
  }

  // AI 岗位洞察：竞争强度、发展前景、核心能力，并按能力推荐经历
  const handleInsight = async () => {
    const jd = jdText.trim()
    if (jd.length < 10) {
      setInsightError('先把目标要求补充完整（至少 10 个字）')
      return
    }
    if (demo) {
      setInsightError('演示模式下不调用岗位分析接口')
      return
    }
    setInsightError('')
    setInsightBusy(true)
    try {
      const data = await apiFetch('/api/insight/job', {
        method: 'POST',
        body: JSON.stringify({
          scene_type: sceneType,
          target_name: targetName.trim(),
          jd_text: jd
        })
      })
      setInsight(data.insight)
      // AI 推荐的经历先勾选上，用户仍可自行增减
      const ids = (data.insight?.recommended_experiences || []).map((item) => item.id)
      if (ids.length > 0) setSelectedExpIds(ids)
    } catch (err) {
      setInsightError(err.message || '岗位分析失败，请稍后重试')
      showError(err.message || '岗位分析失败，请稍后重试')
    } finally {
      setInsightBusy(false)
    }
  }

  const handleAnswerChange = (key, value) => {
    setAnswers((prev) => ({ ...prev, [key]: value }))
  }

  const handleSubmitAnswers = async () => {
    if (!result) return
    setNotice(null)

    const payload = result.questions
      .map((item) => ({
        experience_id: item.experience_id,
        question: item.question,
        answer: (answers[`${item.experience_id}::${item.question}`] || '').trim()
      }))
      .filter((item) => item.answer)

    if (payload.length === 0) {
      setNotice({ tone: 'amber', text: '请先填写至少一条补充回答' })
      showError(ERR.EMPTY_INPUT)
      return
    }

    if (demo) {
      setResult({ ...result, questions: [] })
      setAnswers({})
      setNotice({ tone: 'green', text: '演示模式：回答只保存在本次诊断里，不会写入经历原文。' })
      return
    }
    if (!resumeId) {
      setNotice({ tone: 'red', text: '诊断记录已失效，请重新诊断。' })
      return
    }

    setSubmitting(true)
    try {
      const data = await apiFetch(`/api/resumes/${resumeId}/answers`, {
        method: 'POST',
        body: JSON.stringify({ answers: payload })
      })
      setResult(data.result)
      setAnswers({})
      showSuccess('回答已存入这份简历的诊断记录')
      setNotice({
        tone: 'green',
        text: '回答已存入这份简历的诊断记录，经历原文不会被改动。可在「我的简历」里查看这次诊断的完整记录。'
      })
    } catch (err) {
      // 失败时已填写的回答全部保留，notice 上提供重试
      setNotice({ tone: 'red', text: err.message || '提交失败，请稍后重试', retry: 'answers' })
      showError(err.message || '提交失败，请稍后重试')
    } finally {
      setSubmitting(false)
    }
  }

  const handleTemplateUpload = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setTemplateNotice('')
    if (file.size > 100 * 1024 * 1024) {
      setTemplateNotice('模板文件过大（超过 100MB），请压缩后再上传')
      return
    }

    if (demo) {
      setTemplates((prev) => [
        { id: `demo-${Date.now()}`, url: null, name: file.name },
        ...prev
      ])
      setTemplateNotice('演示模式：只记录模板名称，不会真正上传。')
      return
    }

    const payload = new FormData()
    payload.append('file', file)
    setUploadingTemplate(true)
    try {
      const data = await apiFetch('/api/templates', { method: 'POST', body: payload })
      setTemplates(data.templates || [])
      setTemplateNotice('模板已上传，后续接入 AI 后会按模板自动填充。')
    } catch (err) {
      setTemplateNotice(err.message || '模板上传失败，请稍后重试')
      showError(err.message || '模板上传失败，请稍后重试')
    } finally {
      setUploadingTemplate(false)
    }
  }

  return (
    <div>
      <div className="border-b border-primary/10 pb-4">
        <h1 className="font-serif text-[22px] font-medium tracking-[0.02em] text-stone-800">
          生成简历
        </h1>
        <p className="mt-1.5 text-[13px] leading-[1.8] text-stone-500">
          选一个目标场景、贴上报岗要求，我会从经历库里挑出对应证据，并告诉你还差什么。
        </p>
      </div>

      {demo && (
        <div className="mt-4 rounded-xl bg-amber-50/80 px-3 py-2 text-[11px] leading-relaxed text-amber-700">
          演示模式：使用预置经历与诊断结果，全程不调用接口。
        </div>
      )}

      <div className="mt-5 rounded-2xl border border-primary/10 bg-white/70 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-xl">
            <h2 className="font-serif text-base font-medium text-stone-800">简历模板</h2>
            <p className="mt-1.5 text-xs leading-[1.8] text-stone-500">
              上传自己的模板（Word、PPT、Excel、PDF、图片等均可），后续会按模板自动填充；没有固定模板的话，从下面挑一份基础模板就行。
            </p>
          </div>
          <button
            type="button"
            onClick={() => templateInputRef.current?.click()}
            disabled={uploadingTemplate}
            className="shrink-0 rounded-full border border-primary/25 bg-white px-3.5 py-1.5 text-[11px] text-primary transition-colors hover:bg-primary-light/40 disabled:opacity-50"
          >
            {uploadingTemplate ? '上传中…' : '上传我的模板'}
          </button>
          <input
            ref={templateInputRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.webp,.bmp,.gif,.doc,.docx,.wps,.ppt,.pptx,.dps,.xls,.xlsx,.csv,.txt,.md,.rtf,.zip,.rar,.7z"
            onChange={handleTemplateUpload}
            className="hidden"
          />
        </div>

        {templates.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-2">
            {templates.map((template) => (
              <li key={template.id}>
                {template.url ? (
                  <a
                    href={fileUrl(template.url)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex max-w-[220px] items-center gap-1 rounded-full border border-primary/15 bg-white px-2.5 py-1 text-[11px] text-stone-600 transition-colors hover:border-primary/35 hover:text-primary"
                  >
                    <span className="truncate">{template.name}</span>
                    <span aria-hidden="true">↗</span>
                  </a>
                ) : (
                  <span className="inline-flex max-w-[220px] rounded-full border border-primary/15 bg-white px-2.5 py-1 text-[11px] text-stone-600">
                    <span className="truncate">{template.name}</span>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        {templateNotice && (
          <p className="mt-2 text-[11px] text-amber-700">{templateNotice}</p>
        )}

        <div className="mt-5 border-t border-primary/10 pt-4">
          <p className="text-[10px] tracking-[0.18em] text-stone-400">基础模板</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {baseTemplates.length === 0 ? (
              <p className="text-[11px] leading-[1.8] text-stone-500">
                暂无可用基础模板，请稍后再试或联系管理员。
              </p>
            ) : null}
            {baseTemplates.map((template) => {
              const active = selectedTemplate === template.id
              return (
                <button
                  key={template.id}
                  type="button"
                  onClick={() => setSelectedTemplate(active ? '' : template.id)}
                  className={`flex flex-col rounded-xl border p-4 text-left transition-colors ${
                    active
                      ? 'border-primary/50 bg-primary-light/25'
                      : 'border-primary/10 bg-white hover:border-primary/30'
                  }`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[10px] tracking-[0.16em] text-stone-400">
                      {template.scene}
                    </span>
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                        active
                          ? 'border-primary bg-primary text-white'
                          : 'border-stone-300 text-transparent'
                      }`}
                    >
                      <svg width="8" height="8" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                        <path
                          d="M1.5 5.2L3.8 7.5L8.5 2.8"
                          stroke="currentColor"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                  </span>
                  <span className="mt-2.5 text-[13px] font-medium leading-relaxed text-stone-800">
                    {template.name}
                  </span>
                  <span className="mt-1 text-[11px] leading-[1.8] text-stone-500">
                    {template.desc}
                  </span>
                  <span className="mt-2.5 text-[10px] leading-relaxed text-stone-400">
                    {template.sections.join(' · ')}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="mt-5 border-t border-primary/10 pt-4">
          <p className="text-[10px] tracking-[0.18em] text-stone-400">简历证件照</p>
          {photos.length === 0 ? (
            <p className="mt-2 text-[11px] leading-[1.8] text-stone-500">
              还没有证件照，去「我的」上传后可以在这里选用，生成简历时会自动带上。
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {photos.map((photo) => {
                const active = String(selectedPhoto) === String(photo.id)
                return (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => setSelectedPhoto(active ? '' : photo.id)}
                    className={`overflow-hidden rounded-lg border p-1 text-left transition-colors ${
                      active
                        ? 'border-primary/50 bg-primary-light/25'
                        : 'border-primary/10 bg-white hover:border-primary/30'
                    }`}
                  >
                    <img
                      src={fileUrl(photo.url)}
                      alt={photo.name || '证件照'}
                      className="h-20 w-16 rounded object-cover"
                    />
                    <span
                      className={`mt-1 block text-center text-[10px] ${
                        active ? 'font-medium text-primary' : 'text-stone-500'
                      }`}
                    >
                      {active ? '已选用' : '选这张'}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {expLoading ? (
        <div className="mt-5 rounded-2xl border border-primary/10 bg-white/70 p-10 text-center text-xs text-stone-400">
          正在读取经历库…
        </div>
      ) : experiences.length === 0 ? (
        <div className="mt-5">
          <EmptyState
            title="经历库还是空的"
            desc="去「经历库」录入至少一条经历素材，再回来按目标场景做诊断"
          />
        </div>
      ) : (
        <>
          <div className="mt-5 rounded-2xl border border-primary/10 bg-white/70 p-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-[11px] font-medium tracking-[0.08em] text-stone-500">
                目标场景
                <select
                  value={sceneType}
                  onChange={(event) => setSceneType(event.target.value)}
                  className="mt-2 w-full rounded-lg border border-primary/15 bg-white px-3 py-2.5 text-[13px] text-stone-700 outline-none transition-colors focus:border-primary"
                >
                  {SCENE_TYPES.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-[11px] font-medium tracking-[0.08em] text-stone-500">
                目标名称（选填）
                <input
                  value={targetName}
                  maxLength={60}
                  onChange={(event) => setTargetName(event.target.value)}
                  placeholder="如：某公司数据分析实习"
                  className="mt-2 w-full rounded-lg border border-primary/15 bg-white px-3 py-2.5 text-[13px] text-stone-700 outline-none transition-colors placeholder:text-stone-400 focus:border-primary"
                />
              </label>
            </div>

            <div className="mt-4">
              <div className="flex items-center justify-between gap-3">
                <label
                  className="text-[11px] font-medium tracking-[0.08em] text-stone-500"
                  htmlFor="jd"
                >
                  目标 JD / 要求
                </label>
                <button
                  type="button"
                  onClick={() => jdFileRef.current?.click()}
                  disabled={jdBusy}
                  className="rounded-full border border-primary/20 bg-white px-2.5 py-1 text-[10px] text-primary transition-colors hover:bg-primary-light/40 disabled:opacity-50"
                >
                  {jdBusy ? '识别中…' : '上传图片 / 文件'}
                </button>
                <input
                  ref={jdFileRef}
                  type="file"
                  className="hidden"
                  accept=".pdf,.jpg,.jpeg,.png,.webp,.bmp,.gif,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv,.txt,.md,.rtf"
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    handleJdFile(file)
                  }}
                />
              </div>
              <div
                onDragOver={(event) => {
                  event.preventDefault()
                  setJdDragging(true)
                }}
                onDragLeave={() => setJdDragging(false)}
                onDrop={(event) => {
                  event.preventDefault()
                  setJdDragging(false)
                  handleJdFile(event.dataTransfer?.files?.[0])
                }}
                className={`mt-2 rounded-lg transition-colors ${
                  jdDragging ? 'bg-primary-light/40 ring-2 ring-primary/30' : ''
                }`}
              >
                <textarea
                  id="jd"
                  value={jdText}
                  rows={7}
                  onChange={(event) => setJdText(event.target.value)}
                  placeholder="粘贴岗位描述、社团招新要求或竞赛选拔说明…也可以把招聘截图、宣讲 PPT、JD 文档直接拖到这里"
                  className="w-full resize-y rounded-lg border border-primary/15 bg-white px-3 py-2.5 text-[13px] leading-[1.8] text-stone-700 outline-none transition-colors placeholder:text-stone-400 focus:border-primary focus:ring-2 focus:ring-primary/10"
                />
              </div>
              <p className="mt-1 text-[10px] leading-relaxed text-stone-400">
                支持粘贴文字，也支持拖入招聘截图、宣讲 PPT、Word、Excel、PDF；图片会调用 AI 识别其中的要求。
              </p>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[10px] text-stone-400">
              <span>{formError && <span className="text-red-600">{formError}</span>}</span>
              <span className={jdText.length > MAX_JD ? 'text-red-500' : ''}>
                {jdText.length}/{MAX_JD}
                {jdText.length > MAX_JD && ' 已超出，请精简'}
              </span>
            </div>
            {jdHint && <p className="mt-1 text-[10px] leading-relaxed text-amber-700">{jdHint}</p>}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleInsight}
                disabled={insightBusy}
                className="rounded-full border border-primary/25 bg-white px-3 py-1.5 text-[11px] text-primary transition-colors hover:bg-primary-light/40 disabled:opacity-50"
              >
                {insightBusy ? 'AI 正在分析岗位…' : insight ? '重新分析岗位' : 'AI 分析岗位与竞争强度'}
              </button>
              {insightError && <span className="text-[11px] text-red-600">{insightError}</span>}
            </div>

            {insight && (
              <div className="mt-3 rounded-xl border border-primary/10 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-medium tracking-[0.08em] text-stone-600">
                      AI 岗位洞察
                    </p>
                    <p className="mt-1.5 text-[12px] leading-[1.8] text-stone-700">
                      {insight.summary || '暂无摘要'}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-[10px] text-stone-500">
                    数据可信度：
                    {{ high: '较高', medium: '一般', low: '有限' }[insight.data_confidence] ||
                      '有限'}
                  </span>
                </div>

                <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
                  {[
                    ['竞争强度', insight.competition],
                    ['发展前景', insight.outlook],
                    ['薪资 / 补贴', insight.salary]
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-lg bg-cream/70 px-2.5 py-2">
                      <p className="text-[10px] tracking-[0.14em] text-stone-400">{label}</p>
                      <p className="mt-1 text-[11px] leading-[1.7] text-stone-600">
                        {value || '暂无公开数据'}
                      </p>
                    </div>
                  ))}
                </div>

                {insight.abilities?.length > 0 && (
                  <div className="mt-3">
                    <p className="text-[10px] tracking-[0.14em] text-stone-400">核心能力要求</p>
                    <ul className="mt-1.5 space-y-1">
                      {insight.abilities.map((item) => (
                        <li key={item.name} className="flex items-start gap-2">
                          <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-primary/70" />
                          <span className="text-[11px] leading-[1.8] text-stone-600">
                            <span className="font-medium text-stone-700">{item.name}</span>
                            <span className="text-stone-400">（重要度 {item.weight}）</span>
                            {item.why ? `：${item.why}` : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {insight.preparations?.length > 0 && (
                  <div className="mt-3">
                    <p className="text-[10px] tracking-[0.14em] text-stone-400">准备建议</p>
                    <ul className="mt-1.5 space-y-1">
                      {insight.preparations.map((item, index) => (
                        <li key={index} className="text-[11px] leading-[1.8] text-stone-600">
                          {index + 1}. {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {insight.recommended_experiences?.length > 0 && (
                  <p className="mt-3 rounded-lg bg-primary-light/30 px-2.5 py-2 text-[10px] leading-relaxed text-stone-600">
                    已按岗位能力自动勾选 {insight.recommended_experiences.length} 条相关经历，
                    无关的经历（比如纯爱好）默认不发送，你可以在下面自行调整。
                  </p>
                )}

                <p className="mt-2 text-[10px] leading-relaxed text-stone-400">
                  {insight.data_note || '以上为 AI 基于公开常识的推断，具体以目标方发布的原文要求为准。'}
                </p>
              </div>
            )}

            {feedbackOptions.length > 0 && (
              <div className="mt-5 rounded-xl border border-primary/10 bg-white p-3.5">
                <p className="text-[11px] font-medium tracking-[0.08em] text-stone-600">
                  关联历史投递反馈（可选）
                </p>
                <p className="mt-1 text-[11px] leading-[1.7] text-stone-400">
                  勾选后，AI 会在建议里参考这些面试反馈或拒绝原因。
                </p>
                <div className="mt-2 max-h-36 space-y-1.5 overflow-y-auto pr-1">
                  {feedbackOptions.map((item) => {
                    const checked = selectedFeedbacks.includes(item.id)
                    return (
                      <label
                        key={item.id}
                        className={`flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 text-xs transition-colors ${
                          checked ? 'bg-white text-stone-700' : 'text-stone-500 hover:bg-white/70'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedFeedbacks((prev) =>
                              prev.includes(item.id)
                                ? prev.filter((id) => id !== item.id)
                                : [...prev, item.id]
                            )
                          }
                          className="mt-0.5 accent-primary"
                        />
                        <span>
                          <span className="text-stone-600">{item.label}</span>
                          <span className="mt-0.5 block text-[11px] text-stone-400">
                            {item.text}
                          </span>
                        </span>
                      </label>
                    )
                  })}
                </div>
              </div>
            )}

            {experiences.length > 0 && (
              <div className="mt-3 rounded-xl border border-primary/10 bg-white p-3.5">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-medium tracking-[0.08em] text-stone-600">
                    发送给 AI 的经历
                  </p>
                  <button
                    type="button"
                    onClick={() => setSelectedExpIds(experiences.map((item) => item.id))}
                    className="text-[11px] text-primary hover:underline"
                  >
                    全选
                  </button>
                </div>
                <p className="mt-1 text-[11px] leading-[1.7] text-stone-400">
                  只会发送勾选的经历，其余内容不会离开本机。
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {experiences.map((item) => {
                    const checked = selectedExpIds.includes(item.id)
                    return (
                      <label
                        key={item.id}
                        className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                          checked
                            ? 'border-primary/40 bg-primary-light/40 text-stone-700'
                            : 'border-stone-200 bg-white text-stone-400'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedExpIds((prev) =>
                              prev.includes(item.id)
                                ? prev.filter((id) => id !== item.id)
                                : [...prev, item.id]
                            )
                          }
                          className="accent-primary"
                        />
                        <span className="max-w-[160px] truncate">
                          {item.title || '未命名经历'}
                        </span>
                      </label>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="mt-4 flex items-center justify-end gap-3">
              {diagnosing && (
                <>
                  <span className="text-xs text-slate-400">AI 正在比对你的素材…</span>
                  <button
                    type="button"
                    onClick={handleCancel}
                    className="rounded-full border border-primary/20 px-3 py-1.5 text-xs text-stone-500 transition-colors hover:bg-white"
                  >
                    取消
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleDiagnose}
                disabled={diagnosing || jdText.length > MAX_JD}
                className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-50"
              >
                {diagnosing && (
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                )}
                {diagnosing ? '诊断中…' : formError ? '重试诊断' : '开始诊断'}
              </button>
            </div>
          </div>

          {!result && !diagnosing && (
            <div className="mt-6">
              <EmptyState
                title="还没有诊断记录"
                desc="选择目标场景，让 AI 帮你看看匹配度"
              />
            </div>
          )}

          {notice && (
            <div
              className={`mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md px-3 py-2 text-xs ${TONE_CLASS[notice.tone]}`}
            >
              <span>{notice.text}</span>
              {notice.retry === 'answers' && !submitting && (
                <button
                  type="button"
                  onClick={handleSubmitAnswers}
                  className="shrink-0 rounded-full border border-current bg-white/70 px-2.5 py-0.5 text-[11px]"
                >
                  重试
                </button>
              )}
            </div>
          )}

          {result && (
            <div className="mt-6">
              <h2 className="mb-3 font-serif text-base font-medium text-stone-800">诊断结果</h2>
              <DiagnosisResult matches={result.matches} fallback={fallback} />
              <FollowUpQuestions
                questions={result.questions}
                experienceTitles={titles}
                answers={answers}
                onChange={handleAnswerChange}
                onSubmit={handleSubmitAnswers}
                submitting={submitting}
                demo={demo}
              />
            </div>
          )}
        </>
      )}

      {pendingConfirm && (
        <div className="fixed inset-0 z-40 flex items-center justify-center px-4">
          <button
            type="button"
            aria-label="关闭发送确认"
            onClick={() => setPendingConfirm(null)}
            className="absolute inset-0 bg-stone-900/25"
          />
          <div className="relative w-full max-w-md rounded-3xl border border-white/80 bg-[#FFFBF2] p-6 shadow-xl">
            <h3 className="text-base font-semibold text-stone-800">确认本次发送内容</h3>
            <p className="mt-2 text-sm text-stone-600">
              本次将发送：{pendingConfirm.titles.length} 条经历、
              {pendingConfirm.feedbackCount} 条历史反馈
            </p>
            <ul className="mt-2 max-h-32 overflow-y-auto rounded-xl bg-white/80 px-3 py-2 text-xs text-stone-600">
              {pendingConfirm.titles.map((title, index) => (
                <li key={`${title}-${index}`} className="truncate py-0.5">
                  · {title}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11px] text-stone-400">
              只会发送以上标题对应的经历内容，其他数据不会离开本机。
            </p>

            <label className="mt-3 flex items-center gap-2 text-xs text-stone-500">
              <input
                type="checkbox"
                checked={confirmNoMore}
                onChange={(event) => setConfirmNoMore(event.target.checked)}
                className="accent-primary"
              />
              不再提示
            </label>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="rounded-full px-4 py-2 text-sm text-stone-500 transition-colors hover:bg-white"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => handleConfirmSend(confirmNoMore)}
                className="rounded-full bg-primary px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-dark"
              >
                确认发送
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
