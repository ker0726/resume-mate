import { useEffect, useState } from 'react'
import {
  DEFAULT_MASK,
  HUGE_SIZE,
  backupFileName,
  buildBackupJson,
  buildExperiencesMarkdown,
  buildResumeMarkdown,
  byteSizeOf,
  collectLocalData,
  downloadText,
  experiencesFileName,
  resumeFileName
} from '../exportData.js'
import { showError, showInfo, showSuccess } from '../components/Toast.js'
import { clearAll, exportDatabaseFile, getDatabaseStats } from '../db.js'
import { apiFetch } from '../api.js'

const DB_TABLES = [
  { key: 'experiences', name: 'experiences', label: '经历' },
  { key: 'resumes', name: 'resumes', label: '简历' },
  { key: 'tags', name: 'tags', label: '标签' }
]

const FORMATS = [
  {
    key: 'backup',
    title: '完整备份（JSON）',
    desc: '导出经历、简历、标签的全部字段',
    hint: '换设备、重装前备份用'
  },
  {
    key: 'experiences',
    title: '经历清单（Markdown）',
    desc: '按类型分组，含情境 / 动作 / 结果 / 指标',
    hint: '可直接粘进 Word 或笔记'
  },
  {
    key: 'resume',
    title: '单份简历（Markdown）',
    desc: '目标名称、诊断四列表格、状态与备注',
    hint: '选择一份本地简历后导出'
  }
]

export default function SettingsPage({ onNavigate }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [activeFormat, setActiveFormat] = useState(null)
  const [mask, setMask] = useState(DEFAULT_MASK)
  const [words, setWords] = useState('')
  const [resumeId, setResumeId] = useState('')
  const [clearOpen, setClearOpen] = useState(false)
  const [deleteInput, setDeleteInput] = useState('')
  const [clearing, setClearing] = useState(false)
  const [dbStats, setDbStats] = useState(null)
  const [exportingDb, setExportingDb] = useState(false)
  const [ai, setAi] = useState(null)
  const [aiState, setAiState] = useState(null)
  const [aiKey, setAiKey] = useState('')
  const [aiSaving, setAiSaving] = useState(false)

  useEffect(() => {
    apiFetch('/api/ai')
      .then((info) => {
        setAi(info)
        setAiState('ready')
      })
      .catch(() => setAiState('failed'))
  }, [])

  const saveAiKey = async () => {
    const key = aiKey.trim()
    if (!key || aiSaving) return
    setAiSaving(true)
    try {
      const info = await apiFetch('/api/ai', { method: 'POST', body: { apiKey: key } })
      setAi((prev) => ({ ...prev, ...info }))
      setAiKey('')
      showSuccess('AI Key 已保存，可以直接用 AI 功能了')
    } catch (err) {
      showError(err.message || '保存失败，请稍后重试')
    } finally {
      setAiSaving(false)
    }
  }

  useEffect(() => {
    getDatabaseStats()
      .then((stats) => setDbStats(stats))
      .catch(() => setDbStats(null))
  }, [])

  useEffect(() => {
    collectLocalData()
      .then((result) => setData(result))
      .catch(() => {
        setData({ rm_experiences: [], rm_resumes: [], rm_tags: [] })
        showError('数据读取失败，请刷新页面后重试')
      })
      .finally(() => setLoading(false))
  }, [])

  const counts = {
    experiences: data?.rm_experiences?.length || 0,
    resumes: data?.rm_resumes?.length || 0,
    tags: data?.rm_tags?.length || 0
  }

  const canExport = (key) => {
    if (key === 'backup') return counts.experiences + counts.resumes + counts.tags > 0
    if (key === 'experiences') return counts.experiences > 0
    return counts.resumes > 0
  }

  const openExport = (key) => {
    setActiveFormat(key)
    setMask(DEFAULT_MASK)
    setWords('')
    setResumeId(data?.rm_resumes?.[0]?.id || '')
  }

  const handleExport = () => {
    if (!activeFormat || !data) return
    // 脱敏只作用于导出副本，数据库原始数据不变
    const options = {
      ...mask,
      customWords: words
        .split('\n')
        .map((item) => item.trim())
        .filter(Boolean)
    }

    try {
      let content = ''
      let filename = ''
      let mime = 'text/markdown;charset=utf-8'

      if (activeFormat === 'backup') {
        content = buildBackupJson(data, options)
        filename = backupFileName()
        mime = 'application/json;charset=utf-8'
      } else if (activeFormat === 'experiences') {
        content = buildExperiencesMarkdown(data, options)
        filename = experiencesFileName()
      } else {
        const resume = (data.rm_resumes || []).find((item) => item.id === resumeId)
        if (!resume) {
          showError('请选择要导出的简历')
          return
        }
        content = buildResumeMarkdown(resume, options)
        filename = resumeFileName(resume.targetName)
      }

      if (byteSizeOf(content) > HUGE_SIZE) {
        showInfo('数据较大，导出可能需要几秒，请稍候…')
      }

      downloadText(filename, content, mime)
      showSuccess(`已导出 ${filename}`)
      setActiveFormat(null)
    } catch (err) {
      showError(err.message || '数据读取失败，请刷新页面后重试')
    }
  }

  const toggle = (key) => setMask((prev) => ({ ...prev, [key]: !prev[key] }))

  // 导出真实 .db 文件：由 db.js 直接导出 SQLite 二进制，页面不碰 SQL
  const handleExportDb = async () => {
    if (exportingDb) return
    setExportingDb(true)
    try {
      const result = await exportDatabaseFile()
      showSuccess(`已导出 ${result.fileName}`)
    } catch (err) {
      showError(err.message || '导出失败，请刷新页面后重试')
    } finally {
      setExportingDb(false)
    }
  }

  // 清空：先自动下载完整备份，再清空本地数据（三重确认在界面上）
  const handleClearAll = async () => {
    if (deleteInput !== 'DELETE' || clearing) return
    setClearing(true)
    try {
      const fresh = await collectLocalData()
      const backup = buildBackupJson(fresh, DEFAULT_MASK)
      downloadText(backupFileName(), backup, 'application/json;charset=utf-8')
      await clearAll()
      getDatabaseStats()
        .then((stats) => setDbStats(stats))
        .catch(() => setDbStats(null))
      showSuccess('已清空全部本地数据，备份已自动下载')
      setClearOpen(false)
      setDeleteInput('')
      onNavigate?.('home')
    } catch (err) {
      showError(err.message || '清空失败，请刷新页面后重试')
    } finally {
      setClearing(false)
    }
  }

  return (
    <div>
      <h1 className="font-serif text-[22px] font-medium tracking-[0.02em] text-stone-800">设置</h1>
      <p className="mt-1 text-sm text-stone-500">
        数据都保存在这台设备的浏览器里，下面可以把它们带走。
      </p>

      <div className="mt-5 rounded-3xl border border-white/80 bg-white/85 p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-stone-700">数据管理</h2>
          <span className="text-[11px] text-stone-400">
            {loading
              ? '正在读取…'
              : `${counts.experiences} 条经历 · ${counts.resumes} 份简历 · ${counts.tags} 个标签`}
          </span>
        </div>

        <ul className="mt-3 space-y-2">
          {FORMATS.map((format) => {
            const enabled = !loading && canExport(format.key)
            return (
              <li
                key={format.key}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/10 bg-white px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-stone-700">{format.title}</p>
                  <p className="mt-0.5 text-[11px] text-stone-400">
                    {format.desc} · {format.hint}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openExport(format.key)}
                  disabled={!enabled}
                  title={enabled ? '' : '暂无可导出的数据'}
                  className="rounded-full bg-primary px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-primary-dark disabled:cursor-not-allowed disabled:bg-stone-300"
                >
                  导出
                </button>
              </li>
            )
          })}
        </ul>
      </div>

      <div className="mt-5 rounded-3xl border border-white/80 bg-white/85 p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-stone-700">AI 服务</h2>
          <span className="text-[11px] text-stone-400">
            {aiState === null ? '读取中…' : ai?.configured ? `已配置 ${ai.keyHint || ''}` : '未配置'}
          </span>
        </div>
        <p className="mt-1 text-xs text-stone-500">
          诊断、AI 改简历、用 AI 填充并导出都依赖一个兼容 OpenAI 的接口 Key。Key 只保存在这台设备上，不会上传。
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            type="password"
            value={aiKey}
            onChange={(event) => setAiKey(event.target.value)}
            placeholder={ai?.configured ? '已配置，如需更换请粘贴新 Key' : '粘贴 API Key，如 sk-...'}
            className="min-w-0 flex-1 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs text-stone-700 outline-none focus:border-primary/50"
          />
          <button
            type="button"
            onClick={saveAiKey}
            disabled={aiSaving || !aiKey.trim()}
            className="rounded-full bg-primary px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-primary-dark disabled:cursor-not-allowed disabled:bg-stone-300"
          >
            {aiSaving ? '保存中…' : '保存 Key'}
          </button>
        </div>
        <p className="mt-2 text-[11px] text-stone-400">
          模型 {ai?.model || 'qwen3.8-max'} · 保存后立刻生效，无需重启
        </p>
      </div>

      <div className="mt-5 rounded-3xl border border-white/80 bg-white/85 p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-stone-700">数据库信息</h2>
          <span className="text-[11px] text-stone-400">SQLite · resumemate.db</span>
        </div>
        <p className="mt-1 text-xs text-stone-500">
          数据保存在本地 SQLite 数据库里，三张表如下。导出的 .db 是标准 SQLite 文件，可用 DB Browser for SQLite 打开核对。
        </p>

        <ul className="mt-3 grid grid-cols-3 gap-2">
          {DB_TABLES.map((table) => (
            <li
              key={table.key}
              className="rounded-2xl border border-primary/10 bg-white px-3 py-2 text-center"
            >
              <p className="font-mono text-[11px] text-stone-400">{table.name}</p>
              <p className="mt-0.5 text-sm font-medium text-stone-700">
                {dbStats?.failed ? '读取失败' : dbStats ? `${dbStats[table.key]} 行` : '读取中…'}
              </p>
              <p className="mt-0.5 text-[11px] text-stone-400">{table.label}</p>
            </li>
          ))}
        </ul>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-stone-400">
            {dbStats?.failed
              ? '数据库读取失败，请刷新页面后重试'
              : dbStats
                ? `文件大小约 ${(dbStats.sizeBytes / 1024).toFixed(1)} KB`
                : '正在读取数据库…'}
          </span>
          <button
            type="button"
            onClick={handleExportDb}
            disabled={exportingDb || !dbStats || dbStats.failed}
            className="rounded-full border border-primary/20 px-4 py-1.5 text-xs text-primary transition-colors hover:bg-primary-light/40 disabled:cursor-not-allowed disabled:border-stone-200 disabled:text-stone-300"
          >
            {exportingDb ? '导出中…' : '导出 .db 文件'}
          </button>
        </div>
      </div>

      <div className="mt-5 rounded-3xl border border-white/80 bg-white/85 p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-stone-700">隐私说明</h2>
        <p className="mt-1 text-xs text-stone-500">
          用短句说明数据存在哪里、AI 会看到什么、你可以随时做什么。
        </p>
        <button
          type="button"
          onClick={() => onNavigate?.('privacy')}
          className="mt-3 rounded-full border border-primary/20 px-4 py-1.5 text-xs text-primary transition-colors hover:bg-primary-light/40"
        >
          查看隐私说明
        </button>
      </div>

      <div className="mt-5 rounded-3xl border border-red-200 bg-red-50/70 p-5">
        <h2 className="text-sm font-semibold text-red-600">危险区域</h2>
        <p className="mt-1 text-xs text-red-500/90">
          清空「本地数据」模块里的全部经历、简历和标签，操作不可恢复。清空前会自动下载一份完整备份。
        </p>
        <button
          type="button"
          onClick={() => setClearOpen(true)}
          className="mt-3 rounded-full border border-red-300 bg-white px-4 py-1.5 text-xs text-red-600 transition-colors hover:bg-red-50"
        >
          清空全部数据
        </button>
      </div>

      {activeFormat && (
        <div className="fixed inset-0 z-40 flex items-center justify-center px-4">
          <button
            type="button"
            aria-label="关闭"
            onClick={() => setActiveFormat(null)}
            className="absolute inset-0 bg-stone-900/25"
          />
          <div className="relative w-full max-w-md rounded-3xl border border-white/80 bg-[#FFFBF2] p-6 shadow-xl">
            <h3 className="text-base font-semibold text-stone-800">导出前脱敏（可选）</h3>
            <p className="mt-1 text-[11px] text-stone-400">
              脱敏只影响这次导出的副本，不会改动已保存的数据。
            </p>

            <label className="mt-4 flex items-start gap-2 text-sm text-stone-600">
              <input
                type="checkbox"
                checked={mask.hideContacts}
                onChange={() => toggle('hideContacts')}
                className="mt-0.5 accent-primary"
              />
              <span>
                隐藏联系方式
                <span className="mt-0.5 block text-[11px] text-stone-400">
                  手机号、邮箱、微信号替换为「已隐藏」
                </span>
              </span>
            </label>

            <label className="mt-3 flex items-start gap-2 text-sm text-stone-600">
              <input
                type="checkbox"
                checked={mask.hideOrgs}
                onChange={() => toggle('hideOrgs')}
                className="mt-0.5 accent-primary"
              />
              <span>
                隐藏公司 / 组织全称
                <span className="mt-0.5 block text-[11px] text-stone-400">
                  按「某某公司 / 某某大学」等后缀规则替换为「某公司 / 某大学」
                </span>
              </span>
            </label>

            <label className="mt-3 flex items-start gap-2 text-sm text-stone-600">
              <input
                type="checkbox"
                checked={mask.hideNames}
                onChange={() => toggle('hideNames')}
                className="mt-0.5 accent-primary"
              />
              <span>
                隐藏人名
                <span className="mt-0.5 block text-[11px] text-stone-400">
                  不做智能识别，按下面填写的词精确替换
                </span>
              </span>
            </label>

            {mask.hideNames && (
              <textarea
                value={words}
                onChange={(event) => setWords(event.target.value)}
                rows={3}
                placeholder={'一行一个，如：\n张老师\n李同学'}
                className="mt-2 w-full resize-none rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs text-stone-700 outline-none focus:border-primary/50"
              />
            )}

            {activeFormat === 'resume' && (
              <label className="mt-3 block text-xs text-stone-500">
                选择简历
                <select
                  value={resumeId}
                  onChange={(event) => setResumeId(event.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm text-stone-700 outline-none focus:border-primary/50"
                >
                  {(data?.rm_resumes || []).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.targetName || '未命名目标'}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setActiveFormat(null)}
                className="rounded-full px-4 py-2 text-sm text-stone-500 transition-colors hover:bg-white"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleExport}
                className="rounded-full bg-primary px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-dark"
              >
                下载
              </button>
            </div>
          </div>
        </div>
      )}

      {clearOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center px-4">
          <button
            type="button"
            aria-label="关闭"
            onClick={() => setClearOpen(false)}
            className="absolute inset-0 bg-stone-900/30"
          />
          <div className="relative w-full max-w-md rounded-3xl border border-red-200 bg-[#FFFBF2] p-6 shadow-xl">
            <h3 className="text-base font-semibold text-red-600">清空全部数据</h3>
            <p className="mt-2 text-sm text-stone-600">
              将删除 {counts.experiences} 条经历、{counts.resumes} 份简历，不可恢复。
            </p>
            <p className="mt-1 text-[11px] text-stone-400">
              确认后会先自动下载一份完整备份（未脱敏），再清空数据。仅影响「本地数据」模块。
            </p>

            <label className="mt-4 block text-xs text-stone-500">
              请输入 DELETE 以确认
              <input
                value={deleteInput}
                onChange={(event) => setDeleteInput(event.target.value)}
                placeholder="DELETE"
                className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm tracking-widest text-stone-700 outline-none focus:border-red-300"
              />
            </label>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setClearOpen(false)}
                className="rounded-full px-4 py-2 text-sm text-stone-500 transition-colors hover:bg-white"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleClearAll}
                disabled={deleteInput !== 'DELETE' || clearing}
                className="rounded-full bg-red-500 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-red-600 disabled:cursor-not-allowed disabled:bg-stone-300"
              >
                {clearing ? '清空中…' : '确认清空'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
