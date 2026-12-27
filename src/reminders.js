// 投递跟进提醒调度器：定时器在内存，任务队列在服务端，刷新后重新校准
import { apiFetch } from './api.js'
import { getPermission, showSystemNotification } from './notifications.js'
import { showReminder } from './components/Toast.js'

const TEN_MIN = 10 * 60 * 1000
const timers = new Map()
// 全局「查看提醒」处理函数，由 App 注入（打开我的简历页）
let viewHandler = null

export const setReminderViewHandler = (handler) => {
  viewHandler = handler
}

const clearAll = () => {
  timers.forEach((timer) => clearTimeout(timer))
  timers.clear()
}

const markFired = (id, kind) => {
  apiFetch(`/api/reminders/${id}/fired`, {
    method: 'POST',
    body: JSON.stringify({ kind })
  }).catch(() => {})
}

// 触发：后台且有权限走系统通知，否则页面内提醒卡片（带查看按钮）
const fire = (reminder, kind) => {
  const body = `${reminder.target_name || '未命名目标'}，该跟进啦`
  const hidden = typeof document !== 'undefined' && document.hidden

  if (hidden && getPermission() === 'granted') {
    const notice = showSystemNotification({ title: '投递跟进提醒', body, tag: `rm-${reminder.id}-${kind}` })
    if (notice) {
      markFired(reminder.id, kind)
      return
    }
  }

  showReminder({
    message: `${body}${kind === 'ten_min' ? '（还有 10 分钟到跟进时间）' : ''}`,
    onView: () => {
      if (reminder.onView) reminder.onView()
      else viewHandler?.(reminder)
    }
  })
  markFired(reminder.id, kind)
}

// 拉取待办并重新校准：应用加载、保存提醒后都调用
export async function rescheduleReminders({ demo = false, onView } = {}) {
  clearAll()
  if (demo) return []

  const data = await apiFetch('/api/reminders?status=pending').catch(() => ({ reminders: [] }))
  const now = Date.now()
  const pending = data.reminders || []

  for (const reminder of pending) {
    reminder.onView = () => onView?.(reminder)
    const fireAt = new Date(reminder.fire_at).getTime()
    if (Number.isNaN(fireAt)) continue

    // 已过期但还没触发：加载时补一次，避免刷新漏提醒
    if (!reminder.ten_min_fired) {
      const delay = fireAt - TEN_MIN - now
      if (delay <= 0) fire(reminder, 'ten_min')
      else timers.set(`${reminder.id}-ten_min`, setTimeout(() => fire(reminder, 'ten_min'), delay))
    }
    if (!reminder.due_fired) {
      const delay = fireAt - now
      if (delay <= 0) fire(reminder, 'due')
      else timers.set(`${reminder.id}-due`, setTimeout(() => fire(reminder, 'due'), delay))
    }
  }
  return pending
}

export async function createReminder({ resumeId, fireAt, onView }) {
  await apiFetch('/api/reminders', {
    method: 'POST',
    body: JSON.stringify({ resume_id: resumeId, fire_at: fireAt })
  })
  return rescheduleReminders({ onView })
}

export async function removeReminder(id, options = {}) {
  await apiFetch(`/api/reminders/${id}`, { method: 'DELETE' })
  await rescheduleReminders(options)
}

export const stopReminders = clearAll
