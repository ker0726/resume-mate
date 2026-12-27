import { useEffect, useState } from 'react'

// 每个分镜 5 秒，进度按 100ms 节拍推进
const SCENE_MS = 5000
const TICK_MS = 100

// 分镜示意图：全部用内嵌 SVG 画，不依赖图片与外部视频

// ① 录入经历素材：左表单右经历卡片
function SceneCapture() {
  return (
    <svg viewBox="0 0 360 200" className="h-full w-full" aria-hidden="true">
      <rect x="16" y="16" width="152" height="168" rx="10" fill="#FFFFFF" stroke="#F1E4DA" />
      <rect x="28" y="30" width="52" height="7" rx="3.5" fill="#E4573D" opacity="0.7" />
      <rect x="28" y="48" width="128" height="18" rx="5" fill="#FFFBF2" stroke="#EFE2D8" />
      <rect x="34" y="54" width="50" height="5" rx="2.5" fill="#C9C1B8" />
      <rect x="28" y="74" width="128" height="18" rx="5" fill="#FFFBF2" stroke="#EFE2D8" />
      <rect x="34" y="80" width="38" height="5" rx="2.5" fill="#C9C1B8" />
      <rect x="28" y="100" width="128" height="52" rx="5" fill="#FBE7E0" stroke="#E4573D" strokeOpacity="0.3" />
      <rect x="34" y="109" width="100" height="5" rx="2.5" fill="#E4573D" opacity="0.55" />
      <rect x="34" y="120" width="76" height="5" rx="2.5" fill="#E4573D" opacity="0.35" />
      <rect x="34" y="131" width="92" height="5" rx="2.5" fill="#E4573D" opacity="0.28" />
      <rect x="28" y="160" width="58" height="16" rx="8" fill="#E4573D" />
      <rect x="94" y="160" width="42" height="16" rx="8" fill="#FBE7E0" />

      <rect x="184" y="24" width="160" height="70" rx="10" fill="#FFFFFF" stroke="#F1E4DA" />
      <circle cx="206" cy="46" r="10" fill="#FBE7E0" />
      <path d="M206 41v10M201 46h10" stroke="#E4573D" strokeWidth="1.6" strokeLinecap="round" />
      <rect x="226" y="38" width="86" height="6" rx="3" fill="#8C837A" />
      <rect x="226" y="50" width="58" height="5" rx="2.5" fill="#D6CEC5" />
      <rect x="196" y="68" width="42" height="14" rx="7" fill="#FBF2C9" />
      <rect x="244" y="68" width="34" height="14" rx="7" fill="#DCEEE1" />

      <rect x="184" y="108" width="160" height="70" rx="10" fill="#FFFFFF" stroke="#F1E4DA" opacity="0.7" />
      <circle cx="206" cy="130" r="10" fill="#F8DEDF" />
      <rect x="226" y="122" width="72" height="6" rx="3" fill="#C9C1B8" />
      <rect x="226" y="134" width="46" height="5" rx="2.5" fill="#E2DBD3" />
      <rect x="196" y="152" width="36" height="14" rx="7" fill="#FBE7E0" />
    </svg>
  )
}

// ② 粘贴招新要求做诊断：左边是 JD 文本，右边是匹配度
function SceneDiagnose() {
  const bars = [
    { y: 62, width: 132, label: 0.85 },
    { y: 96, width: 96, label: 0.6 },
    { y: 130, width: 58, label: 0.36 },
    { y: 164, width: 30, label: 0.18 }
  ]
  return (
    <svg viewBox="0 0 360 200" className="h-full w-full" aria-hidden="true">
      <rect x="16" y="14" width="142" height="172" rx="10" fill="#FFFFFF" stroke="#F1E4DA" />
      <rect x="28" y="26" width="46" height="6" rx="3" fill="#8C837A" />
      <rect x="28" y="40" width="118" height="5" rx="2.5" fill="#DDD6CE" />
      <rect x="28" y="51" width="104" height="5" rx="2.5" fill="#DDD6CE" />
      <rect x="28" y="62" width="96" height="5" rx="2.5" fill="#F3C9BE" />
      <rect x="28" y="73" width="112" height="5" rx="2.5" fill="#DDD6CE" />
      <rect x="28" y="84" width="88" height="5" rx="2.5" fill="#DDD6CE" />
      <rect x="28" y="95" width="104" height="5" rx="2.5" fill="#F3C9BE" />
      <rect x="28" y="106" width="72" height="5" rx="2.5" fill="#DDD6CE" />
      <rect x="28" y="117" width="98" height="5" rx="2.5" fill="#DDD6CE" />
      <rect x="28" y="128" width="84" height="5" rx="2.5" fill="#DDD6CE" />
      <rect x="28" y="139" width="60" height="5" rx="2.5" fill="#DDD6CE" />
      <rect x="28" y="158" width="64" height="16" rx="8" fill="#E4573D" />

      <rect x="174" y="14" width="170" height="172" rx="10" fill="#FFFFFF" stroke="#F1E4DA" />
      <rect x="188" y="26" width="40" height="6" rx="3" fill="#8C837A" />
      <rect x="272" y="20" width="58" height="20" rx="10" fill="#FBE7E0" />
      <text x="301" y="34" textAnchor="middle" fontSize="10" fill="#C9432E">
        匹配度 72%
      </text>
      {bars.map((bar) => (
        <g key={bar.y}>
          <rect x="188" y={bar.y} width="70" height="6" rx="3" fill="#E2DBD3" />
          <rect x="188" y={bar.y + 12} width="144" height="9" rx="4.5" fill="#F4EEE7" />
          <rect x="188" y={bar.y + 12} width={bar.width} height="9" rx="4.5" fill="#E4573D" opacity={0.45 + bar.label * 0.55} />
        </g>
      ))}
    </svg>
  )
}

// ③ 生成简历预演：一页纸的排版示意
function SceneResume() {
  return (
    <svg viewBox="0 0 360 200" className="h-full w-full" aria-hidden="true">
      <rect x="26" y="34" width="52" height="18" rx="9" fill="#FBF2C9" />
      <text x="52" y="47" textAnchor="middle" fontSize="10" fill="#8A7A3D">
        一页纸
      </text>
      <rect x="282" y="150" width="56" height="18" rx="9" fill="#DCEEE1" />
      <text x="310" y="163" textAnchor="middle" fontSize="10" fill="#4C7A5C">
        自动排版
      </text>

      <rect x="104" y="10" width="152" height="180" rx="7" fill="#FFFFFF" stroke="#F1E4DA" />
      <rect x="120" y="24" width="62" height="10" rx="4" fill="#4A423C" />
      <rect x="120" y="40" width="104" height="5" rx="2.5" fill="#D6CEC5" />
      <path d="M120 52h120" stroke="#E4573D" strokeWidth="1.2" opacity="0.6" />

      <rect x="120" y="62" width="6" height="6" rx="1.5" fill="#E4573D" />
      <rect x="132" y="62" width="34" height="6" rx="3" fill="#8C837A" />
      <rect x="120" y="76" width="120" height="4.5" rx="2.25" fill="#E4DDD5" />
      <rect x="120" y="86" width="108" height="4.5" rx="2.25" fill="#E4DDD5" />
      <rect x="120" y="96" width="116" height="4.5" rx="2.25" fill="#E4DDD5" />

      <rect x="120" y="114" width="6" height="6" rx="1.5" fill="#E4573D" />
      <rect x="132" y="114" width="46" height="6" rx="3" fill="#8C837A" />
      <rect x="120" y="128" width="112" height="4.5" rx="2.25" fill="#E4DDD5" />
      <rect x="120" y="138" width="120" height="4.5" rx="2.25" fill="#E4DDD5" />
      <rect x="120" y="148" width="88" height="4.5" rx="2.25" fill="#F3C9BE" />

      <rect x="120" y="164" width="6" height="6" rx="1.5" fill="#E4573D" />
      <rect x="132" y="164" width="28" height="6" rx="3" fill="#8C837A" />
      <rect x="120" y="176" width="100" height="4.5" rx="2.25" fill="#E4DDD5" />
    </svg>
  )
}

// ④ 导出简历到「我的模板」：文件卡片 + 下载箭头 + 归档文件夹
function SceneExport() {
  return (
    <svg viewBox="0 0 360 200" className="h-full w-full" aria-hidden="true">
      <rect x="30" y="44" width="96" height="112" rx="8" fill="#FFFFFF" stroke="#F1E4DA" />
      <path d="M106 44h8a8 8 0 0 1 8 8v14h-16z" fill="#FBE7E0" />
      <text x="60" y="76" fontSize="12" fill="#C9432E">
        DOCX
      </text>
      <rect x="44" y="88" width="66" height="4.5" rx="2.25" fill="#DDD6CE" />
      <rect x="44" y="99" width="54" height="4.5" rx="2.25" fill="#DDD6CE" />
      <rect x="44" y="110" width="60" height="4.5" rx="2.25" fill="#DDD6CE" />
      <rect x="44" y="128" width="40" height="12" rx="6" fill="#FBE7E0" />

      <path d="M150 84v28" stroke="#E4573D" strokeWidth="2" strokeLinecap="round" />
      <path d="M140 106l10 10 10-10" stroke="#E4573D" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />

      <path d="M184 76h32l8 10h86a8 8 0 0 1 8 8v52a8 8 0 0 1-8 8H184a8 8 0 0 1-8-8V84a8 8 0 0 1 8-8z" fill="#FBF2C9" />
      <rect x="192" y="100" width="88" height="6" rx="3" fill="#E3D3A2" />
      <rect x="192" y="114" width="66" height="6" rx="3" fill="#E3D3A2" />
      <rect x="192" y="128" width="78" height="6" rx="3" fill="#E3D3A2" />
      <text x="240" y="70" fontSize="10" fill="#8A7A3D" textAnchor="middle">
        我的模板
      </text>
    </svg>
  )
}

// ⑤ 模拟面试与视频面试：摄像头画面 + 评分条
function SceneInterview() {
  return (
    <svg viewBox="0 0 360 200" className="h-full w-full" aria-hidden="true">
      <rect x="20" y="26" width="152" height="112" rx="10" fill="#4A423C" />
      <circle cx="96" cy="72" r="17" fill="#F8DEDF" />
      <path d="M68 124c3-18 14-28 28-28s25 10 28 28z" fill="#F8DEDF" />
      <circle cx="156" cy="40" r="4" fill="#E4573D" />
      <rect x="20" y="150" width="152" height="26" rx="8" fill="#FFFFFF" stroke="#F1E4DA" />
      <rect x="30" y="159" width="88" height="5" rx="2.5" fill="#DDD6CE" />
      <circle cx="156" cy="163" r="6" fill="#E4573D" opacity="0.7" />

      <rect x="186" y="26" width="158" height="150" rx="10" fill="#FFFFFF" stroke="#F1E4DA" />
      <rect x="198" y="38" width="52" height="6" rx="3" fill="#8C837A" />
      <rect x="198" y="54" width="56" height="5" rx="2.5" fill="#D6CEC5" />
      <rect x="198" y="68" width="134" height="8" rx="4" fill="#F4EEE7" />
      <rect x="198" y="68" width="108" height="8" rx="4" fill="#E4573D" opacity="0.8" />
      <rect x="198" y="86" width="44" height="5" rx="2.5" fill="#D6CEC5" />
      <rect x="198" y="100" width="134" height="8" rx="4" fill="#F4EEE7" />
      <rect x="198" y="100" width="76" height="8" rx="4" fill="#E4573D" opacity="0.6" />
      <rect x="198" y="118" width="38" height="5" rx="2.5" fill="#D6CEC5" />
      <rect x="198" y="132" width="134" height="8" rx="4" fill="#F4EEE7" />
      <rect x="198" y="132" width="52" height="8" rx="4" fill="#E4573D" opacity="0.45" />
      <rect x="198" y="152" width="66" height="16" rx="8" fill="#FBE7E0" />
      <text x="231" y="164" textAnchor="middle" fontSize="10" fill="#C9432E">
        共 6 题
      </text>
    </svg>
  )
}

const SCENES = [
  {
    key: 'capture',
    label: '录入素材',
    title: '先把做过的事，一件件写进经历库',
    desc: [
      '左边照着填：你负责什么、怎么做的、最后结果怎么样，能量化就写数字。',
      '保存后它会变成星图里的一颗星，之后随时能翻出来改和补充。'
    ],
    Art: SceneCapture
  },
  {
    key: 'diagnose',
    label: '做诊断',
    title: '把目标岗位的招新要求整段粘进来',
    desc: [
      '粘贴 JD 之后点「开始诊断」，系统会逐条对照你已有的经历。',
      '匹配度低的地方会指出缺什么素材，补完再诊断一次就更新了。'
    ],
    Art: SceneDiagnose
  },
  {
    key: 'resume',
    label: '生成简历',
    title: '选好场景，先看看简历长什么样',
    desc: [
      '系统按诊断结果自动排版，尽量把亮点压在一页纸里。',
      '不满意可以直接提修改意见，下一版会按你的要求逐条改。'
    ],
    Art: SceneResume
  },
  {
    key: 'export',
    label: '导出简历',
    title: '满意了就导出，文件自动存进「我的模板」',
    desc: [
      '支持导出 Word 等格式，文件名会带上目标岗位，翻找方便。',
      '每次导出都会留一条记录，随时能下载，也能按意见重做。'
    ],
    Art: SceneExport
  },
  {
    key: 'interview',
    label: '模拟面试',
    title: '简历投出去之前，先模拟面一遍',
    desc: [
      '按你的经历自动出题，答完给评分和更具体的表达建议。',
      '视频模式还会看语速、停顿和表情，每次面试记录都能回看。'
    ],
    Art: SceneInterview
  }
]

export default function TutorialModal({ open, onClose, autoPlay = true }) {
  const [index, setIndex] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const [playing, setPlaying] = useState(autoPlay)

  // 每次打开都从第一镜重新开始
  useEffect(() => {
    if (!open) return
    setIndex(0)
    setElapsed(0)
    setPlaying(autoPlay)
  }, [open, autoPlay])

  // 播放中按节拍推进进度；暂停、关闭或卸载时清理计时器
  useEffect(() => {
    if (!open || !playing) return undefined
    const timer = setInterval(() => setElapsed((prev) => prev + TICK_MS), TICK_MS)
    return () => clearInterval(timer)
  }, [open, playing])

  // 当前分镜播满 5 秒就自动切下一镜，最后一镜播完停在原地
  useEffect(() => {
    if (!open || elapsed < SCENE_MS) return
    if (index < SCENES.length - 1) {
      setIndex(index + 1)
      setElapsed(0)
    } else {
      setPlaying(false)
      setElapsed(SCENE_MS)
    }
  }, [open, elapsed, index])

  if (!open) return null

  const scene = SCENES[index]
  const Art = scene.Art
  const sceneProgress = Math.min(elapsed / SCENE_MS, 1)
  const totalProgress =
    (index * SCENE_MS + Math.min(elapsed, SCENE_MS)) / (SCENES.length * SCENE_MS)
  const atLast = index === SCENES.length - 1

  const goTo = (next) => {
    const clamped = Math.min(Math.max(next, 0), SCENES.length - 1)
    setIndex(clamped)
    setElapsed(0)
    // 最后一镜播完后手动翻镜，顺手恢复自动播放，避免停在静止画面
    if (atLast && elapsed >= SCENE_MS) setPlaying(true)
  }

  const togglePlay = () => {
    if (!playing && atLast && elapsed >= SCENE_MS) {
      // 最后一镜播完后再点播放，从这一镜重新看
      setElapsed(0)
      setPlaying(true)
      return
    }
    setPlaying((prev) => !prev)
  }

  const controlClass =
    'rounded-full border border-primary/20 px-4 py-1.5 text-xs text-stone-600 transition-colors hover:border-primary/40 hover:text-primary disabled:cursor-not-allowed disabled:border-stone-200 disabled:text-stone-300'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/30 p-6"
      role="dialog"
      aria-modal="true"
      aria-label="新手教学"
    >
      <button type="button" aria-label="关闭教学" onClick={onClose} className="absolute inset-0" />

      <div className="relative w-full max-w-2xl overflow-hidden rounded-2xl border border-primary/10 bg-[#FFFBF2] shadow-[0_24px_60px_rgba(80,50,40,0.22)]">
        {/* 顶部总进度 */}
        <div className="h-1 w-full bg-primary/10">
          <div
            className="h-full bg-primary transition-all duration-100 ease-linear"
            style={{ width: `${totalProgress * 100}%` }}
          />
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="关闭"
          className="absolute right-3 top-4 flex h-7 w-7 items-center justify-center rounded-full text-stone-400 transition-colors hover:bg-white hover:text-stone-600"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path d="M2.5 2.5l9 9M11.5 2.5l-9 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>

        <div className="px-8 pt-5">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-primary-light px-2 py-0.5 text-[10px] font-medium text-primary">
              {index + 1} / {SCENES.length}
            </span>
            <span className="text-[11px] text-stone-400">{scene.label}</span>
          </div>

          <h3 className="mt-3 font-serif text-[19px] leading-snug text-stone-800">{scene.title}</h3>

          <div className="mt-4 h-[208px] overflow-hidden rounded-xl border border-primary/10 bg-white/70">
            <Art />
          </div>

          <div className="mt-3.5 space-y-1">
            <p className="text-[12.5px] leading-relaxed text-stone-600">{scene.desc[0]}</p>
            <p className="text-[12.5px] leading-relaxed text-stone-500">{scene.desc[1]}</p>
          </div>
        </div>

        {/* 分镜进度：当前这一镜内部走了多少 */}
        <div className="mt-4 flex gap-1.5 px-8">
          {SCENES.map((item, i) => {
            const fill = i < index ? 1 : i === index ? sceneProgress : 0
            return (
              <div key={item.key} className="h-1 flex-1 overflow-hidden rounded-full bg-primary/10">
                <div
                  className="h-full rounded-full bg-primary/70 transition-all duration-100 ease-linear"
                  style={{ width: `${fill * 100}%` }}
                />
              </div>
            )
          })}
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-primary/10 px-8 py-3.5">
          <button type="button" onClick={() => goTo(index - 1)} disabled={index === 0} className={controlClass}>
            上一镜
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={togglePlay}
              className="rounded-full bg-primary px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-primary-dark"
            >
              {playing ? '暂停' : '播放'}
            </button>
            <button
              type="button"
              onClick={() => goTo(index + 1)}
              disabled={atLast}
              className={controlClass}
            >
              下一镜
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-2 text-xs text-stone-400 transition-colors hover:text-stone-600"
            >
              跳过
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
