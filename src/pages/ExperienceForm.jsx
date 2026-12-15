import { useRef, useState } from 'react'
import { apiFetch } from '../api.js'
import { CATEGORIES, TAG_POOL } from '../constants.js'
import ProofUploader from '../components/ProofUploader.jsx'

const MAX_TITLE = 60
const MAX_TEXT = 1000
const MAX_FILE_MB = 5
const MAX_PROOFS = 6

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
  const [saving, setSaving] = useState(false)
  const [recordedAt] = useState(() => new Date())
  const abortRef = useRef(null)

  const allProofs = [...proofs, ...newProofs]
  const hasProof = allProofs.length > 0

  const updateField = (key) => (event) => {
    setForm((prev) => ({ ...prev, [key]: event.target.value }))
    if (error) setError('')
  }

  const toggleTag = (tag) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    )
    if (error) setError('')
  }

  const handleAddProofs = (files) => {
    setError('')
    const accepted = []
    for (const file of files) {
      if (file.size > MAX_FILE_MB * 1024 * 1024) {
        setError(`「${file.name}」超过 ${MAX_FILE_MB}MB，已跳过`)
        continue
      }
      accepted.push({
        key: `new-${Date.now()}-${file.name}`,
        name: file.name,
        file,
        previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : ''
      })
    }
    if (accepted.length === 0) return
    setNewProofs((prev) => [...prev, ...accepted].slice(0, MAX_PROOFS))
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

  const validate = () => {
    if (!form.title.trim()) return '请填写经历名称'
    if (form.title.trim().length > MAX_TITLE) return `经历名称最长 ${MAX_TITLE} 个字符`
    if (!form.category) return '请选择经历分类'
    if (!hasProof) return '请上传证明材料，之后写简历时可以直接取用'
    for (const key of ['situation', 'action', 'result', 'metrics', 'feelings']) {
      if (form[key].length > MAX_TEXT) return `单项内容最长 ${MAX_TEXT} 个字符，请精简后再保存`
    }
    return ''
  }

  const handleCancel = () => {
    if (abortRef.current) {
      abortRef.current.abort()
      return
    }
    onCancel()
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (saving) return
    const message = validate()
    if (message) {
      setError(message)
      return
    }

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
          revisions: [snapshot, ...(experience.revisions || [])].slice(0, 5)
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
      onSaved(data.experience)
    } catch (err) {
      if (err.name === 'AbortError') {
        setError(isEdit ? '已取消本次补充，内容保持原样' : '已取消保存，本次经历未保存')
      } else {
        setError(err.message || '保存失败，请稍后重试')
      }
    } finally {
      setSaving(false)
      abortRef.current = null
    }
  }

  const counter = (value) => {
    const over = value.length > MAX_TEXT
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
            小番茄名称 <span className="text-red-500">*</span>
          </label>
          <input
            id="title"
            type="text"
            value={form.title}
            onChange={updateField('title')}
            placeholder="如：商业精英挑战赛国家一等奖"
            className={inputClass}
          />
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
            value={form.category}
            onChange={updateField('category')}
            className={`${inputClass} ${form.category ? 'text-stone-800' : 'text-slate-400'}`}
          >
            <option value="">请选择</option>
            {CATEGORIES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        <div className="col-span-3">
          <label className="mb-1.5 block text-xs font-medium text-slate-600">
            核心标签 <span className="text-stone-400">（可手动勾选，最多 8 个）</span>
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
          {counter(form.metrics)}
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
          {counter(form.feelings)}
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
          />
          {demo && (
            <p className="mt-1 text-[11px] text-amber-600">
              演示模式下只记录文件名，不会真正上传。
            </p>
          )}
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-600">{error}</div>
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
          disabled={saving}
          className="rounded-full bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-60"
        >
          {saving
            ? '保存中…可点取消'
            : isEdit
              ? '保存本次补充'
              : '种下这颗小番茄'}
        </button>
      </div>
    </form>
  )
}
