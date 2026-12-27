import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'
import { BASE_TEMPLATES } from './baseTemplates.js'

// 桌面版把数据目录指到用户目录（RM_DATA_DIR），网页版仍在 server/data
const dataDir = process.env.RM_DATA_DIR
  ? path.resolve(process.env.RM_DATA_DIR)
  : path.join(import.meta.dirname, 'data')
fs.mkdirSync(dataDir, { recursive: true })

const db = new Database(path.join(dataDir, 'resumemate.db'))
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

const CATEGORY_CHECK =
  "category TEXT NOT NULL CHECK (category IN ('competition','internship','hobby','study','sports','practice','project','other'))"

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nickname TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE UNIQUE INDEX IF NOT EXISTS idx_users_nickname ON users(nickname);

  CREATE TABLE IF NOT EXISTS user_credentials (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS experiences (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    ${CATEGORY_CHECK},
    tags TEXT NOT NULL DEFAULT '[]',
    situation TEXT,
    action TEXT,
    result TEXT,
    metrics TEXT,
    feelings TEXT,
    file_url TEXT,
    detail_notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS resumes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    scene_type TEXT NOT NULL CHECK (scene_type IN ('hobby', 'research', 'competition', 'internship')),
    target_name TEXT,
    jd_text TEXT,
    result_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`)

// 旧版本 experiences 使用 type 字段，这里一次性迁移为 8 类 category 并补充 feelings
const columns = db.prepare('PRAGMA table_info(experiences)').all()
if (!columns.some((column) => column.name === 'category')) {
  db.pragma('foreign_keys = OFF')
  db.exec(`
    BEGIN;
    ALTER TABLE experiences RENAME TO experiences_legacy;
    CREATE TABLE experiences (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      ${CATEGORY_CHECK},
      tags TEXT NOT NULL DEFAULT '[]',
      situation TEXT,
      action TEXT,
      result TEXT,
      metrics TEXT,
      feelings TEXT,
      file_url TEXT,
      detail_notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    INSERT INTO experiences
      (id, user_id, title, category, tags, situation, action, result, metrics, feelings, file_url, detail_notes, created_at, updated_at)
    SELECT
      id, user_id, title,
      CASE type
        WHEN 'competition' THEN 'competition'
        WHEN 'internship' THEN 'internship'
        WHEN 'hobby' THEN 'hobby'
        WHEN 'research' THEN 'study'
        WHEN 'volunteer' THEN 'practice'
        ELSE 'other'
      END,
      tags, situation, action, result, metrics, '', file_url, detail_notes, created_at, updated_at
    FROM experiences_legacy;
    DROP TABLE experiences_legacy;
    COMMIT;
  `)
  db.pragma('foreign_keys = ON')
}

// 经历的补充/修改历史，每条最多保留最近 5 个旧版本
db.exec(`
  CREATE TABLE IF NOT EXISTS experience_revisions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    experience_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    situation TEXT,
    action TEXT,
    result TEXT,
    metrics TEXT,
    feelings TEXT,
    file_url TEXT,
    proofs TEXT NOT NULL DEFAULT '[]',
    saved_at TEXT NOT NULL,
    FOREIGN KEY (experience_id) REFERENCES experiences(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_experience_revisions_exp
    ON experience_revisions(experience_id, id DESC);
`)

// 支持多份证明材料：proofs 存 JSON 数组 [{ url, name }]
const experienceColumns = db.prepare('PRAGMA table_info(experiences)').all()
if (!experienceColumns.some((column) => column.name === 'proofs')) {
  db.exec("ALTER TABLE experiences ADD COLUMN proofs TEXT NOT NULL DEFAULT '[]'")
}
const revisionColumns = db.prepare('PRAGMA table_info(experience_revisions)').all()
if (!revisionColumns.some((column) => column.name === 'proofs')) {
  db.exec("ALTER TABLE experience_revisions ADD COLUMN proofs TEXT NOT NULL DEFAULT '[]'")
}

// 把旧的单文件字段迁移成一份证明材料
const legacyProofs = db
  .prepare(
    "SELECT id, file_url FROM experiences WHERE file_url IS NOT NULL AND file_url <> '' AND (proofs IS NULL OR proofs = '[]')"
  )
  .all()
for (const row of legacyProofs) {
  db.prepare('UPDATE experiences SET proofs = ? WHERE id = ?').run(
    JSON.stringify([{ url: row.file_url, name: path.basename(row.file_url) }]),
    row.id
  )
}

const legacyRevisionProofs = db
  .prepare(
    "SELECT id, file_url FROM experience_revisions WHERE file_url IS NOT NULL AND file_url <> '' AND (proofs IS NULL OR proofs = '[]')"
  )
  .all()
for (const row of legacyRevisionProofs) {
  db.prepare('UPDATE experience_revisions SET proofs = ? WHERE id = ?').run(
    JSON.stringify([{ url: row.file_url, name: path.basename(row.file_url) }]),
    row.id
  )
}

// 「我的」资料：隐私同意 + 个人信息 + 证件照
const userColumns = db.prepare('PRAGMA table_info(users)').all().map((column) => column.name)
const USER_PROFILE_COLUMNS = [
  ['real_name', "TEXT NOT NULL DEFAULT ''"],
  ['birthday', "TEXT NOT NULL DEFAULT ''"],
  ['phone', "TEXT NOT NULL DEFAULT ''"],
  ['email', "TEXT NOT NULL DEFAULT ''"],
  ['gender', "TEXT NOT NULL DEFAULT ''"],
  ['identity', "TEXT NOT NULL DEFAULT ''"],
  ['student_no', "TEXT NOT NULL DEFAULT ''"],
  ['class_name', "TEXT NOT NULL DEFAULT ''"],
  ['major', "TEXT NOT NULL DEFAULT ''"],
  ['college', "TEXT NOT NULL DEFAULT ''"],
  ['privacy_agreed_at', 'TEXT']
]
for (const [name, definition] of USER_PROFILE_COLUMNS) {
  if (!userColumns.includes(name)) {
    db.exec(`ALTER TABLE users ADD COLUMN ${name} ${definition}`)
  }
}

// 投递追踪：旧库通过 ALTER TABLE 增量补齐，默认「未投递」，历史行自动获得默认值
const resumeColumns = db.prepare('PRAGMA table_info(resumes)').all().map((column) => column.name)
const RESUME_DELIVERY_COLUMNS = [
  ['delivery_status', "TEXT NOT NULL DEFAULT '未投递'"],
  ['delivery_date', 'TEXT'],
  ['feedback_notes', 'TEXT'],
  ['follow_up_date', 'TEXT']
]
for (const [name, definition] of RESUME_DELIVERY_COLUMNS) {
  if (!resumeColumns.includes(name)) {
    db.exec(`ALTER TABLE resumes ADD COLUMN ${name} ${definition}`)
  }
}

// 生成后的满意度与修改意见：不满意时用户提要求，下次生成按意见逐条改
const RESUME_REVISION_COLUMNS = [
  ['satisfaction', "TEXT NOT NULL DEFAULT ''"],
  ['revision_notes', "TEXT NOT NULL DEFAULT ''"]
]
for (const [name, definition] of RESUME_REVISION_COLUMNS) {
  if (!resumeColumns.includes(name)) {
    db.exec(`ALTER TABLE resumes ADD COLUMN ${name} ${definition}`)
  }
}

// 角色与账号状态：role=admin 可进入管理后台，status=disabled 禁止登录
if (!userColumns.includes('role')) {
  db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'")
}
if (!userColumns.includes('status')) {
  db.exec("ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active'")
}

// 投递跟进提醒队列：定时器在浏览器内存里，任务本身持久化在这里，刷新后重新校准
db.exec(`
  CREATE TABLE IF NOT EXISTS reminders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    resume_id INTEGER NOT NULL,
    fire_at TEXT NOT NULL,
    ten_min_fired INTEGER NOT NULL DEFAULT 0,
    due_fired INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_reminders_user ON reminders(user_id, fire_at);
`)

// 网页内置简历模板，管理员可在后台增删改
db.exec(`
  CREATE TABLE IF NOT EXISTS base_templates (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    scene TEXT NOT NULL,
    accent TEXT NOT NULL DEFAULT '#C9432E',
    description TEXT NOT NULL DEFAULT '',
    sections TEXT NOT NULL DEFAULT '[]',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
`)

// 内置模板按 id 同步：老库升级时会补齐新增模板，并把内置模板的栏目/配色更新到最新
const insertBase = db.prepare(
  `INSERT INTO base_templates (id, name, scene, accent, description, sections, sort_order, created_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?)
   ON CONFLICT(id) DO UPDATE SET
     name = excluded.name,
     scene = excluded.scene,
     accent = excluded.accent,
     description = excluded.description,
     sections = excluded.sections,
     sort_order = excluded.sort_order`
)
const stamp = new Date().toISOString()
BASE_TEMPLATES.forEach((tpl, index) => {
  insertBase.run(
    tpl.id,
    tpl.name,
    tpl.scene,
    tpl.accent,
    tpl.desc ?? tpl.description ?? '',
    JSON.stringify(tpl.sections),
    index,
    stamp
  )
})

db.exec(`
  CREATE TABLE IF NOT EXISTS user_photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    url TEXT NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS resume_templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    url TEXT NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`)

// 简历主题：同一目标（如「铸材基地招新」）的多次诊断归到同一个目录下
db.exec(`
  CREATE TABLE IF NOT EXISTS resume_topics (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    scene_type TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_resume_topics_user ON resume_topics(user_id, updated_at DESC);
`)

const resumeOwnCols = db.prepare('PRAGMA table_info(resumes)').all().map((column) => column.name)
// 追问回答只存在这份简历里，不改写经历原文
if (!resumeOwnCols.includes('answers_json')) {
  db.exec("ALTER TABLE resumes ADD COLUMN answers_json TEXT NOT NULL DEFAULT '[]'")
}
if (!resumeOwnCols.includes('topic_id')) {
  db.exec('ALTER TABLE resumes ADD COLUMN topic_id INTEGER')
}

// 迁移旧数据：把同名的历史诊断记录归并到同一个主题下，不删除任何记录
const orphanResumes = db.prepare('SELECT * FROM resumes WHERE topic_id IS NULL ORDER BY id ASC').all()
for (const row of orphanResumes) {
  const name = (row.target_name || '').trim() || '未命名简历'
  let topic = db
    .prepare('SELECT id FROM resume_topics WHERE user_id = ? AND name = ?')
    .get(row.user_id, name)
  if (!topic) {
    const info = db
      .prepare(
        'INSERT INTO resume_topics (user_id, name, scene_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
      )
      .run(row.user_id, name, row.scene_type, row.created_at, row.created_at)
    topic = { id: info.lastInsertRowid }
  }
  db.prepare('UPDATE resumes SET topic_id = ? WHERE id = ?').run(topic.id, row.id)
}

// AI 模拟面试记录：挂在简历主题下，可回看每次问答与点评
db.exec(`
  CREATE TABLE IF NOT EXISTS mock_interviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    topic_id INTEGER NOT NULL,
    resume_id INTEGER,
    questions TEXT NOT NULL DEFAULT '[]',
    answers TEXT NOT NULL DEFAULT '[]',
    feedback TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'in_progress',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (topic_id) REFERENCES resume_topics(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_mock_user_topic ON mock_interviews(user_id, topic_id, id DESC);
`)

// 视频面试：记录模式和采集到的语速/停顿/表情等非语言指标
const interviewColumns = db
  .prepare('PRAGMA table_info(mock_interviews)')
  .all()
  .map((column) => column.name)
if (!interviewColumns.includes('mode')) {
  db.exec("ALTER TABLE mock_interviews ADD COLUMN mode TEXT NOT NULL DEFAULT 'text'")
}
if (!interviewColumns.includes('metrics_json')) {
  db.exec("ALTER TABLE mock_interviews ADD COLUMN metrics_json TEXT NOT NULL DEFAULT ''")
}

// 导出的简历文件：生成后落盘留痕，用户可以随时打开，并标记是否满意
db.exec(`
  CREATE TABLE IF NOT EXISTS resume_exports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    resume_id INTEGER,
    topic_id INTEGER,
    template_id INTEGER,
    template_name TEXT NOT NULL DEFAULT '',
    file_name TEXT NOT NULL DEFAULT '',
    file_path TEXT NOT NULL DEFAULT '',
    ext TEXT NOT NULL DEFAULT 'docx',
    satisfaction TEXT NOT NULL DEFAULT '',
    revision_notes TEXT NOT NULL DEFAULT '',
    content_json TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_exports_user_topic ON resume_exports(user_id, topic_id, id DESC);
`)

// 老库补列：导出记录需要记住用的是哪份模板，才能按意见重新生成
const exportColumns = db
  .prepare('PRAGMA table_info(resume_exports)')
  .all()
  .map((column) => column.name)
if (!exportColumns.includes('template_id')) {
  db.exec('ALTER TABLE resume_exports ADD COLUMN template_id INTEGER')
}
// 每份导出都存下当时的内容，按意见重做时以它为基线，避免栏目莫名被删空
if (!exportColumns.includes('content_json')) {
  db.exec("ALTER TABLE resume_exports ADD COLUMN content_json TEXT NOT NULL DEFAULT ''")
}

// 忘记密码：邮箱验证码只存 sha256 摘要，验证码有效期与试错次数都记在库里
db.exec(`
  CREATE TABLE IF NOT EXISTS password_resets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    email TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    attempts INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_password_resets_email ON password_resets(email, created_at);
`)

export default db
