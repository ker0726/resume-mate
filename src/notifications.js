// 浏览器通知封装：不支持 API 时统一降级为页面内 Toast
export const isSupported = () =>
  typeof window !== 'undefined' && 'Notification' in window

export const getPermission = () => {
  if (!isSupported()) return 'unsupported'
  return Notification.permission // default | granted | denied | unsupported
}

// 只在用户首次设置提醒时调用，避免页面一打开就弹权限
export async function ensurePermission() {
  if (!isSupported()) return 'unsupported'
  if (Notification.permission !== 'default') return Notification.permission
  try {
    return await Notification.requestPermission()
  } catch {
    return 'denied'
  }
}

// 发系统通知；点击通知聚焦回页面
export function showSystemNotification({ title, body, tag }) {
  if (getPermission() !== 'granted') return null
  try {
    const notice = new Notification(title, { body, tag })
    notice.onclick = () => {
      window.focus()
      notice.close()
    }
    return notice
  } catch {
    return null // 非安全上下文等场景会抛错，静默降级
  }
}
