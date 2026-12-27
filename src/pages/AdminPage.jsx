import { useEffect, useState } from 'react'
import { apiFetch } from '../api.js'
import AdminUsers from './admin/AdminUsers.jsx'
import AdminExperiences from './admin/AdminExperiences.jsx'
import AdminTemplates from './admin/AdminTemplates.jsx'
import AdminResumes from './admin/AdminResumes.jsx'

const TABS = [
  { key: 'overview', label: '概览' },
  { key: 'users', label: '用户账号' },
  { key: 'experiences', label: '全部经历' },
  { key: 'templates', label: '简历模板' },
  { key: 'resumes', label: '诊断记录' }
]

const STAT_META = [
  { key: 'users', label: '注册用户' },
  { key: 'experiences', label: '经历总数' },
  { key: 'resumes', label: '诊断记录' },
  { key: 'templates', label: '用户模板' },
  { key: 'baseTemplates', label: '基础模板' },
  { key: 'photos', label: '证件照' }
]

export default function AdminPage({ nickname }) {
  const [tab, setTab] = useState('overview')
  const [overview, setOverview] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    apiFetch('/api/admin/overview')
      .then((data) => {
        if (!cancelled) setOverview(data.overview)
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || '加载概览失败')
      })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="font-serif text-[22px] font-medium tracking-[0.02em] text-stone-800">管理后台</h1>
          <p className="mt-1 text-sm text-stone-500">
            管理用户账号与站内内容，管理员 {nickname || 'admin'} 拥有全部权限。
          </p>
        </div>
        {error && <span className="text-xs text-red-500">{error}</span>}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`rounded-full px-3.5 py-1.5 text-xs transition-colors ${
              tab === item.key
                ? 'bg-primary text-white'
                : 'bg-white/80 text-stone-600 hover:bg-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="mt-4 rounded-2xl border border-white/80 bg-white/85 p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-stone-800">数据概览</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {STAT_META.map((item) => (
              <div key={item.key} className="rounded-2xl bg-primary-light/25 px-3 py-3">
                <p className="text-lg font-semibold text-primary">
                  {overview ? overview[item.key] ?? 0 : '—'}
                </p>
                <p className="mt-0.5 text-[11px] text-stone-500">{item.label}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-[11px] leading-relaxed text-stone-400">
            提示：删除用户会同时清理其经历、诊断记录与上传文件；管理员账号受保护，不能在后台删除或禁用。
          </p>
        </div>
      )}

      {tab === 'users' && <AdminUsers />}
      {tab === 'experiences' && <AdminExperiences />}
      {tab === 'templates' && <AdminTemplates />}
      {tab === 'resumes' && <AdminResumes />}
    </div>
  )
}
