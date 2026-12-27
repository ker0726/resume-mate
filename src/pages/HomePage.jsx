import { useCallback, useEffect, useMemo, useState } from 'react'
import { apiFetch } from '../api.js'
import { getUiState, setUiState } from '../db.js'
import HomeOrbit from '../components/HomeOrbit.jsx'
import ExperienceModal from '../components/ExperienceModal.jsx'
import FeaturedPicker from '../components/FeaturedPicker.jsx'
import CategoryPicker from '../components/CategoryPicker.jsx'
import PraiseModal from '../components/PraiseModal.jsx'
import ExperienceForm from './ExperienceForm.jsx'
import { TomatoIcon } from '../components/TomatoArt.jsx'
import EmptyState from '../components/EmptyState.jsx'
import { showError, showSuccess } from '../components/Toast.js'

const WEEK = ['日', '一', '二', '三', '四', '五', '六']

export default function HomePage({
  demo,
  userId,
  nickname,
  onNavigate,
  onOpenTutorial,
  demoExperiences = [],
  onDemoExperiencesChange
}) {
  const [experiences, setExperiences] = useState(demo ? demoExperiences : [])
  const [loading, setLoading] = useState(!demo)
  const [loadError, setLoadError] = useState('')
  const [featuredId, setFeaturedId] = useState(null)
  const [search, setSearch] = useState('')
  const [detail, setDetail] = useState(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [categoryOpen, setCategoryOpen] = useState(false)
  const [formCategory, setFormCategory] = useState('')
  const [editing, setEditing] = useState(null)
  const [praise, setPraise] = useState(null)
  const [starMenu, setStarMenu] = useState(null)
  const [now, setNow] = useState(() => new Date())

  const storageKey = demo ? '' : `rm_featured_${userId}`

  const load = useCallback(() => {
    if (demo) return
    setLoading(true)
    setLoadError('')
    apiFetch('/api/experiences')
      .then((data) => setExperiences(data.experiences || []))
      .catch(() => setLoadError('经历加载失败'))
      .finally(() => setLoading(false))
  }, [demo])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (demo) setExperiences(demoExperiences)
  }, [demo, demoExperiences])

  const commitExperiences = (updater) => {
    setExperiences((prev) => {
      const next = updater(prev)
      if (demo) onDemoExperiencesChange?.(next)
      return next
    })
  }

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (experiences.length === 0) {
      setFeaturedId(null)
      return undefined
    }
    let cancelled = false
    const restore = async () => {
      const stored = storageKey ? Number(await getUiState(storageKey)) : null
      if (cancelled) return
      setFeaturedId((prev) => {
        const current = prev ?? stored
        if (current && experiences.some((item) => item.id === current)) return current
        return experiences[0].id
      })
    }
    restore()
    return () => {
      cancelled = true
    }
  }, [experiences, storageKey])

  const featured = useMemo(
    () => experiences.find((item) => item.id === featuredId) || null,
    [experiences, featuredId]
  )

  const keyword = search.trim().toLowerCase()
  const matchedIds = useMemo(() => {
    if (!keyword) return null
    return new Set(
      experiences
        .filter((item) =>
          [item.title, item.situation, item.action, item.result, item.metrics, item.feelings, ...(item.tags || [])]
            .join(' ')
            .toLowerCase()
            .includes(keyword)
        )
        .map((item) => item.id)
    )
  }, [experiences, keyword])

  const handleSelectFeatured = (id) => {
    setFeaturedId(id)
    if (storageKey) setUiState(storageKey, id)
    setPickerOpen(false)
  }

  const handleSaved = (experience) => {
    commitExperiences((prev) => [experience, ...prev])
    setFeaturedId(experience.id)
    if (storageKey) setUiState(storageKey, experience.id)
    setFormCategory('')
    setPraise(experience)
  }

  const handleEdited = (experience) => {
    commitExperiences((prev) =>
      prev.map((item) => (item.id === experience.id ? experience : item))
    )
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
    commitExperiences((prev) => prev.filter((item) => item.id !== experience.id))
    setDetail(null)
    showSuccess('已删除这条经历')
    return true
  }

  // AI 重新打标签成功后同步列表与详情
  const handleRetagged = (experience) => {
    commitExperiences((prev) =>
      prev.map((item) => (item.id === experience.id ? experience : item))
    )
    setDetail(experience)
  }

  // 右键星星：可以把它设为「展示中」，点击空白处关闭菜单
  useEffect(() => {
    if (!starMenu) return undefined
    const close = () => setStarMenu(null)
    window.addEventListener('click', close)
    window.addEventListener('scroll', close, true)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [starMenu])

  const hh = String(now.getHours()).padStart(2, '0')
  const mm = String(now.getMinutes()).padStart(2, '0')
  const dateText = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 星期${
    WEEK[now.getDay()]
  }`

  return (
    <div className="mx-auto flex min-h-full w-full max-w-[1120px] flex-col px-10 pb-8">
      <div className="flex items-center justify-between">
        <p className="text-xs text-stone-400">
          经历星图 · {nickname}，点亮星星，回看每一段经历
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenTutorial}
            className="flex items-center gap-2 rounded-full border border-primary/20 bg-white/80 px-3.5 py-1.5 text-xs text-stone-600 shadow-sm transition-colors hover:border-primary/40 hover:text-primary"
          >
            新手教学
          </button>
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="flex items-center gap-2 rounded-full border border-primary/20 bg-white/80 px-3.5 py-1.5 text-xs text-stone-600 shadow-sm transition-colors hover:border-primary/40 hover:text-primary"
          >
            <TomatoIcon size={16} />
            切换星图视角
          </button>
        </div>
      </div>

      <div className="mt-2 text-center">
        <div className="flex items-center justify-center gap-2.5">
          <span className="text-[62px] font-black leading-none tracking-wide text-stone-800 tabular-nums">
            {hh}
          </span>
          <span className="flex flex-col gap-2.5 pb-2">
            <i className="h-3 w-3 rounded-full bg-primary" />
            <i className="h-3 w-3 rounded-full bg-primary" />
          </span>
          <span className="text-[62px] font-black leading-none tracking-wide text-stone-800 tabular-nums">
            {mm}
          </span>
        </div>
        <p className="mt-2.5 text-[11px] font-medium tracking-[0.22em] text-stone-400">
          {dateText}
        </p>
        <h1 className="mt-4 font-serif text-[27px] font-medium leading-[1.3] tracking-[0.02em] text-stone-800">
          别再从零写简历
        </h1>
        <p className="mt-2 text-[13px] leading-[1.9] tracking-[0.12em] text-stone-500">
          大学四年，你做的每件事都算数
        </p>
      </div>

      <div className="relative mt-3 flex flex-1 flex-col items-center justify-center">
        <HomeOrbit
          experiences={experiences.slice(0, 10)}
          featured={featured}
          matchedIds={matchedIds}
          onOpen={setDetail}
          onEmpty={() => setCategoryOpen(true)}
          onOpenFeatured={() => setCategoryOpen(true)}
          onStarContext={(event, exp) => setStarMenu({ x: event.clientX, y: event.clientY, exp })}
        />

        {loading ? (
          <p className="mt-1 text-xs text-stone-400">正在整理你的经历…</p>
        ) : featured ? (
          <button
            type="button"
            onClick={() => setDetail(featured)}
            className="mt-1 max-w-[440px] truncate rounded-full bg-white/70 px-4 py-1.5 text-xs text-stone-500 transition-colors hover:bg-white"
          >
            <span className="text-primary">展示中</span> · {featured.title}
          </button>
        ) : (
          <p className="mt-1 text-xs text-stone-400">点中间的加号，种下第一颗星星</p>
        )}

        {loadError && (
          <button
            type="button"
            onClick={load}
            className="mt-1 text-[11px] text-primary underline-offset-4 hover:underline"
          >
            {loadError}，点击重试
          </button>
        )}
      </div>

      <div className="mx-auto mt-4 w-full max-w-[560px]">
        <div className="relative">
          <svg
            className="absolute left-4 top-1/2 -translate-y-1/2 text-stone-400"
            width="17"
            height="17"
            viewBox="0 0 20 20"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="9" cy="9" r="6" stroke="currentColor" strokeWidth="1.7" />
            <path d="M13.5 13.5L17 17" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          </svg>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="搜索我的经历：竞赛、读书会、Python…"
            className="w-full rounded-full border border-primary/15 bg-white/90 py-2.5 pl-11 pr-11 text-sm text-stone-700 shadow-sm outline-none transition-colors placeholder:text-stone-400 focus:border-primary/40 focus:ring-2 focus:ring-primary/10"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="清空搜索"
              className="absolute right-4 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full bg-stone-200 text-[11px] text-stone-500 hover:bg-stone-300"
            >
              ×
            </button>
          )}
        </div>
        {keyword &&
          (matchedIds.size > 0 ? (
            <p className="mt-1.5 text-center text-[11px] text-stone-400">
              找到 {matchedIds.size} 条匹配经历，未匹配的星星已变淡
            </p>
          ) : (
            <div className="mt-2">
              <EmptyState
                size="sm"
                title="没有符合条件的经历"
                desc="试试换个关键词或清除筛选"
                actions={[{ label: '清除筛选', onClick: () => setSearch(''), variant: 'ghost' }]}
              />
            </div>
          ))}
      </div>

      {starMenu && (
        <div
          className="fixed z-[55] w-40 overflow-hidden rounded-xl border border-primary/10 bg-white py-1 shadow-lg"
          style={{ left: starMenu.x, top: starMenu.y }}
          onClick={(event) => event.stopPropagation()}
        >
          <p className="truncate px-3 py-1 text-[10px] text-stone-400">{starMenu.exp.title}</p>
          {featuredId === starMenu.exp.id ? (
            <p className="px-3 py-1.5 text-[12px] text-primary">当前展示中</p>
          ) : (
            <button
              type="button"
              onClick={() => {
                handleSelectFeatured(starMenu.exp.id)
                showSuccess('已设为展示中')
                setStarMenu(null)
              }}
              className="block w-full px-3 py-1.5 text-left text-[12px] text-stone-600 hover:bg-primary-light/40"
            >
              设为展示中
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setDetail(starMenu.exp)
              setStarMenu(null)
            }}
            className="block w-full px-3 py-1.5 text-left text-[12px] text-stone-600 hover:bg-primary-light/40"
          >
            查看这段经历
          </button>
        </div>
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
      {pickerOpen && (
        <FeaturedPicker
          experiences={experiences}
          featuredId={featuredId}
          onSelect={handleSelectFeatured}
          onClose={() => setPickerOpen(false)}
          onGoLibrary={() => {
            setPickerOpen(false)
            onNavigate('library')
          }}
        />
      )}
      {categoryOpen && (
        <CategoryPicker
          onClose={() => setCategoryOpen(false)}
          onPick={(category) => {
            setCategoryOpen(false)
            setFormCategory(category)
          }}
        />
      )}
      {formCategory && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-6">
          <button
            type="button"
            aria-label="关闭录入"
            onClick={() => setFormCategory('')}
            className="fixed inset-0 bg-stone-900/25"
          />
          <div className="relative my-4 w-full max-w-2xl">
            <ExperienceForm
              defaultCategory={formCategory}
              demo={demo}
              onCancel={() => setFormCategory('')}
              onSaved={handleSaved}
            />
          </div>
        </div>
      )}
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
      <PraiseModal
        experience={praise}
        onClose={() => setPraise(null)}
        onContinue={() => {
          setPraise(null)
          setCategoryOpen(true)
        }}
      />
    </div>
  )
}
