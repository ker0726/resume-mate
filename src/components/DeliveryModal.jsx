import { useEffect, useState } from 'react'
import { apiFetch } from '../api.js'
import { DELIVERY_STATUSES, formatDateTime } from '../constants.js'
import { ensurePermission } from '../notifications.js'
import { createReminder, removeReminder } from '../reminders.js'
import { showError, showInfo, showSuccess } from './Toast.js'
import ExportResumeModal from './ExportResumeModal.jsx'

const MAX_FEEDBACK = 500

// 简历详情 + 投递追踪：状态、日期、反馈，保存后回传给列表
export default function DeliveryModal({ resume, demo, onClose, onSaved }) {
  const [form, setForm] = useState({
    deliveryStatus: resume.deliveryStatus || '未投递',
    deliveryDate: resume.deliveryDate || '',
    followUpDate: resume.followUpDate || '',
    feedbackNotes: resume.feedbackNotes || ''
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [reminderOn, setReminderOn] = useState(false)
  const [followUpTime, setFollowUpTime] = useState('09:00')
  const [reminder, setReminder] = useState(null)
  const [exportOpen, setExportOpen] = useState(false)

  // 打开详情时读取该简历已有的提醒，回填开关与时间
  useEffect(() => {
    if (demo) return
    let cancelled = false
    apiFetch(`/api/reminders?resume_id=${resume.id}`)
      .then((data) => {
        if (cancelled) return
        const item = (data.reminders || [])[0]
        if (!item) return
        setReminder(item)
        setReminderOn(true)
        const time = new Date(item.fire_at)
        if (!Number.isNaN(time.getTime())) {
          const pad = (n) => String(n).padStart(2, '0')
          setFollowUpTime(`${pad(time.getHours())}:${pad(time.getMinutes())}`)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [demo, resume.id])

  const tooLong = form.feedbackNotes.length > MAX_FEEDBACK
  const setField = (key, value) => setForm((prev) => ({ ...prev, [key]: value }))

  // 保存后同步提醒：开启则创建/更新任务，关闭则删除
  const syncReminder = async () => {
    if (demo) return
    try {
      if (!reminderOn) {
        if (reminder) {
          await removeReminder(reminder.id)
          setReminder(null)
        }
        return
      }
      if (!form.followUpDate) {
        showInfo('请先选择待跟进日期，再开启提醒')
        return
      }
      const fireAt = new Date(`${form.followUpDate}T${followUpTime || '09:00'}:00`)
      if (Number.isNaN(fireAt.getTime())) return
      if (fireAt.getTime() <= Date.now()) {
        showInfo('提醒时间需要晚于当前时间')
        return
      }

      // 首次设置提醒时才请求通知权限
      const permission = await ensurePermission()
      if (permission === 'denied' || permission === 'unsupported') {
        showInfo('系统通知已禁用，重要提醒将在页面内显示')
      }

      const pending = await createReminder({
        resumeId: resume.id,
        fireAt: fireAt.toISOString()
      })
      const created = (pending || []).find((item) => item.resume_id === resume.id) || null
      setReminder(created)
      setReminderOn(Boolean(created))
    } catch (err) {
      showError(err.message || '提醒设置失败，请稍后重试')
    }
  }

  // 导出正式简历：选模板后由 AI 填充，导出可投递的版本
  const handleExport = () => {
    setExportOpen(true)
  }

  const handleSave = async () => {
    if (tooLong || saving) return
    setSaving(true)
    setError('')

    // 演示模式只更新本地状态，不发请求
    if (demo) {
      onSaved?.({ ...resume, ...form })
      showSuccess('已保存')
      setSaving(false)
      return
    }

    try {
      const data = await apiFetch(`/api/resumes/${resume.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          deliveryStatus: form.deliveryStatus,
          deliveryDate: form.deliveryDate,
          followUpDate: form.followUpDate,
          feedbackNotes: form.feedbackNotes.trim()
        })
      })
      onSaved?.(data.resume)
      await syncReminder()
      showSuccess('已保存')
    } catch (err) {
      setError(err.message || '保存失败，请稍后重试')
      showError(err.message || '保存失败，请稍后重试')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center px-4">
      <button
        type="button"
        aria-label="关闭"
        onClick={onClose}
        className="absolute inset-0 bg-stone-900/25"
      />
      <div className="relative max-h-[86vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-white/80 bg-[#FFFBF2] p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-stone-800">
              {resume.target_name || '未命名目标'}
            </h2>
            <p className="mt-1 text-[11px] text-stone-400">
              生成于 {formatDateTime(resume.created_at)}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={handleExport}
              className="rounded-full border border-primary/20 px-2.5 py-1 text-[11px] text-primary transition-colors hover:bg-white"
            >
              导出这份
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭详情"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-stone-400 transition-colors hover:bg-white hover:text-stone-600"
            >
              ×
            </button>
          </div>
        </div>

        <h3 className="mt-5 text-sm font-medium text-stone-700">投递追踪</h3>

        <label className="mt-3 block text-xs text-stone-500">
          投递状态
          <select
            value={form.deliveryStatus}
            onChange={(event) => setField('deliveryStatus', event.target.value)}
            className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm text-stone-700 outline-none focus:border-primary/50"
          >
            {DELIVERY_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </label>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="block text-xs text-stone-500">
            投递日期
            <input
              type="date"
              value={form.deliveryDate}
              onChange={(event) => setField('deliveryDate', event.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm text-stone-700 outline-none focus:border-primary/50"
            />
          </label>
          <label className="block text-xs text-stone-500">
            待跟进日期
            <input
              type="date"
              value={form.followUpDate}
              onChange={(event) => setField('followUpDate', event.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm text-stone-700 outline-none focus:border-primary/50"
            />
          </label>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-white/70 px-3 py-2">
          <label className="flex items-center gap-2 text-xs text-stone-600">
            <input
              type="checkbox"
              checked={reminderOn}
              onChange={(event) => setReminderOn(event.target.checked)}
              className="accent-primary"
            />
            提醒我跟进
          </label>
          <input
            type="time"
            value={followUpTime}
            onChange={(event) => setFollowUpTime(event.target.value)}
            disabled={!reminderOn}
            className="rounded-lg border border-stone-200 bg-white px-2 py-1 text-xs text-stone-700 outline-none focus:border-primary/50 disabled:bg-stone-100 disabled:text-stone-400"
          />
          <span className="text-[11px] text-stone-400">提前 10 分钟和准点各提醒一次</span>
        </div>

        <label className="mt-3 block text-xs text-stone-500">
          面试反馈 / 拒绝原因
          <textarea
            value={form.feedbackNotes}
            onChange={(event) => setField('feedbackNotes', event.target.value)}
            rows={4}
            maxLength={MAX_FEEDBACK + 100}
            placeholder="暂无反馈记录，面试后记得回来记录"
            className={`mt-1 w-full resize-none rounded-xl border bg-white px-3 py-2 text-sm text-stone-700 outline-none ${
              tooLong ? 'border-red-300 focus:border-red-400' : 'border-stone-200 focus:border-primary/50'
            }`}
          />
        </label>
        <div className="mt-1 flex items-center justify-between text-[11px]">
          <span className="text-stone-400">勾选后可让下次诊断参考这些反馈</span>
          <span className={tooLong ? 'text-red-500' : 'text-stone-400'}>
            {form.feedbackNotes.length}/{MAX_FEEDBACK}
          </span>
        </div>

        {error && (
          <div className="mt-3 flex items-center justify-between rounded-xl bg-red-50 px-3 py-2 text-xs text-red-600">
            <span>{error}</span>
            <button type="button" onClick={handleSave} className="underline underline-offset-2">
              重试
            </button>
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-4 py-2 text-sm text-stone-500 transition-colors hover:bg-white"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || tooLong}
            className="rounded-full bg-primary px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-dark disabled:cursor-not-allowed disabled:bg-stone-300"
          >
            {tooLong ? `反馈超出 ${MAX_FEEDBACK} 字` : saving ? '保存中…' : '保存'}
          </button>
        </div>
      </div>

      {exportOpen && (
        <ExportResumeModal
          resumeId={resume.id}
          targetName={resume.target_name || ''}
          demo={demo}
          onClose={() => setExportOpen(false)}
        />
      )}
    </div>
  )
}
