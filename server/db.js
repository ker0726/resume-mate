import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'
import { BASE_TEMPLATES } from './baseTemplates.js'

const dataDir = path.join(import.meta.dirname, 'data')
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

// 角色与账号状态：role=admin 可进入管理后台，status=disabled 禁止登录
if (!userColumns.includes('role')) {
  db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'")
}
if (!userColumns.includes('status')) {
  db.exec("ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active'")
}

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

const baseCount = db.prepare('SELECT count(*) AS n FROM base_templates').get().n
if (baseCount === 0) {
  const insertBase = db.prepare(
    `INSERT INTO base_templates (id, name, scene, accent, description, sections, sort_order, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
  const stamp = new Date().toISOString()
  BASE_TEMPLATES.forEach((tpl, index) => {
    insertBase.run(
      tpl.id,
      tpl.name,
      tpl.scene,
      tpl.accent,
      tpl.desc,
      JSON.stringify(tpl.sections),
      index,
      stamp
    )
  })
}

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

export default db
