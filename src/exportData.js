// 数据导出与脱敏：全部在副本上处理，绝不回写数据库原始数据
import { listExperiences, listResumes, listTags } from './db.js'

// ---------- 脱敏规则 ----------
// 手机号、邮箱、微信号走正则；人名与组织名属于规则替换，不做智能识别，避免误伤
const PHONE_RE = /(?<!\d)1[3-9]\d{9}(?!\d)/g
const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g
const WECHAT_RE = /((?:微信|wechat|weixin|vx|VX)\s*[:：]?\s*)([a-zA-Z][-_a-zA-Z0-9]{5,19})/g
const ORG_RE =
  /([\u4e00-\u9fa5A-Za-z]{2,20})(股份有限公司|有限公司|集团|公司|大学|学院|学校|研究院|研究所|协会|社团|委员会)/g
const NAME_SUFFIXES = ['老师', '教授', '同学', '学长', '学姐', '经理', '总监', '主管']

export const DEFAULT_MASK = {
  hideNames: false,
  hideContacts: false,
  hideOrgs: false,
  customWords: []
}

export const sanitizeText = (value, options = DEFAULT_MASK) => {
  if (typeof value !== 'string' || !value) return value
  let result = value

  if (options.hideContacts) {
    result = result
      .replace(PHONE_RE, '已隐藏')
      .replace(EMAIL_RE, '已隐藏')
      .replace(WECHAT_RE, (match, prefix) => `${prefix}已隐藏`)
  }

  if (options.hideOrgs) {
    result = result.replace(ORG_RE, (match, name, suffix) => `某${suffix}`)
  }

  if (options.hideNames) {
    for (const word of options.customWords || []) {
      const trimmed = String(word || '').trim()
      if (!trimmed) continue
      const suffix = NAME_SUFFIXES.find((item) => trimmed.endsWith(item))
      result = result.split(trimmed).join(suffix ? `某${suffix}` : '某人')
    }
  }

  return result
}

// 深度遍历副本中的所有字符串做脱敏
const sanitizeValue = (value, options) => {
  if (typeof value === 'string') return sanitizeText(value, options)
  if (Array.isArray(value)) return value.map((item) => sanitizeValue(item, options))
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, sanitizeValue(item, options)])
    )
  }
  return value
}

// 先深拷贝再脱敏，保证原始数据不被修改
export const sanitizeCopy = (data, options = DEFAULT_MASK) =>
  sanitizeValue(JSON.parse(JSON.stringify(data ?? null)), options)

// ---------- 数据读取 ----------

export async function collectLocalData() {
  const [experiences, resumes, tags] = await Promise.all([
    listExperiences(),
    listResumes(),
    listTags()
  ])
  return { rm_experiences: experiences, rm_resumes: resumes, rm_tags: tags }
}

// ---------- 文件名与大小 ----------

const pad = (n) => String(n).padStart(2, '0')

export const dateStamp = (date = new Date()) =>
  `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`

export const timeStamp = (date = new Date()) => `${pad(date.getHours())}${pad(date.getMinutes())}`

export const safeFilename = (name) =>
  String(name || '未命名')
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .slice(0, 40) || '未命名'

export const HUGE_SIZE = 5 * 1024 * 1024

export const byteSizeOf = (text) => {
  if (typeof Blob !== 'undefined') return new Blob([text]).size
  return new TextEncoder().encode(text).length
}

// ---------- 内容构建 ----------

export function buildBackupJson(data, options = DEFAULT_MASK) {
  const masked = sanitizeCopy(
    {
      rm_experiences: data.rm_experiences || [],
      rm_resumes: data.rm_resumes || [],
      rm_tags: data.rm_tags || []
    },
    options
  )
  return JSON.stringify(masked, null, 2)
}

const sectionLine = (label, value, fallback = '（未填写）') =>
  `- ${label}：${String(value || '').trim() || fallback}`

// 经历类型中文名：覆盖后端与本地两套枚举（research / volunteer 等）
const TYPE_LABEL = {
  competition: '竞赛',
  internship: '实习',
  project: '项目',
  research: '科研',
  study: '学习',
  practice: '实践',
  volunteer: '志愿',
  sports: '运动',
  hobby: '爱好',
  other: '其他'
}
const TYPE_ORDER = [
  'competition',
  'internship',
  'project',
  'research',
  'study',
  'practice',
  'volunteer',
  'sports',
  'hobby',
  'other'
]

export function buildExperiencesMarkdown(data, options = DEFAULT_MASK) {
  const experiences = sanitizeCopy(data.rm_experiences || [], options)
  const tags = data.rm_tags || []
  const tagName = Object.fromEntries(tags.map((item) => [item.id, item.name]))

  const lines = ['# 经历清单', '', `导出时间：${new Date().toLocaleString('zh-CN')}`, '']
  if (experiences.length === 0) {
    lines.push('暂无经历记录。')
    return lines.join('\n')
  }

  const usedTypes = new Set(experiences.map((item) => item.type))
  const order = [
    ...TYPE_ORDER.filter((type) => usedTypes.has(type)),
    ...[...usedTypes].filter((type) => !TYPE_ORDER.includes(type))
  ]

  for (const type of order) {
    const group = experiences.filter((item) => item.type === type)
    lines.push(`## ${TYPE_LABEL[type] || '其他'}（${group.length} 条）`, '')
    for (const item of group) {
      lines.push(`### ${item.title || '未命名经历'}`, '')
      lines.push(sectionLine('情境', item.situation))
      lines.push(sectionLine('动作', item.action))
      lines.push(sectionLine('结果', item.result))
      lines.push(sectionLine('指标', item.metrics))
      const names = (item.tagIds || []).map((id) => tagName[id]).filter(Boolean)
      lines.push(`- 标签：${names.length > 0 ? names.join('、') : '（无）'}`)
      if (item.detailNotes) lines.push(`- 补充：${item.detailNotes}`)
      lines.push('')
    }
  }
  return lines.join('\n')
}

const SCENE_LABEL = {
  internship: '实习求职',
  research: '课题组',
  competition: '竞赛选拔',
  hobby: '兴趣社团'
}

const STATUS_LABEL = {
  draft: '草稿',
  ready: '已就绪',
  delivered: '已投递'
}

export function buildResumeMarkdown(resume, options = DEFAULT_MASK) {
  const item = sanitizeCopy(resume || {}, options)
  const lines = [
    `# 简历 · ${item.targetName || '未命名目标'}`,
    '',
    `- 目标场景：${SCENE_LABEL[item.sceneType] || item.sceneType || '未指定'}`,
    `- 状态：${STATUS_LABEL[item.status] || item.status || '草稿'}`,
    `- 生成时间：${item.createdAt ? new Date(item.createdAt).toLocaleString('zh-CN') : '未知'}`,
    ''
  ]

  const matches = item.resultJson?.matches || []
  if (matches.length > 0) {
    lines.push('## 诊断结果', '')
    lines.push('| 匹配度 | JD 要求 | 你的证据 | 差距 | 改写建议 |')
    lines.push('| --- | --- | --- | --- | --- |')
    for (const row of matches) {
      const cells = [
        row.matchScore ?? '',
        row.jd_requirement || '',
        row.evidence || '',
        row.gap || '',
        row.rewrite || row.suggestion || ''
      ].map((cell) => String(cell).replace(/\|/g, '\\|').replace(/\n/g, ' '))
      lines.push(`| ${cells.join(' | ')} |`)
    }
    lines.push('')
  } else {
    lines.push('## 诊断结果', '', '暂无诊断结果。', '')
  }

  lines.push('## 投递备注', '', item.deliveryNotes ? item.deliveryNotes : '暂无投递备注。')
  return lines.join('\n')
}

// ---------- 下载 ----------

export function downloadText(filename, content, mime = 'text/plain;charset=utf-8') {
  if (typeof document === 'undefined') throw new Error('请在浏览器中使用导出功能')
  // TODO: Electron 迁移时改用 dialog.showSaveDialog 保存到用户选择的路径
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  if (typeof link.download === 'string') {
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
  } else {
    // 不支持 download 属性时降级为新窗口打开，用户可手动复制
    const win = window.open(url, '_blank')
    if (!win) {
      URL.revokeObjectURL(url)
      throw new Error('浏览器阻止了新窗口，请允许弹窗后重试')
    }
  }

  setTimeout(() => URL.revokeObjectURL(url), 10000)
  return { filename, bytes: blob.size }
}

export const backupFileName = () =>
  `resumemate-backup-${dateStamp()}-${timeStamp()}.json`

export const experiencesFileName = () => `经历清单-${dateStamp()}.md`

export const resumeFileName = (targetName) => `简历-${safeFilename(targetName)}-${dateStamp()}.md`
