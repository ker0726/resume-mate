import { lazy, Suspense, useEffect, useState } from 'react'
import AuthPage from './pages/AuthPage.jsx'
import HomePage from './pages/HomePage.jsx'
import TomatoBackground from './components/TomatoBackground.jsx'
import OfflineBanner from './components/OfflineBanner.jsx'
import TutorialModal from './components/TutorialModal.jsx'
import { DEMO_EXPERIENCES } from './demoData.js'
import { TomatoIcon } from './components/TomatoArt.jsx'
import { showInfo } from './components/Toast.js'
import { rescheduleReminders, setReminderViewHandler } from './reminders.js'
import { apiFetch } from './api.js'
import { getUiState, setUiState } from './db.js'

// 非首屏页面按需加载：首屏只下载首页所需代码，弱网下打开更快
const ExperienceLibrary = lazy(() => import('./pages/ExperienceLibrary.jsx'))
const DiagnosePage = lazy(() => import('./pages/DiagnosePage.jsx'))
const ProfilePage = lazy(() => import('./pages/ProfilePage.jsx'))
const SettingsPage = lazy(() => import('./pages/SettingsPage.jsx'))
const PrivacyPage = lazy(() => import('./pages/PrivacyPage.jsx'))
const ResumesPage = lazy(() => import('./pages/ResumesPage.jsx'))
const AdminPage = lazy(() => import('./pages/AdminPage.jsx'))
const LocalDataPage = lazy(() => import('./pages/LocalDataPage.jsx'))

// 页面切换时的轻量占位，避免出现空白
function PageFallback() {
  return (
    <div className="mt-4 space-y-2">
      <div className="h-3 w-1/3 animate-pulse rounded bg-stone-200/70" />
      <div className="h-2.5 w-2/3 animate-pulse rounded bg-stone-200/60" />
      <p className="pt-1 text-center text-[10px] text-stone-400">正在打开…</p>
    </div>
  )
}

const navItems = [
  { key: 'library', label: '经历库', desc: '录入与管理你的经历素材' },
  { key: 'generate', label: '生成简历', desc: '选择场景，按 JD 生成诊断表' },
  { key: 'resumes', label: '我的简历', desc: '历史生成记录' },
  { key: 'local', label: '本地数据', desc: '浏览器本地存储 CRUD 演示' },
  { key: 'profile', label: '我的', desc: '个人信息与证件照' },
  { key: 'settings', label: '设置', desc: '数据管理与隐私说明' },
  { key: 'privacy', label: '隐私说明', desc: '数据存在哪里，AI 会看到什么' },
  { key: 'admin', label: '管理后台', desc: '用户与内容管理', adminOnly: true }
]

const DEMO_USER = { id: 0, nickname: '演示同学', role: 'user', created_at: '' }

function MenuIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path
        d="M2.5 4.5h13M2.5 9h13M2.5 13.5h13"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

export default function App() {
  const [demo] = useState(() => {
    // GitHub Pages 纯静态托管没有后端，自动进入演示模式；Render 上的完整版走真实登录
    const staticHost = /\.github\.io$/i.test(window.location.hostname)
    return staticHost || new URLSearchParams(window.location.search).get('demo') === '1'
  })
  const [user, setUser] = useState(demo ? DEMO_USER : null)
  const [demoExperiences, setDemoExperiences] = useState(DEMO_EXPERIENCES)
  const [checking, setChecking] = useState(!demo)
  const [active, setActive] = useState(() =>
    window.location.pathname.replace(/\/+$/, '').endsWith('/privacy') ? 'privacy' : 'home'
  )
  const [navOpen, setNavOpen] = useState(false)
  // 演示模式下按住 Shift 点击角标可切换成"模拟失败"
  const [demoFail, setDemoFail] = useState(false)
  const [tutorialOpen, setTutorialOpen] = useState(false)

  // 首次登录自动弹一次新手教学
  useEffect(() => {
    if (!user) return
    let cancelled = false
    getUiState('tutorial_seen')
      .then((seen) => {
        if (!cancelled && !seen) setTutorialOpen(true)
      })
      .catch(() => {
        if (!cancelled) setTutorialOpen(true)
      })
    return () => {
      cancelled = true
    }
  }, [user])

  const closeTutorial = () => {
    setTutorialOpen(false)
    // 隐私模式下写不进去也不影响使用
    setUiState('tutorial_seen', '1')
  }

  useEffect(() => {
    if (demo) return
    let cancelled = false
    apiFetch('/api/auth/me')
      .then((data) => {
        if (!cancelled) setUser(data.user)
      })
      .catch(() => {
        if (!cancelled) setUser(null)
      })
      .finally(() => {
        if (!cancelled) setChecking(false)
      })
    return () => {
      cancelled = true
    }
  }, [demo])

  // 登录后恢复提醒队列：刷新页面时重新校准定时器
  useEffect(() => {
    if (!user || demo) return
    setReminderViewHandler(() => setActive('resumes'))
    rescheduleReminders().catch(() => {})
  }, [user, demo])

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' })
    } catch {
      // 退出失败也回到登录页
    }
    setUser(null)
    setNavOpen(false)
    setActive('home')
  }

  const go = (key) => {
    setActive(key)
    setNavOpen(false)
  }

  // 演示模式角标：普通点击给提示，Shift 点击切换模拟失败
  const handleBadgeClick = (event) => {
    if (!event.shiftKey) {
      showInfo('按住 Shift 点击「演示模式」角标，可切换模拟失败')
      return
    }
    setDemoFail((prev) => {
      const next = !prev
      showInfo(next ? '已开启模拟失败：下次诊断会返回网络错误' : '已恢复演示模式：诊断使用预置结果')
      return next
    })
  }

  const current = navItems.find((item) => item.key === active)
  const visibleNav = navItems.filter((item) => !item.adminOnly || user?.role === 'admin')

  return (
    <div className="relative h-full overflow-hidden">
      <TomatoBackground />

      <div className="relative z-10 h-full">
        {checking ? (
          <div className="flex h-full items-center justify-center text-sm text-stone-400">
            正在验证登录状态…
          </div>
        ) : !user ? (
          <AuthPage onSuccess={setUser} />
        ) : (
          <div className="flex h-full flex-col">
            <header className="flex shrink-0 items-center justify-between px-6 py-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setNavOpen(true)}
                  aria-label="打开导航"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/80 text-stone-500 shadow-sm ring-1 ring-primary/10 transition-colors hover:bg-white hover:text-primary"
                >
                  <MenuIcon />
                </button>
                <button
                  type="button"
                  onClick={() => go('home')}
                  className="flex items-center gap-2 rounded-full px-2 py-1 transition-colors hover:bg-white/60"
                >
                  <TomatoIcon size={24} />
                  <span className="text-sm font-semibold tracking-wide text-stone-700">
                    ResumeMate
                  </span>
                </button>
              </div>
              <span className="flex items-center gap-2">
                {demo && (
                  <button
                    type="button"
                    onClick={handleBadgeClick}
                    title="按住 Shift 点击可切换「模拟失败」"
                    className={`rounded-full px-2.5 py-1 text-[10px] ring-1 transition-colors ${
                      demoFail
                        ? 'bg-red-100 text-red-600 ring-red-200'
                        : 'bg-amber-100 text-amber-700 ring-amber-200'
                    }`}
                  >
                    {demoFail ? '演示模式 · 模拟失败' : '演示模式'}
                  </button>
                )}
                <span className="text-xs text-stone-400">{user.nickname}</span>
              </span>
            </header>

            <OfflineBanner />

            <main className="flex-1 overflow-y-auto">
              {active === 'home' ? (
                <HomePage
                  demo={demo}
                  userId={user.id}
                  nickname={user.nickname}
                  onNavigate={go}
                  onOpenTutorial={() => setTutorialOpen(true)}
                  demoExperiences={demoExperiences}
                  onDemoExperiencesChange={setDemoExperiences}
                />
              ) : (
                <div className="mx-auto max-w-5xl px-8 pb-12 pt-1">
                  <Suspense fallback={<PageFallback />}>
                  {active === 'library' ? (
                    <ExperienceLibrary
                      demo={demo}
                      demoExperiences={demoExperiences}
                      onDemoExperiencesChange={setDemoExperiences}
                    />
                  ) : active === 'generate' ? (
                    <DiagnosePage
                      demo={demo}
                      demoFail={demoFail}
                      demoExperiences={demoExperiences}
                      onDemoExperiencesChange={setDemoExperiences}
                    />
                  ) : active === 'profile' ? (
                    <ProfilePage demo={demo} nickname={user.nickname} />
                  ) : active === 'settings' ? (
                    <SettingsPage onNavigate={go} />
                  ) : active === 'privacy' ? (
                    <PrivacyPage onBack={() => go('settings')} />
                  ) : active === 'resumes' ? (
                    <ResumesPage demo={demo} onNavigate={go} />
                  ) : active === 'local' ? (
                    <LocalDataPage />
                  ) : active === 'admin' ? (
                    <AdminPage nickname={user.nickname} />
                  ) : (
                    <>
                      <h1 className="text-xl font-semibold text-stone-800">{current.label}</h1>
                      <p className="mt-1 text-sm text-stone-500">{current.desc}</p>
                      <div className="mt-6 rounded-2xl border border-white/80 bg-white/85 p-8 shadow-sm">
                        <p className="text-sm text-stone-500">
                          此模块尚未实现，将在后续步骤中逐步补齐。
                        </p>
                      </div>
                    </>
                  )}
                  </Suspense>
                </div>
              )}
            </main>
          </div>
        )}
      </div>

      {user && (
        <TutorialModal open={tutorialOpen} onClose={closeTutorial} />
      )}

      {user && (
        <div
          className={`fixed inset-0 z-40 ${navOpen ? '' : 'pointer-events-none'}`}
          aria-hidden={!navOpen}
        >
          <button
            type="button"
            aria-label="关闭导航"
            onClick={() => setNavOpen(false)}
            className={`absolute inset-0 bg-stone-900/20 transition-opacity duration-300 ${
              navOpen ? 'opacity-100' : 'opacity-0'
            }`}
          />
          <aside
            className={`absolute left-0 top-0 flex h-full w-64 flex-col bg-[#FFFBF2] px-4 py-6 shadow-xl transition-transform duration-300 ${
              navOpen ? 'translate-x-0' : '-translate-x-full'
            }`}
          >
            <div className="flex items-center justify-between px-2">
              <button
                type="button"
                onClick={() => go('home')}
                className="flex items-center gap-2"
              >
                <TomatoIcon size={26} />
                <span className="text-base font-semibold tracking-wide text-primary">ResumeMate</span>
              </button>
              <button
                type="button"
                onClick={() => setNavOpen(false)}
                aria-label="收起导航"
                className="flex h-8 w-8 items-center justify-center rounded-full text-stone-400 transition-colors hover:bg-white hover:text-stone-600"
              >
                <CloseIcon />
              </button>
            </div>

            <nav className="mt-8 space-y-1">
              {visibleNav.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => go(item.key)}
                  className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm transition-colors ${
                    active === item.key
                      ? 'bg-primary-light font-medium text-primary'
                      : 'text-stone-600 hover:bg-white/80'
                  }`}
                >
                  <TomatoIcon size={20} muted={active !== item.key} />
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>

            <div className="mt-auto border-t border-primary/10 pt-4">
              <div className="px-2 text-sm font-medium text-stone-700">{user.nickname}</div>
              {demo ? (
                <div className="mt-1 px-2 text-[11px] text-amber-600">演示模式 · 不调用接口</div>
              ) : (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="mt-1 px-2 text-[11px] text-stone-400 transition-colors hover:text-stone-600"
                >
                  退出登录
                </button>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  )
}
