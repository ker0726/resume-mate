import { useEffect, useState } from 'react'
import { TAG_WHITELIST, EXPERIENCE_TYPES } from '../../db.js'
import { TYPE_LABELS } from './labels.js'

const emptyForm = {
  title: '',
  type: 'competition',
  tagNames: [],
  situation: '',
  action: '',
  result: '',
  metrics: '',
  filePath: '',
  detailNotes: ''
}

export default function LocalExperienceForm({ open, initial, onCancel, onSubmit, submitting }) {
  const [form, setForm] = useState(emptyForm)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setError('')
    setForm(
      initial
        ? {
            ...emptyForm,
            ...initial,
            tagNames: initial.tagNames || []
          }
        : emptyForm
    )
  }, [open, initial])

  if (!open) return null

  const update = (key) => (event) => {
    setForm((prev) => ({ ...prev, [key]: event.target.value }))
    if (error) setError('')
  }

  const toggleTag = (name) => {
    setForm((prev) => ({
      ...prev,
      tagNames: prev.tagNames.includes(name)
        ? prev.tagNames.filter((item) => item !== name)
        : [...prev.tagNames, name]
    }))
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    if (!form.title.trim()) {
      setError('经历名称必填')
      return
    }
    if (!EXPERIENCE_TYPES.includes(form.type)) {
      setError('请选择经历类型')
      return
    }
    onSubmit(form)
  }

  const inputClass =
    'w-full rounded-xl border border-primary/15 bg-white px-3 py-2 text-sm outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/15'

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto px-4 py-8">
      <button
        type="button"
        aria-label="关闭表单"
        onClick={onCancel}
        className="fixed inset-0 bg-stone-900/25"
      />
      <form
        onSubmit={handleSubmit}
        className="relative w-full max-w-2xl rounded-2xl border border-white/80 bg-[#FFFBF2] p-5 shadow-xl"
      >
        <h3 className="text-sm font-semibold text-stone-800">
          {initial ? '编辑经历' : '新增经历'}
        </h3>
        <p className="mt-1 text-[11px] text-stone-400">数据保存在当前浏览器，刷新后仍在。</p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-stone-500" htmlFor="ltitle">
              经历名称 *
            </label>
            <input id="ltitle" value={form.title} onChange={update('title')} className={inputClass} />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-stone-500" htmlFor="ltype">
              类型 *
            </label>
            <select id="ltype" value={form.type} onChange={update('type')} className={inputClass}>
              {EXPERIENCE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {TYPE_LABELS[type] || type}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-3">
          <p className="mb-1 text-[11px] font-medium text-stone-500">标签</p>
          <div className="flex flex-wrap gap-1.5">
            {TAG_WHITELIST.map((name) => {
              const active = form.tagNames.includes(name)
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => toggleTag(name)}
                  className={`rounded-full px-2.5 py-1 text-[11px] transition-colors ${
                    active
                      ? 'bg-primary text-white'
                      : 'bg-white text-stone-500 ring-1 ring-primary/15 hover:bg-primary-light/40'
                  }`}
                >
                  {name}
                </button>
              )
            })}
          </div>
        </div>

        {[
          { key: 'situation', label: '情境' },
          { key: 'action', label: '动作' },
          { key: 'result', label: '结果' },
          { key: 'metrics', label: '可量化指标' }
        ].map((field) => (
          <div key={field.key} className="mt-3">
            <label
              className="mb-1 block text-[11px] font-medium text-stone-500"
              htmlFor={`l-${field.key}`}
            >
              {field.label}
            </label>
            <textarea
              id={`l-${field.key}`}
              rows={2}
              value={form[field.key]}
              onChange={update(field.key)}
              className={`${inputClass} resize-none`}
            />
          </div>
        ))}

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-stone-500" htmlFor="lfile">
              证明材料文件名
            </label>
            <input
              id="lfile"
              value={form.filePath}
              onChange={update('filePath')}
              placeholder="如：省赛证书.pdf"
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-stone-500" htmlFor="lnote">
              补充说明
            </label>
            <input
              id="lnote"
              value={form.detailNotes}
              onChange={update('detailNotes')}
              className={inputClass}
            />
          </div>
        </div>

        {error && (
          <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-full border border-stone-200 bg-white px-4 py-1.5 text-xs text-stone-500 transition-colors hover:bg-stone-50"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-full bg-primary px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-primary-dark disabled:opacity-60"
          >
            {submitting ? '保存中…' : '保存'}
          </button>
        </div>
      </form>
    </div>
  )
}
