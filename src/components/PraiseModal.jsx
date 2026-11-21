import { useMemo } from 'react'
import { categoryLabel, formatDateTime } from '../constants.js'
import { TomatoIcon } from './TomatoArt.jsx'

const PRAISES = [
  '人生没有白走的路，每一步都算数。你认真记录的今天，会成为未来闪光的伏笔。',
  '青春由磨砺而出彩，人生因奋斗而升华。愿你在一次次记录里，看见更坚定的自己。',
  '成长从来不是一蹴而就，它藏在你一次次认真记录里。今天这颗小番茄，值得被记住。',
  '把经历写下来，是把努力交给时间保管。继续记录，你会看见自己一点点长大。',
  '所有的从容，都是厚积薄发。为认真生活的你，种下一颗小番茄。',
  '一点一滴，皆是成长；一笔一画，终成履历。你今天写下的，未来都会替你说话。'
]

export default function PraiseModal({ experience, onClose, onContinue }) {
  const praise = useMemo(
    () => PRAISES[Math.floor(Math.random() * PRAISES.length)],
    [experience?.id]
  )

  if (!experience) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
      <button
        type="button"
        aria-label="关闭"
        onClick={onClose}
        className="absolute inset-0 bg-stone-900/25"
      />
      <div className="relative w-full max-w-md overflow-hidden rounded-3xl bg-cream p-7 text-center shadow-[0_20px_60px_rgba(80,50,40,0.18)] ring-1 ring-primary/10">
        <span className="absolute left-6 top-6 text-lg text-primary/40">✦</span>
        <span className="absolute right-8 top-10 text-sm text-mint">✦</span>
        <span className="absolute bottom-10 left-10 text-xs text-butter">✦</span>

        <TomatoIcon size={64} className="mx-auto" />
        <p className="mt-3 text-[11px] font-medium tracking-[0.2em] text-primary">
          又收获一颗{categoryLabel(experience.category)}小番茄
        </p>
        <h3 className="mt-2 text-lg font-semibold leading-snug text-stone-800">
          {experience.title}
        </h3>
        <p className="mt-1 text-[11px] text-stone-400">
          记录于 {formatDateTime(experience.created_at)}
        </p>

        <p className="mt-4 rounded-2xl bg-primary-light/50 px-4 py-3 text-sm leading-relaxed text-stone-600">
          {praise}
        </p>

        <div className="mt-6 flex justify-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-primary/20 px-4 py-2 text-sm text-stone-500 transition-colors hover:bg-white"
          >
            回番茄星球
          </button>
          <button
            type="button"
            onClick={onContinue}
            className="rounded-full bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-dark"
          >
            再种一颗
          </button>
        </div>
      </div>
    </div>
  )
}
