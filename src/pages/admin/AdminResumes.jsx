import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '../../api.js'
import AdminDialog from '../../components/AdminDialog.jsx'
import { SCENE_TYPES, formatDateTime } from '../../constants.js'

const sceneLabel = (value) => SCENE_TYPES.find((item) => item.value === value)?.label || value

export default function AdminResumes() {
  const [resumes, setResumes] = useState([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [target, setTarget] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  const load = useCallback(async (keyword = '') => {
    setLoading(true)
    try {
      const data = await apiFetch(`/api/admin/resumes?q=${encodeURIComponent(keyword)}`)
      setResumes(data.resumes || [])
      setError('')
    } catch (err) {
      setError(err.message || '加载诊断记录失败')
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

  const handleDelete = async () => {
    if (!target) return
    setSubmitting(true)
    setError('')
    try {
      await apiFetch(`/api/admin/resumes/${target.id}`, { method: 'DELETE' })
      setNotice('已删除该诊断记录')
      setTarget(null)
      load(query.trim())
    } catch (err) {
      setError(err.message || '删除失败')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mt-4 rounded-2xl border border-white/80 bg-white/85 p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-stone-800">诊断记录</h2>
          <p className="mt-1 text-xs text-stone-500">查看各账号的简历诊断结果，必要时删除过期记录。</p>
        </div>
        <form onSubmit={handleSearch} className="flex items-center gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索昵称或目标"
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
      ) : resumes.length === 0 ? (
        <p className="mt-4 text-xs text-stone-400">暂无诊断记录。</p>
      ) : (
        <ul className="mt-3 divide-y divide-primary/10">
          {resumes.map((item) => (
            <li key={item.id} className="flex flex-wrap items-start gap-3 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-primary-light/60 px-2 py-0.5 text-[10px] text-primary">
                    {sceneLabel(item.scene_type)}
                  </span>
                  <span className="text-sm text-stone-800">{item.target_name || '未填写目标'}</span>
                  <span className="text-[11px] text-stone-400">来自 {item.nickname}</span>
                </div>
                <p className="mt-1 text-[11px] text-stone-500">
                  匹配 {item.matches} 条 · 待答追问 {item.questions} 条 · {formatDateTime(item.created_at)}
                </p>
                <p className="mt-1 line-clamp-1 text-[10px] text-stone-400">{item.jd || '未记录 JD'}</p>
              </div>
              <button
                type="button"
                onClick={() => setTarget(item)}
                className="rounded-full border border-red-100 bg-white px-3 py-1 text-[11px] text-red-500 transition-colors hover:bg-red-50"
              >
                删除
              </button>
            </li>
          ))}
        </ul>
      )}

      <AdminDialog
        open={target !== null}
        title="删除诊断记录"
        description={`将删除「${target?.nickname || ''}」的这条诊断记录，且无法恢复。`}
        confirmText="确认删除"
        danger
        submitting={submitting}
        onCancel={() => setTarget(null)}
        onConfirm={handleDelete}
      />
    </div>
  )
}
