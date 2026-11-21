import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '../api.js'
import { CATEGORIES, categoryLabel, formatDate } from '../constants.js'
import { TomatoIcon } from '../components/TomatoArt.jsx'
import ExperienceForm from './ExperienceForm.jsx'
import ExperienceModal from '../components/ExperienceModal.jsx'
import RenameModal from '../components/RenameModal.jsx'
import PraiseModal from '../components/PraiseModal.jsx'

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
      } catch {
        return
      }
    }
    commitItems((prev) => prev.filter((item) => item.id !== experience.id))
    setDetail(null)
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
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-xl font-semibold text-stone-800">经历库</h1>
          <p className="mt-1 text-sm text-stone-500">
            按 8 类整理你的小番茄，点开查看，也可以给它们重新命名。
          </p>
        </div>
        {!showForm && (
          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="rounded-full bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-dark"
          >
            新增经历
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
            {loading ? (
              <div className="rounded-3xl border border-white/80 bg-white/85 p-10 text-center text-sm text-stone-400 shadow-sm">
                正在加载经历…
              </div>
            ) : error ? (
              <div className="rounded-3xl border border-white/80 bg-white/85 p-10 text-center shadow-sm">
                <p className="text-sm text-red-600">{error}</p>
                <button
                  type="button"
                  onClick={load}
                  className="mt-3 text-xs text-primary underline-offset-4 hover:underline"
                >
                  重新加载
                </button>
              </div>
            ) : visible.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-primary/25 bg-white/70 p-12 text-center">
                <TomatoIcon size={48} muted className="mx-auto" />
                <p className="mt-2 text-sm font-medium text-stone-700">
                  「{categoryLabel(active)}」还没有小番茄
                </p>
                <p className="mt-1 text-xs text-stone-500">
                  把这一类的经历记下来，之后会在这里长出一颗属于你的番茄。
                </p>
                <button
                  type="button"
                  onClick={() => setShowForm(true)}
                  className="mt-4 rounded-full bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-dark"
                >
                  记录一条{categoryLabel(active)}经历
                </button>
              </div>
            ) : (
              <ul className="grid grid-cols-4 gap-4">
                {visible.map((item) => (
                  <li key={item.id}>
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setDetail(item)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') setDetail(item)
                      }}
                      className="group relative flex h-full cursor-pointer flex-col items-center rounded-3xl border border-white/80 bg-white/85 px-4 py-5 text-center shadow-sm transition-all hover:-translate-y-1 hover:border-primary/25 hover:shadow-md"
                    >
                      <button
                        type="button"
                        aria-label={`重命名 ${item.title}`}
                        onClick={(event) => {
                          event.stopPropagation()
                          openRename(item)
                        }}
                        className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-full text-stone-300 transition-colors hover:bg-primary-light hover:text-primary"
                      >
                        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                          <path
                            d="M11.3 2.3l2.4 2.4L5.4 13H3v-2.4l8.3-8.3z"
                            stroke="currentColor"
                            strokeWidth="1.3"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </button>

                      <TomatoIcon size={54} className="transition-transform group-hover:scale-105" />
                      <h3 className="mt-2 line-clamp-2 min-h-[2.5rem] text-sm font-medium leading-snug text-stone-700">
                        {item.title}
                      </h3>
                      <p className="mt-1 text-[11px] text-stone-400">
                        {formatDate(item.created_at)} 记录
                      </p>
                      <div className="mt-2 flex min-h-[18px] flex-wrap justify-center gap-1">
                        {(item.tags || []).slice(0, 2).map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full bg-mint/60 px-2 py-0.5 text-[10px] text-stone-500"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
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
    </div>
  )
}
