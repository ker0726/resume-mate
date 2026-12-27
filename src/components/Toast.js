// 轻量全局提示：不依赖 React 与第三方库，业务代码调用 showError / showSuccess / showInfo 即可
import { ERROR_MESSAGES, messageOf } from '../errors.js'

const DURATION = 3000
const STYLES = {
  error: 'bg-red-50 text-red-700 ring-red-200',
  success: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  info: 'bg-stone-800/90 text-white ring-stone-700'
}

const active = new Map() // key -> { el, timer }
let root = null

function ensureRoot() {
  if (typeof document === 'undefined') return null
  if (!root || !root.isConnected) {
    root = document.createElement('div')
    root.id = 'rm-toast-root'
    // aria-live 让读屏软件能播报错误
    root.setAttribute('aria-live', 'polite')
    root.setAttribute('aria-atomic', 'true')
    root.className = 'pointer-events-none fixed right-4 top-4 z-[60] flex w-72 flex-col gap-2'
    document.body.appendChild(root)
  }
  return root
}

function dismiss(key, immediate = false) {
  const item = active.get(key)
  if (!item) return
  clearTimeout(item.timer)
  active.delete(key)
  if (immediate) {
    item.el.remove()
    return
  }
  item.el.classList.add('opacity-0', '-translate-y-1')
  setTimeout(() => item.el.remove(), 200)
}

function push(type, message) {
  const container = ensureRoot()
  if (!container) return
  const text = String(message || '').trim()
  if (!text) return

  const key = `${type}|${text}`
  // 同样的提示已在展示：只刷新计时，不叠加新卡片
  const existing = active.get(key)
  if (existing) {
    clearTimeout(existing.timer)
    existing.timer = setTimeout(() => dismiss(key), DURATION)
    existing.el.classList.remove('opacity-70')
    requestAnimationFrame(() => existing.el.classList.add('opacity-70'))
    return
  }

  const el = document.createElement('div')
  el.className = `pointer-events-auto flex items-start gap-2 rounded-xl px-3 py-2 text-xs shadow-md ring-1 transition-all duration-200 ${STYLES[type] || STYLES.info}`
  el.setAttribute('role', type === 'error' ? 'alert' : 'status')

  const textEl = document.createElement('span')
  textEl.className = 'flex-1 leading-relaxed'
  textEl.textContent = text

  const closeBtn = document.createElement('button')
  closeBtn.type = 'button'
  closeBtn.textContent = '×'
  closeBtn.setAttribute('aria-label', '关闭提示')
  closeBtn.className = 'shrink-0 rounded-full px-1 text-sm leading-none opacity-60 transition-opacity hover:opacity-100'
  closeBtn.addEventListener('click', () => dismiss(key))

  el.appendChild(textEl)
  el.appendChild(closeBtn)
  container.appendChild(el)

  const timer = setTimeout(() => dismiss(key), DURATION)
  active.set(key, { el, timer })
}

// showError 既接受错误码，也接受后端返回的中文说明
export function showError(codeOrMessage) {
  const message = ERROR_MESSAGES[codeOrMessage] || codeOrMessage || messageOf('ERR_SERVER')
  push('error', message)
}

export function showSuccess(message) {
  push('success', message)
}

export function showInfo(message) {
  push('info', message)
}

export function dismissAll() {
  for (const key of [...active.keys()]) dismiss(key, true)
}

// 跟进提醒：不自动消失，带「查看」与「关闭」，用于到点提醒
export function showReminder({ message, onView }) {
  const container = ensureRoot()
  if (!container) return
  const text = String(message || '').trim()
  if (!text) return

  const key = `reminder|${text}`
  if (active.get(key)) return

  const el = document.createElement('div')
  el.className =
    'pointer-events-auto flex flex-col gap-2 rounded-xl bg-white px-3 py-2.5 text-xs text-stone-700 shadow-lg ring-1 ring-primary/20'
  el.setAttribute('role', 'status')

  const textEl = document.createElement('span')
  textEl.className = 'leading-relaxed'
  textEl.textContent = text

  const row = document.createElement('div')
  row.className = 'flex items-center justify-end gap-2'

  if (onView) {
    const viewBtn = document.createElement('button')
    viewBtn.type = 'button'
    viewBtn.textContent = '查看'
    viewBtn.className = 'rounded-full bg-primary px-2.5 py-1 text-[11px] text-white'
    viewBtn.addEventListener('click', () => {
      onView()
      dismiss(key)
    })
    row.appendChild(viewBtn)
  }

  const closeBtn = document.createElement('button')
  closeBtn.type = 'button'
  closeBtn.textContent = '关闭'
  closeBtn.className = 'rounded-full px-2.5 py-1 text-[11px] text-stone-500 transition-colors hover:bg-stone-100'
  closeBtn.addEventListener('click', () => dismiss(key))
  row.appendChild(closeBtn)

  el.appendChild(textEl)
  el.appendChild(row)
  container.appendChild(el)

  active.set(key, { el, timer: null })
}

export default { showError, showSuccess, showInfo, showReminder, dismissAll }
