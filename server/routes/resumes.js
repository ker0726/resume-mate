import { Router } from 'express'
import db from '../db.js'
import { requireAuth } from '../auth.js'
import { diagnoseExperiences, tagExperience } from '../ai.js'

const router = Router()

const SCENE_TYPES = ['hobby', 'research', 'competition', 'internship']
const MAX_JD = 6000
const MAX_ANSWER = 500

const now = () => new Date().toISOString()

const parseTags = (raw) => {
  try {
    const value = JSON.parse(raw || '[]')
    return Array.isArray(value) ? value : []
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
  detail_notes: row.detail_notes || ''
})

const SELECT_EXP = `SELECT id, title, category, tags, situation, action, result, metrics, feelings, detail_notes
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

  const rows = db.prepare(SELECT_EXP).all(req.userId)
  const experiences = rows.map(toExperience)
  if (experiences.length === 0) {
    return res.status(400).json({ error: '经历库还是空的，请先录入经历素材' })
  }

  let diagnosis
  try {
    diagnosis = await diagnoseExperiences({ sceneType, targetName, jdText, experiences })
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
  const info = db
    .prepare(
      `INSERT INTO resumes (user_id, scene_type, target_name, jd_text, result_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(req.userId, sceneType, targetName, jdText, JSON.stringify(result), now())

  return res.status(201).json({
    resume_id: Number(info.lastInsertRowid),
    fallback: false,
    result
  })
})

router.post('/:id/answers', requireAuth, async (req, res) => {
  const row = db
    .prepare('SELECT id, user_id, result_json FROM resumes WHERE id = ? AND user_id = ?')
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

  const expStmt = db.prepare('SELECT * FROM experiences WHERE id = ? AND user_id = ?')
  const fallbackFlags = []

  for (const item of valid) {
    const expRow = expStmt.get(item.experienceId, req.userId)
    if (!expRow) return res.status(400).json({ error: '关联经历不存在' })

    // 写回原经历，不新建记录
    const note = `【场景追问】${item.question}\n回答：${item.answer}`
    const detailNotes = expRow.detail_notes
      ? `${expRow.detail_notes}\n\n${note}`
      : note

    const tagged = await tagExperience({ ...expRow, tags: parseTags(expRow.tags), detail_notes: detailNotes })
    if (tagged.fallback || tagged.tags.length === 0) {
      fallbackFlags.push(true)
      db.prepare('UPDATE experiences SET detail_notes = ?, updated_at = ? WHERE id = ?').run(
        detailNotes,
        now(),
        expRow.id
      )
    } else {
      db.prepare(
        'UPDATE experiences SET detail_notes = ?, tags = ?, updated_at = ? WHERE id = ?'
      ).run(detailNotes, JSON.stringify(tagged.tags), now(), expRow.id)
    }
  }

  // 已回答的问题从诊断结果中移除，同类场景不再重复提问
  const answeredKeys = new Set(valid.map((v) => `${v.experienceId}::${v.question}`))
  const remaining = pending.filter(
    (q) => !answeredKeys.has(`${Number(q.experience_id)}::${q.question}`)
  )
  const nextResult = { matches: result.matches, questions: remaining }

  db.prepare('UPDATE resumes SET result_json = ? WHERE id = ?').run(
    JSON.stringify(nextResult),
    row.id
  )

  return res.json({ result: nextResult, fallback: fallbackFlags.length > 0 })
})

export default router
