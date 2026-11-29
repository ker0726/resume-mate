import { useEffect, useState } from 'react'

// 管理后台通用弹窗：支持单/多字段编辑与危险操作确认
export default function AdminDialog({
  open,
  title,
  description,
  fields = [],
  confirmText = '确认',
  danger = false,
  submitting = false,
  onCancel,
  onConfirm
}) {
  const [values, setValues] = useState({})

  useEffect(() => {
    if (!open) return
    const next = {}
    for (const field of fields) next[field.name] = field.value ?? ''
    setValues(next)
  }, [open, fields])

  if (!open) return null

  const inputClass =
    'w-full rounded-xl border border-primary/15 bg-white px-3 py-2 text-sm outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/15'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
      <button
        type="button"
        aria-label="关闭弹窗"
        onClick={onCancel}
        className="absolute inset-0 bg-stone-900/25"
      />
      <div className="relative w-full max-w-md rounded-2xl border border-white/80 bg-[#FFFBF2] p-5 shadow-xl">
        <h3 className="text-sm font-semibold text-stone-800">{title}</h3>
        {description && (
          <p className="mt-1 text-xs leading-relaxed text-stone-500">{description}</p>
        )}

        <div className="mt-4 space-y-3">
          {fields.map((field) => (
            <div key={field.name}>
              <label className="mb-1 block text-[11px] font-medium text-stone-500" htmlFor={field.name}>
                {field.label}
              </label>
              {field.type === 'textarea' ? (
                <textarea
                  id={field.name}
                  rows={4}
                  value={values[field.name] ?? ''}
                  placeholder={field.placeholder}
                  onChange={(e) => setValues((prev) => ({ ...prev, [field.name]: e.target.value }))}
                  className={`${inputClass} resize-none`}
                />
              ) : field.type === 'select' ? (
                <select
                  id={field.name}
                  value={values[field.name] ?? ''}
                  onChange={(e) => setValues((prev) => ({ ...prev, [field.name]: e.target.value }))}
                  className={inputClass}
                >
                  {(field.options || []).map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id={field.name}
                  type={field.type || 'text'}
                  value={values[field.name] ?? ''}
                  placeholder={field.placeholder}
                  onChange={(e) => setValues((prev) => ({ ...prev, [field.name]: e.target.value }))}
                  className={inputClass}
                />
              )}
              {field.hint && <p className="mt-1 text-[10px] text-stone-400">{field.hint}</p>}
            </div>
          ))}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-full border border-stone-200 bg-white px-4 py-1.5 text-xs text-stone-500 transition-colors hover:bg-stone-50"
          >
            取消
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => onConfirm(values)}
            className={`rounded-full px-4 py-1.5 text-xs font-medium text-white transition-colors disabled:opacity-60 ${
              danger ? 'bg-red-500 hover:bg-red-600' : 'bg-primary hover:bg-primary-dark'
            }`}
          >
            {submitting ? '处理中…' : confirmText}
          </button>
        </div>
      </div>
    </div>
  )
}
