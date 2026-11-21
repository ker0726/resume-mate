export async function apiFetch(path, options = {}) {
  const isFormData = options.body instanceof FormData
  const headers = isFormData
    ? { ...(options.headers || {}) }
    : { 'Content-Type': 'application/json', ...(options.headers || {}) }

  const res = await fetch(path, { headers, ...options })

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
