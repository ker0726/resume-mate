import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '../api.js'
import { CATEGORIES, categoryLabel, formatDate } from '../constants.js'
import { TomatoIcon } from '../components/TomatoArt.jsx'
import ExperienceForm from './ExperienceForm.jsx'
import ExperienceModal from '../components/ExperienceModal.jsx'
import RenameModal from '../components/RenameModal.jsx'
import PraiseModal from '../components/PraiseModal.jsx'
import EmptyState from '../components/EmptyState.jsx'
import LoadState from '../components/LoadState.jsx'
import AdminDialog from '../components/AdminDialog.jsx'
import { SAMPLE_EXPERIENCES } from '../sampleData.js'
import { showError, showSuccess } from '../components/Toast.js'

// 示例数据里的 type 映射到后端的 8 类 category
const SAMPLE_CATEGORY = { competition: 'competition', volunteer: 'practice', research: 'study' }

export default function ExperienceLibrary({
  demo,
  demoExperiences = [],
  onDemoExperiencesChange
}) {
  const [items, setItems] = useState(demo ? demoExperiences : [])
  const [loading, setLoading] = useState(!demo)
  const [error, setError] = useState('')
  const [active, setActive] = useState('competition')
  const [showForm, setShowForm] = useState(false)
  const [detail, setDetail] = useState(null)
  const [editing, setEditing] = useState(null)
  const [renaming, setRenaming] = useState(null)
  const [renameSaving, setRenameSaving] = useState(false)
  const [renameError, setRenameError] = useState('')
  const [praise, setPraise] = useState(null)
  const [seeding, setSeeding] = useState(false)
  // 卡片上的快捷操作：直接改名 / 编辑 / 删除，不必先点开详情
  const [confirmTarget, setConfirmTarget] = useState(null)
  const [deletingId, setDeletingId] = useState(null)

  const load = useCallback(() => {
    if (demo) return
    setLoading(true)
    setError('')
    apiFetch('/api/experiences')
      .then((data) => setItems(data.experiences || []))
      .catch((err) => setError(err.message || '加载失败'))
      .finally(() => setLoading(false))
  }, [demo])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (demo) setItems(demoExperiences)
  }, [demo, demoExperiences])

  const commitItems = (updater) => {
    setItems((prev) => {
      const next = updater(prev)
      if (demo) onDemoExperiencesChange?.(next)
      return next
    })
  }

  const visible = items.filter((item) => item.category === active)

  const handleSaved = (experience) => {
    commitItems((prev) => [experience, ...prev])
    setActive(experience.category)
    setShowForm(false)
    setPraise(experience)
  }

  const handleEdited = (experience) => {
    commitItems((prev) => prev.map((item) => (item.id === experience.id ? experience : item)))
    setActive(experience.category)
    setEditing(null)
    setDetail(experience)
  }

  const handleDelete = async (experience) => {
    if (!demo) {
      try {
        await apiFetch(`/api/experiences/${experience.id}`, { method: 'DELETE' })
      } catch (err) {
        showError(err.message || '删除失败，请稍后重试')
        return false
      }
    }
    commitItems((prev) => prev.filter((item) => item.id !== experience.id))
    setDetail(null)
    showSuccess('已删除这条经历')
    return true
  }

  const handleRetagged = (experience) => {
    commitItems((prev) => prev.map((item) => (item.id === experience.id ? experience : item)))
    setDetail(experience)
  }

  // 卡片上的删除：先确认，再复用同一套删除逻辑
  const handleDeleteConfirmed = async () => {
    if (!confirmTarget || deletingId) return
    setDeletingId(confirmTarget.id)
    const ok = await handleDelete(confirmTarget)
    setDeletingId(null)
    if (ok) setConfirmTarget(null)
  }

  // 生成一张示例证明材料图片，避免后端「必须上传证明材料」校验失败
  const buildProofImage = (title) =>
    new Promise((resolve) => {
      const canvas = document.createElement('canvas')
      canvas.width = 800
      canvas.height = 500
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#FFFDF5'
      ctx.fillRect(0, 0, 800, 500)
      ctx.fillStyle = '#4A3B33'
      ctx.font = 'bold 34px "Microsoft YaHei", sans-serif'
      ctx.fillText('示例证明材料', 60, 120)
      ctx.font = '24px "Microsoft YaHei", sans-serif'
      ctx.fillText(title, 60, 200, 680)
      ctx.fillText('ResumeMate 冷启动示例数据', 60, 260)
      canvas.toBlob((blob) => resolve(blob), 'image/png')
    })

  const handleSeed = async () => {
    if (seeding) return
    setSeeding(true)
    try {
      if (demo) {
        const timestamp = new Date().toISOString()
        const seeded = SAMPLE_EXPERIENCES.map((sample, index) => ({
          id: Date.now() + index,
          title: sample.title,
          category: SAMPLE_CATEGORY[sample.type] || 'other',
          tags: sample.tagNames,
          situation: sample.situation,
          action: sample.action,
          result: sample.result,
          metrics: sample.metrics,
          feelings: '',
          proofs: [{ url: null, name: sample.filePath }],
          file_url: null,
          detail_notes: '',
          created_at: timestamp,
          updated_at: timestamp
        }))
        commitItems((prev) => [...seeded, ...prev])
        setActive(seeded[0].category)
      } else {
        const created = []
        for (const sample of SAMPLE_EXPERIENCES) {
          const body = new FormData()
          body.append('title', sample.title)
          body.append('category', SAMPLE_CATEGORY[sample.type] || 'other')
          body.append('situation', sample.situation)
          body.append('action', sample.action)
          body.append('result', sample.result)
          body.append('metrics', sample.metrics)
          body.append('feelings', '')
          body.append('tags', JSON.stringify(sample.tagNames))
          body.append('proofs', '[]')
          body.append('files', await buildProofImage(sample.title), '示例证明材料.png')
          const data = await apiFetch('/api/experiences', { method: 'POST', body })
          created.push(data.experience)
        }
        setItems((prev) => [...created, ...prev])
        setActive(created[0].category)
      }
      showSuccess('示例经历已加载')
    } catch (err) {
      showError(err.message || '示例数据加载失败，请稍后重试')
    } finally {
      setSeeding(false)
    }
  }

  const openRename = (experience) => {
    setRenaming(experience)
    setRenameError('')
  }

  const handleRename = async (title) => {
    if (!renaming) return
    if (demo) {
      commitItems((prev) =>
        prev.map((item) => (item.id === renaming.id ? { ...item, title } : item))
      )
      setRenaming(null)
      return
    }

    setRenameSaving(true)
    setRenameError('')
    try {
      const data = await apiFetch(`/api/experiences/${renaming.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ title })
      })
      setItems((prev) =>
        prev.map((item) => (item.id === data.experience.id ? data.experience : item))
      )
      setRenaming(null)
    } catch (err) {
      setRenameError(err.message || '重命名失败，请稍后重试')
    } finally {
      setRenameSaving(false)
    }
  }

  return (
    <div>
      <div className="flex items-end justify-between gap-4 border-b border-primary/10 pb-4">
        <div>
          <h1 className="font-serif text-[22px] font-medium tracking-[0.02em] text-stone-800">
            经历库
          </h1>
          <p className="mt-1.5 text-[13px] leading-[1.8] text-stone-500">
            按 8 类整理你的星星。点开看详情，也可以直接在卡片上改名、编辑或删除。
          </p>
        </div>
        {!showForm && (
          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="shrink-0 rounded-full bg-primary px-4 py-2 text-[13px] font-medium text-white shadow-sm transition-colors hover:bg-primary-dark"
          >
            新增一颗星
          </button>
        )}
      </div>

      {demo && (
        <div className="mt-4 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-700">
          演示模式：以下为预置样例数据，重命名与新增只在本地生效。
        </div>
      )}

      {showForm ? (
        <div className="mt-5">
          <ExperienceForm
            defaultCategory={active}
            demo={demo}
            onCancel={() => setShowForm(false)}
            onSaved={handleSaved}
          />
        </div>
      ) : (
        <>
          <div className="mt-5 flex flex-wrap gap-2">
            {CATEGORIES.map((category) => {
              const count = items.filter((item) => item.category === category.value).length
              const isActive = category.value === active
              return (
                <button
                  key={category.value}
                  type="button"
                  onClick={() => setActive(category.value)}
                  className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs transition-colors ${
                    isActive
                      ? 'bg-primary text-white shadow-sm'
                      : 'border border-primary/15 bg-white/70 text-stone-600 hover:border-primary/30 hover:bg-white'
                  }`}
                >
                  <TomatoIcon size={16} muted={!isActive} />
                  {category.label}
                  <span
                    className={`rounded-full px-1.5 text-[10px] ${
                      isActive ? 'bg-white/25' : 'bg-primary-light/70 text-primary'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="mt-5">
            <LoadState loading={loading} error={error} onRetry={load} skeletonRows={2}>
            {items.length === 0 ? (
              <EmptyState
                icon={<TomatoIcon size={30} muted />}
                title="还没有记录任何经历"
                desc="先添加一条，或者加载示例数据看看效果"
                actions={[
                  { label: '新增一颗星', onClick: () => setShowForm(true) },
                  {
                    label: seeding ? '加载中…' : '加载示例',
                    onClick: handleSeed,
                    variant: 'ghost',
                    disabled: seeding
                  }
                ]}
              />
            ) : visible.length === 0 ? (
              <EmptyState
                icon={<TomatoIcon size={30} muted />}
                title={`「${categoryLabel(active)}」还没有星星`}
                desc="把这一类的经历记下来，之后会在这里点亮一颗属于你的星星。"
                actions={[
                  { label: `记录一条${categoryLabel(active)}经历`, onClick: () => setShowForm(true) }
                ]}
              />
            ) : (
              <ul className="grid grid-cols-4 gap-4">
                {visible.map((item) => (
                  <li key={item.id}>
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setDetail(item)}
                      onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) return
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          setDetail(item)
                        }
                      }}
                      className="group flex h-full cursor-pointer flex-col rounded-2xl border border-primary/10 bg-white/85 p-4 text-left shadow-[0_2px_10px_rgba(74,59,51,0.04)] transition-all hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-[0_10px_24px_rgba(74,59,51,0.08)]"
                    >
                      <div className="flex items-center gap-2">
                        <TomatoIcon
                          size={18}
                          className="transition-transform group-hover:scale-110"
                        />
                        <span className="text-[10px] tracking-[0.2em] text-stone-400">
                          {categoryLabel(item.category)}
                        </span>
                      </div>

                      <h3 className="mt-2.5 line-clamp-2 min-h-[2.6rem] font-serif text-[15px] font-medium leading-[1.45] text-stone-800">
                        {item.title}
                      </h3>
                      <p className="mt-1.5 text-[11px] tracking-wide text-stone-400">
                        {formatDate(item.created_at)} 记录
                      </p>

                      <div className="mt-auto flex min-h-[18px] flex-wrap gap-1 pt-2.5">
                        {(item.tags || []).slice(0, 2).map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full bg-mint/50 px-2 py-0.5 text-[10px] text-stone-500"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>

                      <div className="mt-2.5 flex items-center gap-1 border-t border-primary/10 pt-2 text-[11px] text-stone-400">
                        <button
                          type="button"
                          aria-label={`编辑 ${item.title}`}
                          onClick={(event) => {
                            event.stopPropagation()
                            setEditing(item)
                          }}
                          className="rounded px-1.5 py-0.5 transition-colors hover:bg-primary-light/50 hover:text-primary"
                        >
                          编辑
                        </button>
                        <span aria-hidden="true" className="text-stone-200">
                          ·
                        </span>
                        <button
                          type="button"
                          aria-label={`重命名 ${item.title}`}
                          onClick={(event) => {
                            event.stopPropagation()
                            openRename(item)
                          }}
                          className="rounded px-1.5 py-0.5 transition-colors hover:bg-primary-light/50 hover:text-primary"
                        >
                          改名
                        </button>
                        <span aria-hidden="true" className="text-stone-200">
                          ·
                        </span>
                        <button
                          type="button"
                          aria-label={`删除 ${item.title}`}
                          onClick={(event) => {
                            event.stopPropagation()
                            setConfirmTarget(item)
                          }}
                          className="rounded px-1.5 py-0.5 transition-colors hover:bg-red-50 hover:text-red-600"
                        >
                          删除
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            </LoadState>
          </div>
        </>
      )}

      <ExperienceModal
        experience={detail}
        demo={demo}
        onClose={() => setDetail(null)}
        onEdit={(experience) => {
          setDetail(null)
          setEditing(experience)
        }}
        onDelete={handleDelete}
        onRetagged={handleRetagged}
      />
      {editing && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-6">
          <button
            type="button"
            aria-label="关闭补充"
            onClick={() => setEditing(null)}
            className="fixed inset-0 bg-stone-900/25"
          />
          <div className="relative my-4 w-full max-w-2xl">
            <ExperienceForm
              experience={editing}
              demo={demo}
              onCancel={() => setEditing(null)}
              onSaved={handleEdited}
            />
          </div>
        </div>
      )}
      {renaming && (
        <RenameModal
          initialTitle={renaming.title}
          saving={renameSaving}
          error={renameError}
          onClose={() => setRenaming(null)}
          onSubmit={handleRename}
        />
      )}
      <PraiseModal
        experience={praise}
        onClose={() => setPraise(null)}
        onContinue={() => {
          setPraise(null)
          setShowForm(true)
        }}
      />

      <AdminDialog
        open={Boolean(confirmTarget)}
        title="删除这条经历？"
        description={
          confirmTarget
            ? `「${confirmTarget.title}」删除后无法恢复，已生成过的简历内容不受影响。`
            : ''
        }
        confirmText="删除"
        danger
        submitting={Boolean(deletingId)}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={handleDeleteConfirmed}
      />
    </div>
  )
}
