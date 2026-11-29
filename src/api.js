// 前后端分开部署时通过 VITE_API_BASE 指向后端地址，例如 https://resume-mate.onrender.com
export const API_BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/$/, '')

// 把后端返回的相对文件地址（uploads/xxx.png）补全成可访问的完整地址
export function fileUrl(url) {
  if (!url) return ''
  if (/^(https?:|blob:|data:)/.test(url)) return url
  return `${API_BASE}/${String(url).replace(/^\//, '')}`
}

export async function apiFetch(path, options = {}) {
  const isFormData = options.body instanceof FormData
  const headers = isFormData
    ? { ...(options.headers || {}) }
    : { 'Content-Type': 'application/json', ...(options.headers || {}) }

  const target = /^https?:/.test(path) ? path : `${API_BASE}${path}`
  const res = await fetch(target, { credentials: 'include', ...options, headers })

  const text = await res.text()
  let data = null
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = { error: '响应格式错误' }
    }
  }

  if (!res.ok) {
    const message = (data && data.error) || `请求失败（${res.status}）`
    const err = new Error(message)
    err.status = res.status
    err.data = data
    throw err
  }
  return data
}
