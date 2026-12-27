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

// 投递状态：与后端 DELIVERY_STATUSES 保持一致
export const DELIVERY_STATUSES = ['未投递', '已投递', '已面试', '已Offer', '已拒绝']

// 状态标签配色：已Offer 绿、已面试 蓝、已投递 琥珀、已拒绝 灰、未投递 描边
export const DELIVERY_TONE = {
  未投递: 'border border-stone-300 bg-white text-stone-500',
  已投递: 'bg-amber-50 text-amber-700',
  已面试: 'bg-sky-50 text-sky-700',
  已Offer: 'bg-emerald-50 text-emerald-700',
  已拒绝: 'bg-stone-100 text-stone-400'
}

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
