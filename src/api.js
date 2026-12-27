import { API_BASE, fileUrl } from './fileUrl.js'
import { request } from './apiClient.js'

export { API_BASE, fileUrl }

// 兼容旧调用方式：成功直接返回数据，失败抛出带 code / status 的 Error
export async function apiFetch(path, options = {}) {
  const result = await request(path, options)
  if (result.ok) return result.data

  const error = new Error(result.message || '请求失败，请稍后重试')
  error.code = result.code
  error.status = result.status
  if (result.aborted) error.name = 'AbortError'
  throw error
}
