import { Router } from 'express'
import fs from 'node:fs'
import path from 'node:path'
import db from '../db.js'
import { requireAuth } from '../auth.js'
import { diagnoseExperiences, composeResume } from '../ai.js'
import { extractText } from '../extractText.js'
import { extractDocxHeadings, fillDocxTemplate } from '../docxFill.js'
import { extractXlsxHeadings, extractXlsxNotes, fillXlsxTemplate } from '../xlsxFill.js'
import { classifyHeading, extractAcademic, normalize } from '../sectionMatch.js'
import { EXPORTS_DIR, resolveDataFile } from '../paths.js'

const router = Router()

const SCENE_TYPES = ['hobby', 'research', 'competition', 'internship']
const SCENE_LABELS = {
  hobby: '兴趣社团',
  research: '课题组',
  competition: '竞赛选拔',
  internship: '实习求职'
}
const MAX_JD = 6000
const MAX_ANSWER = 500
const MAX_FEEDBACK = 500
const MAX_FEEDBACKS = 10
const DELIVERY_STATUSES = ['未投递', '已投递', '已面试', '已Offer', '已拒绝']
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

const now = () => new Date().toISOString()

// AI 没写姓名/联系方式时，用个人资料兜底，避免模板里「姓名：」空着
const withProfileFallback = (resume, profile) => {
  const next = { ...resume }
  if (!next.name) next.name = profile?.real_name || profile?.nickname || ''
  if (!(next.contacts || []).length) {
    next.contacts = [
      profile?.phone ? { label: '电话', value: profile.phone } : null,
      profile?.email ? { label: '邮箱', value: profile.email } : null,
      profile?.major ? { label: '专业', value: profile.major } : null,
      profile?.college ? { label: '学院', value: profile.college } : null
    ].filter(Boolean)
  }
  if (!next.email && profile?.email) next.email = profile.email
  return next
}

// 荣誉类证明材料：奖状、证书、成绩单、志愿时长等，自动插到「荣誉证明」区域
const HONOR_PROOF_RE = /(奖|荣誉|称号|证书|四级|六级|英语|成绩|时长|竞赛|比赛)/

const collectHonorProofs = (experiences, gpaProofs) => {
  const skip = new Set((gpaProofs || []).map((item) => item.url))
  const out = []
  for (const exp of experiences || []) {
    const text = [exp.title, exp.result].filter(Boolean).join(' ')
    if (exp.category !== 'competition' && !HONOR_PROOF_RE.test(text)) continue
    for (const proof of exp.proofs || []) {
      if (!proof?.url || skip.has(proof.url)) continue
      if (out.some((item) => item.url === proof.url)) continue
      out.push(proof)
    }
  }
  return out.slice(0, 6)
}

// 统一出参：旧数据缺字段时兜底为「未投递」和空字符串，避免前端拿到 undefined
const toResume = (row) => ({
  id: row.id,
  topic_id: row.topic_id ?? null,
  scene_type: row.scene_type,
  target_name: row.target_name || '',
  created_at: row.created_at,
  deliveryStatus: DELIVERY_STATUSES.includes(row.delivery_status) ? row.delivery_status : '未投递',
  deliveryDate: row.delivery_date || '',
  feedbackNotes: row.feedback_notes || '',
  followUpDate: row.follow_up_date || '',
  satisfaction: row.satisfaction === 'satisfied' ? 'satisfied' : row.satisfaction === 'unsatisfied' ? 'unsatisfied' : '',
  revisionNotes: row.revision_notes || ''
})

const readRevisionNotes = (body) => {
  const raw =
    typeof body?.revision_notes === 'string'
      ? body.revision_notes
      : typeof body?.notes === 'string'
        ? body.notes
        : ''
  return raw.trim().slice(0, 600)
}

// 生成后用户点「不满意」提的要求，会存下来在下次生成时逐条落实
router.post('/:id/satisfaction', requireAuth, (req, res) => {
  const row = db
    .prepare('SELECT id, revision_notes FROM resumes WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.userId)
  if (!row) return res.status(404).json({ error: '简历不存在' })
  if (typeof req.body?.satisfied !== 'boolean') {
    return res.status(400).json({ error: '请选择是否满意' })
  }
  const notes = readRevisionNotes(req.body)
  db.prepare('UPDATE resumes SET satisfaction = ?, revision_notes = ? WHERE id = ?').run(
    req.body.satisfied ? 'satisfied' : 'unsatisfied',
    notes || (req.body.satisfied ? row.revision_notes || '' : ''),
    row.id
  )
  const updated = db.prepare('SELECT * FROM resumes WHERE id = ?').get(row.id)
  res.json({ resume: toResume(updated) })
})

// 同一目标名称自动归到同一个主题目录下
const ensureTopic = (userId, name, sceneType) => {
  const existing = db
    .prepare('SELECT id FROM resume_topics WHERE user_id = ? AND name = ?')
    .get(userId, name)
  if (existing) {
    db.prepare('UPDATE resume_topics SET updated_at = ? WHERE id = ?').run(now(), existing.id)
    return existing.id
  }
  const stamp = now()
  const info = db
    .prepare(
      'INSERT INTO resume_topics (user_id, name, scene_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
    )
    .run(userId, name, sceneType, stamp, stamp)
  return Number(info.lastInsertRowid)
}

const parseAnswers = (raw) => {
  try {
    const value = JSON.parse(raw || '[]')
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}

const parseTags = (raw) => {
  try {
    const value = JSON.parse(raw || '[]')
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}

const parseProofs = (raw) => {
  try {
    const value = JSON.parse(raw || '[]')
    return Array.isArray(value)
      ? value.filter((item) => item && typeof item.url === 'string' && item.url)
      : []
  } catch {
    return []
  }
}

const toExperience = (row) => ({
  id: row.id,
  title: row.title,
  category: row.category,
  tags: parseTags(row.tags),
  situation: row.situation || '',
  action: row.action || '',
  result: row.result || '',
  metrics: row.metrics || '',
  feelings: row.feelings || '',
  detail_notes: row.detail_notes || '',
  proofs: parseProofs(row.proofs)
})

const SELECT_EXP = `SELECT id, title, category, tags, situation, action, result, metrics, feelings, detail_notes, proofs
 FROM experiences WHERE user_id = ? ORDER BY updated_at DESC`

const parseResult = (raw) => {
  try {
    const value = JSON.parse(raw || '{}')
    return {
      matches: Array.isArray(value.matches) ? value.matches : [],
      questions: Array.isArray(value.questions) ? value.questions : []
    }
  } catch {
    return { matches: [], questions: [] }
  }
}

// 简历（诊断记录）列表：支持按投递状态和关键词叠加筛选
router.get('/', requireAuth, (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : ''
  const keyword = typeof req.query.keyword === 'string' ? req.query.keyword.trim() : ''

  let sql = `SELECT id, topic_id, scene_type, target_name, created_at, delivery_status,
    delivery_date, feedback_notes, follow_up_date
    FROM resumes WHERE user_id = ?`
  const params = [req.userId]

  if (DELIVERY_STATUSES.includes(status)) {
    sql += ' AND delivery_status = ?'
    params.push(status)
  }
  if (keyword) {
    sql += ' AND target_name LIKE ?'
    params.push(`%${keyword}%`)
  }
  sql += ' ORDER BY id DESC LIMIT 50'

  const rows = db.prepare(sql).all(...params)
  res.json({ resumes: rows.map(toResume) })
})

router.get('/:id', requireAuth, (req, res) => {
  const row = db
    .prepare('SELECT * FROM resumes WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.userId)
  if (!row) return res.status(404).json({ error: '简历不存在' })

  res.json({
    resume: {
      ...toResume(row),
      jd_text: row.jd_text || '',
      result: parseResult(row.result_json),
      answers: parseAnswers(row.answers_json)
    }
  })
})

// 投递追踪：局部更新状态、日期与反馈
router.patch('/:id', requireAuth, (req, res) => {
  const row = db
    .prepare('SELECT id FROM resumes WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.userId)
  if (!row) return res.status(404).json({ error: '简历不存在' })

  const body = req.body || {}
  const updates = {}

  if (body.deliveryStatus !== undefined) {
    if (!DELIVERY_STATUSES.includes(body.deliveryStatus)) {
      return res.status(400).json({ error: '请选择有效的投递状态' })
    }
    updates.delivery_status = body.deliveryStatus
  }

  const dateFields = [
    ['deliveryDate', 'delivery_date', '投递日期'],
    ['followUpDate', 'follow_up_date', '跟进日期']
  ]
  for (const [field, column, label] of dateFields) {
    if (body[field] === undefined) continue
    const value = typeof body[field] === 'string' ? body[field].trim() : ''
    if (value && !DATE_RE.test(value)) {
      return res.status(400).json({ error: `${label}格式应为 YYYY-MM-DD` })
    }
    updates[column] = value
  }

  if (body.feedbackNotes !== undefined) {
    const notes = typeof body.feedbackNotes === 'string' ? body.feedbackNotes.trim() : ''
    if (notes.length > MAX_FEEDBACK) {
      return res.status(400).json({ error: `反馈内容最长 ${MAX_FEEDBACK} 字` })
    }
    updates.feedback_notes = notes
  }

  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ error: '没有需要更新的内容' })
  }

  const assignments = Object.keys(updates).map((column) => `${column} = @${column}`)
  db.prepare(`UPDATE resumes SET ${assignments.join(', ')} WHERE id = @id`).run({
    ...updates,
    id: row.id
  })

  const updated = db.prepare('SELECT * FROM resumes WHERE id = ?').get(row.id)
  res.json({ resume: toResume(updated) })
})

router.post('/diagnose', requireAuth, async (req, res) => {
  const sceneType = req.body?.scene_type
  const targetName = typeof req.body?.target_name === 'string' ? req.body.target_name.trim() : ''
  const jdText = typeof req.body?.jd_text === 'string' ? req.body.jd_text.trim() : ''

  if (!SCENE_TYPES.includes(sceneType)) {
    return res.status(400).json({ error: '请选择有效的目标场景' })
  }
  if (!jdText) return res.status(400).json({ error: '请粘贴目标 JD 或要求' })
  if (jdText.length > MAX_JD) {
    return res.status(400).json({ error: `JD 内容最长 ${MAX_JD} 个字符` })
  }
  if (targetName.length > 60) {
    return res.status(400).json({ error: '目标名称最长 60 个字符' })
  }

  // 历史投递反馈作为额外上下文，超长或过多时截断而不是报错
  const feedbacks = Array.isArray(req.body?.feedbacks)
    ? req.body.feedbacks
        .filter((item) => typeof item === 'string' && item.trim())
        .map((item) => item.trim().slice(0, MAX_FEEDBACK))
        .slice(0, MAX_FEEDBACKS)
    : []

  // 只使用用户勾选的经历（隐私承诺）；未传时保持旧行为，使用全部经历
  const rawIds = Array.isArray(req.body?.experience_ids) ? req.body.experience_ids : null
  const rows = db.prepare(SELECT_EXP).all(req.userId)
  let experiences = rows.map(toExperience)
  if (rawIds) {
    const picked = new Set(rawIds.map((id) => Number(id)))
    experiences = experiences.filter((item) => picked.has(item.id))
    if (experiences.length === 0) {
      return res.status(400).json({ error: '请先选择至少一条要发送的经历' })
    }
  }
  if (experiences.length === 0) {
    return res.status(400).json({ error: '经历库还是空的，请先录入经历素材' })
  }

  let diagnosis
  try {
    diagnosis = await diagnoseExperiences({
      sceneType,
      targetName,
      jdText,
      experiences,
      feedbacks
    })
  } catch (e) {
    console.error('[resumes] diagnose failed:', e.message)
    diagnosis = { fallback: true, error: e.message, matches: [], questions: [] }
  }

  // AI 不可用时只返回空模板，不落库，前端展示预置空表
  if (diagnosis.fallback) {
    console.error('[resumes] diagnose fallback:', diagnosis.error)
    return res.json({
      resume_id: null,
      fallback: true,
      result: { matches: [], questions: [] }
    })
  }

  const result = { matches: diagnosis.matches, questions: diagnosis.questions }
  const topicName = targetName || SCENE_LABELS[sceneType] || '未命名简历'
  const topicId = ensureTopic(req.userId, topicName, sceneType)
  const info = db
    .prepare(
      `INSERT INTO resumes (user_id, scene_type, target_name, jd_text, result_json, topic_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(req.userId, sceneType, targetName, jdText, JSON.stringify(result), topicId, now())

  return res.status(201).json({
    resume_id: Number(info.lastInsertRowid),
    topic_id: topicId,
    fallback: false,
    result
  })
})

router.post('/:id/answers', requireAuth, async (req, res) => {
  const row = db
    .prepare('SELECT id, user_id, result_json, answers_json FROM resumes WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.userId)
  if (!row) return res.status(404).json({ error: '诊断记录不存在' })

  const result = parseResult(row.result_json)
  const pending = result.questions
  const answers = Array.isArray(req.body?.answers) ? req.body.answers : []
  if (answers.length === 0) return res.status(400).json({ error: '请至少填写一个回答' })
  if (answers.length > 3) return res.status(400).json({ error: '最多回答 3 个追问' })

  const valid = []
  for (let i = 0; i < answers.length; i++) {
    const item = answers[i] || {}
    const experienceId = Number(item.experience_id)
    const question = typeof item.question === 'string' ? item.question.trim() : ''
    const answer = typeof item.answer === 'string' ? item.answer.trim() : ''
    const matched = pending.some(
      (q) => Number(q.experience_id) === experienceId && q.question === question
    )
    if (!matched) return res.status(400).json({ error: '追问内容已失效，请重新诊断' })
    if (!answer) return res.status(400).json({ error: `第 ${i + 1} 个回答不能为空` })
    if (answer.length > MAX_ANSWER) {
      return res.status(400).json({ error: `单个回答最长 ${MAX_ANSWER} 个字符` })
    }
    if (valid.some((v) => v.experienceId === experienceId && v.question === question)) {
      return res.status(400).json({ error: '同一个问题不能重复提交' })
    }
    valid.push({ experienceId, question, answer })
  }

  // 回答只保存在这份简历的诊断记录里，不改动经历原文的情境/标签
  const storedAnswers = parseAnswers(row.answers_json)
  const addedAnswers = valid.map((item) => ({
    experience_id: item.experienceId,
    question: item.question,
    answer: item.answer,
    created_at: now()
  }))
  const allAnswers = [...storedAnswers, ...addedAnswers]

  // 已回答的问题从诊断结果中移除，同类场景不再重复提问
  const answeredKeys = new Set(valid.map((v) => `${v.experienceId}::${v.question}`))
  const remaining = pending.filter(
    (q) => !answeredKeys.has(`${Number(q.experience_id)}::${q.question}`)
  )
  const nextResult = { matches: result.matches, questions: remaining }

  db.prepare('UPDATE resumes SET result_json = ?, answers_json = ? WHERE id = ?').run(
    JSON.stringify(nextResult),
    JSON.stringify(allAnswers),
    row.id
  )

  return res.json({ result: nextResult, answers: allAnswers })
})

// 按意见重做时，把上一版作为基线合并：AI 漏掉的栏目/亮点/加入原因用旧版兜住，
// 保证用户没有被要求删的地方不会凭空变空
const mergeResumeContent = (previous, next) => {
  if (!previous || typeof previous !== 'object') return next
  const merged = { ...next }
  if (!merged.name) merged.name = previous.name || ''
  if (!merged.summary) merged.summary = previous.summary || ''
  if (!merged.join_reason) merged.join_reason = previous.join_reason || ''
  if (!(merged.contacts || []).length) merged.contacts = previous.contacts || []
  if (!(merged.tips || []).length) merged.tips = previous.tips || []

  const nextSections = merged.sections || []
  const nextByTitle = new Map(nextSections.map((section) => [normalize(section.title), section]))
  const rebuilt = []
  for (const previousSection of previous.sections || []) {
    const key = normalize(previousSection.title)
    const nextSection = nextByTitle.get(key)
    if (!nextSection) {
      rebuilt.push(previousSection)
      continue
    }
    // 同名栏目里新版给了内容就用新版，否则沿用旧版，避免整段被清空
    const items = (nextSection.items || []).length ? nextSection.items : previousSection.items || []
    rebuilt.push({ ...nextSection, items })
    nextByTitle.delete(key)
  }
  for (const section of nextByTitle.values()) rebuilt.push(section)
  merged.sections = rebuilt
  return merged
}

// 导出的简历落盘留痕：用户可以在主题页随时打开，并对每份文件表态是否满意
// 目录同样跟着数据目录走（桌面版在用户目录，升级安装不会丢）
const EXPORT_DIR = EXPORTS_DIR

const saveExportFile = ({ userId, resumeId, topicId, templateId, templateName, fileName, ext, buffer, content }) => {
  fs.mkdirSync(EXPORT_DIR, { recursive: true })
  const stored = `export-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
  fs.writeFileSync(path.join(EXPORT_DIR, stored), buffer)
  const info = db
    .prepare(
      `INSERT INTO resume_exports (user_id, resume_id, topic_id, template_id, template_name, file_name, file_path, ext, content_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      userId,
      resumeId,
      topicId ?? null,
      templateId ?? null,
      templateName || '',
      fileName,
      `uploads/exports/${stored}`,
      ext,
      content ? JSON.stringify(content) : '',
      now()
    )
  return Number(info.lastInsertRowid)
}

const toExport = (row) => ({
  id: row.id,
  resume_id: row.resume_id,
  template_id: row.template_id ?? null,
  template_name: row.template_name || '',
  file_name: row.file_name || '',
  ext: row.ext || '',
  created_at: row.created_at,
  satisfaction: row.satisfaction || '',
  revision_notes: row.revision_notes || '',
  url: `/api/resumes/${row.resume_id}/exports/${row.id}/file`
})

router.get('/:id/exports', requireAuth, (req, res) => {
  const rows = db
    .prepare('SELECT * FROM resume_exports WHERE user_id = ? AND resume_id = ? ORDER BY id DESC')
    .all(req.userId, req.params.id)
  res.json({ exports: rows.map(toExport) })
})

router.get('/:id/exports/:exportId/file', requireAuth, (req, res) => {
  const row = db
    .prepare('SELECT * FROM resume_exports WHERE id = ? AND user_id = ?')
    .get(req.params.exportId, req.userId)
  if (!row) return res.status(404).json({ error: '文件不存在' })
  const full = resolveDataFile(row.file_path)
  if (!fs.existsSync(full)) return res.status(404).json({ error: '文件已丢失，请重新导出' })
  const mime =
    row.ext === 'html'
      ? 'text/html; charset=utf-8'
      : row.ext === 'xlsx'
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  const inline = req.query.download !== '1'
  res.setHeader('Content-Type', mime)
  res.setHeader(
    'Content-Disposition',
    `${inline ? 'inline' : 'attachment'}; filename="resume.${row.ext}"; filename*=UTF-8''${encodeURIComponent(
      row.file_name || `简历.${row.ext}`
    )}`
  )
  return res.send(fs.readFileSync(full))
})

router.post('/:id/exports/:exportId/satisfaction', requireAuth, (req, res) => {
  const row = db
    .prepare('SELECT id FROM resume_exports WHERE id = ? AND user_id = ?')
    .get(req.params.exportId, req.userId)
  if (!row) return res.status(404).json({ error: '文件不存在' })
  if (typeof req.body?.satisfied !== 'boolean') {
    return res.status(400).json({ error: '请选择是否满意' })
  }
  db.prepare('UPDATE resume_exports SET satisfaction = ?, revision_notes = ? WHERE id = ?').run(
    req.body.satisfied ? 'satisfied' : 'unsatisfied',
    readRevisionNotes(req.body),
    row.id
  )
  res.json({ ok: true })
})

// 按选定模板把这份简历写成可投递的正式内容（返回结构化数据，由前端排版）
router.post('/:id/export', requireAuth, async (req, res) => {
  const row = db
    .prepare('SELECT * FROM resumes WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.userId)
  if (!row) return res.status(404).json({ error: '简历不存在' })

  const baseId = typeof req.body?.base_template_id === 'string' ? req.body.base_template_id : ''
  const userTemplateId = Number(req.body?.user_template_id) || null

  let template = {
    name: '通用简历',
    sections: ['教育背景', '项目 / 实习经历', '校园经历', '技能与证书'],
    structure: ''
  }

  if (baseId) {
    const base = db.prepare('SELECT * FROM base_templates WHERE id = ?').get(baseId)
    if (base) {
      let sections = []
      try {
        sections = JSON.parse(base.sections || '[]')
      } catch {
        sections = []
      }
      template = {
        name: base.name,
        sections: Array.isArray(sections) && sections.length > 0 ? sections : template.sections,
        structure: base.description || ''
      }
    }
  } else if (userTemplateId) {
    const tpl = db
      .prepare('SELECT * FROM resume_templates WHERE id = ? AND user_id = ?')
      .get(userTemplateId, req.userId)
    if (tpl) {
      template = { ...template, name: tpl.name || '我的模板' }
      try {
        // 读取用户上传的模板，提取其栏目结构作为参考
        const filePath = resolveDataFile(tpl.url)
        const buffer = fs.readFileSync(filePath)
        const { text } = await extractText({ buffer, filename: tpl.name || tpl.url })
        template.structure = text.slice(0, 3000)
        const guessed = text
          .split('\n')
          .map((line) => line.trim())
          .filter((line) => line.length > 0 && line.length <= 12)
          .slice(0, 8)
        if (guessed.length >= 2) template.sections = guessed
      } catch (e) {
        console.error('[resumes] template parse skipped:', e.message)
      }
    }
  }

  const profile = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId)
  const experiences = db
    .prepare(SELECT_EXP)
    .all(req.userId)
    .map(toExperience)
  const result = parseResult(row.result_json)
  const answers = parseAnswers(row.answers_json)

  try {
    const sentNotes = readRevisionNotes(req.body)
    const revisionNotes = sentNotes || row.revision_notes || ''
    if (sentNotes) {
      db.prepare("UPDATE resumes SET revision_notes = ?, satisfaction = 'unsatisfied' WHERE id = ?").run(
        sentNotes,
        row.id
      )
    }
    const composed = await composeResume({
      template,
      profile,
      jdText: row.jd_text || '',
      matches: result.matches,
      answers,
      experiences,
      revisionNotes
    })
    if (composed.fallback) {
      const reason = String(composed.error || '')
      // 没配 Key 时不要给一句笼统的「服务不可用」，直接告诉用户去哪儿填
      if (/未配置/.test(reason)) {
        return res.status(503).json({ error: '还没有配置 AI Key：请到「设置 → AI 服务」填写后再导出' })
      }
      return res.status(502).json({ error: `AI 生成简历失败：${reason || '请稍后重试'}` })
    }
    // 模板里预留了证件照位，有照片就带上
    const photo = db
      .prepare('SELECT url FROM user_photos WHERE user_id = ? ORDER BY id DESC LIMIT 1')
      .get(req.userId)
    return res.json({
      resume: { ...withProfileFallback(composed.resume, profile), photo: photo?.url || '' },
      template: { name: template.name, sections: template.sections }
    })
  } catch (e) {
    console.error('[resumes] export failed:', e.message)
    if (/未配置/.test(String(e.message || ''))) {
      return res.status(503).json({ error: '还没有配置 AI Key：请到「设置 → AI 服务」填写后再导出' })
    }
    return res.status(502).json({ error: `AI 生成简历失败：${e.message || '请稍后重试'}` })
  }
})

// 用用户自己的模板导出：在原文件里就地填内容，配色、字体、排版一律不动
// 支持 Word（.docx）和 Excel（.xlsx）两种模板
const TEMPLATE_KINDS = {
  docx: {
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    readHeadings: extractDocxHeadings,
    fill: fillDocxTemplate
  },
  xlsx: {
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    readHeadings: extractXlsxHeadings,
    fill: fillXlsxTemplate
  }
}

router.post('/:id/export-file', requireAuth, async (req, res) => {
  const row = db
    .prepare('SELECT * FROM resumes WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.userId)
  if (!row) return res.status(404).json({ error: '简历不存在' })

  const userTemplateId = Number(req.body?.user_template_id) || null
  if (!userTemplateId) return res.status(400).json({ error: '请先选择要填充的模板' })

  const tpl = db
    .prepare('SELECT * FROM resume_templates WHERE id = ? AND user_id = ?')
    .get(userTemplateId, req.userId)
  if (!tpl) return res.status(404).json({ error: '模板不存在' })

  const kind = String(tpl.url || '').toLowerCase().endsWith('.xlsx')
    ? 'xlsx'
    : String(tpl.url || '').toLowerCase().endsWith('.docx')
      ? 'docx'
      : ''
  if (!kind) {
    return res.status(400).json({
      error: '保样式填充支持 Word（.docx）和 Excel（.xlsx）模板；PDF、图片、旧版 .doc/.xls 无法保留原排版，请转换为 .docx 或 .xlsx 后上传'
    })
  }

  const filePath = resolveDataFile(tpl.url)
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: '模板文件已丢失，请重新上传' })
  }
  const buffer = fs.readFileSync(filePath)
  const handler = TEMPLATE_KINDS[kind]

  let headings = []
  try {
    headings = await handler.readHeadings(buffer)
  } catch (e) {
    console.error('[resumes] template headings skipped:', e.message)
  }

  // 模板里识别到的栏目作为组稿顺序；像报名表这种只有「个人亮点」的表单，
  // 再补上标准简历栏目，避免经历内容没地方放
  const CORE_SECTIONS = ['教育背景', '实习经历', '项目经历', '技能证书', '自我评价']
  const CORE_KEYS = ['edu', 'work', 'project', 'campus', 'skills']
  // 照片、绩点截图、荣誉证明这类区域只放图片，不作为文字栏目
  const isImageHeading = (title) => /(截图|照片|荣誉证明|获奖证明|证明材料|荣誉证书)/.test(normalize(title))
  const textHeadings = headings.filter((title) => !isImageHeading(title))
  const hasCore = headings.some((title) => CORE_KEYS.includes(classifyHeading(title)?.key))
  // 报名表这类表单有自己的「个人亮点」，不要再塞标准简历栏目，免得 AI 把篇幅花在没地方填的栏目上
  const hasHighlight = textHeadings.some((title) => classifyHeading(title)?.key === 'highlight')
  let sections = textHeadings
  if (!hasHighlight && (textHeadings.length < 2 || !hasCore)) {
    sections = [...CORE_SECTIONS]
    textHeadings.forEach((title) => {
      if (!sections.some((item) => normalize(item) === normalize(title))) sections.push(title)
    })
  }

  // 模板里的表单文字（含「加入原因」「个人亮点」的填写说明）交给 AI 判断该填什么
  let structure = headings.join('\n')
  if (kind === 'xlsx') {
    try {
      const notes = await extractXlsxNotes(buffer)
      if (notes.length > 0) structure = notes.join('\n')
    } catch (e) {
      console.error('[resumes] template notes skipped:', e.message)
    }
  }

  const template = {
    name: tpl.name || '我的模板',
    sections: sections.length > 0 ? sections : CORE_SECTIONS,
    structure
  }

  const profile = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId)
  const experiences = db.prepare(SELECT_EXP).all(req.userId).map(toExperience)
  const result = parseResult(row.result_json)
  const answers = parseAnswers(row.answers_json)

  try {
    const sentNotes = readRevisionNotes(req.body)
    const revisionNotes = sentNotes || row.revision_notes || ''
    if (sentNotes) {
      db.prepare("UPDATE resumes SET revision_notes = ?, satisfaction = 'unsatisfied' WHERE id = ?").run(
        sentNotes,
        row.id
      )
    }
    // 如果是「对这份不满意，改一版」，取出上一版内容作为基线，避免栏目被删空
    const requestedPrevId = Number(req.body?.satisfaction_of)
    const relatedExportId =
      Number.isFinite(requestedPrevId) && requestedPrevId > 0 ? requestedPrevId : 0
    let previousRow = null
    if (relatedExportId) {
      previousRow = db
        .prepare('SELECT id, content_json FROM resume_exports WHERE id = ? AND user_id = ?')
        .get(relatedExportId, req.userId)
    }
    if (!previousRow) {
      // 弹窗里直接「重新生成」时也以最近一版为基线，保证内容不会忽然变空
      previousRow = db
        .prepare(
          "SELECT id, content_json FROM resume_exports WHERE user_id = ? AND resume_id = ? AND content_json != '' ORDER BY id DESC LIMIT 1"
        )
        .get(req.userId, row.id)
    }
    let previousContent = null
    if (previousRow?.content_json) {
      try {
        previousContent = JSON.parse(previousRow.content_json)
      } catch (e) {
        console.error('[resumes] previous content skipped:', e.message)
      }
    }
    const composed = await composeResume({
      template,
      profile,
      jdText: row.jd_text || '',
      matches: result.matches,
      answers,
      experiences,
      revisionNotes,
      previousContent
    })
    if (composed.fallback) {
      const reason = String(composed.error || '')
      // 没配 Key 时不要给一句笼统的「服务不可用」，直接告诉用户去哪儿填
      if (/未配置/.test(reason)) {
        return res.status(503).json({ error: '还没有配置 AI Key：请到「设置 → AI 服务」填写后再导出' })
      }
      return res.status(502).json({ error: `AI 生成简历失败：${reason || '请稍后重试'}` })
    }
    const mergedResume = mergeResumeContent(previousContent, composed.resume)
    // 绩点、绩点排名从经历库自动提取；证件照与证明材料从个人资料/经历库取图
    const academic = extractAcademic(experiences)
    const photo = db
      .prepare('SELECT url FROM user_photos WHERE user_id = ? ORDER BY id DESC LIMIT 1')
      .get(req.userId)
    const resume = {
      ...withProfileFallback(mergedResume, profile),
      gpa: academic.gpa,
      gpaRank: academic.gpaRank,
      email: profile?.email || ''
    }
    const assets = {
      baseDir: path.join(import.meta.dirname, '..'),
      photo: photo?.url || '',
      gpaProofs: academic.proofs.map((item) => item.url),
      honorProofs: collectHonorProofs(experiences, academic.proofs).map((item) => item.url)
    }
    const filled = await handler.fill({ buffer, resume, profile, assets })
    const safeName = `简历-${(row.target_name || resume.name || '我的简历').replace(
      /[\\/:*?"<>|]/g,
      ''
    )}.${kind}`
    const output = Buffer.from(filled)
    const exportId = saveExportFile({
      userId: req.userId,
      resumeId: row.id,
      topicId: row.topic_id,
      templateId: tpl.id,
      templateName: tpl.name || '我的模板',
      fileName: safeName,
      ext: kind,
      buffer: output,
      content: mergedResume
    })
    // 从「这份不满意」直接改出来的版本：旧文件标记为不满意，新文件记下同一份意见
    if (Number.isFinite(relatedExportId) && relatedExportId > 0) {
      db.prepare(
        "UPDATE resume_exports SET satisfaction = 'unsatisfied', revision_notes = ? WHERE id = ? AND user_id = ?"
      ).run(revisionNotes, relatedExportId, req.userId)
      db.prepare('UPDATE resume_exports SET revision_notes = ? WHERE id = ?').run(
        revisionNotes,
        exportId
      )
    }
    res.setHeader('Content-Type', handler.mime)
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="resume.${kind}"; filename*=UTF-8''${encodeURIComponent(safeName)}`
    )
    res.setHeader('X-Export-Id', String(exportId))
    return res.send(output)
  } catch (e) {
    console.error('[resumes] template export failed:', e.message)
    if (e.message === 'NOT_DOCX' || e.message === 'NOT_XLSX') {
      return res.status(400).json({ error: `模板不是可填充的 .${kind} 文件，请重新上传` })
    }
    return res.status(502).json({ error: 'AI 生成简历失败，请稍后重试' })
  }
})

export default router
