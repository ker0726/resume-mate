import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '../../api.js'
import AdminDialog from '../../components/AdminDialog.jsx'

const formatDate = (value) => (value ? value.slice(0, 10) : '—')

export default function AdminUsers() {
  const [users, setUsers] = useState([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [dialog, setDialog] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  const load = useCallback(async (keyword = '') => {
    setLoading(true)
    try {
      const data = await apiFetch(`/api/admin/users?q=${encodeURIComponent(keyword)}`)
      setUsers(data.users || [])
      setError('')
    } catch (err) {
      setError(err.message || '加载用户失败')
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

  const patchUser = async (id, payload, message) => {
    setError('')
    setNotice('')
    try {
      await apiFetch(`/api/admin/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload)
      })
      setNotice(message)
      load(query.trim())
    } catch (err) {
      setError(err.message || '操作失败')
    }
  }

  const handleDialogConfirm = async (values) => {
    if (!dialog) return
    setSubmitting(true)
    setError('')
    try {
      if (dialog.type === 'password') {
        const password = (values.password || '').trim()
        if (password.length < 6 || password.length > 32) {
          setError('密码长度需为 6-32 位')
          return
        }
        await apiFetch(`/api/admin/users/${dialog.user.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ password })
        })
        setNotice(`已重置「${dialog.user.nickname}」的密码`)
      } else {
        await apiFetch(`/api/admin/users/${dialog.user.id}`, { method: 'DELETE' })
        setNotice(`已删除用户「${dialog.user.nickname}」及其全部经历`)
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
          <h2 className="text-sm font-semibold text-stone-800">用户账号</h2>
          <p className="mt-1 text-xs text-stone-500">查看注册用户，重置密码、禁用或删除账号。</p>
        </div>
        <form onSubmit={handleSearch} className="flex items-center gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索昵称"
            className="w-40 rounded-full border border-primary/15 bg-white px-3 py-1.5 text-xs outline-none focus:border-primary"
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
      {error && (
        <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>
      )}

      {loading ? (
        <p className="mt-4 text-xs text-stone-400">加载中…</p>
      ) : users.length === 0 ? (
        <p className="mt-4 text-xs text-stone-400">没有符合条件的用户。</p>
      ) : (
        <ul className="mt-3 divide-y divide-primary/10">
          {users.map((user) => (
            <li key={user.id} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-medium text-stone-800">{user.nickname}</span>
                  {user.role === 'admin' && (
                    <span className="rounded-full bg-primary-light px-2 py-0.5 text-[10px] text-primary">
                      管理员
                    </span>
                  )}
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] ${
                      user.status === 'active'
                        ? 'bg-emerald-50 text-emerald-600'
                        : 'bg-stone-100 text-stone-500'
                    }`}
                  >
                    {user.status === 'active' ? '正常' : '已禁用'}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-stone-400">
                  {user.experience_count} 条经历 · {user.resume_count} 次诊断 · 注册于{' '}
                  {formatDate(user.created_at)}
                </p>
              </div>

              {user.role !== 'admin' ? (
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setDialog({ type: 'password', user })}
                    className="rounded-full border border-primary/20 bg-white px-3 py-1 text-primary transition-colors hover:bg-primary-light/30"
                  >
                    重置密码
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      patchUser(
                        user.id,
                        { status: user.status === 'active' ? 'disabled' : 'active' },
                        user.status === 'active' ? '账号已禁用' : '账号已恢复'
                      )
                    }
                    className="rounded-full border border-stone-200 bg-white px-3 py-1 text-stone-600 transition-colors hover:bg-stone-50"
                  >
                    {user.status === 'active' ? '禁用' : '启用'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDialog({ type: 'delete', user })}
                    className="rounded-full border border-red-100 bg-white px-3 py-1 text-red-500 transition-colors hover:bg-red-50"
                  >
                    删除
                  </button>
                </div>
              ) : (
                <span className="text-[11px] text-stone-300">管理员账号受保护</span>
              )}
            </li>
          ))}
        </ul>
      )}

      <AdminDialog
        open={dialog !== null}
        title={dialog?.type === 'password' ? '重置密码' : '删除用户'}
        description={
          dialog?.type === 'password'
            ? `为「${dialog?.user?.nickname}」设置新密码，保存后立即生效。`
            : `将删除「${dialog?.user?.nickname}」的账号、经历、诊断记录与上传文件，且无法恢复。`
        }
        fields={
          dialog?.type === 'password'
            ? [{ name: 'password', label: '新密码', type: 'password', hint: '6-32 位' }]
            : []
        }
        confirmText={dialog?.type === 'password' ? '保存新密码' : '确认删除'}
        danger={dialog?.type === 'delete'}
        submitting={submitting}
        onCancel={() => setDialog(null)}
        onConfirm={handleDialogConfirm}
      />
    </div>
  )
}
