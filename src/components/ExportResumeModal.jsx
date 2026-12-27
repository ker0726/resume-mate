import { useEffect, useMemo, useRef, useState } from 'react'
import { apiFetch, API_BASE, fileUrl } from '../api.js'
import { getTemplateStyle, TEMPLATE_STYLES } from '../templateStyles.js'
import { renderResumeHtml } from '../resumeRender.js'
import TemplateThumb from './TemplateThumb.jsx'
import { showError, showSuccess } from './Toast.js'

// 取二进制响应（富样式填充后的 .docx），失败时按 JSON 里的中文错误提示
const postForFile = async (path, payload) => {
  const response = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  })
  if (!response.ok) {
    let message = '生成失败，请稍后重试'
    try {
      const data = await response.json()
      message = data?.error || message
    } catch {
      /* 响应不是 JSON 时用兜底文案 */
    }
    throw new Error(message)
  }
  return response.blob()
}

const saveBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

const cleanName = (value) => String(value || '我的简历').replace(/[\\/:*?"<>|]/g, '')

export default function ExportResumeModal({ resumeId, targetName, demo, onClose }) {
  const [baseTemplates, setBaseTemplates] = useState([])
  const [myTemplates, setMyTemplates] = useState([])
  const [selected, setSelected] = useState(null)
  const [mineId, setMineId] = useState('')
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState(false)
  const [pendingDelete, setPendingDelete] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [satisfied, setSatisfied] = useState(null)
  const [notes, setNotes] = useState('')
  const [savingSatisfaction, setSavingSatisfaction] = useState(false)
  const fileRef = useRef(null)

  useEffect(() => {
    if (demo) {
      setLoading(false)
      return
    }
    apiFetch('/api/templates')
      .then((data) => {
        const base = data.base || []
        setBaseTemplates(base)
        setMyTemplates(data.templates || [])
        if (base[0]) setSelected(base[0])
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [demo])

  // 按场景分组，每组 3 套版式；管理员自建的模板归到「其他模板」
  const groups = useMemo(() => {
    const map = new Map()
    baseTemplates.forEach((item) => {
      const scene = TEMPLATE_STYLES[item.id] ? item.scene : '其他模板'
      if (!map.has(scene)) map.set(scene, [])
      map.get(scene).push(item)
    })
    return [...map.entries()]
  }, [baseTemplates])

  const mineTemplate = useMemo(
    () => myTemplates.find((item) => String(item.id) === String(mineId)) || null,
    [myTemplates, mineId]
  )
  // 保样式填充支持 Word 和 Excel 两种模板
  const mineExt = (/\.(docx|xlsx)$/i.exec(mineTemplate?.name || '') || [])[1]?.toLowerCase() || ''
  const mineSupported = !mineTemplate || Boolean(mineExt)

  const activeStyle = useMemo(() => {
    if (mineId) {
      return { ...getTemplateStyle('', '#C9432E'), label: '我的模板' }
    }
    if (!selected) return getTemplateStyle('', '#C9432E')
    return { ...getTemplateStyle(selected.id, selected.accent), label: selected.name }
  }, [selected, mineId])

  const previewHtml = useMemo(
    () =>
      result && !result.filled
        ? renderResumeHtml({ resume: result.resume, style: activeStyle, withToolbar: false })
        : '',
    [result, activeStyle]
  )

  const handleUpload = async (file) => {
    if (!file) return
    setUploading(true)
    try {
      const body = new FormData()
      body.append('file', file)
      const data = await apiFetch('/api/templates', { method: 'POST', body })
      setMyTemplates(data.templates || [])
      const latest = (data.templates || [])[0]
      if (latest) {
        setMineId(String(latest.id))
        setSelected(null)
        setResult(null)
      }
      showSuccess('模板已上传，会按这份模板的结构填充')
    } catch (err) {
      showError(err.message || '模板上传失败')
    } finally {
      setUploading(false)
    }
  }

  const removeTemplate = async () => {
    if (!pendingDelete) return
    setDeleting(true)
    try {
      const data = await apiFetch(`/api/templates/${pendingDelete.id}`, { method: 'DELETE' })
      setMyTemplates(data.templates || [])
      if (String(mineId) === String(pendingDelete.id)) {
        setMineId('')
        setResult(null)
      }
      showSuccess('模板已删除')
    } catch (err) {
      showError(err.message || '删除失败，请稍后重试')
    } finally {
      setDeleting(false)
      setPendingDelete(null)
    }
  }

  const generate = async (revisionNotes = '') => {
    if (demo) {
      setError('演示模式下不调用 AI 填充')
      return
    }
    if (!resumeId) {
      setError('没有找到可导出的简历记录')
      return
    }
    if (mineId && !mineSupported) {
      setError('这份模板不是 .docx / .xlsx，无法在保留原排版的前提下填内容，请上传 Word 或 Excel 模板')
      return
    }
    setGenerating(true)
    setError('')
    const extra = revisionNotes ? { revision_notes: revisionNotes } : {}
    try {
      if (mineId) {
        // 用我的模板：后端直接在这份文件里填字，颜色、字体、排版都不改
        const blob = await postForFile(`/api/resumes/${resumeId}/export-file`, {
          user_template_id: Number(mineId),
          ...extra
        })
        const ext = mineExt || 'docx'
        saveBlob(blob, `简历-${cleanName(targetName)}.${ext}`)
        setResult({ filled: true, ext, template: { name: mineTemplate?.name || '我的模板' } })
        showSuccess(revisionNotes ? '已按你的意见重新生成并下载' : '已按你的模板填充，配色与排版保持原样')
        return
      }
      const data = await apiFetch(`/api/resumes/${resumeId}/export`, {
        method: 'POST',
        body: JSON.stringify({
          base_template_id: selected?.id || '',
          user_template_id: null,
          ...extra
        })
      })
      setResult({
        ...data,
        resume: { ...data.resume, photo: fileUrl(data.resume?.photo) }
      })
    } catch (err) {
      setError(err.message || '生成失败，请稍后重试')
      showError(err.message || '生成失败，请稍后重试')
    } finally {
      setGenerating(false)
    }
  }

  // 生成后收集满意度：不满意时把用户的具体要求存下来，并按意见重新生成
  const submitSatisfaction = async (value) => {
    if (!value) {
      setSatisfied('unsatisfied')
      return
    }
    setSatisfied('satisfied')
    if (demo || !resumeId) return
    setSavingSatisfaction(true)
    try {
      await apiFetch(`/api/resumes/${resumeId}/satisfaction`, {
        method: 'POST',
        body: JSON.stringify({ satisfied: true })
      })
      showSuccess('已记录，祝你投递顺利')
    } catch (err) {
      showError(err.message || '记录失败，可稍后再试')
    } finally {
      setSavingSatisfaction(false)
    }
  }

  const regenerateWithNotes = () => {
    const text = notes.trim()
    if (!text) {
      setError('先写下希望改的地方，例如「亮点 2 再具体一点」')
      return
    }
    setError('')
    setSatisfied('unsatisfied')
    generate(text)
  }

  const openWindow = () => {
    if (!result || result.filled) return
    // 用 Blob 地址打开，避免 document.write 在新标签页里被拦成空白页
    const html = renderResumeHtml({ resume: result.resume, style: activeStyle, withToolbar: true })
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }))
    const win = window.open(url, '_blank')
    if (!win) {
      URL.revokeObjectURL(url)
      showError('浏览器拦截了新窗口，已改为下载 Word 文件')
      downloadWord()
      return
    }
    win.focus()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  }

  const downloadWord = () => {
    if (!result || result.filled) return
    const html = renderResumeHtml({ resume: result.resume, style: activeStyle, withToolbar: false })
    const blob = new Blob([html], { type: 'application/msword;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `简历-${cleanName(targetName || result.resume.name)}.doc`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    showSuccess('已下载，可直接用 Word 打开')
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-6">
      <button
        type="button"
        aria-label="关闭导出"
        onClick={onClose}
        className="fixed inset-0 bg-stone-900/30"
      />
      <div className="relative my-4 w-full max-w-3xl rounded-2xl border border-primary/10 bg-[#FFFBF2] p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-serif text-lg font-medium text-stone-800">导出正式简历</h2>
            <p className="mt-1 text-[11px] leading-relaxed text-stone-500">
              6 类场景共 18 套版式，选一套或用你自己的模板，AI 会把诊断结论和经历填进对应栏目。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="flex h-7 w-7 items-center justify-center rounded-full text-stone-400 hover:bg-white hover:text-stone-600"
          >
            ×
          </button>
        </div>

        {loading ? (
          <p className="mt-5 text-[11px] text-stone-400">正在读取模板…</p>
        ) : (
          <>
            <div className="mt-4 max-h-[46vh] space-y-3 overflow-y-auto pr-1">
              {groups.map(([scene, items]) => (
                <div key={scene}>
                  <p className="text-[10px] tracking-[0.16em] text-stone-400">{scene}</p>
                  <div className="mt-1.5 grid grid-cols-3 gap-2.5">
                    {items.map((item) => {
                      const style = getTemplateStyle(item.id, item.accent)
                      const active = !mineId && selected?.id === item.id
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setSelected(item)
                            setMineId('')
                            setResult(null)
                          }}
                          className={`group rounded-lg border p-1.5 text-left transition-colors ${
                            active
                              ? 'border-primary/60 bg-primary-light/25'
                              : 'border-primary/10 bg-white hover:border-primary/35'
                          }`}
                        >
                          <TemplateThumb
                            layout={style.layout}
                            accent={style.accent}
                            ink={style.ink}
                            rail={style.rail}
                          />
                          <p className="mt-1.5 truncate text-[10.5px] font-medium text-stone-700">
                            {item.name}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-[9.5px] leading-[1.5] text-stone-400">
                            {(item.sections || []).join(' · ')}
                          </p>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-primary/10 pt-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    disabled={uploading}
                    className="rounded-full border border-primary/20 bg-white px-2.5 py-1 text-[10px] text-primary hover:bg-primary-light/40 disabled:opacity-50"
                  >
                    {uploading ? '上传中…' : '上传我的模板'}
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    className="hidden"
                    accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.png,.jpg,.jpeg,.webp,.txt,.md"
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      event.target.value = ''
                      handleUpload(file)
                    }}
                  />
                  {myTemplates.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      title="左键选用，右键删除"
                      onContextMenu={(event) => {
                        event.preventDefault()
                        setPendingDelete(item)
                      }}
                      onClick={() => {
                        setMineId(String(item.id))
                        setSelected(null)
                        setResult(null)
                      }}
                      className={`max-w-[160px] truncate rounded-full border px-2 py-0.5 text-[10px] ${
                        String(mineId) === String(item.id)
                          ? 'border-primary/50 bg-primary-light/40 text-primary'
                          : 'border-primary/15 bg-white text-stone-500'
                      }`}
                    >
                      {item.name}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-[10px] leading-relaxed text-stone-400">
                  用我的模板时只往原文里填内容，颜色和排版保持原样（支持 Word .docx / Excel .xlsx）；右键模板可删除。
                </p>
                {mineTemplate && !mineSupported && (
                  <p className="mt-1 text-[10px] leading-relaxed text-amber-700">
                    「{mineTemplate.name}」既不是 Word 也不是 Excel 文件，无法保留原排版填写；保样式填充仅支持 .docx / .xlsx。
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                {error && <span className="text-[11px] text-red-600">{error}</span>}
                <button
                  type="button"
                  onClick={() => generate()}
                  disabled={generating || (!selected && !mineId) || (!!mineId && !mineSupported)}
                  className="rounded-full bg-primary px-4 py-2 text-[13px] font-medium text-white hover:bg-primary-dark disabled:opacity-60"
                >
                  {generating ? 'AI 正在填充…' : result ? '重新生成' : '用 AI 填充并导出'}
                </button>
              </div>
            </div>

            {result && (
              <div className="mt-3 border-t border-primary/10 pt-3">
                {result.filled ? (
                  <>
                    <p className="text-[11px] text-stone-500">
                      已按你的模板「{result.template?.name || '我的模板'}」填充完成，模板的配色、字体、排版均未改动，文件已下载。
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => generate()}
                        disabled={generating}
                        className="rounded-full bg-primary px-3.5 py-1.5 text-[11px] font-medium text-white hover:bg-primary-dark disabled:opacity-60"
                      >
                        再填一份并下载
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="text-[11px] text-stone-500">
                      已按「{result.template?.name || '模板'}」生成，共{' '}
                      {result.resume.sections?.length || 0} 个栏目。
                    </p>
                    {(result.resume.tips || []).length > 0 && (
                      <ul className="mt-1.5 space-y-1">
                        {result.resume.tips.map((tip, index) => (
                          <li key={index} className="text-[10px] leading-relaxed text-stone-400">
                            · {tip}
                          </li>
                        ))}
                      </ul>
                    )}
                    {(!result.resume.sections || result.resume.sections.length === 0) && (
                      <p className="mt-1 text-[11px] text-amber-700">
                        这次能写的内容偏少，建议先补充经历或目标要求，再重新生成。
                      </p>
                    )}
                    {previewHtml && (
                      <iframe
                        title="简历预览"
                        srcDoc={previewHtml}
                        className="mt-2.5 h-[380px] w-full rounded-lg border border-primary/10 bg-white"
                      />
                    )}
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={openWindow}
                        className="rounded-full bg-primary px-3.5 py-1.5 text-[11px] font-medium text-white hover:bg-primary-dark"
                      >
                        打开正式版（可打印 / 存 PDF）
                      </button>
                      <button
                        type="button"
                        onClick={downloadWord}
                        className="rounded-full border border-primary/25 bg-white px-3.5 py-1.5 text-[11px] text-primary hover:bg-primary-light/40"
                      >
                        下载 Word 版
                      </button>
                    </div>
                  </>
                )}

                {!demo && (
                  <div className="mt-3 rounded-xl border border-primary/15 bg-white/70 p-3">
                    <p className="text-[11px] font-medium text-stone-700">这份简历满意吗？</p>
                    <p className="mt-0.5 text-[10px] leading-relaxed text-stone-400">
                      不满意可以直接写要怎么改，AI 会按你的意见重写对应的地方。
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => submitSatisfaction(true)}
                        disabled={savingSatisfaction}
                        className={`rounded-full border px-3.5 py-1.5 text-[11px] ${
                          satisfied === 'satisfied'
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                            : 'border-primary/25 bg-white text-stone-600 hover:bg-primary-light/40'
                        } disabled:opacity-60`}
                      >
                        满意
                      </button>
                      <button
                        type="button"
                        onClick={() => submitSatisfaction(false)}
                        className={`rounded-full border px-3.5 py-1.5 text-[11px] ${
                          satisfied === 'unsatisfied'
                            ? 'border-primary/50 bg-primary-light/40 text-primary'
                            : 'border-primary/25 bg-white text-stone-600 hover:bg-primary-light/40'
                        }`}
                      >
                        不满意，提要求
                      </button>
                      {satisfied === 'satisfied' && (
                        <span className="text-[10px] text-emerald-600">已记录，这份可以直接投递了</span>
                      )}
                    </div>

                    {satisfied === 'unsatisfied' && (
                      <div className="mt-2">
                        <textarea
                          value={notes}
                          onChange={(event) => {
                            setNotes(event.target.value)
                            setError('')
                          }}
                          maxLength={300}
                          rows={3}
                          placeholder="例如：亮点 2 再具体一点，把比赛规模写清楚；加入原因太长，压到三四句；亮点 3 换成实习那段"
                          className="w-full resize-none rounded-lg border border-primary/15 bg-white px-2.5 py-2 text-[11px] leading-relaxed text-stone-700 outline-none focus:border-primary"
                        />
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={regenerateWithNotes}
                            disabled={generating}
                            className="rounded-full bg-primary px-3.5 py-1.5 text-[11px] font-medium text-white hover:bg-primary-dark disabled:opacity-60"
                          >
                            {generating ? 'AI 正在按意见重写…' : '按意见重新生成'}
                          </button>
                          <span className="text-[9.5px] text-stone-400">
                            其他内容会保留，只改你提到的地方
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {pendingDelete && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-stone-900/40 p-6">
            <div className="w-full max-w-xs rounded-xl border border-primary/10 bg-[#FFFBF2] p-4 shadow-xl">
              <p className="text-[13px] font-medium text-stone-800">
                删除模板「{pendingDelete.name}」？
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-stone-500">
                删除后模板文件不可恢复，已经导出的简历不受影响。
              </p>
              <div className="mt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingDelete(null)}
                  disabled={deleting}
                  className="rounded-full border border-primary/20 bg-white px-3 py-1 text-[11px] text-stone-500 hover:bg-primary-light/30 disabled:opacity-60"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={removeTemplate}
                  disabled={deleting}
                  className="rounded-full bg-primary px-3.5 py-1 text-[11px] font-medium text-white hover:bg-primary-dark disabled:opacity-60"
                >
                  {deleting ? '删除中…' : '删除'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
