// 本地数据访问层：页面组件只能调用这里的方法，不允许直接操作 localStorage
// 现已用 localStorage 模拟三张表，后续换 Electron + SQLite 时只改本文件，方法签名保持不变
const KEYS = {
  experiences: 'rm_experiences',
  tags: 'rm_tags',
  resumes: 'rm_resumes'
}

export const TAG_WHITELIST = [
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

export const EXPERIENCE_TYPES = [
  'hobby',
  'competition',
  'research',
  'internship',
  'volunteer',
  'other'
]

export const RESUME_STATUS = ['draft', 'ready', 'delivered']

// 无 localStorage 环境（Node 调试）时退回内存存储，保证方法行为一致
const memoryStore = new Map()
const hasLocalStorage = () => typeof localStorage !== 'undefined'

const readRaw = (key) => (hasLocalStorage() ? localStorage.getItem(key) : memoryStore.get(key) ?? null)

const writeRaw = (key, value) => {
  if (hasLocalStorage()) localStorage.setItem(key, value)
  else memoryStore.set(key, value)
}

const removeRaw = (key) => {
  if (hasLocalStorage()) localStorage.removeItem(key)
  else memoryStore.delete(key)
}

const readList = (key) => {
  const raw = readRaw(key)
  if (!raw) return []
  try {
    const value = JSON.parse(raw)
    return Array.isArray(value) ? value : []
  } catch (e) {
    console.warn(`[db] ${key} 解析失败，已按空数组处理`, e)
    return []
  }
}

const writeList = (key, list) => {
  try {
    writeRaw(key, JSON.stringify(list))
  } catch (e) {
    console.warn(`[db] ${key} 写入失败`, e)
    throw new Error('本地存储写入失败，请检查浏览器存储空间')
  }
}

const newId = () =>
  (typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `id-${Date.now()}-${Math.random().toString(16).slice(2)}`)

const text = (value, max = 2000) => (typeof value === 'string' ? value.trim().slice(0, max) : '')

const normalizeType = (type) => {
  if (!EXPERIENCE_TYPES.includes(type)) throw new Error('请选择有效的经历类型')
  return type
}

const normalizeTags = (tags) =>
  (Array.isArray(tags) ? tags : []).filter((item) => TAG_WHITELIST.includes(item))

const sortByUpdated = (list) => [...list].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))

// ---------- 经历 ----------

export async function listExperiences(filter = {}) {
  try {
    const { type, tagId, keyword } = filter
    const kw = text(keyword, 60).toLowerCase()
    return sortByUpdated(readList(KEYS.experiences)).filter((item) => {
      if (type && item.type !== type) return false
      if (tagId && !(item.tagIds || []).includes(tagId)) return false
      if (kw) {
        const haystack = [
          item.title,
          item.situation,
          item.action,
          item.result,
          item.metrics,
          item.detailNotes
        ]
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(kw)) return false
      }
      return true
    })
  } catch (e) {
    console.warn('[db] listExperiences 失败', e)
    return []
  }
}

export async function getExperience(id) {
  try {
    return readList(KEYS.experiences).find((item) => item.id === id) || null
  } catch (e) {
    console.warn('[db] getExperience 失败', e)
    return null
  }
}

export async function createExperience(data = {}) {
  const title = text(data.title, 60)
  if (!title) throw new Error('经历名称不能为空')
  const type = normalizeType(data.type)

  const tags = readList(KEYS.tags)
  const tagNames = normalizeTags(data.tagNames)
  const tagIds = []

  for (const name of tagNames) {
    let tag = tags.find((item) => item.name === name)
    if (!tag) {
      tag = { id: newId(), name, usageCount: 0 }
      tags.push(tag)
    }
    tagIds.push(tag.id)
  }
  writeList(KEYS.tags, tags)

  const now = Date.now()
  const experience = {
    id: newId(),
    title,
    type,
    tagIds,
    situation: text(data.situation),
    action: text(data.action),
    result: text(data.result),
    metrics: text(data.metrics, 300),
    filePath: text(data.filePath, 200),
    detailNotes: text(data.detailNotes),
    createdAt: now,
    updatedAt: now
  }

  writeList(KEYS.experiences, [experience, ...readList(KEYS.experiences)])
  await recountTags()
  return experience
}

export async function updateExperience(id, patch = {}) {
  const list = readList(KEYS.experiences)
  const index = list.findIndex((item) => item.id === id)
  if (index === -1) throw new Error('经历不存在')

  const current = list[index]
  const next = { ...current }

  if (patch.title !== undefined) {
    const title = text(patch.title, 60)
    if (!title) throw new Error('经历名称不能为空')
    next.title = title
  }
  if (patch.type !== undefined) next.type = normalizeType(patch.type)
  if (patch.situation !== undefined) next.situation = text(patch.situation)
  if (patch.action !== undefined) next.action = text(patch.action)
  if (patch.result !== undefined) next.result = text(patch.result)
  if (patch.metrics !== undefined) next.metrics = text(patch.metrics, 300)
  if (patch.filePath !== undefined) next.filePath = text(patch.filePath, 200)
  if (patch.detailNotes !== undefined) next.detailNotes = text(patch.detailNotes)
  if (patch.tagNames !== undefined) {
    const tags = readList(KEYS.tags)
    const tagIds = []
    for (const name of normalizeTags(patch.tagNames)) {
      let tag = tags.find((item) => item.name === name)
      if (!tag) {
        tag = { id: newId(), name, usageCount: 0 }
        tags.push(tag)
      }
      tagIds.push(tag.id)
    }
    writeList(KEYS.tags, tags)
    next.tagIds = tagIds
  }

  next.updatedAt = Date.now()
  list[index] = next
  writeList(KEYS.experiences, list)
  await recountTags()
  return next
}

// 查引用：返回引用了该经历的简历
export async function getExperienceReferences(id) {
  try {
    return readList(KEYS.resumes).filter((resume) => (resume.experienceIds || []).includes(id))
  } catch (e) {
    console.warn('[db] getExperienceReferences 失败', e)
    return []
  }
}

const markResultInvalid = (resultJson, id) => {
  const markItem = (item) => {
    const ref = item?.experienceId ?? item?.experience_id
    return String(ref) === String(id) ? { ...item, invalid: true } : item
  }
  if (Array.isArray(resultJson)) return resultJson.map(markItem)
  if (resultJson && Array.isArray(resultJson.matches)) {
    return { ...resultJson, matches: resultJson.matches.map(markItem) }
  }
  return resultJson
}

// cascade=false 时若仍被简历引用，只返回引用情况不删除；cascade=true 才真正删除并清理引用
export async function removeExperience(id, options = {}) {
  const references = await getExperienceReferences(id)
  if (references.length > 0 && !options.cascade) {
    return {
      removed: false,
      references: references.map((item) => ({ id: item.id, targetName: item.targetName }))
    }
  }

  const list = readList(KEYS.experiences)
  const next = list.filter((item) => item.id !== id)
  if (next.length === list.length) throw new Error('经历不存在')
  writeList(KEYS.experiences, next)

  const affectedResumeIds = []
  if (references.length > 0) {
    const resumes = readList(KEYS.resumes)
    const patched = resumes.map((resume) => {
      if (!(resume.experienceIds || []).includes(id)) return resume
      affectedResumeIds.push(resume.id)
      return {
        ...resume,
        experienceIds: resume.experienceIds.filter((item) => item !== id),
        resultJson: markResultInvalid(resume.resultJson, id),
        updatedAt: Date.now()
      }
    })
    writeList(KEYS.resumes, patched)
  }

  await recountTags()
  return { removed: true, affectedResumeIds }
}

// ---------- 简历 ----------

export async function listResumes(filter = {}) {
  try {
    const { status, sceneType, keyword } = filter
    const kw = text(keyword, 60).toLowerCase()
    return [...readList(KEYS.resumes)]
      .filter((item) => {
        if (status && item.status !== status) return false
        if (sceneType && item.sceneType !== sceneType) return false
        if (kw) {
          const haystack = `${item.targetName || ''} ${item.deliveryNotes || ''}`.toLowerCase()
          if (!haystack.includes(kw)) return false
        }
        return true
      })
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
  } catch (e) {
    console.warn('[db] listResumes 失败', e)
    return []
  }
}

export async function getResume(id) {
  try {
    return readList(KEYS.resumes).find((item) => item.id === id) || null
  } catch (e) {
    console.warn('[db] getResume 失败', e)
    return null
  }
}

export async function createResume(data = {}) {
  const now = Date.now()
  const resume = {
    id: newId(),
    targetName: text(data.targetName, 60),
    sceneType: text(data.sceneType, 30) || 'internship',
    status: RESUME_STATUS.includes(data.status) ? data.status : 'draft',
    deliveryNotes: text(data.deliveryNotes, 1000),
    experienceIds: Array.isArray(data.experienceIds) ? [...new Set(data.experienceIds)] : [],
    resultJson: data.resultJson ?? null,
    createdAt: now,
    updatedAt: now
  }
  writeList(KEYS.resumes, [resume, ...readList(KEYS.resumes)])
  return resume
}

export async function updateResume(id, patch = {}) {
  const list = readList(KEYS.resumes)
  const index = list.findIndex((item) => item.id === id)
  if (index === -1) throw new Error('简历不存在')

  const next = { ...list[index] }
  if (patch.targetName !== undefined) next.targetName = text(patch.targetName, 60)
  if (patch.sceneType !== undefined) next.sceneType = text(patch.sceneType, 30)
  if (patch.status !== undefined) {
    if (!RESUME_STATUS.includes(patch.status)) throw new Error('状态不合法')
    next.status = patch.status
  }
  if (patch.deliveryNotes !== undefined) next.deliveryNotes = text(patch.deliveryNotes, 1000)
  if (patch.experienceIds !== undefined) {
    next.experienceIds = Array.isArray(patch.experienceIds)
      ? [...new Set(patch.experienceIds)]
      : []
  }
  if (patch.resultJson !== undefined) next.resultJson = patch.resultJson
  next.updatedAt = Date.now()

  list[index] = next
  writeList(KEYS.resumes, list)
  return next
}

export async function removeResume(id) {
  const list = readList(KEYS.resumes)
  const next = list.filter((item) => item.id !== id)
  if (next.length === list.length) throw new Error('简历不存在')
  writeList(KEYS.resumes, next)
  return { removed: true }
}

// ---------- 标签 ----------

export async function listTags() {
  try {
    return [...readList(KEYS.tags)].sort(
      (a, b) => (b.usageCount || 0) - (a.usageCount || 0) || a.name.localeCompare(b.name)
    )
  } catch (e) {
    console.warn('[db] listTags 失败', e)
    return []
  }
}

export async function ensureTag(name) {
  const value = typeof name === 'string' ? name.trim() : ''
  if (!TAG_WHITELIST.includes(value)) throw new Error('标签不在白名单内')

  const tags = readList(KEYS.tags)
  const existing = tags.find((item) => item.name === value)
  if (existing) {
    existing.usageCount = (existing.usageCount || 0) + 1
    writeList(KEYS.tags, tags)
    return existing
  }
  const tag = { id: newId(), name: value, usageCount: 1 }
  writeList(KEYS.tags, [...tags, tag])
  return tag
}

// 按经历的实际引用重算 usageCount，避免反复增删导致计数漂移
export async function recountTags() {
  const experiences = readList(KEYS.experiences)
  const counts = new Map()
  for (const exp of experiences) {
    for (const tagId of exp.tagIds || []) {
      counts.set(tagId, (counts.get(tagId) || 0) + 1)
    }
  }
  const tags = readList(KEYS.tags).map((tag) => ({
    ...tag,
    usageCount: counts.get(tag.id) || 0
  }))
  writeList(KEYS.tags, tags)
  return tags
}

// ---------- 通用 ----------

// 界面状态（例如上次选中的经历），同样只允许经由此处读写 localStorage
export async function getUiState(key) {
  try {
    const raw = readRaw(`rm_ui_${key}`)
    return raw == null ? null : JSON.parse(raw)
  } catch (e) {
    console.warn('[db] getUiState 失败', e)
    return null
  }
}

export async function setUiState(key, value) {
  try {
    writeRaw(`rm_ui_${key}`, JSON.stringify(value))
  } catch (e) {
    console.warn('[db] setUiState 失败', e)
  }
}

export async function exportAll() {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    experiences: readList(KEYS.experiences),
    tags: readList(KEYS.tags),
    resumes: readList(KEYS.resumes)
  }
}

export async function importAll() {
  // 预留：后续接 SQLite 或做数据迁移时再实现，当前不覆盖现有数据
  return { imported: false, reason: '暂未开放导入' }
}

export async function clearAll() {
  for (const key of Object.values(KEYS)) removeRaw(key)
  return { cleared: true }
}

// 冷启动示例数据：按标题去重，可重复点击
export async function loadSampleData() {
  const { SAMPLE_EXPERIENCES } = await import('./sampleData.js')
  const existing = readList(KEYS.experiences)
  const titles = new Set(existing.map((item) => item.title))
  let added = 0
  for (const sample of SAMPLE_EXPERIENCES) {
    if (titles.has(sample.title)) continue
    await createExperience(sample)
    added += 1
  }
  return { added }
}

// 开发环境暴露到控制台，方便验收；生产构建不会挂载
if (typeof window !== 'undefined' && import.meta.env?.DEV) {
  window.__rmdb = {
    listExperiences,
    getExperience,
    createExperience,
    updateExperience,
    removeExperience,
    getExperienceReferences,
    listResumes,
    getResume,
    createResume,
    updateResume,
    removeResume,
    listTags,
    ensureTag,
    recountTags,
    getUiState,
    setUiState,
    exportAll,
    importAll,
    clearAll,
    loadSampleData
  }
}
