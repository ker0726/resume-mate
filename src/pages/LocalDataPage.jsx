import { useState } from 'react'
import LocalExperiences from './local/LocalExperiences.jsx'
import LocalResumes from './local/LocalResumes.jsx'

const TABS = [
  { key: 'experiences', label: '经历库' },
  { key: 'resumes', label: '我的简历' }
]

export default function LocalDataPage() {
  const [tab, setTab] = useState('experiences')

  return (
    <div>
      <h1 className="font-serif text-[22px] font-medium tracking-[0.02em] text-stone-800">本地数据（Demo）</h1>
      <p className="mt-1 text-sm text-stone-500">
        这一块用浏览器本地存储保存数据，刷新不丢；与登录后的后端经历库相互独立。
      </p>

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

      {tab === 'experiences' ? <LocalExperiences /> : <LocalResumes />}
    </div>
  )
}
