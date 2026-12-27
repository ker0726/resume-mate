// 前后端分开部署时通过 VITE_API_BASE 指向后端地址，例如 https://resume-mate.onrender.com
export const API_BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/$/, '')

// 把后端返回的相对文件地址（uploads/xxx.png）补全成可访问的完整地址
export function fileUrl(url) {
  if (!url) return ''
  if (/^(https?:|blob:|data:)/.test(url)) return url
  return `${API_BASE}/${String(url).replace(/^\//, '')}`
}
