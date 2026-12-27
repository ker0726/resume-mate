// 统一请求层：超时、错误码映射、有限重试都收在这里，业务代码不再出现裸 fetch
import { ERR, codeFromStatus, isRetryable, makeError, messageOf } from './errors.js'
import { API_BASE } from './fileUrl.js'

const DEFAULT_TIMEOUT = 40000

const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false

const buildUrl = (path) => (path.startsWith('http') ? path : `${API_BASE}${path}`)

// 把响应体解析成 JSON，空响应返回 null
const readJson = async (response) => {
  const text = await response.text()
  if (!text) return null
  return JSON.parse(text)
}

// 单次请求：返回 { ok, data } 或抛出带 code 的错误
const requestOnce = async (url, init, timeout, outerSignal) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  // 把外部取消信号接到内部 controller 上
  const onOuterAbort = () => controller.abort()
  if (outerSignal) {
    if (outerSignal.aborted) controller.abort()
    else outerSignal.addEventListener('abort', onOuterAbort)
  }

  try {
    const response = await fetch(url, { ...init, signal: controller.signal })

    if (!response.ok) {
      // 4xx 优先用后端返回的中文说明，5xx 统一用兜底文案
      let serverMessage = ''
      try {
        const body = await readJson(response)
        serverMessage = body?.error || body?.message || ''
      } catch {
        serverMessage = ''
      }
      const code = codeFromStatus(response.status)
      return {
        ok: false,
        code,
        status: response.status,
        message: response.status < 500 && serverMessage ? serverMessage : messageOf(code)
      }
    }

    // 204 / 空响应直接返回 null
    if (response.status === 204) return { ok: true, data: null }
    const data = await readJson(response)
    return { ok: true, data }
  } catch (error) {
    if (outerSignal?.aborted) return { ok: false, code: ERR.TIMEOUT, aborted: true, message: '已取消本次请求' }
    if (error.name === 'AbortError') return makeError(ERR.TIMEOUT)
    // JSON.parse 失败会抛 SyntaxError
    if (error instanceof SyntaxError) return makeError(ERR.BAD_JSON)
    return makeError(ERR.NETWORK)
  } finally {
    clearTimeout(timer)
    if (outerSignal) outerSignal.removeEventListener('abort', onOuterAbort)
  }
}

/**
 * 统一请求方法
 * @param {string} path 接口路径，如 /api/experiences
 * @param {object} options { method, body, headers, timeout, retries, signal }
 *   body 为普通对象时自动 JSON 序列化；FormData / Blob 原样发送
 * @returns {Promise<{ok:boolean, data?:any, code?:string, message?:string, status?:number}>}
 */
export async function request(path, options = {}) {
  const { method = 'GET', headers = {}, timeout = DEFAULT_TIMEOUT, retries = 1, signal } = options
  let { body } = options

  if (!isOnline()) return makeError(ERR.OFFLINE)

  const init = { method, headers: { ...headers }, credentials: 'include' }
  if (body !== undefined && body !== null) {
    const isRaw = typeof FormData !== 'undefined' && body instanceof FormData
    const isBlob = typeof Blob !== 'undefined' && body instanceof Blob
    if (!isRaw && !isBlob && typeof body === 'object') {
      body = JSON.stringify(body)
      init.headers['Content-Type'] = init.headers['Content-Type'] || 'application/json'
    } else if (typeof body === 'string' && !init.headers['Content-Type']) {
      // 兼容旧代码里手动 JSON.stringify 的调用
      init.headers['Content-Type'] = 'application/json'
    }
    init.body = body
  }

  const attempts = Math.max(1, retries + 1)
  let last = makeError(ERR.NETWORK)

  for (let i = 0; i < attempts; i += 1) {
    last = await requestOnce(buildUrl(path), init, timeout, signal)
    if (last.ok) return last
    if (last.aborted) return last
    // 只对网络 / 超时 / 非法 JSON 重试，其余错误立即返回
    if (!isRetryable(last.code) || i === attempts - 1) return last
  }
  return last
}

export const get = (path, options) => request(path, { ...options, method: 'GET' })
export const post = (path, body, options) => request(path, { ...options, method: 'POST', body })
export const put = (path, body, options) => request(path, { ...options, method: 'PUT', body })
export const patch = (path, body, options) => request(path, { ...options, method: 'PATCH', body })
export const del = (path, options) => request(path, { ...options, method: 'DELETE' })

export default { request, get, post, put, patch, del }
