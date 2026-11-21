import { useState } from 'react'
import { apiFetch } from '../api.js'
import { TomatoIcon } from '../components/TomatoArt.jsx'

const MAX_NICKNAME = 20
const MIN_PASSWORD = 6
const MAX_PASSWORD = 32

const emptyForm = { nickname: '', password: '', confirm: '' }

export default function AuthPage({ onSuccess }) {
  const [mode, setMode] = useState('login')
  const [form, setForm] = useState(emptyForm)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const isRegister = mode === 'register'

  const switchMode = (next) => {
    if (next === mode) return
    setMode(next)
    setError('')
    setForm(emptyForm)
  }

  const updateField = (key) => (e) => {
    setForm((prev) => ({ ...prev, [key]: e.target.value }))
    if (error) setError('')
  }

  const validate = () => {
    const nickname = form.nickname.trim()
    if (!nickname) return '请输入昵称'
    if (nickname.length > MAX_NICKNAME) return `昵称最长 ${MAX_NICKNAME} 个字符`
    if (!form.password) return '请输入密码'
    if (form.password.length < MIN_PASSWORD) return `密码至少 ${MIN_PASSWORD} 位`
    if (form.password.length > MAX_PASSWORD) return `密码最长 ${MAX_PASSWORD} 位`
    if (isRegister && form.password !== form.confirm) return '两次输入的密码不一致'
    return ''
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (submitting) return

    const message = validate()
    if (message) {
      setError(message)
      return
    }

    setSubmitting(true)
    setError('')
    try {
      const endpoint = isRegister ? '/api/auth/register' : '/api/auth/login'
      const data = await apiFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          nickname: form.nickname.trim(),
          password: form.password
        })
      })
      onSuccess(data.user)
    } catch (err) {
      setError(err.message || '操作失败，请稍后重试')
    } finally {
      setSubmitting(false)
    }
  }

  const inputClass =
    'w-full rounded-xl border border-primary/15 bg-white/90 px-3 py-2 text-sm outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/15'

  return (
    <div className="flex h-full items-center justify-center">
      <div className="w-[400px] rounded-3xl border border-white/80 bg-white/85 p-8 shadow-[0_18px_50px_rgba(120,80,60,0.10)]">
        <div className="text-center">
          <TomatoIcon size={44} className="mx-auto" />
          <div className="mt-2 text-xl font-semibold tracking-tight text-stone-800">ResumeMate</div>
          <div className="mt-1 text-xs text-stone-400">番茄星球 · 经历库与简历生成器</div>
        </div>

        <div className="mt-6 grid grid-cols-2 rounded-full bg-primary-light/60 p-1 text-sm">
          {[
            { key: 'login', label: '登录' },
            { key: 'register', label: '注册' }
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => switchMode(tab.key)}
              className={`rounded-full px-3 py-1.5 transition-colors ${
                mode === tab.key
                  ? 'bg-white font-medium text-primary shadow-sm'
                  : 'text-stone-500 hover:text-stone-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <form className="mt-5 space-y-4" onSubmit={handleSubmit} noValidate>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600" htmlFor="nickname">
              昵称
            </label>
            <input
              id="nickname"
              type="text"
              value={form.nickname}
              onChange={updateField('nickname')}
              placeholder="用于登录，2-20 个字符"
              className={inputClass}
              autoComplete="username"
            />
            <div
              className={`mt-1 text-right text-[11px] ${
                form.nickname.length > MAX_NICKNAME ? 'text-red-500' : 'text-slate-400'
              }`}
            >
              {form.nickname.length}/{MAX_NICKNAME}
              {form.nickname.length > MAX_NICKNAME && ' 已超出上限，保存时将提示'}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600" htmlFor="password">
              密码
            </label>
            <input
              id="password"
              type="password"
              value={form.password}
              onChange={updateField('password')}
              placeholder={`${MIN_PASSWORD}-${MAX_PASSWORD} 位`}
              className={inputClass}
              autoComplete={isRegister ? 'new-password' : 'current-password'}
            />
          </div>

          {isRegister && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600" htmlFor="confirm">
                确认密码
              </label>
              <input
                id="confirm"
                type="password"
                value={form.confirm}
                onChange={updateField('confirm')}
                placeholder="再次输入密码"
                className={inputClass}
                autoComplete="new-password"
              />
            </div>
          )}

          {error && (
            <div className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-600">{error}</div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-full bg-primary px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (isRegister ? '注册中…' : '登录中…') : isRegister ? '创建账号' : '登录'}
          </button>
        </form>

        <p className="mt-4 text-center text-[11px] text-slate-400">
          {isRegister ? '已有账号？切换到登录' : '还没有账号？切换到注册'}
        </p>
      </div>
    </div>
  )
}
