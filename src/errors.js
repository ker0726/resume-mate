// 统一错误码与中文文案：业务代码只允许引用错误码，不允许硬写提示文案
export const ERR = {
  NETWORK: 'ERR_NETWORK',
  TIMEOUT: 'ERR_TIMEOUT',
  RATE_LIMIT: 'ERR_RATE_LIMIT',
  NO_BALANCE: 'ERR_NO_BALANCE',
  BAD_JSON: 'ERR_BAD_JSON',
  SERVER: 'ERR_SERVER',
  EMPTY_INPUT: 'ERR_EMPTY_INPUT',
  FILE_TOO_BIG: 'ERR_FILE_TOO_BIG',
  FILE_TYPE: 'ERR_FILE_TYPE',
  OFFLINE: 'ERR_OFFLINE',
  // 业务层补充：沿用后端返回的中文说明，这里只保留兜底文案
  UNAUTHORIZED: 'ERR_UNAUTHORIZED',
  FORBIDDEN: 'ERR_FORBIDDEN',
  NOT_FOUND: 'ERR_NOT_FOUND',
  CONFLICT: 'ERR_CONFLICT',
  INVALID_INPUT: 'ERR_INVALID_INPUT'
}

export const ERROR_MESSAGES = {
  [ERR.NETWORK]: '网络连接失败，请检查网络后重试',
  [ERR.TIMEOUT]: '请求超时，AI 响应较慢，请稍后重试',
  [ERR.RATE_LIMIT]: '调用过于频繁，请稍等一分钟再试',
  [ERR.NO_BALANCE]: '服务额度不足，请联系管理员或稍后再试',
  [ERR.BAD_JSON]: '返回内容格式异常，请重试一次',
  [ERR.SERVER]: '服务暂时不可用，请稍后重试',
  [ERR.EMPTY_INPUT]: '请先填写必填内容',
  [ERR.FILE_TOO_BIG]: '文件超过 5MB，请压缩后重新上传',
  [ERR.FILE_TYPE]: '仅支持 jpg / png / pdf 格式',
  [ERR.OFFLINE]: '当前处于离线状态，请连接网络后重试',
  [ERR.UNAUTHORIZED]: '登录状态已失效，请重新登录',
  [ERR.FORBIDDEN]: '没有权限执行该操作',
  [ERR.NOT_FOUND]: '内容不存在或已被删除',
  [ERR.CONFLICT]: '数据已存在，请检查后重试',
  [ERR.INVALID_INPUT]: '提交内容不合法，请检查后重试'
}

// 只有这三类错误自动重试一次，其余（含 4xx）不重试
export const RETRYABLE_CODES = new Set([ERR.NETWORK, ERR.TIMEOUT, ERR.BAD_JSON])

export const isRetryable = (code) => RETRYABLE_CODES.has(code)

export const messageOf = (code) => ERROR_MESSAGES[code] || ERROR_MESSAGES[ERR.SERVER]

// HTTP 状态码 → 错误码
export const codeFromStatus = (status) => {
  if (status === 400 || status === 422) return ERR.INVALID_INPUT
  if (status === 401) return ERR.UNAUTHORIZED
  if (status === 402) return ERR.NO_BALANCE
  if (status === 403) return ERR.FORBIDDEN
  if (status === 404) return ERR.NOT_FOUND
  if (status === 409) return ERR.CONFLICT
  if (status === 413) return ERR.FILE_TOO_BIG
  if (status === 415) return ERR.FILE_TYPE
  if (status === 429) return ERR.RATE_LIMIT
  if (status === 504) return ERR.TIMEOUT
  return ERR.SERVER
}

// 生成统一错误对象，业务代码可直接拿 message 展示
export const makeError = (code, extra = {}) => ({
  ok: false,
  code,
  message: extra.message || messageOf(code),
  ...extra
})
