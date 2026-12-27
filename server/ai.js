// 通义千问（OpenAI 兼容模式）调用：只在后端使用，Key 来自环境变量，绝不输出到前端或日志
// 说明：官方 DashScope 兼容端点对当前密钥可用；如有独立的 Token Plan 网关，可用 TOKEN_PLAN_BASE_URL 覆盖
const BASE_URL = (
  process.env.TOKEN_PLAN_BASE_URL || 'https://dashscope.aliyuncs.com/compatible-mode/v1'
).replace(/\/$/, '')
const MODEL = process.env.TOKEN_PLAN_MODEL || 'qwen3.8-max'
const TIMEOUT_MS = 40000

// 标签只能从这个池子选，AI 不得新增
export const TAG_POOL = [
  '领导力',
  '团队协作',
  '技术实现',
  '数据分析',
  '沟通表达',
  '组织策划',
  '抗压能力',
  '学习能力',
  '创新思维',
  '成果量化'
]

const TAG_SYSTEM = `你是一个简历经历标签助手。你必须只输出一个 json 对象，不要输出任何解释、Markdown 或多余文字。
任务：从固定标签池中挑选 1-5 个最符合该经历的标签，同时提取 1-5 个核心技能。
固定标签池（tags 只能从中选择，不得新增、不得改写）：${TAG_POOL.join('、')}
输出 json 结构示例：{"tags":["技术实现","成果量化"],"skills":["Python","数据清洗"]}
要求：tags 必须是数组且每个元素都来自上述标签池；skills 必须是数组，填写具体技能或工具名称。`

const buildTagUser = (exp) =>
  [
    `经历名称：${exp.title || ''}`,
    `分类：${exp.category || ''}`,
    `情境：${exp.situation || ''}`,
    `动作：${exp.action || ''}`,
    `结果：${exp.result || ''}`,
    `量化：${exp.metrics || ''}`
  ].join('\n')

async function callQwenJson({ system, user, retries = 1 }) {
  const apiKey = process.env.TOKEN_PLAN_API_KEY
  if (!apiKey) {
    return { fallback: true, error: '未配置 TOKEN_PLAN_API_KEY' }
  }

  let lastError = ''
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
    try {
      const res = await fetch(`${BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: MODEL,
          // 关闭思考过程，显著降低时延；结构化输出靠 response_format + 提示词约束
          enable_thinking: false,
          max_tokens: 4000,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user }
          ]
        }),
        signal: controller.signal
      })
      clearTimeout(timer)

      if (!res.ok) {
        lastError = `HTTP ${res.status}`
        continue
      }
      const data = await res.json()
      const content = data?.choices?.[0]?.message?.content
      if (!content) {
        lastError = '模型返回为空'
        continue
      }
      // 解析失败时进入重试，最终按 fallback 处理，避免把非法 JSON 传给前端
      const parsed = JSON.parse(content)
      return { json: parsed }
    } catch (e) {
      clearTimeout(timer)
      lastError = e.name === 'AbortError' ? '请求超时' : e.message
    }
  }
  return { fallback: true, error: lastError || '调用失败' }
}

const SCENE_LABELS = {
  hobby: '兴趣社团',
  research: '课题组',
  competition: '竞赛选拔',
  internship: '实习求职'
}

const DIAGNOSE_SYSTEM = `你是一个严谨的简历诊断助手。你必须只输出一个 json 对象，不要输出任何解释、Markdown 或多余文字。
任务：对比用户给出的目标场景 / JD 要求与个人经历库，输出四列诊断表和必要的追问。
输出 json 结构示例：{"matches":[{"matchScore":75,"jd_requirement":"JD 要求要点","evidence":"来自经历库的具体证据","gap":"证据与要求的差距","rewrite":"可直接写进简历的改写句"}],"questions":[{"experience_id":1,"question":"需要用户补充的具体问题"}]}
硬性要求：
1. matchScore 必须是 0-100 的整数，表示该条要求被现有证据满足的程度，不得虚高。
2. evidence 只能引用经历库中已有的内容，禁止编造经历、项目、数字或成果；没有对应证据时必须写"无证据"，绝对禁止编造。
3. matches 输出 3-6 条，jd_requirement 概括 JD 的关键要求，gap 明确指出缺什么，rewrite 基于已有证据改写且不得新增事实。
4. questions 最多 3 条，只针对证据不足、且用户能通过补充细节补齐的点；question 必须具体、一次只问一件事。
5. questions 里的 experience_id 必须是经历库中真实存在的 id。
6. 如果素材的"补充细节"里已经包含某个问题的答案，就不要再重复提问。`

const clip = (value, max) =>
  typeof value === 'string' ? value.trim().slice(0, max) : ''

// 有历史反馈时追加一段规则，要求建议参考历史问题；反馈只作参考，不得写进 evidence
export const buildFeedbackRule = (feedbacks) => {
  if (!feedbacks || feedbacks.length === 0) return ''
  const lines = feedbacks.map((item, index) => `${index + 1}. ${item}`).join('\n')
  return `\n7. 【历史投递反馈】用户在过往投递中收到过以下反馈：\n${lines}\n写 gap 和 rewrite 时必须参考这些历史问题，优先指出同类风险并给出针对性改进；但不得把反馈内容当作经历证据写进 evidence，也不得据此编造任何经历或数字。`
}

export async function diagnoseExperiences({
  sceneType,
  targetName,
  jdText,
  experiences,
  feedbacks = []
}) {
  const blocks = experiences
    .map((exp) =>
      [
        `[id=${exp.id}] ${exp.title}（${exp.category || ''}）`,
        `标签：${(exp.tags || []).join('、') || '无'}`,
        `情境：${exp.situation || '无'}`,
        `动作：${exp.action || '无'}`,
        `结果：${exp.result || '无'}`,
        `量化：${exp.metrics || '无'}`,
        `补充细节：${exp.detail_notes || '无'}`
      ].join('\n')
    )
    .join('\n\n')

  const user = [
    `目标场景：${SCENE_LABELS[sceneType] || sceneType}`,
    `目标对象：${targetName || '未填写'}`,
    '目标 JD / 要求：',
    jdText,
    '',
    '我的素材库：',
    blocks
  ].join('\n')

  const result = await callQwenJson({
    system: DIAGNOSE_SYSTEM + buildFeedbackRule(feedbacks),
    user
  })
  if (result.fallback) {
    return { fallback: true, error: result.error, matches: [], questions: [] }
  }

  const json = result.json || {}
  const validIds = new Set(experiences.map((exp) => exp.id))

  const matches = (Array.isArray(json.matches) ? json.matches : [])
    .map((item) => {
      const score = Number(item?.matchScore)
      return {
        matchScore: Number.isFinite(score) ? Math.max(0, Math.min(100, Math.round(score))) : null,
        jd_requirement: clip(item?.jd_requirement, 200),
        evidence: clip(item?.evidence, 300),
        gap: clip(item?.gap, 300),
        rewrite: clip(item?.rewrite, 300)
      }
    })
    .filter((item) => item.jd_requirement)
    .slice(0, 6)

  const questions = (Array.isArray(json.questions) ? json.questions : [])
    .map((item) => ({
      experience_id: Number(item?.experience_id),
      question: clip(item?.question, 150)
    }))
    .filter((item) => validIds.has(item.experience_id) && item.question)
    .slice(0, 3)

  return { fallback: false, matches, questions }
}

// 核心技能与标签都写入 experiences.tags（按约定合并到同一字段）
export async function tagExperience(exp) {
  const result = await callQwenJson({
    system: TAG_SYSTEM,
    user: buildTagUser(exp)
  })
  if (result.fallback) {
    return { tags: [], fallback: true, error: result.error }
  }

  const json = result.json || {}
  const rawTags = Array.isArray(json.tags) ? json.tags : []
  const poolTags = [
    ...new Set(
      rawTags.filter((t) => typeof t === 'string' && TAG_POOL.includes(t.trim())).map((t) => t.trim())
    )
  ]

  const rawSkills = Array.isArray(json.skills) ? json.skills : []
  const skills = [
    ...new Set(
      rawSkills
        .filter((s) => typeof s === 'string' && s.trim())
        .map((s) => s.trim())
        .filter((s) => !poolTags.includes(s))
    )
  ]

  return { tags: [...poolTags, ...skills], fallback: false }
}

// 把招聘截图 / 宣讲 PPT 截图转写成纯文本，供目标要求使用
const TRANSCRIBE_SYSTEM = `你是 OCR 助手。只输出一个 json 对象，不要输出任何解释或 Markdown。
输出结构：{"rawText":"图中全部文字，按阅读顺序用 \\n 连接"}
硬性要求：只抄录图中真实存在的文字，禁止编造、润色或补充；识别不到时返回空字符串。`

export async function transcribeImage({ dataUrl }) {
  const apiKey = process.env.TOKEN_PLAN_API_KEY
  if (!apiKey) return { fallback: true, error: '未配置 TOKEN_PLAN_API_KEY' }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(`${BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: process.env.TOKEN_PLAN_OCR_MODEL || 'qwen3-vl-plus',
        enable_thinking: false,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: TRANSCRIBE_SYSTEM },
          {
            role: 'user',
            content: [
              { type: 'image_url', image_url: { url: dataUrl } },
              { type: 'text', text: '把这张图片里的文字完整转写出来，按 json 输出。' }
            ]
          }
        ]
      }),
      signal: controller.signal
    })
    clearTimeout(timer)
    if (!res.ok) return { fallback: true, error: `HTTP ${res.status}` }
    const data = await res.json()
    const content = data?.choices?.[0]?.message?.content
    const parsed = JSON.parse(content)
    return { text: typeof parsed?.rawText === 'string' ? parsed.rawText : '', fallback: false }
  } catch (e) {
    clearTimeout(timer)
    return { fallback: true, error: e.name === 'AbortError' ? '请求超时' : e.message }
  }
}

// 岗位洞察：竞争强度、发展前景、薪资、核心能力，并推荐经历库中最贴合的经历
const INSIGHT_SYSTEM = `你是资深的求职与校园选拔顾问。你必须只输出一个 json 对象，不要输出任何解释、Markdown 或多余文字。
任务：分析用户给出的目标场景与目标要求，输出岗位洞察，并从经历库中挑出最能证明相关能力的经历。
输出 json 结构示例：
{"summary":"一句话定位这个岗位/组织在找什么样的人","competition":"竞争强度判断，说明依据","outlook":"发展前景与成长路径","salary":"薪酬/补贴区间（没有可靠数据时写“暂无公开数据”）","abilities":[{"name":"能力项","weight":85,"why":"为什么重要"}],"preparations":["具体准备建议"],"recommended_experiences":[{"id":1,"reason":"这条经历能证明什么"}],"data_confidence":"high|medium|low","data_note":"数据来源与不确定性说明"}
硬性要求：
1. 不要编造具体年份的报名人数、录取率、薪资等精确数字；没有可靠依据时用定性描述，并在 data_note 里说明"暂无公开数据，以下为经验判断"。
2. abilities 输出 4-6 项，weight 为 0-100 的整数，表示该能力在此目标中的重要程度。
3. recommended_experiences 只从给定经历库中挑选，id 必须真实存在，最多 5 条；与目标能力无关的经历不要选，尤其不要因为"兴趣爱好"就推荐。
4. preparations 输出 3-5 条可执行建议。
5. 对于院校内的社团/基地这类公开数据很少的目标，明确说明数据有限，建议以目标要求原文为准。`

export async function jobInsight({ sceneType, targetName, jdText, experiences }) {
  const blocks = experiences
    .map((exp) =>
      [
        `[id=${exp.id}] ${exp.title}（${exp.category || ''}）`,
        `标签：${(exp.tags || []).join('、') || '无'}`,
        `结果：${exp.result || '无'}`,
        `量化：${exp.metrics || '无'}`
      ].join('\n')
    )
    .join('\n\n')

  const user = [
    `目标场景：${SCENE_LABELS[sceneType] || sceneType}`,
    `目标对象：${targetName || '未填写'}`,
    '目标要求原文：',
    jdText,
    '',
    '我的经历库：',
    blocks || '（空）'
  ].join('\n')

  const result = await callQwenJson({ system: INSIGHT_SYSTEM, user })
  if (result.fallback) return { fallback: true, error: result.error }

  const json = result.json || {}
  const validIds = new Set(experiences.map((exp) => exp.id))
  const toText = (value, max) =>
    typeof value === 'string' ? value.trim().slice(0, max) : ''

  const abilities = (Array.isArray(json.abilities) ? json.abilities : [])
    .map((item) => {
      const weight = Number(item?.weight)
      return {
        name: toText(item?.name, 30),
        weight: Number.isFinite(weight) ? Math.max(0, Math.min(100, Math.round(weight))) : 60,
        why: toText(item?.why, 160)
      }
    })
    .filter((item) => item.name)
    .slice(0, 6)

  const recommended = (Array.isArray(json.recommended_experiences) ? json.recommended_experiences : [])
    .map((item) => ({ id: Number(item?.id), reason: toText(item?.reason, 120) }))
    .filter((item) => validIds.has(item.id))
    .slice(0, 5)

  return {
    fallback: false,
    insight: {
      summary: toText(json.summary, 300),
      competition: toText(json.competition, 400),
      outlook: toText(json.outlook, 400),
      salary: toText(json.salary, 200),
      abilities,
      preparations: (Array.isArray(json.preparations) ? json.preparations : [])
        .map((item) => toText(item, 120))
        .filter(Boolean)
        .slice(0, 5),
      recommended_experiences: recommended,
      data_confidence: ['high', 'medium', 'low'].includes(json.data_confidence)
        ? json.data_confidence
        : 'low',
      data_note: toText(json.data_note, 300)
    }
  }
}

// 按选定模板生成一份可直接投递的简历内容（只重组已有事实，不编造）
const COMPOSE_SYSTEM = `你是资深简历编辑。你必须只输出一个 json 对象，不要输出任何解释、Markdown 代码块或多余文字。
任务：把用户的真实经历按模板栏目重排成一份可投递的简历。
输出结构：
{"name":"姓名","headline":"一句话定位（可选）","contacts":[{"label":"电话","value":"..."}],
 "summary":"个人概述，2-3 句",
 "sections":[{"title":"栏目名称","items":[{"heading":"标题","meta":"时间/角色/机构","bullets":["一条要点"]}]}],
 "join_reason":"加入原因（仅当模板出现该栏目时输出，否则空字符串）",
 "tips":["投递建议1","投递建议2"]}
硬性要求：
1. sections 必须覆盖模板栏目的每一项：顺序、名称、数量与模板完全一致，一个都不能省略；某个栏目素材少就只写 1 条，但栏目本身必须存在。
2. 只能使用用户提供的经历、个人信息与诊断证据；禁止编造学校、公司、数字、奖项或时间。
3. bullets 用"动作 + 方法 + 结果"写法，每条不超过 45 字；有量化指标时必须带上。
4. 与目标要求相关度高的经历放在前面，纯爱好类经历不要写进简历。
5. 信息缺失时留空字符串或空数组，不要写"待补充"以外的臆测内容。
6. tips 输出 2-3 条针对该目标要求的投递建议。
7. 【个人亮点 / 个人优势 / 亮点】栏目必须单独成节，且至少 3 条、最多 6 条：素材够几条就写几条，不要为凑行数拆句或编造，也不要把其他栏目的 bullets 原样搬过来。每条都要从不同经历里提炼一个能打动招新方的特质。
8. 亮点的每一条：heading 是 10-14 字的简短概括（例如"数据分析已落地验证"），bullets 只写 1 条 60-120 字的详细说明，按"做了什么 + 结果或证据 + 为什么符合目标要求某一条"展开。
9. 模板结构里出现「加入原因 / 申请理由 / 加入动机」时，join_reason 必须是 2-4 句、120-220 字的正文，结合目标要求原文说明为什么想加入、能给团队带来什么；只使用已有经历与个人信息，禁止编造。该栏目存在时 join_reason 不允许为空字符串。
10. 模板里属于个人信息、意愿调研（如是否有创业打算、未来规划、是否有高校任教打算、成绩截图、荣誉证明）的栏目不要写进 sections，这些由系统或用户自己处理。
11. 输出前自检三件事：sections 数量是否等于模板栏目数量；个人亮点是否 3-6 条且每条都有 heading 和 1 条 bullets；需要时 join_reason 是否已填写。
12. 如果用户给了"修改要求"，必须逐条落实（如"第 2 条亮点再详细一点""加入原因别太长"），只改被点名的部分，其余内容保持上一版，不要整体重写。
13. 写法参考下面的范例，学它的展开方式和语气，不要照抄范例里的经历或数字。
14. 语言要像一个真实大学生自己写的：多写具体动作、时间、场景和数字；句子长短交错，允许"其实""后来""不过"这类口语连接词。
15. 禁止 AI 腔：不要出现"赋能、闭环、抓手、全链路、深度参与、助力、打造、不可或缺、不仅…而且、通过…实现…、多维、体系化"这类词；不要连续用排比句，不要用破折号和感叹号堆气势，不要每段都是"我了解到/我深知/作为…"开头。
16. 抽象名词一段里最多出现一个（如"能力""价值""体系"），其余都要落到具体事情上；宁可写得朴素一点，也不要像宣传文案。`

// 写作范例：提炼自用户自己写过的招新表，让 AI 模仿这种展开方式与语气
const COMPOSE_STYLE_REFERENCE = `【用户自己写的范例，请模仿这种写法和语气】
亮点标题示例：
- 全国高校商业精英挑战赛品牌策划竞赛 数字营销赛道国家一等奖（团队核心成员，排名第二）
- 行业研究训练基础
- 视觉呈现、公开表达与良好的执行心态
亮点正文示例：
- 以某传统茶企为研究对象，前期走访市场完成调研，主要负责营销方案制定，并负责最终项目答辩。完整经历了一个商业策划营销方案从调研到落地的全流程，熟悉用户分析、品牌定位、营销策略制定等环节的具体操作方法。
- 参加行业研究类比赛并晋级复赛，围绕沉浸式体验行业完成完整研究流程：信息搜集、分析框架搭建、结论输出。虽然未能进入决赛，但通过这次训练建立了对行业研究的基本认知，能够快速切入新材料、新能源等陌生领域。
- 熟练使用 PS、WPS 等工具，参与完成学院颁奖晚会的整体 PPT 制作，具备信息整合、逻辑梳理与视觉呈现能力；获校演讲比赛一等奖，路演答辩时能清晰表达项目逻辑。性格外向乐观，抗压能力较强，能按时交付。
加入原因示例（节选）：
- 我了解到基地不只是组织参赛，而是真正以项目制的方式推动创新创业，从商业计划书打磨、路演训练到创业公司实际运营都会深度参与。这一点和我的规划比较契合，我希望的不是拿一两个奖就结束，而是通过完整参与一个项目的落地过程，真正理解创新创业是怎么回事。
- 我大二的专业课程比较集中在技术端，比如数据库、SQL 和数智编程，但目前处于课堂学习加初步应用阶段，还缺少真实项目的数据场景来检验，基地的项目有真实的市场数据和运营需求，这是我补上这块短板最直接的机会。
- 我今年大二，课业压力相对可控，能够保证充分的课余时间投入。性格外向，做事主动，能按时交付任务。

【从范例中学到的写法，必须遵守】
A. 亮点标题写"能力标签 + 具体事实"，不写空泛形容词：写"行业研究训练基础"，不写"学习能力强"。
B. 亮点正文先用一句话交代角色和做法，再写完整流程或具体动作，最后一句点明这段经历证明了什么、能给基地带来什么；可以坦白不足（"虽然未能进入决赛，但…"），不要吹。
C. 语气用第一人称、真诚、略带口语，允许"我觉得""真的真的很希望"这类真实表达；少用"赋能""闭环""抓手"等空话。
D. 加入原因按"我了解基地是什么 → 我的经历如何对应 → 我缺什么、想在基地补什么 → 时间投入与性格"四段展开，200-400 字，每段都要有具体事实。`

// 完整组稿提示词 = 硬性要求 + 写作范例
const COMPOSE_SYSTEM_FULL = `${COMPOSE_SYSTEM}\n${COMPOSE_STYLE_REFERENCE}`

const clipText = (value, max) =>
  typeof value === 'string' ? value.trim().slice(0, max) : ''

// 截断时尽量停在句号/分号处，避免出现「…从用户分」这种半句话
const clipSentence = (value, max) => {
  const text = typeof value === 'string' ? value.trim() : ''
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  const stops = ['。', '；', '！', '？', '，']
  let last = -1
  for (const stop of stops) {
    const at = cut.lastIndexOf(stop)
    if (at > last) last = at
  }
  return last >= max * 0.5 ? cut.slice(0, last + 1) : cut
}

// 上一版内容压成简短基线，避免提示词过长；重做时据此保留没被点名的部分
const summarizePrevious = (content) => {
  const lines = []
  ;(content.sections || []).forEach((section) => {
    const items = (section.items || [])
      .map(
        (item) =>
          `- ${item.heading || ''}${item.meta ? `（${item.meta}）` : ''}：${(item.bullets || []).join(' ')}`
      )
      .filter((line) => line !== '- ：')
      .join('\n')
    if (items) lines.push(`【${section.title}】\n${items}`)
  })
  if (content.join_reason) lines.push(`【加入原因】${content.join_reason}`)
  return lines.join('\n').slice(0, 2400)
}

export async function composeResume({
  template,
  profile,
  jdText,
  matches,
  answers,
  experiences,
  revisionNotes = '',
  previousContent = null
}) {
  const expBlocks = experiences
    .map((exp) =>
      [
        `[id=${exp.id}] ${exp.title}（${exp.category || ''}）`,
        `标签：${(exp.tags || []).join('、') || '无'}`,
        `情境：${exp.situation || '无'}`,
        `动作：${exp.action || '无'}`,
        `结果：${exp.result || '无'}`,
        `量化：${exp.metrics || '无'}`,
        `补充细节：${exp.detail_notes || '无'}`
      ].join('\n')
    )
    .join('\n\n')

  const matchBlocks = (matches || [])
    .map(
      (item, index) =>
        `${index + 1}. 要求：${item.jd_requirement || ''}｜证据：${item.evidence || ''}｜可用句：${item.rewrite || ''}`
    )
    .join('\n')

  const answerBlocks = (answers || [])
    .map((item) => `问：${item.question}\n答：${item.answer}`)
    .join('\n\n')

  const user = [
    `模板名称：${template.name || ''}`,
    `模板栏目（必须逐项输出，顺序与名称保持一致）：${(template.sections || [])
      .map((title, index) => `${index + 1}) ${title}`)
      .join('　')}`,
    template.structure ? `模板原文结构（含填写说明，请据此判断每个空位该填什么）：\n${template.structure}` : '',
    '',
    '个人信息：',
    [
      `姓名：${profile?.real_name || ''}`,
      `性别：${profile?.gender || ''}`,
      `电话：${profile?.phone || ''}`,
      `邮箱：${profile?.email || ''}`,
      `学院：${profile?.college || ''}`,
      `专业：${profile?.major || ''}`,
      `班级：${profile?.class_name || ''}`,
      `学号：${profile?.student_no || ''}`,
      `身份：${profile?.identity || ''}`
    ].join('\n'),
    '',
    '目标要求：',
    jdText || '（未填写）',
    '',
    '诊断要点：',
    matchBlocks || '（无）',
    '',
    '补充回答：',
    answerBlocks || '（无）',
    '',
    '经历库：',
    expBlocks || '（空）',
    revisionNotes ? `\n用户对上一版的修改要求（必须逐条落实）：\n${revisionNotes}` : '',
    previousContent ? `\n上一版内容（作为基线：除非用户明确要求删改，否则每一条都必须保留，不能变空）：\n${summarizePrevious(previousContent)}` : ''
  ]
    .filter(Boolean)
    .join('\n')

  const result = await callQwenJson({ system: COMPOSE_SYSTEM_FULL, user })
  if (result.fallback) return { fallback: true, error: result.error }

  const json = result.json || {}
  const contacts = (Array.isArray(json.contacts) ? json.contacts : [])
    .map((item) => ({
      label: clipText(item?.label, 12),
      value: clipText(item?.value, 60)
    }))
    .filter((item) => item.value)
    .slice(0, 6)

  const sections = (Array.isArray(json.sections) ? json.sections : [])
    .map((section) => ({
      title: clipText(section?.title, 20),
      items: (Array.isArray(section?.items) ? section.items : [])
        .map((item) => ({
          heading: clipText(item?.heading, 60),
          meta: clipText(item?.meta, 60),
          bullets: (Array.isArray(item?.bullets) ? item.bullets : [])
            .map((bullet) => clipSentence(bullet, 170))
            .filter(Boolean)
            .slice(0, 5)
        }))
        .filter((item) => item.heading || item.bullets.length > 0)
        .slice(0, 6)
    }))
    .filter((section) => section.title && section.items.length > 0)
    .slice(0, 8)

  return {
    fallback: false,
    resume: {
      name: clipText(json.name, 30) || profile?.real_name || '',
      headline: clipText(json.headline, 40),
      contacts,
      summary: clipText(json.summary, 300),
      join_reason: clipText(json.join_reason, 400),
      sections,
      tips: (Array.isArray(json.tips) ? json.tips : [])
        .map((item) => clipText(item, 100))
        .filter(Boolean)
        .slice(0, 3)
    }
  }
}
const INTERVIEW_SYSTEM = `你是目标岗位/组织的面试官。你必须只输出一个 json 对象，不要输出任何解释或 Markdown。
输出结构：{"questions":[{"question":"问题原文","focus":"这道题考察什么"}]}
硬性要求：
1. 输出 5 道题，必须紧扣目标要求里的核心能力，不要问与岗位无关的私人偏好。
2. 至少 2 道题要针对用户经历库里的具体经历追问细节（用经历名称指代）。
3. 题目要像真实面试：先问动机与理解，再问经历与能力，最后问情景假设。
4. 不要出现"请介绍一下你自己"这类空泛题目。`

export async function mockInterviewQuestions({ sceneType, targetName, jdText, experiences }) {
  const blocks = experiences
    .map((exp) => `[id=${exp.id}] ${exp.title}｜结果：${exp.result || '无'}｜量化：${exp.metrics || '无'}`)
    .join('\n')

  const user = [
    `目标场景：${SCENE_LABELS[sceneType] || sceneType}`,
    `目标对象：${targetName || '未填写'}`,
    '目标要求：',
    jdText,
    '',
    '我的经历库：',
    blocks || '（空）'
  ].join('\n')

  const result = await callQwenJson({ system: INTERVIEW_SYSTEM, user })
  if (result.fallback) return { fallback: true, error: result.error }

  const questions = (Array.isArray(result.json?.questions) ? result.json.questions : [])
    .map((item) => ({
      question: typeof item?.question === 'string' ? item.question.trim().slice(0, 200) : '',
      focus: typeof item?.focus === 'string' ? item.focus.trim().slice(0, 100) : ''
    }))
    .filter((item) => item.question)
    .slice(0, 6)

  if (questions.length === 0) return { fallback: true, error: '没有生成有效题目' }
  return { fallback: false, questions }
}

// AI 模拟面试点评：只基于用户的真实回答，不替用户编造经历
const EVAL_SYSTEM = `你是严格的面试官。你必须只输出一个 json 对象，不要输出任何解释或 Markdown。
输出结构：{"score":72,"dimensions":[{"name":"切题度","score":78,"reason":"打分依据"}],"overall":"整体评价","items":[{"question":"题目","comment":"回答的问题","better":"改进思路","score":70}],"next_steps":["下一步建议"],"delivery":{"score":70,"summary":"非语言表现总结","items":[{"name":"语速","score":75,"comment":"依据与改进"}]}}
硬性要求：
1. score 为 0-100 的整数，按四个维度综合评定，不得虚高；它必须和各维度得分基本一致（允许 ±8 分）。
2. dimensions 固定输出 4 项，name 依次为"切题度""证据与量化""结构与表达""动机与匹配"：
   - 切题度：是否正面回答了问题、有没有跑题；
   - 证据与量化：是否用了具体经历、数字、结果支撑；
   - 结构与表达：是否有清晰的分点或递进，是否啰嗦；
   - 动机与匹配：是否体现对目标的理解、意愿强度与个人匹配度。
3. 每项 reason 必须写清"打分依据"：引用回答里的原话或明确指出缺了什么（60-120 字），禁止只写"较好""一般"这类空话。
4. items 中每一题都要给 score（0-100），评价该题是否切题、有没有证据和结果；题目简单时不苛求量化，但答非所问要明显扣分。
5. comment 必须指出回答里具体缺什么（如没有结果、没有数字、答非所问）。
6. better 只能基于用户已给出的信息重构表达，禁止编造用户没有提到的经历、数字或成果。
7. overall 写 120-200 字：先肯定最亮的一点，再指出最致命的短板，最后一句给方向。
8. next_steps 输出 3-4 条，必须对应本次最弱的 1-2 个维度，写成可执行动作（如"把商挑的浏览量数字补进第 2 题回答，控制在 2 句话内"）。
9. 如果用户消息里给了"非语言指标"（语速、停顿、面部可见、眨眼、微笑、眉部紧张、头部稳定等客观采集数据），必须额外输出 delivery：
   - name 从"语速""停顿与卡壳""眼神与表情""整体状态"里选 3-4 个；
   - 每项 comment 必须引用具体数字说明依据（如"语速 186 字/分偏快，第 2 题连续 3 次超过 1.5 秒停顿"），并给一个具体改法；
   - summary 用 2-3 句说明紧张/卡壳出现在哪里、是否影响表达，不要泛泛而谈；
   - delivery.score 只描述表达状态，不参与上面的总分计算。
10. 没有非语言指标时不要输出 delivery 字段。
11. items 里每一题的 score 必填（0-100），按"切题 40%、证据与结果 40%、表达 20%"折算；comment 必须直接说明这道题的分扣在哪（例："问的是具体做法，你回答的是愿意投入的态度，切题只能给一半分"），不能只写建议。`

// 模拟面试评分标准：四个维度 + 权重，总分按权重加权，用户能看到每一分怎么来的
export const INTERVIEW_RUBRIC = [
  { name: '切题度', weight: 25, criteria: '是否正面回答了问题，有没有跑题或以意愿代替事实' },
  { name: '证据与量化', weight: 30, criteria: '是否用具体经历、数字、结果支撑，而不是空泛表态' },
  { name: '结构与表达', weight: 20, criteria: '是否有分点或递进，表达是否精简、有条理' },
  { name: '动机与匹配', weight: 25, criteria: '是否体现对目标的理解、意愿强度与个人匹配度' }
]

export async function evaluateInterview({ jdText, qa, metrics = null }) {
  // 语速用「字数 / 时长」算，避免前端口径不一致
  const metricLines = []
  if (metrics?.perAnswer?.length) {
    metrics.perAnswer.forEach((item, index) => {
      const pace = item.durationSec ? Math.round((item.wordCount / item.durationSec) * 60) : 0
      metricLines.push(
        `第 ${index + 1} 题：回答 ${item.wordCount} 字，用时 ${item.durationSec} 秒，语速约 ${pace} 字/分，` +
          `明显停顿 ${item.pauses} 次，面部出现在画面 ${Math.round((item.faceRate || 0) * 100)}%，` +
          `眨眼 ${item.blinkPerMin} 次/分，微笑帧占比 ${Math.round((item.smileRatio || 0) * 100)}%，` +
          `眉部紧张 ${item.browTension}，头部稳定 ${item.headSteady}`
      )
    })
  }

  const user = [
    '目标要求：',
    jdText,
    '',
    '面试问答：',
    qa
      .map(
        (item, index) =>
          `第 ${index + 1} 题：${item.question}\n我的回答：${item.answer || '（未回答）'}`
      )
      .join('\n\n'),
    metricLines.length
      ? `\n非语言指标（摄像头与语音客观采集，用于评估紧张、卡壳与表达状态）：\n${metricLines.join('\n')}`
      : ''
  ]
    .filter(Boolean)
    .join('\n')

  const result = await callQwenJson({ system: EVAL_SYSTEM, user })
  if (result.fallback) return { fallback: true, error: result.error }

  const json = result.json || {}
  const score = Number(json.score)
  const items = (Array.isArray(json.items) ? json.items : [])
    .map((item) => {
      const itemScore = Number(item?.score)
      return {
        question: typeof item?.question === 'string' ? item.question.trim().slice(0, 200) : '',
        comment: typeof item?.comment === 'string' ? item.comment.trim().slice(0, 300) : '',
        better: typeof item?.better === 'string' ? item.better.trim().slice(0, 400) : '',
        score: Number.isFinite(itemScore) ? Math.max(0, Math.min(100, Math.round(itemScore))) : null
      }
    })
    .filter((item) => item.question)
    .slice(0, 6)

  // 视频面试额外产出的非语言表现：语速、停顿卡壳、眼神表情等
  const deliveryRaw = json.delivery
  const delivery =
    deliveryRaw && typeof deliveryRaw === 'object' && metrics
      ? {
          score: Number.isFinite(Number(deliveryRaw.score))
            ? Math.max(0, Math.min(100, Math.round(Number(deliveryRaw.score))))
            : null,
          summary:
            typeof deliveryRaw.summary === 'string' ? deliveryRaw.summary.trim().slice(0, 300) : '',
          items: (Array.isArray(deliveryRaw.items) ? deliveryRaw.items : [])
            .map((item) => {
              const itemScore = Number(item?.score)
              return {
                name: typeof item?.name === 'string' ? item.name.trim().slice(0, 16) : '',
                score: Number.isFinite(itemScore)
                  ? Math.max(0, Math.min(100, Math.round(itemScore)))
                  : null,
                comment: typeof item?.comment === 'string' ? item.comment.trim().slice(0, 240) : ''
              }
            })
            .filter((item) => item.name && item.comment)
            .slice(0, 4)
        }
      : null

  // 打分依据：四个维度的得分 + 具体理由，历史记录里也能回看
  const dimensions = (Array.isArray(json.dimensions) ? json.dimensions : [])
    .map((item) => {
      const dimScore = Number(item?.score)
      const name = typeof item?.name === 'string' ? item.name.trim().slice(0, 12) : ''
      const rule = INTERVIEW_RUBRIC.find((one) => one.name === name)
      return {
        name,
        weight: rule ? rule.weight : 0,
        score: Number.isFinite(dimScore) ? Math.max(0, Math.min(100, Math.round(dimScore))) : null,
        reason: typeof item?.reason === 'string' ? item.reason.trim().slice(0, 200) : ''
      }
    })
    .filter((item) => item.name && item.reason)
    .slice(0, 4)

  // 总分用各维度加权算出，保证和展示的评分标准一致、可解释
  let weightedSum = 0
  let weightTotal = 0
  dimensions.forEach((dim) => {
    if (dim.score == null || !dim.weight) return
    weightedSum += dim.score * dim.weight
    weightTotal += dim.weight
  })
  // 总分改用「每题得分之和」：每题满分 = 100 / 题数，用户能逐题核对每一分怎么来的
  const questionCount = items.length
  const weightedScore = weightTotal
    ? Math.round(weightedSum / weightTotal)
    : Number.isFinite(score)
      ? Math.max(0, Math.min(100, Math.round(score)))
      : null
  const scoredItems = items.filter((item) => item.score != null)
  let totalScore = weightedScore
  let maxPerQuestion = null
  let scoreBasis = ''
  if (questionCount > 0 && scoredItems.length > 0) {
    maxPerQuestion = Math.round((100 / questionCount) * 10) / 10
    let acc = 0
    items.forEach((item) => {
      const points = Math.round(((item.score ?? 0) / 100) * maxPerQuestion * 10) / 10
      item.points = points
      acc += points
    })
    totalScore = Math.max(0, Math.min(100, Math.round(acc)))
    scoreBasis = `总分 ${totalScore} = ${items
      .map((item, index) => `第${index + 1}题 ${item.points}`)
      .join(' + ')}（共 ${questionCount} 题，每题 ${maxPerQuestion} 分）`
  } else if (dimensions.length > 0) {
    scoreBasis = `总分 ${weightedScore} = ${dimensions
      .map((dim) => `${dim.name} ${dim.score ?? 0}×${dim.weight}%`)
      .join(' + ')}`
  }

  return {
    fallback: false,
    feedback: {
      score: totalScore,
      maxPerQuestion,
      dimensions,
      rubric: INTERVIEW_RUBRIC,
      scoreBasis,
      overall:
        typeof json.overall === 'string' ? json.overall.trim().slice(0, 400) : '',
      items,
      delivery,
      next_steps: (Array.isArray(json.next_steps) ? json.next_steps : [])
        .map((item) => (typeof item === 'string' ? item.trim().slice(0, 160) : ''))
        .filter(Boolean)
        .slice(0, 4)
    }
  }
}
