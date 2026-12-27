import { Router } from 'express'
import multer from 'multer'
import { requireAuth } from '../auth.js'

const router = Router()

const BASE_URL = (
  process.env.TOKEN_PLAN_BASE_URL || 'https://dashscope.aliyuncs.com/compatible-mode/v1'
).replace(/\/$/, '')
// 当前密钥下 qwen-vl-plus / qwen-vl-max 不可用，默认改用 qwen3-vl-plus，可用环境变量覆盖
const MODEL = process.env.TOKEN_PLAN_OCR_MODEL || 'qwen3-vl-plus'
const TIMEOUT_MS = 40000

const ALLOWED_IMAGE = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/bmp'])

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_IMAGE.has(file.mimetype)) return cb(new Error('UNSUPPORTED_IMAGE'))
    cb(null, true)
  }
}).single('image')

const SYSTEM = `你是 OCR 助手，只输出一个 json 对象，不要输出任何解释、Markdown 或多余文字。
输出 json 结构：{"rawText":"图中全部文字，按行用 \\n 连接","title":"奖项或证书名称","result":"可直接写进简历的结果描述","metrics":"等级、名次、年份等可量化信息"}
硬性要求：
1. 只能抄录图片中真实存在的文字，禁止编造奖项、数字或机构名称。
2. 识别不到对应信息时填空字符串。
3. title 尽量精简到证书/奖项名称本身，20 字以内。
4. metrics 必须是字符串，把等级、名次、年份合并成一句。
5. result 必须包含奖项或证书全称（取自 title 或图中文字），再补充等级/名次，写成一句可直接写进简历的话。`

const toText = (value, max) => {
  if (value === null || value === undefined) return ''
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  return text.trim().slice(0, max)
}

router.post('/', requireAuth, (req, res) => {
  upload(req, res, async (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: '图片不能超过 5MB' })
      }
      if (err.message === 'UNSUPPORTED_IMAGE') {
        return res.status(400).json({ error: '仅支持 JPG / PNG / WebP 图片' })
      }
      return res.status(400).json({ error: '图片上传失败，请重试' })
    }
    if (!req.file) return res.status(400).json({ error: '请选择要识别的图片' })

    const apiKey = process.env.TOKEN_PLAN_API_KEY
    if (!apiKey) return res.status(500).json({ error: '未配置 TOKEN_PLAN_API_KEY' })

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
    try {
      const dataUrl = `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`
      const upstream = await fetch(`${BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: MODEL,
          enable_thinking: false,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: SYSTEM },
            {
              role: 'user',
              content: [
                { type: 'image_url', image_url: { url: dataUrl } },
                { type: 'text', text: '识别这张图片中的文字，并按要求输出 json。' }
              ]
            }
          ]
        }),
        signal: controller.signal
      })
      clearTimeout(timer)

      if (!upstream.ok) {
        console.error('[ocr] upstream failed:', upstream.status)
        return res.status(502).json({ error: '识别服务暂时不可用，请稍后重试' })
      }

      const payload = await upstream.json()
      const content = payload?.choices?.[0]?.message?.content
      let parsed
      try {
        parsed = JSON.parse(content)
      } catch {
        console.error('[ocr] invalid json from model')
        return res.status(502).json({ error: '识别结果格式异常，请重试' })
      }

      return res.json({
        ocr: {
          rawText: toText(parsed.rawText, 2000),
          title: toText(parsed.title, 60),
          result: toText(parsed.result, 500),
          metrics: toText(parsed.metrics, 300)
        }
      })
    } catch (e) {
      clearTimeout(timer)
      const timeout = e.name === 'AbortError'
      console.error('[ocr] request failed:', timeout ? 'timeout' : e.message)
      return res
        .status(timeout ? 504 : 502)
        .json({ error: timeout ? '识别超时，请重试' : '识别失败，请检查网络后重试' })
    }
  })
})

export default router
