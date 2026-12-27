import { Router } from 'express'
import multer from 'multer'
import db from '../db.js'
import { requireAuth } from '../auth.js'
import { isAllowedFile, SUPPORTED_HINT } from '../fileTypes.js'
import { extractText, isImageFile } from '../extractText.js'
import { transcribeImage, jobInsight } from '../ai.js'

const router = Router()

const SCENE_TYPES = ['hobby', 'research', 'competition', 'internship']
const MAX_JD = 6000

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!isAllowedFile(file)) return cb(new Error('UNSUPPORTED_JD_FILE'))
    cb(null, true)
  }
}).single('file')

const parseTags = (raw) => {
  try {
    const value = JSON.parse(raw || '[]')
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}

// 上传招聘截图 / 宣讲 PPT / JD 文档，提取成纯文本后由前端填进目标要求
router.post('/extract', requireAuth, (req, res) => {
  upload(req, res, async (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: '文件超过 50MB，请压缩后再上传' })
      }
      if (err.message === 'UNSUPPORTED_JD_FILE') {
        return res.status(400).json({ error: `${SUPPORTED_HINT}；可执行文件不支持上传` })
      }
      return res.status(400).json({ error: '文件上传失败，请重试' })
    }
    if (!req.file) return res.status(400).json({ error: '请选择要识别的文件或图片' })

    try {
      if (isImageFile(req.file.originalname)) {
        const dataUrl = `data:${req.file.mimetype || 'image/png'};base64,${req.file.buffer.toString('base64')}`
        const result = await transcribeImage({ dataUrl })
        if (result.fallback) {
          return res.status(502).json({ error: '图片识别失败，请稍后重试或直接粘贴文字' })
        }
        return res.json({ text: result.text || '', source: 'image' })
      }

      const { text } = await extractText({
        buffer: req.file.buffer,
        filename: req.file.originalname
      })
      return res.json({ text, source: 'file' })
    } catch (e) {
      console.error('[insight] extract failed:', e.message)
      return res.status(400).json({ error: e.message || '文件解析失败，请直接粘贴文字' })
    }
  })
})

// 岗位洞察：竞争强度、前景、薪资、核心能力 + 推荐经历
router.post('/job', requireAuth, async (req, res) => {
  const sceneType = req.body?.scene_type
  const targetName = typeof req.body?.target_name === 'string' ? req.body.target_name.trim() : ''
  const jdText = typeof req.body?.jd_text === 'string' ? req.body.jd_text.trim() : ''

  if (!SCENE_TYPES.includes(sceneType)) {
    return res.status(400).json({ error: '请选择有效的目标场景' })
  }
  if (!jdText) return res.status(400).json({ error: '请先补充目标要求' })
  if (jdText.length > MAX_JD) {
    return res.status(400).json({ error: `目标要求最长 ${MAX_JD} 个字符` })
  }

  const rows = db
    .prepare(
      `SELECT id, title, category, tags, result, metrics
         FROM experiences WHERE user_id = ? ORDER BY updated_at DESC`
    )
    .all(req.userId)
  const experiences = rows.map((row) => ({ ...row, tags: parseTags(row.tags) }))

  try {
    const result = await jobInsight({ sceneType, targetName, jdText, experiences })
    if (result.fallback) {
      return res.status(502).json({ error: '岗位分析暂时不可用，请稍后重试' })
    }
    return res.json({ insight: result.insight })
  } catch (e) {
    console.error('[insight] job failed:', e.message)
    return res.status(502).json({ error: '岗位分析失败，请稍后重试' })
  }
})

export default router
