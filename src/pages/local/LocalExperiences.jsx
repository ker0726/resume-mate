import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  listExperiences,
  listTags,
  loadSampleData,
  getExperienceReferences,
  removeExperience,
  createExperience,
  updateExperience
} from '../../db.js'
import LocalExperienceForm from './LocalExperienceForm.jsx'
import { TYPE_LABELS } from './labels.js'

const EMPTY_FILTER = { type: '', tagId: '', keyword: '' }

export default function LocalExperiences() {
  const [items, setItems] = useState([])
  const [tags, setTags] = useState([])
  const [filter, setFilter] = useState(EMPTY_FILTER)
  const [keywordDraft, setKeywordDraft] = useState('')
  const [loading, setLoading] = useState(true)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [confirm, setConfirm] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const hasFilter = Boolean(filter.type || filter.tagId || filter.keyword)

  const load = useCallback(async (nextFilter) => {
    setLoading(true)
    try {
      const [list, tagList] = await Promise.all([
        listExperiences(nextFilter || {}),
        listTags()
      ])
      setItems(list)
      setTags(tagList)
      setError('')
    } catch (err) {
      setError(err.message || '读取本地经历失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load(filter)
  }, [load, filter])

  // 关键词输入做 300ms 防抖，避免每敲一个字都重读存储
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilter((prev) =>
        prev.keyword === keywordDraft.trim() ? prev : { ...prev, keyword: keywordDraft.trim() }
      )
    }, 300)
    return () => clearTimeout(timer)
  }, [keywordDraft])

  const tagNameOf = useMemo(() => {
    const map = new Map(tags.map((tag) => [tag.id, tag.name]))
    return (tagId) => map.get(tagId) || ''
  }, [tags])

  const openCreate = () => {
    setEditing(null)
    setFormOpen(true)
  }

  const openEdit = (item) => {
    setEditing({
      ...item,
      tagNames: (item.tagIds || []).map(tagNameOf).filter(Boolean)
    })
    setFormOpen(true)
  }

  const handleSubmit = async (form) => {
    setSubmitting(true)
    try {
      if (editing) {
        await updateExperience(editing.id, form)
      } else {
        await createExperience(form)
      }
      setFormOpen(false)
      setEditing(null)
      setNotice('已保存')
      await load(filter)
    } catch (err) {
      setError(err.message || '保存失败')
    } finally {
      setSubmitting(false)
    }
  }

  const askDelete = async (item) => {
    const refs = await getExperienceReferences(item.id)
    setConfirm({ item, count: refs.length })
  }

  const handleDelete = async () => {
    if (!confirm) return
    setDeleting(true)
    try {
      await removeExperience(confirm.item.id, { cascade: true })
      setConfirm(null)
      setNotice('已删除')
      await load(filter)
    } catch (err) {
      setError(err.message || '删除失败')
    } finally {
      setDeleting(false)
    }
  }

  const handleSample = async () => {
    const result = await loadSampleData()
    setNotice(result.added > 0 ? `已加载 ${result.added} 条示例数据` : '示例数据已存在')
    await load(filter)
  }

  const clearFilter = () => {
    setKeywordDraft('')
    setFilter(EMPTY_FILTER)
  }

  return (
    <div className="mt-4 rounded-2xl border border-white/80 bg-white/85 p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-stone-800">经历库</h2>
          <p className="mt-1 text-xs text-stone-500">新增、筛选、编辑、删除都会写入浏览器本地存储。</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSample}
            className="rounded-full border border-primary/25 bg-white px-3 py-1.5 text-xs text-primary transition-colors hover:bg-primary-light/40"
          >
            加载示例数据
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="rounded-full bg-primary px-3.5 py-1.5 text-xs text-white transition-colors hover:bg-primary-dark"
          >
            新增经历
          </button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <select
          value={filter.type}
          onChange={(e) => setFilter((prev) => ({ ...prev, type: e.target.value }))}
          className="rounded-full border border-primary/15 bg-white px-3 py-1.5 text-xs outline-none focus:border-primary"
          aria-label="按类型筛选"
        >
          <option value="">全部类型</option>
          {Object.entries(TYPE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <input
          value={keywordDraft}
          onChange={(e) => setKeywordDraft(e.target.value)}
          placeholder="搜索经历内容"
          className="w-44 rounded-full border border-primary/15 bg-white px-3 py-1.5 text-xs outline-none focus:border-primary"
          aria-label="关键词搜索"
        />
        {hasFilter && (
          <button
            type="button"
            onClick={clearFilter}
            className="rounded-full bg-stone-100 px-3 py-1.5 text-xs text-stone-500 transition-colors hover:bg-stone-200"
          >
            清除筛选
          </button>
        )}
      </div>

      {tags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {tags.map((tag) => {
            const active = filter.tagId === tag.id
            return (
              <button
                key={tag.id}
                type="button"
                onClick={() =>
                  setFilter((prev) => ({ ...prev, tagId: active ? '' : tag.id }))
                }
                className={`rounded-full px-2.5 py-1 text-[11px] transition-colors ${
                  active
                    ? 'bg-primary text-white'
                    : 'bg-white text-stone-500 ring-1 ring-primary/15 hover:bg-primary-light/40'
                }`}
              >
                {tag.name} · {tag.usageCount}
              </button>
            )
          })}
        </div>
      )}

      {notice && (
        <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{notice}</p>
      )}
      {error && <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>}

      {loading ? (
        <p className="mt-4 text-xs text-stone-400">加载中…</p>
      ) : items.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-primary/20 bg-white/60 px-4 py-8 text-center">
          {hasFilter ? (
            <>
              <p className="text-xs text-stone-500">没有符合条件的经历，试试换个关键词或清除筛选</p>
              <button
                type="button"
                onClick={clearFilter}
                className="mt-3 rounded-full border border-primary/25 bg-white px-4 py-1.5 text-xs text-primary hover:bg-primary-light/40"
              >
                清除筛选
              </button>
            </>
          ) : (
            <>
              <p className="text-xs text-stone-500">还没有记录任何经历。先添加一条，或者加载示例数据</p>
              <div className="mt-3 flex justify-center gap-2">
                <button
                  type="button"
                  onClick={openCreate}
                  className="rounded-full bg-primary px-4 py-1.5 text-xs text-white hover:bg-primary-dark"
                >
                  添加经历
                </button>
                <button
                  type="button"
                  onClick={handleSample}
                  className="rounded-full border border-primary/25 bg-white px-4 py-1.5 text-xs text-primary hover:bg-primary-light/40"
                >
                  加载示例数据
                </button>
              </div>
            </>
          )}
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-primary/10">
          {items.map((item) => (
            <li key={item.id} className="py-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-medium text-stone-800">{item.title}</span>
                    <span className="rounded-full bg-primary-light/60 px-2 py-0.5 text-[10px] text-primary">
                      {TYPE_LABELS[item.type] || item.type}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-stone-500">
                    {item.result || item.situation || '还没有填写内容'}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {(item.tagIds || []).map((tagId) => (
                      <span
                        key={tagId}
                        className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-500"
                      >
                        {tagNameOf(tagId)}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => openEdit(item)}
                    className="rounded-full border border-primary/20 bg-white px-3 py-1 text-primary transition-colors hover:bg-primary-light/30"
                  >
                    编辑
                  </button>
                  <button
                    type="button"
                    onClick={() => askDelete(item)}
                    className="rounded-full border border-red-100 bg-white px-3 py-1 text-red-500 transition-colors hover:bg-red-50"
                  >
                    删除
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <LocalExperienceForm
        open={formOpen}
        initial={editing}
        submitting={submitting}
        onCancel={() => {
          setFormOpen(false)
          setEditing(null)
        }}
        onSubmit={handleSubmit}
      />

      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
          <button
            type="button"
            aria-label="关闭确认框"
            onClick={() => setConfirm(null)}
            className="absolute inset-0 bg-stone-900/25"
          />
          <div className="relative w-full max-w-sm rounded-2xl border border-white/80 bg-[#FFFBF2] p-5 shadow-xl">
            <h3 className="text-sm font-semibold text-stone-800">删除经历</h3>
            <p className="mt-2 text-xs leading-relaxed text-stone-500">
              {confirm.count > 0
                ? `这条经历已被 ${confirm.count} 份简历引用，删除后这些简历中对应的内容会标记为已失效。确定删除？`
                : '删除后不可恢复，确定删除这条经历？'}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirm(null)}
                className="rounded-full border border-stone-200 bg-white px-4 py-1.5 text-xs text-stone-500 hover:bg-stone-50"
              >
                取消
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDelete}
                className="rounded-full bg-red-500 px-4 py-1.5 text-xs text-white hover:bg-red-600 disabled:opacity-60"
              >
                {deleting ? '删除中…' : '确认删除'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
