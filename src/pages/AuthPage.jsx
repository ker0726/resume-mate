import { useEffect, useState } from 'react'
import { apiFetch } from '../api.js'
import { TomatoIcon } from '../components/TomatoArt.jsx'
import Star3D from '../components/Star3D.jsx'
import IsoCube from '../components/IsoCube.jsx'
import TutorialModal from '../components/TutorialModal.jsx'

const MAX_NICKNAME = 20
const MIN_PASSWORD = 6
const MAX_PASSWORD = 32
// 与后端一致的邮箱格式
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const RESEND_SECONDS = 60

const emptyForm = { nickname: '', email: '', password: '', confirm: '' }
const emptyReset = { email: '', code: '', password: '', confirm: '' }

const highlights = [
  { title: '录经历', desc: '一段经历一颗星，慢慢攒成你的星图' },
  { title: '做诊断', desc: '按目标 JD 找差距，缺哪颗星一眼看清' },
  { title: '出简历', desc: '选模板一键导出，Word / Excel 保样式填充' }
]

export default function AuthPage({ onSuccess }) {
  const [mode, setMode] = useState('login')
  const [form, setForm] = useState(emptyForm)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [submitting, setSubmitting] = useState(false)
  // 找回密码：0 不在流程里，1 填邮箱，2 填验证码与新密码
  const [step, setStep] = useState(0)
  const [resetForm, setResetForm] = useState(emptyReset)
  const [sending, setSending] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [countdown, setCountdown] = useState(0)
  const [devCode, setDevCode] = useState('')
  const [tutorialOpen, setTutorialOpen] = useState(false)

  const isRegister = mode === 'register'
  const inReset = step > 0

  // 发送验证码后的 60 秒倒计时
  useEffect(() => {
    if (countdown <= 0) return undefined
    const timer = setTimeout(() => setCountdown((prev) => prev - 1), 1000)
    return () => clearTimeout(timer)
  }, [countdown])

  const switchMode = (next) => {
    if (next === mode) return
    setMode(next)
    setError('')
    setNotice('')
    setForm(emptyForm)
  }

  const updateField = (key) => (e) => {
    setForm((prev) => ({ ...prev, [key]: e.target.value }))
    if (error) setError('')
    if (notice) setNotice('')
  }

  const updateResetField = (key) => (e) => {
    setResetForm((prev) => ({ ...prev, [key]: e.target.value }))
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
    if (isRegister && form.email.trim() && !EMAIL_RE.test(form.email.trim())) {
      return '请输入正确的邮箱地址'
    }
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
          password: form.password,
          ...(isRegister ? { email: form.email.trim() } : {})
        })
      })
      onSuccess(data.user)
    } catch (err) {
      setError(err.message || '操作失败，请稍后重试')
    } finally {
      setSubmitting(false)
    }
  }

  // 进入找回流程时带上注册表单里填过的邮箱，省得再输一次
  const startReset = () => {
    setStep(1)
    setError('')
    setNotice('')
    setDevCode('')
    setResetForm({ ...emptyReset, email: form.email.trim() })
  }

  const backToLogin = () => {
    setStep(0)
    setError('')
    setNotice('')
    setDevCode('')
    setCountdown(0)
    setResetForm(emptyReset)
  }

  const handleSendCode = async () => {
    if (sending || countdown > 0) return
    const email = resetForm.email.trim()
    if (!EMAIL_RE.test(email)) {
      setError('请输入正确的邮箱地址')
      return
    }

    setSending(true)
    setError('')
    try {
      const data = await apiFetch('/api/auth/forgot', {
        method: 'POST',
        body: JSON.stringify({ email })
      })
      setStep(2)
      setCountdown(RESEND_SECONDS)
      // 未配置邮件服务时后端会把演示验证码带回来，直接展示方便测试
      setDevCode(data && !data.mailSent ? data.devCode || '' : '')
      setNotice(
        data?.mailSent
          ? '验证码已发送到邮箱，10 分钟内有效'
          : data?.message || '验证码已生成，请查收'
      )
    } catch (err) {
      setError(err.message || '发送失败，请稍后重试')
    } finally {
      setSending(false)
    }
  }

  const handleReset = async (e) => {
    e.preventDefault()
    if (resetting) return

    const email = resetForm.email.trim()
    const code = resetForm.code.trim()
    if (!EMAIL_RE.test(email)) {
      setError('请输入正确的邮箱地址')
      return
    }
    if (!/^\d{6}$/.test(code)) {
      setError('请输入 6 位数字验证码')
      return
    }
    if (resetForm.password.length < MIN_PASSWORD) {
      setError(`密码至少 ${MIN_PASSWORD} 位`)
      return
    }
    if (resetForm.password.length > MAX_PASSWORD) {
      setError(`密码最长 ${MAX_PASSWORD} 位`)
      return
    }
    if (resetForm.password !== resetForm.confirm) {
      setError('两次输入的密码不一致')
      return
    }

    setResetting(true)
    setError('')
    try {
      await apiFetch('/api/auth/reset', {
        method: 'POST',
        body: JSON.stringify({ email, code, password: resetForm.password })
      })
      setStep(0)
      setMode('login')
      setCountdown(0)
      setDevCode('')
      setResetForm(emptyReset)
      setForm((prev) => ({ ...prev, password: '', confirm: '' }))
      setNotice('密码已重置，请用新密码登录')
    } catch (err) {
      setError(err.message || '重置失败，请稍后重试')
    } finally {
      setResetting(false)
    }
  }

  const inputClass =
    'w-full rounded-xl border border-primary/15 bg-white px-3 py-2 text-sm outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/15'

  return (
    <div className="relative flex h-full items-center justify-center overflow-hidden px-10">
      {/* 背景：品牌色网格 + 两团呼吸光晕，替代原来的水墨字 */}
      <div className="entry-grid pointer-events-none absolute inset-0" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <span className="entry-glow left-[8%] top-[10%] h-[420px] w-[420px]" />
        <span
          className="entry-glow bottom-[6%] right-[4%] h-[380px] w-[380px]"
          style={{ animationDelay: '-3.5s' }}
        />
      </div>

      <div className="relative grid w-full max-w-[1120px] grid-cols-[1.06fr_0.94fr] items-center gap-10">
        <section className="entry-hero flex flex-col items-center text-center">
          {/* 立体字块 + 立体星星并排，参考「等轴测大字块」的进入动画 */}
          <div className="relative flex h-[286px] w-full items-center justify-center gap-9">
            <IsoCube size={174} />
            <Star3D size={86} className="mb-10" />
            <span className="absolute bottom-[8%] left-[16%] text-[13px] text-primary/35" aria-hidden="true">
              ✦
            </span>
            <span
              className="absolute right-[16%] bottom-[16%] text-[10px] text-primary/25"
              aria-hidden="true"
            >
              ✦
            </span>
          </div>

          <p className="mt-2 text-[11px] tracking-[0.42em] text-primary/70">RESUMEMATE</p>
          <h1 className="mt-3 font-serif text-[30px] leading-[1.35] text-stone-800">
            把经历点亮成星
            <br />
            简历自然有光
          </h1>
          <p className="mt-3 text-[13px] leading-relaxed text-stone-500">
            经历星图 · 经历库与简历生成器
          </p>

          <div className="mt-6 w-full max-w-[420px] space-y-2.5">
            {highlights.map((item) => (
              <div
                key={item.title}
                className="flex items-start gap-3 rounded-2xl border border-primary/10 bg-white/70 px-4 py-2.5 text-left backdrop-blur-sm"
              >
                <span className="mt-[3px] text-[13px] text-primary">✦</span>
                <div>
                  <p className="text-[12.5px] font-medium text-stone-700">{item.title}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-stone-400">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>

          <p className="mt-4 text-[10.5px] text-stone-400">鼠标移上去，星块会停下来等你</p>
        </section>

        <section className="entry-panel w-full max-w-[400px] justify-self-end rounded-3xl border border-white/90 bg-white/92 p-8 shadow-[0_24px_60px_rgba(120,80,60,0.13)] backdrop-blur-md">
          <div className="flex items-center gap-2.5">
            <TomatoIcon size={34} />
            <div>
              <p className="text-[15px] font-semibold tracking-tight text-stone-800">ResumeMate</p>
              <p className="text-[10.5px] text-stone-400">
                {inReset ? '用绑定邮箱找回密码' : '登录后开始攒你的星图'}
              </p>
            </div>
          </div>

          {!inReset && (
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
          )}

          {inReset && (
            <div className="mt-6 flex items-center justify-between text-[11px] text-stone-400">
              <span>第 {step} 步 / 共 2 步</span>
              <button
                type="button"
                onClick={backToLogin}
                className="text-primary/80 transition-colors hover:text-primary"
              >
                返回登录
              </button>
            </div>
          )}

          {!inReset && (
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

              {isRegister && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600" htmlFor="email">
                    邮箱（用于找回密码，可不填）
                  </label>
                  <input
                    id="email"
                    type="email"
                    value={form.email}
                    onChange={updateField('email')}
                    placeholder="name@example.com"
                    className={inputClass}
                    autoComplete="email"
                  />
                </div>
              )}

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

              {!isRegister && (
                <div className="text-right">
                  <button
                    type="button"
                    onClick={startReset}
                    className="text-[11.5px] text-stone-500 transition-colors hover:text-primary"
                  >
                    忘记密码
                  </button>
                </div>
              )}

              {error && (
                <div className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-600">{error}</div>
              )}
              {!error && notice && (
                <div className="rounded-md bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                  {notice}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-full bg-primary px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (isRegister ? '注册中…' : '登录中…') : isRegister ? '创建账号' : '登录'}
              </button>
            </form>
          )}

          {step === 1 && (
            <form
              className="mt-5 space-y-4"
              onSubmit={(e) => {
                e.preventDefault()
                handleSendCode()
              }}
              noValidate
            >
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600" htmlFor="reset-email">
                  绑定邮箱
                </label>
                <input
                  id="reset-email"
                  type="email"
                  value={resetForm.email}
                  onChange={updateResetField('email')}
                  placeholder="注册时填写的邮箱"
                  className={inputClass}
                  autoComplete="email"
                />
                <p className="mt-1 text-[11px] text-stone-400">
                  验证码会发到这个邮箱，10 分钟内有效。
                </p>
              </div>

              {error && (
                <div className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-600">{error}</div>
              )}

              <button
                type="submit"
                disabled={sending}
                className="w-full rounded-full bg-primary px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-60"
              >
                {sending ? '发送中…' : '发送验证码'}
              </button>
            </form>
          )}

          {step === 2 && (
            <form className="mt-5 space-y-4" onSubmit={handleReset} noValidate>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600" htmlFor="reset-code">
                  验证码
                </label>
                <div className="flex gap-2">
                  <input
                    id="reset-code"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={resetForm.code}
                    onChange={updateResetField('code')}
                    placeholder="6 位数字"
                    className={`${inputClass} tracking-[0.3em]`}
                    autoComplete="one-time-code"
                  />
                  <button
                    type="button"
                    onClick={handleSendCode}
                    disabled={sending || countdown > 0}
                    className="shrink-0 whitespace-nowrap rounded-xl border border-primary/20 px-3 text-xs text-stone-600 transition-colors hover:border-primary/40 hover:text-primary disabled:cursor-not-allowed disabled:text-stone-400"
                  >
                    {countdown > 0 ? `${countdown} 秒后重发` : sending ? '发送中…' : '重新发送'}
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-stone-400">收件邮箱：{resetForm.email.trim()}</p>
              </div>

              {devCode && (
                <div className="rounded-md bg-primary-light/50 px-3 py-2 text-[11px] text-stone-500">
                  演示验证码：{devCode}（未配置邮件服务）
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600" htmlFor="reset-password">
                  新密码
                </label>
                <input
                  id="reset-password"
                  type="password"
                  value={resetForm.password}
                  onChange={updateResetField('password')}
                  placeholder={`${MIN_PASSWORD}-${MAX_PASSWORD} 位`}
                  className={inputClass}
                  autoComplete="new-password"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600" htmlFor="reset-confirm">
                  确认新密码
                </label>
                <input
                  id="reset-confirm"
                  type="password"
                  value={resetForm.confirm}
                  onChange={updateResetField('confirm')}
                  placeholder="再次输入新密码"
                  className={inputClass}
                  autoComplete="new-password"
                />
              </div>

              {error && (
                <div className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-600">{error}</div>
              )}
              {!error && notice && (
                <div className="rounded-md bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                  {notice}
                </div>
              )}

              <button
                type="submit"
                disabled={resetting}
                className="w-full rounded-full bg-primary px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-60"
              >
                {resetting ? '提交中…' : '重置密码'}
              </button>
            </form>
          )}

          {!inReset && (
            <p className="mt-4 text-center text-[11px] text-slate-400">
              {isRegister ? '已有账号？切换到登录' : '还没有账号？切换到注册'}
            </p>
          )}

          <div className="mt-2 text-center">
            <button
              type="button"
              onClick={() => setTutorialOpen(true)}
              className="text-[11px] text-stone-400 underline-offset-4 transition-colors hover:text-primary hover:underline"
            >
              新手教学
            </button>
          </div>
        </section>
      </div>

      <TutorialModal open={tutorialOpen} onClose={() => setTutorialOpen(false)} />
    </div>
  )
}
