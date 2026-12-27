import { useRef, useState } from 'react'
import { apiFetch } from '../api.js'
import { ERR } from '../errors.js'
import { CATEGORIES, TAG_POOL } from '../constants.js'
import ProofUploader from '../components/ProofUploader.jsx'
import { showError, showSuccess } from '../components/Toast.js'

const MAX_TITLE = 50
const MAX_TEXT = 500
const MAX_METRICS = 100
const MAX_FEELINGS = 1000

const inputClass =
  'w-full rounded-xl border border-primary/15 bg-white/90 px-3 py-2 text-sm outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/15'

const emptyForm = (category = '') => ({
  title: '',
  category,
  situation: '',
  action: '',
  result: '',
  metrics: '',
  feelings: ''
})

const formFromExperience = (experience, defaultCategory) => ({
  title: experience?.title || '',
  category: experience?.category || defaultCategory || '',
  situation: experience?.situation || '',
  action: experience?.action || '',
  result: experience?.result || '',
  metrics: experience?.metrics || '',
  feelings: experience?.feelings || ''
})

const initialProofs = (experience) => {
  const list =
    experience?.proofs ||
    (experience?.file_url ? [{ url: experience.file_url, name: experience.file_name || '证明材料' }] : [])
  return list.map((item, index) => ({
    key: `old-${index}`,
    url: item.url,
    name: item.name || '证明材料'
  }))
}

export default function ExperienceForm({ defaultCategory, experience, demo, onCancel, onSaved }) {
  const isEdit = Boolean(experience)
  const [form, setForm] = useState(() =>
    experience ? formFromExperience(experience, defaultCategory) : emptyForm(defaultCategory)
  )
  // 核心标签可手动勾选；AI 识别出的技能词单独保留，避免编辑时被覆盖
  const [selectedTags, setSelectedTags] = useState(() =>
    (experience?.tags || []).filter((tag) => TAG_POOL.includes(tag))
  )
  const [extraTags] = useState(() =>
    (experience?.tags || []).filter((tag) => !TAG_POOL.includes(tag))
  )
  const [proofs, setProofs] = useState(() => initialProofs(experience))
  const [newProofs, setNewProofs] = useState([])
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [recordedAt] = useState(() => new Date())
  const [ocr, setOcr] = useState({ loading: false, message: '', tone: 'stone' })
  const abortRef = useRef(null)
  const lastImageRef = useRef(null)
  const titleRef = useRef(null)
  const categoryRef = useRef(null)

  const allProofs = [...proofs, ...newProofs]
  const hasProof = allProofs.length > 0

  // 超长时实时提示并禁用提交
  const overLimitFields = []
  if (form.title.length > MAX_TITLE) overLimitFields.push('title')
  if (form.situation.length > MAX_TEXT) overLimitFields.push('situation')
  if (form.action.length > MAX_TEXT) overLimitFields.push('action')
  if (form.result.length > MAX_TEXT) overLimitFields.push('result')
  if (form.metrics.length > MAX_METRICS) overLimitFields.push('metrics')
  if (form.feelings.length > MAX_FEELINGS) overLimitFields.push('feelings')
  const isOverLimit = overLimitFields.length > 0

  const clearFieldError = (key) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
  }

  const updateField = (key) => (event) => {
    setForm((prev) => ({ ...prev, [key]: event.target.value }))
    if (error) setError('')
    clearFieldError(key)
  }

  const toggleTag = (tag) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    )
    if (error) setError('')
  }

  // 调用后端 OCR 代理识别截图文字，只填充还空着的字段，避免覆盖用户已写内容
  const runOcr = async (file) => {
    lastImageRef.current = file
    if (demo) {
      setOcr({ loading: false, message: '演示模式下不调用识别接口，可直接手动填写', tone: 'amber' })
      return
    }
    setOcr({ loading: true, message: '识别中，请稍候…', tone: 'stone' })
    const body = new FormData()
    body.append('image', file)
    try {
      const data = await apiFetch('/api/ocr', { method: 'POST', body })
      const { title, result, metrics } = data.ocr || {}
      setForm((prev) => ({
        ...prev,
        title: prev.title.trim() ? prev.title : title || '',
        result: prev.result.trim() ? prev.result : result || '',
        metrics: prev.metrics.trim() ? prev.metrics : metrics || ''
      }))
      setOcr({ loading: false, message: '已识别图中文字，请检查后保存', tone: 'emerald' })
    } catch (err) {
      // 识别失败：Toast + 页内状态条都提示，表单内容原样保留
      showError(err.code === ERR.TIMEOUT ? ERR.TIMEOUT : err.message)
      setOcr({
        loading: false,
        message:
          err.code === ERR.TIMEOUT
            ? '图片识别超时，请重试，也可以手动输入'
            : '图片识别失败，请检查图片清晰度或网络，也可以手动输入',
        tone: 'red'
      })
    }
  }

  const handleAddProofs = (files) => {
    setError('')
    const accepted = []
    for (const file of files) {
      accepted.push({
        key: `new-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: file.name,
        file,
        previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : ''
      })
    }
    if (accepted.length === 0) return
    clearFieldError('proofs')
    setNewProofs((prev) => [...prev, ...accepted])

    // 只对第一张图片做一次识别，避免一次传多张时重复消耗额度
    const firstImage = accepted.find((item) => item.file?.type?.startsWith('image/'))
    if (firstImage) runOcr(firstImage.file)
  }

  const removeProof = (key) => {
    setProofs((prev) => prev.filter((item) => item.key !== key))
    setNewProofs((prev) => {
      const target = prev.find((item) => item.key === key)
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl)
      return prev.filter((item) => item.key !== key)
    })
    if (error) setError('')
  }

  const collectFieldErrors = () => {
    const errors = {}
    if (!form.title.trim()) errors.title = '请填写经历名称'
    else if (form.title.length > MAX_TITLE) errors.title = `经历名称最长 ${MAX_TITLE} 个字符`
    if (!form.category) errors.category = '请选择经历分类'
    if (!hasProof) errors.proofs = '请上传证明材料，之后写简历时可以直接取用'
    return errors
  }

  const handleCancel = () => {
    if (abortRef.current) {
      abortRef.current.abort()
      return
    }
    onCancel()
  }

  const doSave = async () => {
    const title = form.title.trim()
    const payloadData = {
      title,
      category: form.category,
      situation: form.situation.trim(),
      action: form.action.trim(),
      result: form.result.trim(),
      metrics: form.metrics.trim(),
      feelings: form.feelings.trim()
    }
    const nextTags = [...selectedTags, ...extraTags]

    const proofList = allProofs.map((item) => ({ url: item.url || null, name: item.name }))

    if (demo) {
      const timestamp = new Date().toISOString()
      if (isEdit) {
        const snapshot = {
          title: experience.title,
          category: experience.category,
          situation: experience.situation || '',
          action: experience.action || '',
          result: experience.result || '',
          metrics: experience.metrics || '',
          feelings: experience.feelings || '',
          proofs: experience.proofs || [],
          file_url: experience.file_url || null,
          saved_at: experience.updated_at || experience.created_at
        }
        onSaved({
          ...experience,
          ...payloadData,
          tags: nextTags,
          proofs: proofList,
          file_url: null,
          updated_at: timestamp,
          revisions: [snapshot, ...(experience.revisions || [])]
        })
        return
      }
      onSaved({
        id: Date.now(),
        ...payloadData,
        tags: nextTags,
        proofs: proofList,
        file_url: null,
        detail_notes: '',
        revisions: [],
        created_at: timestamp,
        updated_at: timestamp
      })
      return
    }

    const payload = new FormData()
    Object.entries(payloadData).forEach(([key, value]) => payload.append(key, value))
    payload.append('tags', JSON.stringify(nextTags))
    payload.append(
      'proofs',
      JSON.stringify(proofs.map((item) => ({ url: item.url, name: item.name })))
    )
    for (const item of newProofs) {
      if (item.file) payload.append('files', item.file)
    }

    const controller = new AbortController()
    abortRef.current = controller
    setSaving(true)
    setError('')
    try {
      const data = await apiFetch(
        isEdit ? `/api/experiences/${experience.id}` : '/api/experiences',
        {
          method: isEdit ? 'PUT' : 'POST',
          body: payload,
          signal: controller.signal
        }
      )
      showSuccess(isEdit ? '补充内容已保存' : '经历已保存')
      onSaved(data.experience)
    } catch (err) {
      if (err.name === 'AbortError') {
        setError(isEdit ? '已取消本次补充，内容保持原样' : '已取消保存，本次经历未保存')
      } else {
        // 失败时表单内容原样保留，错误条上提供重试
        setError(err.message || '保存失败，请稍后重试')
        showError(err.message || '保存失败，请稍后重试')
      }
    } finally {
      setSaving(false)
      abortRef.current = null
    }
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    if (saving || isOverLimit) return

    const errors = collectFieldErrors()
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      // 焦点跳到第一个出错的字段
      if (errors.title) titleRef.current?.focus()
      else if (errors.category) categoryRef.current?.focus()
      return
    }
    setFieldErrors({})
    doSave()
  }

  const counter = (value, max = MAX_TEXT) => {
    const over = value.length > max
    return (
      <div className={`mt-1 text-right text-[11px] ${over ? 'text-red-500' : 'text-slate-400'}`}>
        {value.length}/{MAX_TEXT}
        {over && ' 已超出，保存前请精简'}
      </div>
    )
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="rounded-2xl border border-white/80 bg-white/90 p-6 shadow-sm"
    >
      <div className="border-b border-primary/10 pb-4">
        <h2 className="text-base font-semibold text-stone-800">
          {isEdit ? '补充 / 修改这段经历' : '记录一段经历'}
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          {isEdit
            ? '情境、动作、结果、量化指标和感受都可以随时补充，保存后会保留最近的修改记录。'
            : '证明材料是必填项；其余内容可以先空着，之后想起来再回来补充。'}
        </p>
      </div>

      <div className="mt-4 rounded-xl bg-primary-light/40 px-3 py-2 text-[11px] text-stone-500">
        {isEdit ? '本次补充时间会自动记录：' : '记录时间会自动保存：'}
        {recordedAt.toLocaleString('zh-CN', { hour12: false })}，之后可以在经历详情里回看。
      </div>

      <div className="mt-3 rounded-xl border border-amber-200/70 bg-amber-50/70 px-3 py-2.5">
        <p className="text-[11px] font-medium text-amber-700">温馨提示：写得越具体，简历越像你</p>
        <p className="mt-1 text-[11px] leading-relaxed text-amber-600/90">
          情境、你具体做了什么、结果和当时的感受都可以慢慢补充。记录得越细，之后帮你写简历时就越能还原真实细节，生成更贴合你需求的版本。
        </p>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-5">
        <div className="col-span-2">
          <label className="mb-1.5 block text-xs font-medium text-slate-600" htmlFor="title">
            星星名称 <span className="text-red-500">*</span>
          </label>
          <input
            id="title"
            ref={titleRef}
            type="text"
            value={form.title}
            onChange={updateField('title')}
            placeholder="如：商业精英挑战赛国家一等奖"
            aria-invalid={Boolean(fieldErrors.title)}
            className={`${inputClass} ${fieldErrors.title ? 'border-red-300 ring-2 ring-red-100' : ''}`}
          />
          {fieldErrors.title && (
            <p className="mt-1 text-[11px] text-red-500">{fieldErrors.title}</p>
          )}
          <div
            className={`mt-1 text-right text-[11px] ${
              form.title.length > MAX_TITLE ? 'text-red-500' : 'text-slate-400'
            }`}
          >
            {form.title.length}/{MAX_TITLE}
            {form.title.length > MAX_TITLE && ' 已超出上限'}
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-600" htmlFor="category">
            经历分类 <span className="text-red-500">*</span>
          </label>
          <select
            id="category"
            ref={categoryRef}
            value={form.category}
            onChange={updateField('category')}
            aria-invalid={Boolean(fieldErrors.category)}
            className={`${inputClass} ${form.category ? 'text-stone-800' : 'text-slate-400'} ${
              fieldErrors.category ? 'border-red-300 ring-2 ring-red-100' : ''
            }`}
          >
            <option value="">请选择</option>
            {CATEGORIES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
          {fieldErrors.category && (
            <p className="mt-1 text-[11px] text-red-500">{fieldErrors.category}</p>
          )}
        </div>

        <div className="col-span-3">
          <label className="mb-1.5 block text-xs font-medium text-slate-600">
            核心标签 <span className="text-stone-400">（可手动勾选，数量不限）</span>
          </label>
          <div className="flex flex-wrap gap-1.5">
            {TAG_POOL.map((tag) => {
              const active = selectedTags.includes(tag)
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  className={`rounded-full px-2.5 py-1 text-[11px] transition-colors ${
                    active
                      ? 'bg-primary text-white'
                      : 'bg-white text-stone-500 ring-1 ring-primary/15 hover:bg-primary-light/40'
                  }`}
                >
                  {tag}
                </button>
              )
            })}
          </div>
          {extraTags.length > 0 && (
            <p className="mt-1 text-[11px] text-stone-400">
              AI 识别的技能：{extraTags.join('、')}
            </p>
          )}
        </div>

        <div className="col-span-3">
          <label className="mb-1.5 block text-xs font-medium text-slate-600" htmlFor="situation">
            情境 <span className="text-stone-400">（选填）</span>
          </label>
          <textarea
            id="situation"
            rows={2}
            value={form.situation}
            onChange={updateField('situation')}
            placeholder="当时是什么场景、面临什么问题"
            className={inputClass}
          />
          {counter(form.situation)}
        </div>

        <div className="col-span-3">
          <label className="mb-1.5 block text-xs font-medium text-slate-600" htmlFor="action">
            动作 <span className="text-stone-400">（选填）</span>
          </label>
          <textarea
            id="action"
            rows={2}
            value={form.action}
            onChange={updateField('action')}
            placeholder="你具体做了什么，承担什么角色"
            className={inputClass}
          />
          {counter(form.action)}
        </div>

        <div className="col-span-2">
          <label className="mb-1.5 block text-xs font-medium text-slate-600" htmlFor="result">
            结果 <span className="text-stone-400">（选填）</span>
          </label>
          <textarea
            id="result"
            rows={2}
            value={form.result}
            onChange={updateField('result')}
            placeholder="最终产出了什么、取得了什么结果"
            className={inputClass}
          />
          {counter(form.result)}
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-600" htmlFor="metrics">
            可量化指标 <span className="text-stone-400">（选填）</span>
          </label>
          <textarea
            id="metrics"
            rows={2}
            value={form.metrics}
            onChange={updateField('metrics')}
            placeholder="如：覆盖 300 人 / 提升 20%"
            className={inputClass}
          />
          {counter(form.metrics, MAX_METRICS)}
        </div>

        <div className="col-span-3">
          <label className="mb-1.5 block text-xs font-medium text-slate-600" htmlFor="feelings">
            当时的感受 <span className="text-stone-400">（选填）</span>
          </label>
          <textarea
            id="feelings"
            rows={3}
            value={form.feelings}
            onChange={updateField('feelings')}
            placeholder="写下当时最真实的心情，以后再回看会更有感触"
            className={`${inputClass} bg-primary-light/20`}
          />
          {counter(form.feelings, MAX_FEELINGS)}
        </div>

        <div className="col-span-3">
          <label className="mb-1.5 block text-xs font-medium text-slate-600">
            证明材料 {' '}
            {!isEdit && <span className="text-red-500">*</span>}
            {isEdit && <span className="text-stone-400">（可增删、可替换）</span>}
          </label>
          <ProofUploader
            items={allProofs}
            onAdd={handleAddProofs}
            onRemove={removeProof}
            hint="可以把文件从微信、文件夹直接拖进来；支持图片、PDF、Word、Excel、PPT、压缩包等，个数不限，建议单份不超过 50MB。"
          />
          {fieldErrors.proofs && (
            <p className="mt-1 text-[11px] text-red-500">{fieldErrors.proofs}</p>
          )}

          {ocr.message && (
            <div
              className={`mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-[11px] ${
                {
                  stone: 'bg-stone-100 text-stone-500',
                  emerald: 'bg-emerald-50 text-emerald-700',
                  amber: 'bg-amber-50 text-amber-700',
                  red: 'bg-red-50 text-red-600'
                }[ocr.tone] || 'bg-stone-100 text-stone-500'
              }`}
            >
              <span>{ocr.message}</span>
              {!ocr.loading && ocr.tone === 'red' && lastImageRef.current && (
                <button
                  type="button"
                  onClick={() => runOcr(lastImageRef.current)}
                  className="rounded-full border border-red-200 bg-white px-2.5 py-0.5 text-[11px] text-red-500 hover:bg-red-50"
                >
                  重新识别
                </button>
              )}
            </div>
          )}

          {demo && (
            <p className="mt-1 text-[11px] text-amber-600">
              演示模式下只记录文件名，不会真正上传。
            </p>
          )}
        </div>
      </div>

      {error && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-red-50 px-3 py-2">
          <span className="text-xs text-red-600">{error}</span>
          {!saving && (
            <button
              type="button"
              onClick={doSave}
              className="shrink-0 rounded-full border border-red-200 bg-white px-2.5 py-0.5 text-[11px] text-red-500 transition-colors hover:bg-red-50"
            >
              重试
            </button>
          )}
        </div>
      )}

      <div className="mt-6 flex justify-end gap-3 border-t border-primary/10 pt-4">
        <button
          type="button"
          onClick={handleCancel}
          className="rounded-full border border-primary/20 px-4 py-2 text-sm text-stone-500 transition-colors hover:bg-white"
        >
          取消
        </button>
        <button
          type="submit"
          disabled={saving || isOverLimit}
          className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-60"
        >
          {saving && (
            <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
          )}
          {saving
            ? '处理中…可点取消'
            : isOverLimit
              ? '请先精简超长内容'
              : isEdit
                ? '保存本次补充'
                : '种下这颗星星'}
        </button>
      </div>
    </form>
  )
}
