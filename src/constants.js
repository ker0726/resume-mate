export const CATEGORIES = [
  { value: 'competition', label: '竞赛', hint: '比赛、选拔、获奖' },
  { value: 'internship', label: '实习', hint: '实习、兼职、职场' },
  { value: 'hobby', label: '爱好', hint: '兴趣、社团、热爱' },
  { value: 'study', label: '学习', hint: '课程、绩点、科研' },
  { value: 'sports', label: '运动', hint: '训练、赛事、健身' },
  { value: 'practice', label: '实践', hint: '志愿、调研、公益' },
  { value: 'project', label: '项目', hint: '开发、作品、课题' },
  { value: 'other', label: '其他', hint: '任何值得记录的事' }
]

export const SCENE_TYPES = [
  { value: 'hobby', label: '兴趣社团' },
  { value: 'research', label: '课题组' },
  { value: 'competition', label: '竞赛选拔' },
  { value: 'internship', label: '实习求职' }
]

// 核心标签白名单：手动编辑与 AI 打标签共用，AI 也只能从这里选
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

export const categoryLabel = (value) =>
  CATEGORIES.find((item) => item.value === value)?.label || '其他'

export const formatDate = (iso) => {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export const formatDateTime = (iso) => {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const pad = (n) => String(n).padStart(2, '0')
  return `${formatDate(iso)} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}
