import { extensionOf } from './fileTypes.js'

const LIMIT = 20000

const clean = (value) =>
  String(value || '')
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, LIMIT)

const decodeEntities = (value) =>
  value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))

const stripXml = (xml) => decodeEntities(xml.replace(/<[^>]+>/g, ' ')).replace(/[ \t]{2,}/g, ' ')

const isImageExt = (ext) =>
  ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'tif', 'tiff', 'heic', 'heif'].includes(ext)

export const isImageFile = (filename) => isImageExt(extensionOf(filename))

// 把各类附件转成纯文本，供目标要求使用；无法解析时抛出带提示的错误
export async function extractText({ buffer, filename }) {
  const ext = extensionOf(filename)

  if (['txt', 'md', 'csv', 'rtf'].includes(ext)) {
    return { text: clean(buffer.toString('utf8')) }
  }

  if (ext === 'pdf') {
    const { PDFParse } = await import('pdf-parse')
    const parser = new PDFParse({ data: buffer })
    const result = await parser.getText()
    await parser.destroy?.()
    const text = clean(result?.text || '')
    if (!text) throw new Error('这份 PDF 里没有可提取的文字，可能是扫描件，请改传图片或直接粘贴')
    return { text }
  }

  if (ext === 'docx') {
    const mammoth = (await import('mammoth')).default
    const { value } = await mammoth.extractRawText({ buffer })
    const text = clean(value)
    if (!text) throw new Error('这份 Word 里没有可提取的文字')
    return { text }
  }

  if (ext === 'xlsx' || ext === 'xls') {
    const XLSX = await import('xlsx')
    const book = XLSX.read(buffer, { type: 'buffer' })
    const text = clean(
      book.SheetNames.map((name) => `【${name}】\n${XLSX.utils.sheet_to_csv(book.Sheets[name])}`).join(
        '\n\n'
      )
    )
    return { text }
  }

  if (ext === 'pptx') {
    const JSZip = (await import('jszip')).default
    const zip = await JSZip.loadAsync(buffer)
    const slides = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
      .sort((a, b) => {
        const numA = Number(a.match(/slide(\d+)\.xml/)?.[1] || 0)
        const numB = Number(b.match(/slide(\d+)\.xml/)?.[1] || 0)
        return numA - numB
      })
    const parts = []
    for (const name of slides.slice(0, 60)) {
      const xml = await zip.file(name).async('string')
      const runs = [...xml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((item) => item[1])
      if (runs.length > 0) parts.push(decodeEntities(runs.join(' ')))
    }
    const text = clean(parts.join('\n'))
    if (!text) throw new Error('这份 PPT 里没有可提取的文字，可能是纯图片，请改传图片或直接粘贴')
    return { text }
  }

  if (ext === 'doc' || ext === 'wps' || ext === 'dps' || ext === 'et') {
    throw new Error('旧版 Office 格式暂不支持自动提取，请另存为 docx / pptx / xlsx，或直接粘贴文字')
  }

  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) {
    throw new Error('压缩包请先解压，再上传里面的文件')
  }

  if (['mp3', 'wav', 'm4a', 'mp4', 'mov'].includes(ext)) {
    throw new Error('音视频暂不支持自动转写，请把要求整理成文字粘贴进来')
  }

  if (isImageExt(ext)) {
    return { text: '', image: true }
  }

  throw new Error('这个格式暂时无法读取，请直接粘贴要求文字')
}

export { stripXml }
