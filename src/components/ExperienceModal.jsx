import { useEffect, useState } from 'react'
import { apiFetch } from '../api.js'
import { categoryLabel, formatDateTime } from '../constants.js'
import { TomatoIcon } from './TomatoArt.jsx'
import EmptyState from './EmptyState.jsx'
import { showError, showInfo, showSuccess } from './Toast.js'
import ProofPreview, { isImageProof, proofSrc } from './ProofPreview.jsx'

const REVISION_FIELDS = [
  ['情境', 'situation'],
  ['动作', 'action'],
  ['结果', 'result'],
  ['量化', 'metrics'],
  ['当时的感受', 'feelings']
]

export default function ExperienceModal({
  experience,
  demo,
  onClose,
  onEdit,
  onDelete,
  onRetagged
}) {
  const [revisions, setRevisions] = useState([])
  const [openRevisionId, setOpenRevisionId] = useState(null)
  const [previewProof, setPreviewProof] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [retagging, setRetagging] = useState(false)
  const [retagError, setRetagError] = useState('')

  useEffect(() => {
    if (!experience) return undefined
    const handler = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [experience, onClose])

  useEffect(() => {
    setOpenRevisionId(null)
    if (!experience) return
    if (demo) {
      setRevisions(experience.revisions || [])
      return
    }
    let cancelled = false
    apiFetch(`/api/experiences/${experience.id}/revisions`)
      .then((data) => {
        if (!cancelled) setRevisions(data.revisions || [])
      })
      .catch(() => {
        if (!cancelled) setRevisions([])
      })
    return () => {
      cancelled = true
    }
  }, [experience, demo])

  const handleDelete = async () => {
    if (deleting) return
    setDeleting(true)
    setDeleteError('')
    try {
      const ok = await onDelete(experience)
      if (ok === false) {
        setDeleteError('删除失败，请稍后重试')
        showError('删除失败，请稍后重试')
      }
    } catch (err) {
      setDeleteError(err.message || '删除失败，请稍后重试')
      showError(err.message || '删除失败，请稍后重试')
    } finally {
      setDeleting(false)
    }
  }

  // 保存时 AI 打标签失败，可以在这里手动重试
  const handleRetag = async () => {
    if (retagging) return
    if (demo) {
      showInfo('演示模式下不会调用 AI 打标签')
      return
    }
    setRetagging(true)
    setRetagError('')
    try {
      const data = await apiFetch(`/api/experiences/${experience.id}/retag`, { method: 'POST' })
      showSuccess('标签已更新')
      onRetagged?.(data.experience)
    } catch (err) {
      setRetagError(err.message || '标签生成失败，请稍后重试')
      showError(err.message || '标签生成失败，请稍后重试')
    } finally {
      setRetagging(false)
    }
  }

  if (!experience) return null

  const fields = [
    ['情境', experience.situation],
    ['动作', experience.action],
    ['结果', experience.result],
    ['量化', experience.metrics]
  ].filter(([, value]) => value)

  const updated =
    experience.updated_at && experience.updated_at !== experience.created_at
      ? experience.updated_at
      : null

  const proofs =
    experience.proofs && experience.proofs.length > 0
      ? experience.proofs
      : experience.file_url
        ? [{ url: experience.file_url, name: '证明材料' }]
        : []

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
      <button
        type="button"
        aria-label="关闭"
        onClick={onClose}
        className="absolute inset-0 bg-stone-900/25"
      />
      <div className="relative max-h-[82vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-cream p-6 shadow-[0_20px_60px_rgba(80,50,40,0.18)] ring-1 ring-primary/10">
        <div className="flex items-start gap-3">
          <TomatoIcon size={44} />
          <div className="min-w-0 flex-1">
            <h3 className="text-lg font-semibold leading-snug text-stone-800">
              {experience.title}
            </h3>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
              <span className="rounded-full bg-primary-light px-2 py-0.5 text-primary">
                {categoryLabel(experience.category)}
              </span>
              {(experience.tags || []).map((tag) => (
                <span key={tag} className="rounded-full bg-mint/70 px-2 py-0.5 text-stone-600">
                  {tag}
                </span>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-stone-400">
              记录于 {formatDateTime(experience.created_at)}
              {updated && ` · 最近补充于 ${formatDateTime(updated)}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭详情"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-stone-400 transition-colors hover:bg-white hover:text-stone-600"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {fields.length > 0 && (
          <dl className="mt-5 grid gap-3 sm:grid-cols-2">
            {fields.map(([label, value]) => (
              <div key={label} className="rounded-2xl bg-white/75 px-3 py-2.5">
                <dt className="text-[11px] text-stone-400">{label}</dt>
                <dd className="mt-1 text-sm leading-relaxed text-stone-700">{value}</dd>
              </div>
            ))}
          </dl>
        )}

        {experience.feelings && (
          <div className="mt-3 rounded-2xl bg-primary-light/50 px-3 py-3">
            <div className="text-[11px] text-primary/80">当时的感受</div>
            <p className="mt-1 text-sm leading-relaxed text-stone-700">{experience.feelings}</p>
          </div>
        )}

        {experience.detail_notes && (
          <div className="mt-3 rounded-2xl bg-white/75 px-3 py-2.5">
            <div className="text-[11px] text-stone-400">补充细节</div>
            <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-stone-700">
              {experience.detail_notes}
            </p>
          </div>
        )}

        <div className="mt-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-stone-500">
              证明材料（{proofs.length}）
            </span>
            <span className="flex items-center gap-2">
              {onRetagged && (
                <button
                  type="button"
                  onClick={handleRetag}
                  disabled={retagging}
                  className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 px-3 py-1 text-xs text-stone-500 transition-colors hover:bg-white disabled:opacity-60"
                >
                  {retagging && (
                    <span className="h-3 w-3 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />
                  )}
                  {retagging ? '生成中…' : 'AI 打标签'}
                </button>
              )}
              {onEdit && (
                <button
                  type="button"
                  onClick={() => onEdit(experience)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 px-3 py-1 text-xs text-primary transition-colors hover:bg-white"
                >
                  补充 / 修改
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-red-200 px-3 py-1 text-xs text-red-500 transition-colors hover:bg-red-50"
                >
                  删除
                </button>
              )}
            </span>
          </div>

          {retagError && (
            <p className="mt-2 text-[11px] text-red-500">{retagError}</p>
          )}

          {confirmDelete && (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-red-50 px-3 py-2">
              <span className="text-[11px] text-red-600">
                {deleteError || '删除后无法恢复，确定删除这条经历吗？'}
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDelete(false)
                    setDeleteError('')
                  }}
                  disabled={deleting}
                  className="rounded-full bg-white px-2.5 py-1 text-[11px] text-stone-500 disabled:opacity-60"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={deleting}
                  className="inline-flex items-center gap-1.5 rounded-full bg-red-500 px-2.5 py-1 text-[11px] text-white hover:bg-red-600 disabled:opacity-60"
                >
                  {deleting && (
                    <span className="h-3 w-3 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                  )}
                  {deleting ? '删除中…' : deleteError ? '重试删除' : '确认删除'}
                </button>
              </span>
            </div>
          )}

          {proofs.length === 0 ? (
            <div className="mt-2">
              <EmptyState
                size="sm"
                title="暂无证明材料"
                desc="可上传奖状、证书截图，AI 会自动识别文字"
              />
            </div>
          ) : (
            <div className="mt-2 grid grid-cols-3 gap-2">
              {proofs.map((proof, index) => {
                const src = proofSrc(proof)
                return (
                  <button
                    key={`${proof.url || proof.name}-${index}`}
                    type="button"
                    onClick={() => setPreviewProof(proof)}
                    className="overflow-hidden rounded-xl border border-primary/10 bg-white/85 text-left transition-colors hover:border-primary/40"
                  >
                    {src && isImageProof(proof) ? (
                      <img src={src} alt={proof.name} className="h-16 w-full object-cover" />
                    ) : (
                      <div className="flex h-16 items-center justify-center bg-primary-light/30 text-[10px] text-stone-500">
                        点击预览
                      </div>
                    )}
                    <p className="truncate px-2 py-1 text-[10px] text-stone-500">
                      {proof.name || '证明材料'}
                    </p>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {revisions.length > 0 && (
          <div className="mt-4 border-t border-primary/10 pt-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-medium text-stone-600">历史补充记录</h4>
              <span className="text-[11px] text-stone-400">最近 {revisions.length} 次</span>
            </div>
            <ul className="mt-2 space-y-2">
              {revisions.map((revision, index) => {
                const changed = REVISION_FIELDS.filter(([label, key]) => revision[key]).map(
                  ([label, key]) => ({ label, key })
                )
                const open = openRevisionId === index
                return (
                  <li key={`${revision.saved_at}-${index}`} className="rounded-xl bg-white/70">
                    <button
                      type="button"
                      onClick={() => setOpenRevisionId(open ? null : index)}
                      className="flex w-full items-center justify-between px-3 py-2 text-left text-[11px] text-stone-500"
                    >
                      <span>{formatDateTime(revision.saved_at)} 的版本</span>
                      <span className="text-stone-400">{open ? '收起' : '展开'}</span>
                    </button>
                    {open && (
                      <div className="space-y-1.5 border-t border-primary/10 px-3 py-2">
                        {changed.length === 0 ? (
                          <p className="text-[11px] text-stone-400">该版本只有名称与证明材料。</p>
                        ) : (
                          changed.map(({ label, key }) => (
                            <div key={key}>
                              <span className="text-[11px] text-stone-400">{label}：</span>
                              <span className="whitespace-pre-line text-xs text-stone-600">
                                {revision[key]}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </div>
      <ProofPreview proof={previewProof} onClose={() => setPreviewProof(null)} />
    </div>
  )
}
