import { useCallback, useEffect, useState } from 'react'
import { apiFetch, fileUrl } from '../../api.js'
import AdminDialog from '../../components/AdminDialog.jsx'
import { formatDateTime } from '../../constants.js'

const splitSections = (value) =>
  String(value || '')
    .split(/[,，、]/)
    .map((item) => item.trim())
    .filter(Boolean)

export default function AdminTemplates() {
  const [base, setBase] = useState([])
  const [templates, setTemplates] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [dialog, setDialog] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await apiFetch('/api/admin/templates')
      setBase(data.base || [])
      setTemplates(data.templates || [])
      setError('')
    } catch (err) {
      setError(err.message || '加载模板失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const handleConfirm = async (values) => {
    if (!dialog) return
    setSubmitting(true)
    setError('')
    try {
      if (dialog.type === 'base-create' || dialog.type === 'base-edit') {
        const payload = {
          name: values.name,
          scene: values.scene,
          desc: values.desc,
          accent: values.accent,
          sections: splitSections(values.sections)
        }
        if (dialog.type === 'base-create') {
          await apiFetch('/api/admin/base-templates', {
            method: 'POST',
            body: JSON.stringify(payload)
          })
          setNotice('已新增基础模板')
        } else {
          await apiFetch(`/api/admin/base-templates/${dialog.item.id}`, {
            method: 'PUT',
            body: JSON.stringify(payload)
          })
          setNotice('已更新基础模板')
        }
      } else if (dialog.type === 'base-delete') {
        await apiFetch(`/api/admin/base-templates/${dialog.item.id}`, { method: 'DELETE' })
        setNotice('已删除基础模板')
      } else {
        await apiFetch(`/api/admin/templates/${dialog.item.id}`, { method: 'DELETE' })
        setNotice('已删除用户上传的模板')
      }
      setDialog(null)
      load()
    } catch (err) {
      setError(err.message || '操作失败')
    } finally {
      setSubmitting(false)
    }
  }

  const dialogFields = () => {
    if (dialog?.type === 'base-create') {
      return [
        { name: 'name', label: '模板名称', placeholder: '例如：保研面试 · 学术版' },
        { name: 'scene', label: '适用场景', placeholder: '例如：保研 / 科研' },
        { name: 'accent', label: '主题色', value: '#C9432E', hint: '六位十六进制颜色，如 #C9432E' },
        { name: 'desc', label: '模板说明', placeholder: '一句话说明适合谁使用' },
        {
          name: 'sections',
          label: '板块（用逗号分隔）',
          placeholder: '教育背景，科研经历，技能证书',
          hint: '建议 3-6 个板块'
        }
      ]
    }
    if (dialog?.type === 'base-edit') {
      return [
        { name: 'name', label: '模板名称', value: dialog.item.name },
        { name: 'scene', label: '适用场景', value: dialog.item.scene },
        { name: 'accent', label: '主题色', value: dialog.item.accent },
        { name: 'desc', label: '模板说明', type: 'textarea', value: dialog.item.desc },
        {
          name: 'sections',
          label: '板块（用逗号分隔）',
          value: (dialog.item.sections || []).join('，')
        }
      ]
    }
    return []
  }

  const dialogTitle = () => {
    if (dialog?.type === 'base-create') return '新增基础模板'
    if (dialog?.type === 'base-edit') return '编辑基础模板'
    if (dialog?.type === 'base-delete') return '删除基础模板'
    return '删除上传模板'
  }

  return (
    <div className="mt-4 space-y-4">
      <div className="rounded-2xl border border-white/80 bg-white/85 p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-stone-800">网页基础模板</h2>
            <p className="mt-1 text-xs text-stone-500">「生成简历」页展示给所有用户的基础模板，可增删改。</p>
          </div>
          <button
            type="button"
            onClick={() => setDialog({ type: 'base-create' })}
            className="rounded-full bg-primary px-3.5 py-1.5 text-xs text-white transition-colors hover:bg-primary-dark"
          >
            新增模板
          </button>
        </div>

        {notice && (
          <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{notice}</p>
        )}
        {error && <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>}

        {loading ? (
          <p className="mt-4 text-xs text-stone-400">加载中…</p>
        ) : base.length === 0 ? (
          <p className="mt-4 text-xs text-stone-400">还没有基础模板，点击右上角新增。</p>
        ) : (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {base.map((item) => (
              <li key={item.id} className="rounded-2xl border border-primary/10 bg-white/80 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="rounded-full px-2 py-0.5 text-[10px]"
                    style={{ background: `${item.accent}18`, color: item.accent }}
                  >
                    {item.scene}
                  </span>
                  <div className="flex gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setDialog({ type: 'base-edit', item })}
                      className="text-primary hover:underline"
                    >
                      编辑
                    </button>
                    <button
                      type="button"
                      onClick={() => setDialog({ type: 'base-delete', item })}
                      className="text-red-500 hover:underline"
                    >
                      删除
                    </button>
                  </div>
                </div>
                <p className="mt-2 text-sm font-medium text-stone-800">{item.name}</p>
                <p className="mt-1 text-[11px] leading-relaxed text-stone-500">{item.desc}</p>
                <p className="mt-1 text-[10px] text-stone-400">{item.sections.join(' · ')}</p>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-2xl border border-white/80 bg-white/85 p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-stone-800">用户上传的模板</h2>
        <p className="mt-1 text-xs text-stone-500">各账号上传的简历模板文件，可下载查看或删除。</p>

        {templates.length === 0 ? (
          <p className="mt-4 text-xs text-stone-400">暂无用户上传模板。</p>
        ) : (
          <ul className="mt-3 divide-y divide-primary/10">
            {templates.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <a
                    href={fileUrl(item.url)}
                    target="_blank"
                    rel="noreferrer"
                    className="truncate text-sm text-stone-700 hover:text-primary"
                  >
                    {item.name}
                  </a>
                  <p className="mt-1 text-[11px] text-stone-400">
                    {item.nickname} · {formatDateTime(item.created_at)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDialog({ type: 'upload-delete', item })}
                  className="rounded-full border border-red-100 bg-white px-3 py-1 text-[11px] text-red-500 transition-colors hover:bg-red-50"
                >
                  删除
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <AdminDialog
        open={dialog !== null}
        title={dialogTitle()}
        description={
          dialog?.type?.includes('delete')
            ? `删除后该模板将不再显示，且无法恢复。`
            : '保存后「生成简历」页会立即使用最新模板。'
        }
        fields={dialogFields()}
        confirmText={dialog?.type?.includes('delete') ? '确认删除' : '保存'}
        danger={Boolean(dialog?.type?.includes('delete'))}
        submitting={submitting}
        onCancel={() => setDialog(null)}
        onConfirm={handleConfirm}
      />
    </div>
  )
}
