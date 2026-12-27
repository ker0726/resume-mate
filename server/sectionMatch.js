// 识别简历栏目：docx / xlsx 保样式填充共用
export const SECTION_GROUPS = [
  {
    key: 'edu',
    words: ['教育背景', '教育经历', '教育情况', '学历背景', '教育', 'education']
  },
  {
    key: 'work',
    words: [
      '实习经历',
      '实习经验',
      '工作经历',
      '工作经验',
      '职业经历',
      '实践经历',
      '实习',
      'experience',
      'internship',
      'employment'
    ]
  },
  {
    key: 'project',
    words: ['项目经历', '项目经验', '科研经历', '科研项目', '研究经历', '项目', 'project', 'research']
  },
  {
    key: 'campus',
    words: [
      '校园经历',
      '校园活动',
      '校园实践',
      '学生工作',
      '社团经历',
      '社团活动',
      '组织经历',
      '社会活动',
      '校园',
      'campus',
      'activities'
    ]
  },
  {
    key: 'skills',
    words: [
      '技能证书',
      '专业技能',
      '技能特长',
      '技能',
      '证书',
      '获奖情况',
      '获奖经历',
      '荣誉奖项',
      '荣誉证书',
      '奖项',
      '奖励',
      '荣誉',
      'skills',
      'awards',
      'certificates'
    ]
  },
  {
    key: 'summary',
    words: ['自我评价', '个人评价', '自我介绍', '个人简介', '个人总结', 'summary', 'profile']
  },
  {
    key: 'highlight',
    words: ['个人亮点', '亮点', '个人优势', '优势', 'highlight', 'strengths']
  },
  {
    key: 'intent',
    words: ['求职意向', '求职目标', '意向岗位', '应聘岗位', '目标岗位', 'objective']
  }
]

export const normalize = (text) =>
  String(text || '')
    .replace(/[\s:：|｜\-—_·、,，.。()（）【】\[\]「」《》/／]+/g, '')
    .toLowerCase()

// 只把「短、无数字、基本就是栏目名」的内容当作栏目标题，避免把正文误认成标题
export const classifyHeading = (text) => {
  const value = normalize(text)
  if (!value || value.length > 10) return null
  if (/[0-9]/.test(value)) return null
  for (const group of SECTION_GROUPS) {
    for (const word of group.words) {
      const key = normalize(word)
      if (!key) continue
      if (value === key) return group
      // 允许「一、教育背景」「教育背景及荣誉」这种前后带少量修饰的标题
      if (value.includes(key) && value.length <= key.length + 3) return group
    }
  }
  return null
}

// 个人信息栏的标签 → 取值来源（profile 为个人资料行）
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
export const isEmail = (value) => EMAIL_RE.test(String(value || '').trim())

// 邮箱只能取真正的邮箱，绝不能用手机号兜底
const emailOf = ({ resume, profile }) => {
  const hit = (resume?.contacts || []).find((item) => isEmail(item?.value))
  if (hit) return String(hit.value).trim()
  if (isEmail(resume?.email)) return String(resume.email).trim()
  if (isEmail(profile?.email)) return String(profile.email).trim()
  return ''
}

// 电话只取数字，避免把邮箱等文本当电话填进去
const phoneOf = ({ resume, profile }) => {
  const raw = contactOf(resume, ['电话', '手机', '联系方式']) || profile?.phone || ''
  const digits = String(raw).replace(/[^\d]/g, '')
  return digits.length >= 7 ? digits : ''
}

const FIELD_RULES = [
  { words: ['姓名'], get: ({ resume, profile }) => resume.name || profile?.real_name || profile?.nickname || '' },
  { words: ['性别'], get: ({ profile }) => profile?.gender || '' },
  { words: ['电话', '手机', '联系方式'], get: phoneOf },
  { words: ['邮箱', '邮件', 'email', 'e-mail'], get: emailOf },
  // 「绩点排名」必须放在「绩点」前面，否则会被包含匹配抢走
  {
    words: ['绩点排名', '专业排名', '年级排名', '成绩排名', '学分排名'],
    get: ({ resume }) => resume.gpaRank || ''
  },
  { words: ['绩点', '学分绩', 'gpa'], get: ({ resume }) => resume.gpa || '' },
  { words: ['学院', '院系'], get: ({ resume, profile }) => contactOf(resume, ['学院']) || profile?.college || '' },
  { words: ['专业'], get: ({ resume, profile }) => contactOf(resume, ['专业']) || profile?.major || '' },
  { words: ['班级'], get: ({ profile }) => profile?.class_name || '' },
  { words: ['学号'], get: ({ profile }) => profile?.student_no || '' },
  { words: ['求职意向', '意向岗位', '应聘岗位', '目标岗位'], get: ({ resume }) => resume.headline || '' },
  { words: ['所在城市', '现居地', '所在地', '城市'], get: ({ resume }) => contactOf(resume, ['城市', '所在地', '现居地']) },
  { words: ['学校', '院校'], get: ({ resume }) => contactOf(resume, ['学校', '院校']) }
]

// 根据标签文字（如「姓名：」）拿对应的真实信息
export function fieldValue(labelText, context) {
  const value = normalize(labelText)
  if (!value) return ''
  const rule = FIELD_RULES.find((item) =>
    item.words.some((word) => value.includes(normalize(word)))
  )
  return rule ? String(rule.get(context) || '').trim() : ''
}

export function contactOf(resume, labels) {
  const hit = (resume?.contacts || []).find((item) =>
    labels.some((label) => String(item?.label || '').includes(label))
  )
  return hit?.value ? String(hit.value) : ''
}

// 从经历库里识别绩点 / 绩点排名 / 教务处成绩截图，报名表的「绩点：」「绩点排名：」直接用它
const GPA_TEXT_RE = /(平均学分绩点|学分绩点|绩点|GPA)/i

// 上传文件名可能是乱码（UTF-8 字节被当成 cp1252 解读），先还原再判断
const CP1252_BYTES = {
  '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87,
  'ˆ': 0x88, '‰': 0x89, 'Š': 0x8a, '‹': 0x8b, 'Œ': 0x8c, 'Ž': 0x8e, '‘': 0x91,
  '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '˜': 0x98,
  '™': 0x99, 'š': 0x9a, '›': 0x9b, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f
}

const fixMojibake = (value) => {
  const text = String(value || '')
  if (!/[ÃÂåçèé¤ä¸€‹›]/.test(text)) return text
  try {
    const bytes = Buffer.from(
      Array.from(text, (char) => CP1252_BYTES[char] ?? (char.charCodeAt(0) & 0xff))
    )
    const decoded = bytes.toString('utf8')
    return decoded.includes('\uFFFD') ? text : decoded
  } catch {
    return text
  }
}

// 只需要教务处绩点截图，综测排名这类截图不要塞进报名表
const EXCLUDED_PROOF_RE = /(综测|综合素质|综合测评|排名证明)/

export function extractAcademic(experiences) {
  const picked = []
  for (const exp of experiences || []) {
    const text = [exp.title, exp.result, exp.metrics, exp.detail_notes]
      .filter(Boolean)
      .join('；')
    if (GPA_TEXT_RE.test(text)) picked.push({ exp, text })
  }
  const merged = picked.map((item) => item.text).join('；')
  const gpa = (merged.match(/(?:平均学分绩点|学分绩点|绩点|GPA)\s*(?:为|是|：|:)?\s*(\d+(?:\.\d+)?)/i) || [])[1] || ''
  const rankRaw =
    (merged.match(/(?:专业|年级|班级|综合|学分|绩点)?排名\s*(?:为|是|：|:)?\s*([^，,；;。\s]{1,12})/) || [])[1] || ''
  const gpaRank = rankRaw.replace(/^[：:]/, '')
  const proofs = []
  for (const item of picked) {
    for (const proof of item.exp.proofs || []) {
      if (!proof?.url) continue
      if (EXCLUDED_PROOF_RE.test(fixMojibake(proof.name))) continue
      if (proofs.some((one) => one.url === proof.url)) continue
      proofs.push(proof)
    }
  }
  return { gpa, gpaRank, proofs }
}
