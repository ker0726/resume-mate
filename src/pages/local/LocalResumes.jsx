import { useCallback, useEffect, useState } from 'react'
import {
  listResumes,
  listExperiences,
  createResume,
  updateResume,
  removeResume
} from '../../db.js'
import { SCENE_TYPES, formatDateTime } from '../../constants.js'
import { STATUS_LABELS } from './labels.js'

const STATUS_ORDER = ['draft', 'ready', 'delivered']

export default function LocalResumes() {
  const [resumes, setResumes] = useState([])
  const [experiences, setExperiences] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [expandedId, setExpandedId] = useState(null)
  const [draft, setDraft] = useState({ status: 'draft', deliveryNotes: '' })
  const [confirm, setConfirm] = useState(null)
  const [creating, setCreating] = useState(false)
  const [newForm, setNewForm] = useState({ targetName: '', sceneType: 'internship', ids: [] })
  const [submitting, setSubmitting] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [resumeList, experienceList] = await Promise.all([listResumes(), listExperiences()])
      setResumes(resumeList)
      setExperiences(experienceList)
      setError('')
    } catch (err) {
      setError(err.message || '读取本地简历失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const toggleExpand = (resume) => {
    if (expandedId === resume.id) {
      setExpandedId(null)
      return
    }
    setExpandedId(resume.id)
    setDraft({ status: resume.status, deliveryNotes: resume.deliveryNotes || '' })
  }

  const handleSaveDetail = async (id) => {
    setSubmitting(true)
    try {
      await updateResume(id, { status: draft.status, deliveryNotes: draft.deliveryNotes })
      setNotice('简历已更新')
      await load()
    } catch (err) {
      setError(err.message || '保存失败')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async () => {
    if (!confirm) return
    setSubmitting(true)
    try {
      await removeResume(confirm.id)
      setConfirm(null)
      setNotice('已删除简历')
      await load()
    } catch (err) {
      setError(err.message || '删除失败')
    } finally {
      setSubmitting(false)
    }
  }

  const handleCreate = async () => {
    if (!newForm.targetName.trim()) {
      setError('请填写简历目标名称')
      return
    }
    setSubmitting(true)
    try {
      await createResume({
        targetName: newForm.targetName,
        sceneType: newForm.sceneType,
        experienceIds: newForm.ids
      })
      setCreating(false)
      setNewForm({ targetName: '', sceneType: 'internship', ids: [] })
      setNotice('已新建简历')
      await load()
    } catch (err) {
      setError(err.message || '新建失败')
    } finally {
      setSubmitting(false)
    }
  }

  const togglePick = (id) => {
    setNewForm((prev) => ({
      ...prev,
      ids: prev.ids.includes(id) ? prev.ids.filter((item) => item !== id) : [...prev.ids, id]
    }))
  }

  const inputClass =
    'w-full rounded-xl border border-primary/15 bg-white px-3 py-2 text-sm outline-none transition-colors focus:border-primary'

  return (
    <div className="mt-4 rounded-2xl border border-white/80 bg-white/85 p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-stone-800">我的简历</h2>
          <p className="mt-1 text-xs text-stone-500">
            记录目标岗位与投递备注；删除经历后，对应内容会标记为已失效。
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="rounded-full bg-primary px-3.5 py-1.5 text-xs text-white transition-colors hover:bg-primary-dark"
        >
          新建简历
        </button>
      </div>

      {notice && (
        <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{notice}</p>
      )}
      {error && <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>}

      {loading ? (
        <p className="mt-4 text-xs text-stone-400">加载中…</p>
      ) : resumes.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-primary/20 bg-white/60 px-4 py-8 text-center">
          <p className="text-xs text-stone-500">还没有生成过简历。先去经历库准备好素材，再开始诊断</p>
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-primary/10">
          {resumes.map((resume) => {
            const expanded = expandedId === resume.id
            const matches = Array.isArray(resume.resultJson?.matches) ? resume.resultJson.matches : []
            return (
              <li key={resume.id} className="py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium text-stone-800">
                        {resume.targetName || '未命名简历'}
                      </span>
                      <span className="rounded-full bg-primary-light/60 px-2 py-0.5 text-[10px] text-primary">
                        {SCENE_TYPES.find((item) => item.value === resume.sceneType)?.label ||
                          resume.sceneType}
                      </span>
                      <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] text-stone-500">
                        {STATUS_LABELS[resume.status] || resume.status}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-stone-400">
                      创建于 {formatDateTime(new Date(resume.createdAt).toISOString())} ·
                      引用 {resume.experienceIds.length} 条经历
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => toggleExpand(resume)}
                      className="rounded-full border border-primary/20 bg-white px-3 py-1 text-primary transition-colors hover:bg-primary-light/30"
                    >
                      {expanded ? '收起' : '详情'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirm(resume)}
                      className="rounded-full border border-red-100 bg-white px-3 py-1 text-red-500 transition-colors hover:bg-red-50"
                    >
                      删除
                    </button>
                  </div>
                </div>

                {expanded && (
                  <div className="mt-3 rounded-2xl bg-primary-light/20 p-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] text-stone-500" htmlFor={`st-${resume.id}`}>
                          状态
                        </label>
                        <select
                          id={`st-${resume.id}`}
                          value={draft.status}
                          onChange={(e) => setDraft((prev) => ({ ...prev, status: e.target.value }))}
                          className={inputClass}
                        >
                          {STATUS_ORDER.map((status) => (
                            <option key={status} value={status}>
                              {STATUS_LABELS[status]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-stone-500" htmlFor={`dn-${resume.id}`}>
                          投递备注
                        </label>
                        <textarea
                          id={`dn-${resume.id}`}
                          rows={2}
                          value={draft.deliveryNotes}
                          onChange={(e) =>
                            setDraft((prev) => ({ ...prev, deliveryNotes: e.target.value }))
                          }
                          className={`${inputClass} resize-none`}
                        />
                      </div>
                    </div>

                    {matches.length > 0 && (
                      <ul className="mt-3 space-y-1">
                        {matches.map((item, index) => (
                          <li
                            key={`${resume.id}-${index}`}
                            className={`text-[11px] ${item.invalid ? 'text-stone-300 line-through' : 'text-stone-500'}`}
                          >
                            {item.invalid && <span className="mr-1">该经历已删除</span>}
                            {item.matchScore ?? '—'} 分 · {item.jd_requirement || '未记录要求'}
                          </li>
                        ))}
                      </ul>
                    )}

                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleSaveDetail(resume.id)}
                      className="mt-3 rounded-full bg-primary px-4 py-1.5 text-xs text-white hover:bg-primary-dark disabled:opacity-60"
                    >
                      {submitting ? '保存中…' : '保存修改'}
                    </button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {creating && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto px-4 py-8">
          <button
            type="button"
            aria-label="关闭新建简历"
            onClick={() => setCreating(false)}
            className="fixed inset-0 bg-stone-900/25"
          />
          <div className="relative w-full max-w-lg rounded-2xl border border-white/80 bg-[#FFFBF2] p-5 shadow-xl">
            <h3 className="text-sm font-semibold text-stone-800">新建简历</h3>
            <p className="mt-1 text-[11px] text-stone-400">先记录目标，之后可用于投递备注与状态跟踪。</p>

            <div className="mt-3">
              <label className="mb-1 block text-[11px] text-stone-500" htmlFor="rtarget">
                目标岗位 / 场景
              </label>
              <input
                id="rtarget"
                value={newForm.targetName}
                onChange={(e) => setNewForm((prev) => ({ ...prev, targetName: e.target.value }))}
                className={inputClass}
              />
            </div>

            <div className="mt-3">
              <label className="mb-1 block text-[11px] text-stone-500" htmlFor="rscene">
                场景类型
              </label>
              <select
                id="rscene"
                value={newForm.sceneType}
                onChange={(e) => setNewForm((prev) => ({ ...prev, sceneType: e.target.value }))}
                className={inputClass}
              >
                {SCENE_TYPES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-3">
              <p className="mb-1 text-[11px] text-stone-500">引用经历</p>
              {experiences.length === 0 ? (
                <p className="rounded-xl bg-white/70 px-3 py-2 text-[11px] text-stone-400">
                  经历库还是空的，先回经历库添加一条。
                </p>
              ) : (
                <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl bg-white/70 p-2">
                  {experiences.map((item) => (
                    <label key={item.id} className="flex items-center gap-2 text-[11px] text-stone-600">
                      <input
                        type="checkbox"
                        checked={newForm.ids.includes(item.id)}
                        onChange={() => togglePick(item.id)}
                      />
                      <span className="truncate">{item.title}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="rounded-full border border-stone-200 bg-white px-4 py-1.5 text-xs text-stone-500 hover:bg-stone-50"
              >
                取消
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleCreate}
                className="rounded-full bg-primary px-4 py-1.5 text-xs text-white hover:bg-primary-dark disabled:opacity-60"
              >
                {submitting ? '创建中…' : '创建'}
              </button>
            </div>
          </div>
        </div>
      )}

      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
          <button
            type="button"
            aria-label="关闭确认框"
            onClick={() => setConfirm(null)}
            className="absolute inset-0 bg-stone-900/25"
          />
          <div className="relative w-full max-w-sm rounded-2xl border border-white/80 bg-[#FFFBF2] p-5 shadow-xl">
            <h3 className="text-sm font-semibold text-stone-800">删除简历</h3>
            <p className="mt-2 text-xs text-stone-500">删除后不可恢复，确定删除这份简历？</p>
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
                disabled={submitting}
                onClick={handleDelete}
                className="rounded-full bg-red-500 px-4 py-1.5 text-xs text-white hover:bg-red-600 disabled:opacity-60"
              >
                {submitting ? '删除中…' : '确认删除'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
