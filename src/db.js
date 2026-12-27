// 本地数据访问层：页面组件只能调用这里的方法，不允许直接操作 localStorage 或写 SQL
//
// TODO: Electron 封装时，把 sql.js 换成 better-sqlite3，
//       数据库文件改存到 app.getPath('userData')/resumemate.db，接口不变
//
// 当前实现（网页阶段）：用 sql.js（SQLite 的 wasm 版）在浏览器里跑真实 SQLite。
// 数据库二进制序列化后存在 localStorage 的 rm_sqlite_db，启动时载入内存，改动后回写。
// experiences / resumes / tags 三张表已全部走 SQLite；localStorage 仅保留数据库二进制与界面状态。
import initSqlJs from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import { showSuccess } from './components/Toast.js'

// 旧版本的数据 key：仅用于首次迁移与清空时的兼容清理
const KEYS = {
  experiences: 'rm_experiences',
  tags: 'rm_tags',
  resumes: 'rm_resumes'
}

const DB_STORAGE_KEY = 'rm_sqlite_db'
const SQLITE_MIGRATED_KEY = 'rm_sqlite_migrated'
const INIT_ERROR_MESSAGE = '数据库初始化失败，请刷新页面'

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

// 三张表的建表语句：字段对齐现有前端数据结构
const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS experiences (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  type TEXT,
  tag_ids TEXT,
  situation TEXT,
  action TEXT,
  result TEXT,
  metrics TEXT,
  file_path TEXT,
  detail_notes TEXT,
  created_at INTEGER,
  updated_at INTEGER
);

CREATE TABLE IF NOT EXISTS resumes (
  id TEXT PRIMARY KEY,
  scene_type TEXT,
  target_name TEXT NOT NULL,
  jd_text TEXT,
  result_json TEXT,
  experience_ids TEXT,
  status TEXT,
  delivery_notes TEXT,
  delivery_status TEXT,
  delivery_date TEXT,
  follow_up_date TEXT,
  feedback_notes TEXT,
  created_at INTEGER,
  updated_at INTEGER
);

CREATE TABLE IF NOT EXISTS tags (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE,
  usage_count INTEGER DEFAULT 0
);
`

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

// ---------- SQLite 初始化与持久化 ----------

const bytesToBase64 = (bytes) => {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

const base64ToBytes = (base64) => {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

let dbPromise = null

// 打开数据库：有历史二进制就还原，否则新建并建表
async function openDatabase() {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl })
  const stored = readRaw(DB_STORAGE_KEY)
  const database = stored ? new SQL.Database(base64ToBytes(stored)) : new SQL.Database()
  database.run(SCHEMA_SQL)
  const migrated = migrateLegacyData(database)
  if (!stored || migrated) persist(database)
  return database
}

// 旧版本把三份数据存在 localStorage 的 JSON 里：只在迁移时读取，正常读写不再走这里
const readLegacyList = (key) => {
  const raw = readRaw(key)
  if (!raw) return []
  try {
    const value = JSON.parse(raw)
    return Array.isArray(value) ? value : []
  } catch (e) {
    console.warn(`[db] 旧数据 ${key} 解析失败，跳过该份迁移`, e)
    return []
  }
}

// 一次性迁移：旧 localStorage 有数据且 SQLite 三张表都为空时才导入，旧数据保留不删
function migrateLegacyData(database) {
  if (readRaw(SQLITE_MIGRATED_KEY)) return false

  const legacyExperiences = readLegacyList(KEYS.experiences)
  const legacyTags = readLegacyList(KEYS.tags)
  const legacyResumes = readLegacyList(KEYS.resumes)
  const legacyTotal = legacyExperiences.length + legacyTags.length + legacyResumes.length

  const currentTotal =
    queryRows(database, 'SELECT COUNT(*) AS total FROM experiences')[0].total +
    queryRows(database, 'SELECT COUNT(*) AS total FROM resumes')[0].total +
    queryRows(database, 'SELECT COUNT(*) AS total FROM tags')[0].total

  if (legacyTotal === 0 || currentTotal > 0) {
    // 没有旧数据，或库里已经有数据（不覆盖），打上标记位，以后不再尝试
    writeRaw(SQLITE_MIGRATED_KEY, '1')
    return false
  }

  try {
    for (const tag of legacyTags) {
      runSql(database, 'INSERT INTO tags (id, name, usage_count) VALUES (?, ?, ?)', [
        String(tag.id),
        String(tag.name ?? ''),
        Number(tag.usageCount) || 0
      ])
    }

    for (const item of legacyExperiences) {
      const now = Date.now()
      runSql(
        database,
        `INSERT INTO experiences (${EXPERIENCE_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          String(item.id),
          text(item.title, 60),
          item.type || 'other',
          JSON.stringify(Array.isArray(item.tagIds) ? item.tagIds : []),
          item.situation || '',
          item.action || '',
          item.result || '',
          item.metrics || '',
          item.filePath || '',
          item.detailNotes || '',
          Number(item.createdAt) || now,
          Number(item.updatedAt) || now
        ]
      )
    }

    for (const item of legacyResumes) {
      const now = Date.now()
      runSql(
        database,
        `INSERT INTO resumes (${RESUME_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          String(item.id),
          item.sceneType || 'internship',
          text(item.targetName, 60),
          item.jdText || '',
          JSON.stringify(item.resultJson ?? null),
          JSON.stringify(Array.isArray(item.experienceIds) ? item.experienceIds : []),
          item.status || 'draft',
          item.deliveryNotes || '',
          item.deliveryStatus || '',
          item.deliveryDate || '',
          item.followUpDate || '',
          item.feedbackNotes || '',
          Number(item.createdAt) || now,
          Number(item.updatedAt) || now
        ]
      )
    }

    writeRaw(SQLITE_MIGRATED_KEY, '1')
    notifyMigration()
    return true
  } catch (e) {
    console.warn('[db] 旧数据迁移失败，保持旧数据不动', e)
    return false
  }
}

// 迁移成功提示：Toast 是纯 DOM 组件，不依赖 React，数据层可以直接调用
function notifyMigration() {
  if (typeof window === 'undefined') return
  showSuccess('已把本地数据迁移到 SQLite 数据库')
}

function persist(database) {
  try {
    writeRaw(DB_STORAGE_KEY, bytesToBase64(database.export()))
  } catch (e) {
    console.warn('[db] SQLite 回写失败', e)
    throw new Error('数据库写入失败，请检查浏览器存储空间')
  }
}

// 单例：初始化失败只尝试一次，之后统一抛可读错误，页面不会白屏
function getDb() {
  if (!dbPromise) {
    dbPromise = openDatabase().catch((e) => {
      console.error('[db] sql.js 初始化失败', e)
      throw new Error(INIT_ERROR_MESSAGE)
    })
  }
  return dbPromise
}

const queryRows = (database, sql, params = []) => {
  const stmt = database.prepare(sql)
  try {
    stmt.bind(params)
    const rows = []
    while (stmt.step()) rows.push(stmt.getAsObject())
    return rows
  } finally {
    stmt.free()
  }
}

const runSql = (database, sql, params = []) => {
  database.run(sql, params)
}

const parseJsonField = (raw, fallback) => {
  if (typeof raw !== 'string' || !raw) return fallback
  try {
    const value = JSON.parse(raw)
    return value ?? fallback
  } catch (e) {
    console.warn('[db] JSON 字段解析失败，已按兜底值处理', e)
    return fallback
  }
}

// 行结果 → 前端期望的驼峰对象
const rowToExperience = (row) => ({
  id: row.id,
  title: row.title || '',
  type: row.type || '',
  tagIds: parseJsonField(row.tag_ids, []),
  situation: row.situation || '',
  action: row.action || '',
  result: row.result || '',
  metrics: row.metrics || '',
  filePath: row.file_path || '',
  detailNotes: row.detail_notes || '',
  createdAt: row.created_at || 0,
  updatedAt: row.updated_at || 0
})

const rowToResume = (row) => {
  const resume = {
    id: row.id,
    targetName: row.target_name || '',
    sceneType: row.scene_type || '',
    status: row.status || 'draft',
    deliveryNotes: row.delivery_notes || '',
    experienceIds: parseJsonField(row.experience_ids, []),
    resultJson: parseJsonField(row.result_json, null),
    createdAt: row.created_at || 0,
    updatedAt: row.updated_at || 0
  }
  // 投递追踪相关字段：有值才挂到对象上，保持旧的返回结构不变
  if (row.jd_text) resume.jdText = row.jd_text
  if (row.delivery_status) resume.deliveryStatus = row.delivery_status
  if (row.delivery_date) resume.deliveryDate = row.delivery_date
  if (row.follow_up_date) resume.followUpDate = row.follow_up_date
  if (row.feedback_notes) resume.feedbackNotes = row.feedback_notes
  return resume
}

const rowToTag = (row) => ({
  id: row.id,
  name: row.name,
  usageCount: row.usage_count || 0
})

const EXPERIENCE_COLUMNS =
  'id, title, type, tag_ids, situation, action, result, metrics, file_path, detail_notes, created_at, updated_at'

const RESUME_COLUMNS =
  'id, scene_type, target_name, jd_text, result_json, experience_ids, status, delivery_notes, delivery_status, delivery_date, follow_up_date, feedback_notes, created_at, updated_at'

// 标签：按名字取 id，不存在就插入一条（usage_count 之后统一重算）
const resolveTagIds = (database, names) => {
  const ids = []
  for (const name of normalizeTags(names)) {
    const found = queryRows(database, 'SELECT id FROM tags WHERE name = ? LIMIT 1', [name])
    if (found.length > 0) {
      ids.push(found[0].id)
      continue
    }
    const id = newId()
    runSql(database, 'INSERT INTO tags (id, name, usage_count) VALUES (?, ?, ?)', [id, name, 0])
    ids.push(id)
  }
  return ids
}

// ---------- 经历 ----------

export async function listExperiences(filter = {}) {
  try {
    const { type, tagId, keyword } = filter
    const kw = text(keyword, 60).toLowerCase()
    const database = await getDb()
    // 参数化查询：只有排序条件写死在 SQL 里，其余条件不拼接字符串
    const rows = queryRows(
      database,
      `SELECT ${EXPERIENCE_COLUMNS} FROM experiences ORDER BY updated_at DESC`
    )
    return rows.map(rowToExperience).filter((item) => {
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
    const database = await getDb()
    const rows = queryRows(
      database,
      `SELECT ${EXPERIENCE_COLUMNS} FROM experiences WHERE id = ? LIMIT 1`,
      [String(id)]
    )
    return rows.length > 0 ? rowToExperience(rows[0]) : null
  } catch (e) {
    console.warn('[db] getExperience 失败', e)
    return null
  }
}

export async function createExperience(data = {}) {
  const title = text(data.title, 60)
  if (!title) throw new Error('经历名称不能为空')
  const type = normalizeType(data.type)

  const now = Date.now()
  const experience = {
    id: newId(),
    title,
    type,
    tagIds: [],
    situation: text(data.situation),
    action: text(data.action),
    result: text(data.result),
    metrics: text(data.metrics, 300),
    filePath: text(data.filePath, 200),
    detailNotes: text(data.detailNotes),
    createdAt: now,
    updatedAt: now
  }

  try {
    const database = await getDb()
    experience.tagIds = resolveTagIds(database, data.tagNames)
    runSql(
      database,
      `INSERT INTO experiences (${EXPERIENCE_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        experience.id,
        experience.title,
        experience.type,
        JSON.stringify(experience.tagIds),
        experience.situation,
        experience.action,
        experience.result,
        experience.metrics,
        experience.filePath,
        experience.detailNotes,
        experience.createdAt,
        experience.updatedAt
      ]
    )
    persist(database)
  } catch (e) {
    console.warn('[db] createExperience 写入失败', e)
    throw new Error(e.message || '经历保存失败，请刷新页面后重试')
  }

  await recountTags()
  return experience
}

export async function updateExperience(id, patch = {}) {
  const database = await getDb()
  const rows = queryRows(
    database,
    `SELECT ${EXPERIENCE_COLUMNS} FROM experiences WHERE id = ? LIMIT 1`,
    [String(id)]
  )
  if (rows.length === 0) throw new Error('经历不存在')

  const next = rowToExperience(rows[0])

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
    next.tagIds = resolveTagIds(database, patch.tagNames)
  }

  next.updatedAt = Date.now()

  runSql(
    database,
    `UPDATE experiences SET title = ?, type = ?, tag_ids = ?, situation = ?, action = ?, result = ?,
      metrics = ?, file_path = ?, detail_notes = ?, updated_at = ? WHERE id = ?`,
    [
      next.title,
      next.type,
      JSON.stringify(next.tagIds || []),
      next.situation,
      next.action,
      next.result,
      next.metrics,
      next.filePath,
      next.detailNotes,
      next.updatedAt,
      next.id
    ]
  )
  persist(database)

  await recountTags()
  return next
}

// 查引用：返回引用了该经历的简历
export async function getExperienceReferences(id) {
  try {
    const database = await getDb()
    const rows = queryRows(database, `SELECT ${RESUME_COLUMNS} FROM resumes`)
    return rows.map(rowToResume).filter((resume) => (resume.experienceIds || []).includes(id))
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

  const database = await getDb()
  const existing = queryRows(database, 'SELECT id FROM experiences WHERE id = ? LIMIT 1', [
    String(id)
  ])
  if (existing.length === 0) throw new Error('经历不存在')

  runSql(database, 'DELETE FROM experiences WHERE id = ?', [String(id)])

  const affectedResumeIds = []
  for (const resume of references) {
    affectedResumeIds.push(resume.id)
    runSql(
      database,
      'UPDATE resumes SET experience_ids = ?, result_json = ?, updated_at = ? WHERE id = ?',
      [
        JSON.stringify((resume.experienceIds || []).filter((item) => item !== id)),
        JSON.stringify(markResultInvalid(resume.resultJson, id)),
        Date.now(),
        resume.id
      ]
    )
  }

  persist(database)
  await recountTags()
  return { removed: true, affectedResumeIds }
}

// ---------- 简历 ----------

export async function listResumes(filter = {}) {
  try {
    const { status, sceneType, keyword } = filter
    const kw = text(keyword, 60).toLowerCase()
    const database = await getDb()
    const rows = queryRows(database, `SELECT ${RESUME_COLUMNS} FROM resumes ORDER BY created_at DESC`)
    return rows.map(rowToResume).filter((item) => {
      if (status && item.status !== status) return false
      if (sceneType && item.sceneType !== sceneType) return false
      if (kw) {
        const haystack = `${item.targetName || ''} ${item.deliveryNotes || ''}`.toLowerCase()
        if (!haystack.includes(kw)) return false
      }
      return true
    })
  } catch (e) {
    console.warn('[db] listResumes 失败', e)
    return []
  }
}

export async function getResume(id) {
  try {
    const database = await getDb()
    const rows = queryRows(database, `SELECT ${RESUME_COLUMNS} FROM resumes WHERE id = ? LIMIT 1`, [
      String(id)
    ])
    return rows.length > 0 ? rowToResume(rows[0]) : null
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

  const database = await getDb()
  runSql(
    database,
    `INSERT INTO resumes (${RESUME_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      resume.id,
      resume.sceneType,
      resume.targetName,
      text(data.jdText, 20000),
      JSON.stringify(resume.resultJson),
      JSON.stringify(resume.experienceIds),
      resume.status,
      resume.deliveryNotes,
      text(data.deliveryStatus, 30),
      text(data.deliveryDate, 30),
      text(data.followUpDate, 30),
      text(data.feedbackNotes, 2000),
      resume.createdAt,
      resume.updatedAt
    ]
  )
  persist(database)
  return resume
}

export async function updateResume(id, patch = {}) {
  const database = await getDb()
  const rows = queryRows(database, `SELECT ${RESUME_COLUMNS} FROM resumes WHERE id = ? LIMIT 1`, [
    String(id)
  ])
  if (rows.length === 0) throw new Error('简历不存在')

  const current = rowToResume(rows[0])
  const next = { ...current }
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
  if (patch.jdText !== undefined) next.jdText = text(patch.jdText, 20000)
  if (patch.deliveryStatus !== undefined) next.deliveryStatus = text(patch.deliveryStatus, 30)
  if (patch.deliveryDate !== undefined) next.deliveryDate = text(patch.deliveryDate, 30)
  if (patch.followUpDate !== undefined) next.followUpDate = text(patch.followUpDate, 30)
  if (patch.feedbackNotes !== undefined) next.feedbackNotes = text(patch.feedbackNotes, 2000)
  next.updatedAt = Date.now()

  runSql(
    database,
    `UPDATE resumes SET scene_type = ?, target_name = ?, jd_text = ?, result_json = ?,
      experience_ids = ?, status = ?, delivery_notes = ?, delivery_status = ?, delivery_date = ?,
      follow_up_date = ?, feedback_notes = ?, updated_at = ? WHERE id = ?`,
    [
      next.sceneType,
      next.targetName,
      next.jdText || '',
      JSON.stringify(next.resultJson ?? null),
      JSON.stringify(next.experienceIds || []),
      next.status,
      next.deliveryNotes,
      next.deliveryStatus || '',
      next.deliveryDate || '',
      next.followUpDate || '',
      next.feedbackNotes || '',
      next.updatedAt,
      next.id
    ]
  )
  persist(database)
  return next
}

export async function removeResume(id) {
  const database = await getDb()
  const existing = queryRows(database, 'SELECT id FROM resumes WHERE id = ? LIMIT 1', [String(id)])
  if (existing.length === 0) throw new Error('简历不存在')
  runSql(database, 'DELETE FROM resumes WHERE id = ?', [String(id)])
  persist(database)
  return { removed: true }
}

// ---------- 标签 ----------

export async function listTags() {
  try {
    const database = await getDb()
    return queryRows(
      database,
      'SELECT id, name, usage_count FROM tags ORDER BY usage_count DESC, name'
    ).map(rowToTag)
  } catch (e) {
    console.warn('[db] listTags 失败', e)
    return []
  }
}

export async function ensureTag(name) {
  const value = typeof name === 'string' ? name.trim() : ''
  if (!TAG_WHITELIST.includes(value)) throw new Error('标签不在白名单内')

  const database = await getDb()
  const existing = queryRows(database, 'SELECT id, name, usage_count FROM tags WHERE name = ? LIMIT 1', [
    value
  ])
  if (existing.length > 0) {
    const tag = rowToTag(existing[0])
    const usageCount = (tag.usageCount || 0) + 1
    runSql(database, 'UPDATE tags SET usage_count = ? WHERE id = ?', [usageCount, tag.id])
    persist(database)
    return { ...tag, usageCount }
  }

  const tag = { id: newId(), name: value, usageCount: 1 }
  runSql(database, 'INSERT INTO tags (id, name, usage_count) VALUES (?, ?, ?)', [
    tag.id,
    tag.name,
    tag.usageCount
  ])
  persist(database)
  return tag
}

// 按经历的实际引用重算 usageCount，避免反复增删导致计数漂移
export async function recountTags() {
  const database = await getDb()
  const experienceRows = queryRows(database, 'SELECT tag_ids FROM experiences')
  const counts = new Map()
  for (const row of experienceRows) {
    for (const tagId of parseJsonField(row.tag_ids, [])) {
      counts.set(tagId, (counts.get(tagId) || 0) + 1)
    }
  }

  const tags = queryRows(database, 'SELECT id, name, usage_count FROM tags').map(rowToTag)
  for (const tag of tags) {
    const usageCount = counts.get(tag.id) || 0
    if (usageCount !== tag.usageCount) {
      runSql(database, 'UPDATE tags SET usage_count = ? WHERE id = ?', [usageCount, tag.id])
    }
    tag.usageCount = usageCount
  }
  persist(database)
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

// 数据库信息：三张表的行数与当前 .db 二进制大小（设置页展示用）
export async function getDatabaseStats() {
  try {
    const database = await getDb()
    const countOf = (sql) => queryRows(database, sql)[0]?.total || 0
    return {
      experiences: countOf('SELECT COUNT(*) AS total FROM experiences'),
      resumes: countOf('SELECT COUNT(*) AS total FROM resumes'),
      tags: countOf('SELECT COUNT(*) AS total FROM tags'),
      sizeBytes: database.export().length
    }
  } catch (e) {
    console.warn('[db] getDatabaseStats 失败', e)
    return { experiences: 0, resumes: 0, tags: 0, sizeBytes: 0, failed: true }
  }
}

// 把内存里的 SQLite 导出成真实的 .db 文件下载，可用 DB Browser for SQLite 打开核对
export async function exportDatabaseFile() {
  const database = await getDb()
  const bytes = database.export()
  const blob = new Blob([bytes], { type: 'application/x-sqlite3' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'resumemate.db'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return { fileName: 'resumemate.db', sizeBytes: bytes.length }
}

export async function exportAll() {
  const database = await getDb()
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    experiences: queryRows(
      database,
      `SELECT ${EXPERIENCE_COLUMNS} FROM experiences ORDER BY updated_at DESC`
    ).map(rowToExperience),
    tags: queryRows(database, 'SELECT id, name, usage_count FROM tags').map(rowToTag),
    resumes: queryRows(
      database,
      `SELECT ${RESUME_COLUMNS} FROM resumes ORDER BY created_at DESC`
    ).map(rowToResume)
  }
}

export async function importAll() {
  // 预留：后续接 SQLite 或做数据迁移时再实现，当前不覆盖现有数据
  return { imported: false, reason: '暂未开放导入' }
}

export async function clearAll() {
  try {
    const database = await getDb()
    database.run('DELETE FROM resumes')
    database.run('DELETE FROM experiences')
    database.run('DELETE FROM tags')
    persist(database)
  } catch (e) {
    console.warn('[db] 清空 SQLite 数据失败', e)
  }
  // 旧版本 localStorage 里的三份数据一并清掉，避免残留
  for (const key of Object.values(KEYS)) removeRaw(key)
  removeRaw(SQLITE_MIGRATED_KEY)
  return { cleared: true }
}

// 冷启动示例数据：按标题去重，可重复点击
export async function loadSampleData() {
  const { SAMPLE_EXPERIENCES } = await import('./sampleData.js')
  const existing = await listExperiences()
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
    loadSampleData,
    getDatabaseStats,
    exportDatabaseFile,
    // 验收用：直接跑一条只读 SQL，证明真的在跑 SQLite（仅开发环境）
    queryRaw: async (sql) => {
      const database = await getDb()
      const stmt = database.prepare(sql)
      try {
        const rows = []
        while (stmt.step()) rows.push(stmt.getAsObject())
        return rows
      } finally {
        stmt.free()
      }
    }
  }
}
