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

export async function diagnoseExperiences({ sceneType, targetName, jdText, experiences }) {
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

  const result = await callQwenJson({ system: DIAGNOSE_SYSTEM, user })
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
