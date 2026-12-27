// 隐私说明页：静态内容，用短句回答六个问题
const SECTIONS = [
  {
    title: '你的数据存在哪里',
    body: [
      '所有经历、简历、附件都保存在你这台设备的本地服务和浏览器本地存储中。',
      '我们没有云端数据库，数据不会上传到任何第三方服务器。'
    ]
  },
  {
    title: 'AI 会看到什么',
    body: [
      '当你点击诊断时，只会发送三类内容：',
      '① 你本次勾选的那几条经历；',
      '② 你填写的目标场景和要求原文；',
      '③ 你勾选的历史反馈记录（如果有）。',
      '其余数据不会发送。每次诊断前，界面会显示「本次将发送：N 条经历」，你可以核对后再点确认。'
    ]
  },
  {
    title: 'AI 不会看到什么',
    body: [
      '你的其他经历、未勾选的反馈、附件原文件都不会发送。',
      '附件中的文字如果经过 OCR 提取，提取结果会作为经历内容的一部分，是否发送取决于你是否勾选了这条经历。'
    ]
  },
  {
    title: '第三方服务说明',
    body: [
      'AI 能力由通义千问提供，请求经由其接口处理。',
      '请勿在经历内容中填写身份证号、银行卡号、密码等敏感信息。'
    ]
  },
  {
    title: '你可以随时做什么',
    list: ['编辑或删除任意一条经历', '一键导出全部数据带走', '一键清空全部数据（不可恢复）']
  },
  {
    title: '关于他人的信息',
    body: [
      '如果经历中涉及同学、老师、同事的姓名或联系方式，建议在录入时就使用「某同学」「某老师」等代称，或在导出时使用脱敏选项。'
    ]
  }
]

export default function PrivacyPage({ onBack }) {
  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-[22px] font-medium tracking-[0.02em] text-stone-800">隐私说明</h1>
          <p className="mt-1 text-sm text-stone-500">
            这份说明用短句写成，只回答六个问题。
          </p>
        </div>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="rounded-full border border-primary/20 px-3 py-1.5 text-xs text-stone-500 transition-colors hover:bg-white"
          >
            返回
          </button>
        )}
      </div>

      <div className="mt-5 space-y-3">
        {SECTIONS.map((section, index) => (
          <section
            key={section.title}
            className="rounded-2xl border border-white/80 bg-white/85 p-5 shadow-sm"
          >
            <h2 className="text-sm font-semibold text-stone-800">
              {index + 1}. {section.title}
            </h2>
            {section.body?.map((line) => (
              <p key={line} className="mt-2 text-xs leading-relaxed text-stone-600">
                {line}
              </p>
            ))}
            {section.list && (
              <ul className="mt-2 space-y-1 text-xs text-stone-600">
                {section.list.map((item) => (
                  <li key={item}>· {item}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      <p className="mt-6 text-[11px] text-stone-400">
        这份说明会随功能变化更新。如需再次查看，可在「设置 → 隐私说明」进入。
      </p>
    </div>
  )
}
