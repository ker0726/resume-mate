import { Router } from 'express'
import db from '../db.js'
import { requireAuth } from '../auth.js'
import { mockInterviewQuestions, evaluateInterview } from '../ai.js'

const router = Router()

const MAX_NAME = 60
const now = () => new Date().toISOString()

const parseJson = (raw, fallback) => {
  try {
    const value = JSON.parse(raw || 'null')
    return value || fallback
  } catch {
    return fallback
  }
}

// 视频面试采集的指标：只接受有限范围的数字，避免异常值影响点评
const clampNumber = (value, min, max) => {
  const num = Number(value)
  if (!Number.isFinite(num)) return 0
  return Math.max(min, Math.min(max, Math.round(num * 100) / 100))
}

const sanitizeMetricItem = (item) => ({
  durationSec: clampNumber(item?.durationSec, 0, 900),
  wordCount: clampNumber(item?.wordCount, 0, 6000),
  pauses: clampNumber(item?.pauses, 0, 300),
  faceRate: clampNumber(item?.faceRate, 0, 1),
  blinkPerMin: clampNumber(item?.blinkPerMin, 0, 150),
  smileRatio: clampNumber(item?.smileRatio, 0, 1),
  browTension: clampNumber(item?.browTension, 0, 1),
  headSteady: clampNumber(item?.headSteady, 0, 1)
})

const sanitizeMetrics = (raw) => {
  if (!raw || typeof raw !== 'object') return null
  const perAnswer = Array.isArray(raw.perAnswer) ? raw.perAnswer.slice(0, 8).map(sanitizeMetricItem) : []
  const summary = raw.summary && typeof raw.summary === 'object' ? sanitizeMetricItem(raw.summary) : null
  if (perAnswer.length === 0 && !summary) return null
  return { perAnswer, summary }
}

const parseResult = (raw) => {
  const value = parseJson(raw, {})
  return {
    matches: Array.isArray(value.matches) ? value.matches : [],
    questions: Array.isArray(value.questions) ? value.questions : []
  }
}

const topicRow = (id, userId) =>
  db.prepare('SELECT * FROM resume_topics WHERE id = ? AND user_id = ?').get(id, userId)

// 简历主题列表：按最近更新排序，带诊断次数
router.get('/', requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT t.id, t.name, t.scene_type, t.created_at, t.updated_at,
              (SELECT count(*) FROM resumes r WHERE r.topic_id = t.id) AS resume_count,
              (SELECT count(*) FROM mock_interviews m WHERE m.topic_id = t.id) AS interview_count
         FROM resume_topics t
        WHERE t.user_id = ?
        ORDER BY t.updated_at DESC`
    )
    .all(req.userId)
  res.json({ topics: rows })
})

// 主题详情：包含历次诊断记录与模拟面试记录
router.get('/:id', requireAuth, (req, res) => {
  const topic = topicRow(req.params.id, req.userId)
  if (!topic) return res.status(404).json({ error: '简历主题不存在' })

  const resumes = db
    .prepare(
      `SELECT id, target_name, jd_text, result_json, answers_json, created_at,
              delivery_status, delivery_date, feedback_notes, follow_up_date
         FROM resumes WHERE topic_id = ? ORDER BY id DESC`
    )
    .all(topic.id)
    .map((row) => {
      const result = parseResult(row.result_json)
      const answers = parseJson(row.answers_json, [])
      return {
        id: row.id,
        target_name: row.target_name || '',
        jd_text: row.jd_text || '',
        created_at: row.created_at,
        deliveryStatus: row.delivery_status || '未投递',
        deliveryDate: row.delivery_date || '',
        feedbackNotes: row.feedback_notes || '',
        followUpDate: row.follow_up_date || '',
        matches: result.matches,
        questions: result.questions,
        answers: Array.isArray(answers) ? answers : []
      }
    })

  const interviews = db
    .prepare(
      `SELECT id, questions, answers, feedback, status, mode, metrics_json, created_at
         FROM mock_interviews WHERE topic_id = ? ORDER BY id DESC`
    )
    .all(topic.id)
    .map((row) => {
      const feedback = parseJson(row.feedback, {})
      return {
        id: row.id,
        status: row.status,
        mode: row.mode || 'text',
        created_at: row.created_at,
        questionCount: parseJson(row.questions, []).length,
        score: Number.isFinite(Number(feedback.score)) ? Number(feedback.score) : null,
        questions: parseJson(row.questions, []),
        answers: parseJson(row.answers, []),
        metrics: row.metrics_json ? parseJson(row.metrics_json, null) : null,
        feedback
      }
    })

  // 每份导出的简历文件留痕，主题页里可以随时打开，并追问是否满意
  const exports = db
    .prepare(
      `SELECT id, resume_id, template_id, template_name, file_name, ext, satisfaction, revision_notes, created_at
         FROM resume_exports WHERE user_id = ? AND topic_id = ? ORDER BY id DESC`
    )
    .all(req.userId, topic.id)
    .map((row) => ({
      ...row,
      url: `/api/resumes/${row.resume_id}/exports/${row.id}/file`
    }))

  res.json({ topic, resumes, interviews, exports })
})

router.patch('/:id', requireAuth, (req, res) => {
  const topic = topicRow(req.params.id, req.userId)
  if (!topic) return res.status(404).json({ error: '简历主题不存在' })

  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : ''
  if (!name) return res.status(400).json({ error: '名称不能为空' })
  if (name.length > MAX_NAME) return res.status(400).json({ error: `名称最长 ${MAX_NAME} 个字符` })

  db.prepare('UPDATE resume_topics SET name = ?, updated_at = ? WHERE id = ?').run(
    name,
    now(),
    topic.id
  )
  res.json({ topic: topicRow(topic.id, req.userId) })
})

router.delete('/:id', requireAuth, (req, res) => {
  const topic = topicRow(req.params.id, req.userId)
  if (!topic) return res.status(404).json({ error: '简历主题不存在' })

  db.prepare('DELETE FROM resumes WHERE topic_id = ?').run(topic.id)
  db.prepare('DELETE FROM mock_interviews WHERE topic_id = ?').run(topic.id)
  db.prepare('DELETE FROM resume_topics WHERE id = ?').run(topic.id)
  res.json({ ok: true })
})

// 生成 AI 模拟面试题
router.post('/:id/interview', requireAuth, async (req, res) => {
  const topic = topicRow(req.params.id, req.userId)
  if (!topic) return res.status(404).json({ error: '简历主题不存在' })

  const latest = db
    .prepare('SELECT id, jd_text FROM resumes WHERE topic_id = ? ORDER BY id DESC LIMIT 1')
    .get(topic.id)
  if (!latest || !latest.jd_text) {
    return res.status(400).json({ error: '这份简历还没有目标要求，先做一次诊断再来模拟面试' })
  }

  const experiences = db
    .prepare(
      `SELECT id, title, result, metrics FROM experiences WHERE user_id = ? ORDER BY updated_at DESC`
    )
    .all(req.userId)

  try {
    const generated = await mockInterviewQuestions({
      sceneType: topic.scene_type,
      targetName: topic.name,
      jdText: latest.jd_text,
      experiences
    })
    if (generated.fallback) {
      return res.status(502).json({ error: '模拟面试出题失败，请稍后重试' })
    }

    const mode = req.body?.mode === 'video' ? 'video' : 'text'
    const info = db
      .prepare(
        `INSERT INTO mock_interviews (user_id, topic_id, resume_id, questions, answers, feedback, status, mode, created_at)
         VALUES (?, ?, ?, ?, '[]', '{}', 'in_progress', ?, ?)`
      )
      .run(
        req.userId,
        topic.id,
        latest.id,
        JSON.stringify(generated.questions),
        mode,
        now()
      )

    return res.status(201).json({
      interview: {
        id: Number(info.lastInsertRowid),
        questions: generated.questions,
        answers: [],
        feedback: {},
        status: 'in_progress',
        mode,
        created_at: now()
      }
    })
  } catch (e) {
    console.error('[topics] interview generate failed:', e.message)
    return res.status(502).json({ error: '模拟面试出题失败，请稍后重试' })
  }
})

// 提交回答并获取 AI 点评
router.post('/:id/interview/:interviewId/submit', requireAuth, async (req, res) => {
  const topic = topicRow(req.params.id, req.userId)
  if (!topic) return res.status(404).json({ error: '简历主题不存在' })

  const row = db
    .prepare('SELECT * FROM mock_interviews WHERE id = ? AND topic_id = ? AND user_id = ?')
    .get(req.params.interviewId, topic.id, req.userId)
  if (!row) return res.status(404).json({ error: '面试记录不存在' })

  const questions = parseJson(row.questions, [])
  const storedAnswers = parseJson(row.answers, [])
  const rawAnswers =
    Array.isArray(req.body?.answers) && req.body.answers.length > 0 ? req.body.answers : storedAnswers
  const answers = questions.map((_, index) => {
    const value = rawAnswers[index]
    return typeof value === 'string' ? value.trim().slice(0, 1000) : ''
  })
  if (answers.every((item) => !item)) {
    return res.status(400).json({ error: '至少回答一道题再提交' })
  }

  const latest = db
    .prepare('SELECT jd_text FROM resumes WHERE id = ?')
    .get(row.resume_id)
  const jdText = latest?.jd_text || ''
  // 重新点评时沿用上次采集的指标，避免视频面试的非语言表现丢失
  const metrics =
    sanitizeMetrics(req.body?.metrics) || (row.metrics_json ? parseJson(row.metrics_json, null) : null)

  try {
    const evaluated = await evaluateInterview({
      jdText,
      qa: questions.map((item, index) => ({
        question: item.question || '',
        answer: answers[index] || ''
      })),
      metrics
    })
    if (evaluated.fallback) {
      return res.status(502).json({ error: '点评生成失败，请稍后重试' })
    }

    db.prepare(
      'UPDATE mock_interviews SET answers = ?, feedback = ?, metrics_json = ?, status = ? WHERE id = ?'
    ).run(
      JSON.stringify(answers),
      JSON.stringify(evaluated.feedback),
      metrics ? JSON.stringify(metrics) : '',
      'completed',
      row.id
    )

    return res.json({
      interview: {
        id: row.id,
        status: 'completed',
        questions,
        answers,
        feedback: evaluated.feedback,
        metrics
      }
    })
  } catch (e) {
    console.error('[topics] interview submit failed:', e.message)
    return res.status(502).json({ error: '点评生成失败，请稍后重试' })
  }
})

router.delete('/:id/interview/:interviewId', requireAuth, (req, res) => {
  const topic = topicRow(req.params.id, req.userId)
  if (!topic) return res.status(404).json({ error: '简历主题不存在' })
  db.prepare('DELETE FROM mock_interviews WHERE id = ? AND topic_id = ? AND user_id = ?').run(
    req.params.interviewId,
    topic.id,
    req.userId
  )
  res.json({ ok: true })
})

export default router
