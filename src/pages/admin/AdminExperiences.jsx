import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '../../api.js'
import AdminDialog from '../../components/AdminDialog.jsx'
import { CATEGORIES, categoryLabel, formatDateTime } from '../../constants.js'

export default function AdminExperiences() {
  const [experiences, setExperiences] = useState([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [dialog, setDialog] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  const load = useCallback(async (keyword = '') => {
    setLoading(true)
    try {
      const data = await apiFetch(`/api/admin/experiences?q=${encodeURIComponent(keyword)}`)
      setExperiences(data.experiences || [])
      setError('')
    } catch (err) {
      setError(err.message || '加载经历失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load('')
  }, [load])

  const handleSearch = (event) => {
    event.preventDefault()
    load(query.trim())
  }

  const handleConfirm = async (values) => {
    if (!dialog) return
    setSubmitting(true)
    setError('')
    try {
      if (dialog.type === 'edit') {
        await apiFetch(`/api/admin/experiences/${dialog.item.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title: values.title,
            category: values.category,
            situation: values.situation
          })
        })
        setNotice(`已更新经历「${values.title}」`)
      } else {
        await apiFetch(`/api/admin/experiences/${dialog.item.id}`, { method: 'DELETE' })
        setNotice(`已删除经历「${dialog.item.title}」`)
      }
      setDialog(null)
      load(query.trim())
    } catch (err) {
      setError(err.message || '操作失败')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mt-4 rounded-2xl border border-white/80 bg-white/85 p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-stone-800">全部经历</h2>
          <p className="mt-1 text-xs text-stone-500">跨账号查看经历内容，可修改名称、分类与情境，或直接删除。</p>
        </div>
        <form onSubmit={handleSearch} className="flex items-center gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索经历或昵称"
            className="w-44 rounded-full border border-primary/15 bg-white px-3 py-1.5 text-xs outline-none focus:border-primary"
          />
          <button
            type="submit"
            className="rounded-full bg-primary-light/60 px-3 py-1.5 text-xs text-primary transition-colors hover:bg-primary-light"
          >
            搜索
          </button>
        </form>
      </div>

      {notice && (
        <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{notice}</p>
      )}
      {error && <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>}

      {loading ? (
        <p className="mt-4 text-xs text-stone-400">加载中…</p>
      ) : experiences.length === 0 ? (
        <p className="mt-4 text-xs text-stone-400">还没有经历记录。</p>
      ) : (
        <ul className="mt-3 divide-y divide-primary/10">
          {experiences.map((item) => (
            <li key={item.id} className="flex flex-wrap items-start gap-3 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-medium text-stone-800">{item.title}</span>
                  <span className="rounded-full bg-primary-light/60 px-2 py-0.5 text-[10px] text-primary">
                    {categoryLabel(item.category)}
                  </span>
                  <span className="text-[11px] text-stone-400">来自 {item.nickname}</span>
                </div>
                <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-stone-500">
                  {item.situation?.trim() || '尚未填写情境'}
                </p>
                <p className="mt-1 text-[10px] text-stone-300">更新于 {formatDateTime(item.updated_at)}</p>
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => setDialog({ type: 'edit', item })}
                  className="rounded-full border border-primary/20 bg-white px-3 py-1 text-primary transition-colors hover:bg-primary-light/30"
                >
                  编辑
                </button>
                <button
                  type="button"
                  onClick={() => setDialog({ type: 'delete', item })}
                  className="rounded-full border border-red-100 bg-white px-3 py-1 text-red-500 transition-colors hover:bg-red-50"
                >
                  删除
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <AdminDialog
        open={dialog !== null}
        title={dialog?.type === 'edit' ? '编辑经历' : '删除经历'}
        description={
          dialog?.type === 'edit'
            ? `来自「${dialog?.item?.nickname}」，管理员修改会直接覆盖原内容。`
            : `将删除「${dialog?.item?.title}」及其证明材料，且无法恢复。`
        }
        fields={
          dialog?.type === 'edit'
            ? [
                { name: 'title', label: '经历名称', value: dialog.item.title },
                {
                  name: 'category',
                  label: '分类',
                  type: 'select',
                  value: dialog.item.category,
                  options: CATEGORIES.map((item) => ({ value: item.value, label: item.label }))
                },
                {
                  name: 'situation',
                  label: '情境',
                  type: 'textarea',
                  value: dialog.item.situation || '',
                  placeholder: '当时的背景与目标'
                }
              ]
            : []
        }
        confirmText={dialog?.type === 'edit' ? '保存修改' : '确认删除'}
        danger={dialog?.type === 'delete'}
        submitting={submitting}
        onCancel={() => setDialog(null)}
        onConfirm={handleConfirm}
      />
    </div>
  )
}
