import { useEffect, useMemo, useRef, useState } from 'react'
import { apiFetch, fileUrl } from '../api.js'
import { SCENE_TYPES } from '../constants.js'
import { DEMO_RESULT } from '../demoData.js'
import { BASE_TEMPLATES } from '../resumeTemplates.js'
import DiagnosisResult from '../components/DiagnosisResult.jsx'
import FollowUpQuestions from '../components/FollowUpQuestions.jsx'
import MergeSituationModal from '../components/MergeSituationModal.jsx'

const TONE_CLASS = {
  amber: 'bg-amber-50 text-amber-700',
  green: 'bg-emerald-50 text-emerald-700',
  red: 'bg-red-50 text-red-600'
}

const buildSuggestion = (situation, answer) => {
  const base = (situation || '').trim().replace(/[。；;]+$/, '')
  const detail = answer.trim().replace(/[。；;]+$/, '')
  return base ? `${base}。具体来说，${detail}。` : `${detail}。`
}

export default function DiagnosePage({
  demo,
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
  const [mergeItems, setMergeItems] = useState(null)
  const [merging, setMerging] = useState(false)
  const abortRef = useRef(null)
  const templateInputRef = useRef(null)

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
    return () => {
      cancelled = true
    }
  }, [demo])

  useEffect(() => {
    if (demo) setExperiences(demoExperiences)
  }, [demo, demoExperiences])


  const titles = useMemo(
    () => Object.fromEntries(experiences.map((item) => [item.id, item.title])),
    [experiences]
  )

  const handleDiagnose = async () => {
    const jd = jdText.trim()
    if (jd.length < 20) {
      setFormError('请先输入要求（至少 20 字）再开始诊断')
      return
    }
    setFormError('')
    setNotice(null)
    setAnswers({})

    if (demo) {
      setResult(DEMO_RESULT)
      setResumeId('demo')
      setFallback(false)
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
          jd_text: jd
        }),
        signal: controller.signal
      })
      setResult(data.result)
      setResumeId(data.resume_id)
      setFallback(Boolean(data.fallback))
      if (data.fallback) {
        setNotice({ tone: 'amber', text: 'AI 服务暂不可用，请检查网络或额度后重试。' })
      }
    } catch (err) {
      if (err.name === 'AbortError') {
        setNotice({ tone: 'amber', text: '已取消本次诊断。' })
      } else {
        setFormError(err.message || 'AI 服务暂不可用，请检查网络或额度后重试')
      }
    } finally {
      setDiagnosing(false)
      abortRef.current = null
    }
  }

  const handleCancel = () => {
    abortRef.current?.abort()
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
      return
    }

    const mergeDrafts = payload.map((item) => {
      const target = experiences.find((exp) => exp.id === item.experience_id)
      return {
        experience_id: item.experience_id,
        title: target?.title || '该经历',
        situation: target?.situation || '',
        answer: item.answer,
        suggestion: buildSuggestion(target?.situation, item.answer)
      }
    })

    if (demo) {
      setResult({ ...result, questions: [] })
      setAnswers({})
      setNotice({ tone: 'green', text: '演示模式：回答仅本地展示，不会写入数据库。' })
      setMergeItems(mergeDrafts)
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
      setNotice(
        data.fallback
          ? {
              tone: 'amber',
              text: '回答已写入原经历，但标签更新失败，可稍后在经历库点击「生成标签」重试。'
            }
          : { tone: 'green', text: '回答已写入原经历并完成标签更新。' }
      )
      setMergeItems(mergeDrafts)
    } catch (err) {
      setNotice({ tone: 'red', text: err.message || '提交失败，请稍后重试' })
    } finally {
      setSubmitting(false)
    }
  }

  const handleMergeConfirm = async (drafts) => {
    setMerging(true)
    try {
      if (demo) {
        const timestamp = new Date().toISOString()
        const next = experiences.map((exp) => {
          const draft = drafts.find((item) => item.experience_id === exp.id)
          return draft ? { ...exp, situation: draft.text, updated_at: timestamp } : exp
        })
        setExperiences(next)
        onDemoExperiencesChange?.(next)
      } else {
        const updated = []
        for (const draft of drafts) {
          const data = await apiFetch(`/api/experiences/${draft.experience_id}`, {
            method: 'PATCH',
            body: JSON.stringify({ situation: draft.text })
          })
          updated.push(data.experience)
        }
        setExperiences((prev) =>
          prev.map((exp) => updated.find((item) => item.id === exp.id) || exp)
        )
      }
      setMergeItems(null)
      setNotice({ tone: 'green', text: '已把补充整理进情境，之后生成简历细节会更完整。' })
    } catch (err) {
      setNotice({ tone: 'red', text: err.message || '填入失败，请稍后重试' })
    } finally {
      setMerging(false)
    }
  }

  const handleTemplateUpload = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setTemplateNotice('')
    if (file.size > 10 * 1024 * 1024) {
      setTemplateNotice('模板文件不能超过 10MB')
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
    } finally {
      setUploadingTemplate(false)
    }
  }

  return (
    <div>
      <h1 className="text-xl font-semibold text-stone-800">生成简历</h1>
      <p className="mt-1 text-sm text-slate-500">
        选择目标场景并粘贴 JD，系统会从经历库筛选证据并指出差距。
      </p>

      {demo && (
        <div className="mt-4 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-700">
          演示模式：使用预置经历与诊断结果，全程不调用接口。
        </div>
      )}

      <div className="mt-5 rounded-2xl border border-white/80 bg-white/85 p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-stone-800">简历模板</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              上传你自己的简历模板，后续接入 AI 后会按模板自动填充；如果目标岗位没有固定模板，可以直接选一份基础模板。
            </p>
          </div>
          <button
            type="button"
            onClick={() => templateInputRef.current?.click()}
            disabled={uploadingTemplate}
            className="rounded-full border border-primary/25 bg-white px-3.5 py-1.5 text-xs text-primary transition-colors hover:bg-primary-light/40 disabled:opacity-50"
          >
            {uploadingTemplate ? '上传中…' : '上传我的模板'}
          </button>
          <input
            ref={templateInputRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
            onChange={handleTemplateUpload}
            className="hidden"
          />
        </div>

        {templates.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2">
            {templates.map((template) => (
              <li key={template.id}>
                {template.url ? (
                  <a
                    href={fileUrl(template.url)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex max-w-[220px] items-center gap-1 rounded-full bg-primary-light/40 px-3 py-1 text-[11px] text-primary hover:bg-primary-light"
                  >
                    <span className="truncate">{template.name}</span>
                    <span aria-hidden="true">↗</span>
                  </a>
                ) : (
                  <span className="inline-flex max-w-[220px] rounded-full bg-primary-light/40 px-3 py-1 text-[11px] text-primary">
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

        <div className="mt-4 border-t border-primary/10 pt-3">
          <p className="text-[11px] text-stone-400">没有模板？先用一份基础模板：</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {baseTemplates.length === 0 ? (
              <p className="rounded-xl bg-white/70 px-3 py-2 text-[11px] text-stone-500">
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
                  className={`rounded-2xl border p-3 text-left transition-colors ${
                    active
                      ? 'border-primary bg-primary-light/30'
                      : 'border-primary/10 bg-white/80 hover:border-primary/35'
                  }`}
                >
                  <span
                    className="rounded-full px-2 py-0.5 text-[10px]"
                    style={{ background: `${template.accent}18`, color: template.accent }}
                  >
                    {template.scene}
                  </span>
                  <p className="mt-2 text-sm font-medium text-stone-800">{template.name}</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                    {template.desc}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {template.sections.map((section) => (
                      <span
                        key={section}
                        className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-500"
                      >
                        {section}
                      </span>
                    ))}
                  </div>
                  {active && (
                    <p className="mt-2 text-[11px] font-medium text-primary">已选用这份模板</p>
                  )}
                </button>
              )
            })}
          </div>
        </div>

        <div className="mt-4 border-t border-primary/10 pt-3">
          <p className="text-[11px] text-stone-400">简历证件照</p>
          {photos.length === 0 ? (
            <p className="mt-2 rounded-xl bg-white/70 px-3 py-2 text-[11px] text-stone-500">
              还没有证件照，去「我的」上传后可以在这里选用，生成简历时会自动带上。
            </p>
          ) : (
            <div className="mt-2 flex flex-wrap gap-2">
              {photos.map((photo) => {
                const active = String(selectedPhoto) === String(photo.id)
                return (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => setSelectedPhoto(active ? '' : photo.id)}
                    className={`overflow-hidden rounded-xl border p-1 text-left transition-colors ${
                      active
                        ? 'border-primary bg-primary-light/40'
                        : 'border-primary/10 bg-white/80 hover:border-primary/35'
                    }`}
                  >
                    <img
                      src={fileUrl(photo.url)}
                      alt={photo.name || '证件照'}
                      className="h-20 w-16 rounded-lg object-cover"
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
        <div className="mt-6 rounded-2xl border border-white/80 bg-white/85 shadow-sm p-10 text-center text-sm text-slate-400">
          正在读取经历库…
        </div>
      ) : experiences.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-primary/25 bg-white/80 p-12 text-center">
          <p className="text-sm font-medium text-slate-700">经历库还是空的</p>
          <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-slate-500">
            去「经历库」录入至少一条经历素材，再回来按目标场景做诊断。
          </p>
        </div>
      ) : (
        <>
          <div className="mt-6 rounded-2xl border border-white/80 bg-white/85 shadow-sm p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-xs text-slate-500">
                目标场景
                <select
                  value={sceneType}
                  onChange={(event) => setSceneType(event.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-primary/15 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-primary"
                >
                  {SCENE_TYPES.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs text-slate-500">
                目标名称（选填）
                <input
                  value={targetName}
                  maxLength={60}
                  onChange={(event) => setTargetName(event.target.value)}
                  placeholder="如：某公司数据分析实习"
                  className="mt-1.5 w-full rounded-xl border border-primary/15 px-3 py-2 text-sm outline-none focus:border-primary"
                />
              </label>
            </div>

            <label className="mt-4 block text-xs text-slate-500">
              目标 JD / 要求
              <textarea
                value={jdText}
                maxLength={6000}
                rows={7}
                onChange={(event) => setJdText(event.target.value)}
                placeholder="粘贴岗位描述、社团招新要求或竞赛选拔说明…"
                className="mt-1.5 w-full resize-y rounded-xl border border-primary/15 px-3 py-2 text-sm outline-none transition-colors focus:border-primary focus:ring-1 focus:ring-primary"
              />
            </label>
            <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
              <span>{formError && <span className="text-red-600">{formError}</span>}</span>
              <span>{jdText.length}/6000</span>
            </div>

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
                disabled={diagnosing}
                className="rounded-full bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-50"
              >
                {diagnosing ? '诊断中…' : '开始诊断'}
              </button>
            </div>
          </div>

          {notice && (
            <div className={`mt-4 rounded-md px-3 py-2 text-xs ${TONE_CLASS[notice.tone]}`}>
              {notice.text}
            </div>
          )}

          {result && (
            <div className="mt-6">
              <h2 className="mb-3 text-sm font-semibold text-stone-800">诊断结果</h2>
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

      <MergeSituationModal
        items={mergeItems}
        saving={merging}
        onCancel={() => setMergeItems(null)}
        onConfirm={handleMergeConfirm}
      />
    </div>
  )
}
