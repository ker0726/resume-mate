import { useEffect, useState } from 'react'
import { apiFetch } from '../api.js'
import ProofUploader from '../components/ProofUploader.jsx'

const EMPTY = {
  real_name: '',
  birthday: '',
  phone: '',
  email: '',
  gender: '',
  identity: '',
  student_no: '',
  class_name: '',
  major: '',
  college: ''
}

const TEXT_FIELDS = [
  ['real_name', '姓名', '如：张小明', 20],
  ['phone', '电话号码', '11 位手机号', 11],
  ['email', '邮箱', '如：name@example.com', 60],
  ['student_no', '学号', '如：2023010101', 30],
  ['class_name', '班级', '如：计算机 2301 班', 40],
  ['major', '专业', '如：计算机科学与技术', 40],
  ['college', '学院', '如：信息工程学院', 40]
]

const inputClass =
  'mt-1.5 w-full rounded-xl border border-primary/15 bg-white px-3 py-2 text-sm outline-none transition-colors focus:border-primary'

export default function ProfilePage({ demo, nickname }) {
  const [profile, setProfile] = useState({ ...EMPTY, nickname })
  const [photos, setPhotos] = useState([])
  const [agreed, setAgreed] = useState(false)
  const [loading, setLoading] = useState(!demo)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [notice, setNotice] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (demo) return
    let cancelled = false
    apiFetch('/api/profile')
      .then((data) => {
        if (cancelled) return
        setProfile({ ...EMPTY, ...data.profile })
        setPhotos(data.photos || [])
        setAgreed(Boolean(data.profile?.privacy_agreed_at))
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || '资料加载失败')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [demo])

  const updateField = (key) => (event) => {
    setProfile((prev) => ({ ...prev, [key]: event.target.value }))
    setNotice(null)
  }

  const handleSave = async () => {
    setNotice(null)
    setError('')
    if (!agreed) {
      setError('请先阅读并同意隐私说明，再保存个人信息')
      return
    }
    if (profile.phone && !/^1\d{10}$/.test(profile.phone.trim())) {
      setError('请输入 11 位手机号')
      return
    }
    if (profile.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(profile.email.trim())) {
      setError('请输入正确的邮箱地址')
      return
    }

    if (demo) {
      setProfile((prev) => ({ ...prev, privacy_agreed_at: new Date().toISOString() }))
      setNotice({ tone: 'green', text: '演示模式：个人信息仅保存在当前页面，不会上传。' })
      return
    }

    setSaving(true)
    try {
      const data = await apiFetch('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({ ...EMPTY, ...profile, privacy_agreed: true })
      })
      setProfile({ ...EMPTY, ...data.profile })
      setPhotos(data.photos || [])
      setNotice({ tone: 'green', text: '个人信息已保存，之后生成简历会自动带入。' })
    } catch (err) {
      setError(err.message || '保存失败，请稍后重试')
    } finally {
      setSaving(false)
    }
  }

  const photoItems = photos.map((photo) => ({
    key: `photo-${photo.id}`,
    url: photo.url,
    name: photo.name || '证件照'
  }))

  const handleAddPhotos = async (files) => {
    setError('')
    setNotice(null)

    if (demo) {
      const next = files.map((file, index) => ({
        id: `demo-${Date.now()}-${index}`,
        url: URL.createObjectURL(file),
        name: file.name
      }))
      setPhotos((prev) => [...next, ...prev].slice(0, 8))
      return
    }

    const payload = new FormData()
    for (const file of files) payload.append('photos', file)
    setUploading(true)
    try {
      const data = await apiFetch('/api/profile/photos', { method: 'POST', body: payload })
      setPhotos(data.photos || [])
      setNotice({ tone: 'green', text: '证件照已上传，生成简历时可以选用。' })
    } catch (err) {
      setError(err.message || '证件照上传失败，请稍后重试')
    } finally {
      setUploading(false)
    }
  }

  const handleRemovePhoto = async (key) => {
    const id = key.replace(/^photo-/, '')
    if (demo) {
      setPhotos((prev) => prev.filter((photo) => String(photo.id) !== id))
      return
    }
    try {
      const data = await apiFetch(`/api/profile/photos/${id}`, { method: 'DELETE' })
      setPhotos(data.photos || [])
    } catch (err) {
      setError(err.message || '删除失败，请稍后重试')
    }
  }

  return (
    <div>
      <h1 className="font-serif text-[22px] font-medium tracking-[0.02em] text-stone-800">我的</h1>
      <p className="mt-1 text-sm text-slate-500">
        完善个人信息与证件照，生成简历时会自动带入，不用每次重复填写。
      </p>

      {demo && (
        <div className="mt-4 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-700">
          演示模式：资料只保存在当前页面，不会上传到服务器。
        </div>
      )}

      <div className="mt-5 rounded-2xl border border-white/80 bg-white/85 p-5 shadow-sm">
        <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-primary-light/30 px-3 py-3">
          <input
            type="checkbox"
            checked={agreed}
            onChange={(event) => setAgreed(event.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[#C9432E]"
          />
          <span className="text-xs leading-relaxed text-stone-600">
            我已阅读并同意隐私说明：姓名、生日、电话、邮箱、性别、身份、学号、班级、专业、学院与证件照仅用于为你生成简历，不会用于其他用途；你可以随时修改或删除。
          </span>
        </label>

        {loading ? (
          <p className="mt-6 text-center text-sm text-stone-400">正在读取个人信息…</p>
        ) : (
          <>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {TEXT_FIELDS.map(([key, label, placeholder, max]) => (
                <label key={key} className="block text-xs text-slate-500">
                  {label}
                  <input
                    value={profile[key] || ''}
                    maxLength={max}
                    onChange={updateField(key)}
                    placeholder={placeholder}
                    className={inputClass}
                  />
                </label>
              ))}

              <label className="block text-xs text-slate-500">
                生日
                <input
                  type="date"
                  value={profile.birthday || ''}
                  onChange={updateField('birthday')}
                  className={inputClass}
                />
              </label>

              <label className="block text-xs text-slate-500">
                性别
                <select value={profile.gender || ''} onChange={updateField('gender')} className={inputClass}>
                  <option value="">请选择</option>
                  <option value="男">男</option>
                  <option value="女">女</option>
                  <option value="其他">其他</option>
                </select>
              </label>

              <label className="block text-xs text-slate-500">
                身份
                <select
                  value={profile.identity || ''}
                  onChange={updateField('identity')}
                  className={inputClass}
                >
                  <option value="">请选择</option>
                  <option value="在校本科生">在校本科生</option>
                  <option value="在校研究生">在校研究生</option>
                  <option value="应届毕业生">应届毕业生</option>
                  <option value="其他">其他</option>
                </select>
              </label>
            </div>

            <div className="mt-5 flex items-center justify-end gap-3">
              {notice && (
                <span
                  className={`mr-auto text-xs ${
                    notice.tone === 'green' ? 'text-emerald-600' : 'text-amber-600'
                  }`}
                >
                  {notice.text}
                </span>
              )}
              {error && <span className="mr-auto text-xs text-red-600">{error}</span>}
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="rounded-full bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? '保存中…' : '保存个人信息'}
              </button>
            </div>
          </>
        )}
      </div>

      <div className="mt-5 rounded-2xl border border-white/80 bg-white/85 p-5 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-stone-800">我的证件照</h2>
            <p className="mt-1 text-xs text-slate-500">
              可上传多张，生成简历时选择一张使用；旧照片可随时删除。
            </p>
          </div>
          {uploading && <span className="text-xs text-stone-400">上传中…</span>}
        </div>

        <div className="mt-3">
          <ProofUploader
            items={photoItems}
            onAdd={handleAddPhotos}
            onRemove={handleRemovePhoto}
            max={8}
            addLabel="上传证件照"
            hint="最多 8 张，单张不超过 5MB；点击 × 删除旧照片。"
          />
        </div>
      </div>
    </div>
  )
}
