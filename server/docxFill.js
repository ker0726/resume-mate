// 在用户自己的 .docx 模板里就地填内容：只替换文字、按原段落样式克隆新段落，
// 不改模板的字体、字号、颜色、表格与整体排版。
import JSZip from 'jszip'
import { classifyHeading, normalize } from './sectionMatch.js'

const decodeXml = (value) =>
  String(value || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, '&')

const encodeXml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')

const PARA_RE = /<w:p\b[^>]*>[\s\S]*?<\/w:p>/g

const paraText = (pXml) =>
  [...pXml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)]
    .map((match) => decodeXml(match[1]))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()

const paragraphsOf = (xml) => {
  const list = []
  PARA_RE.lastIndex = 0
  let match
  while ((match = PARA_RE.exec(xml))) {
    list.push({
      start: match.index,
      end: PARA_RE.lastIndex,
      xml: match[0],
      text: paraText(match[0])
    })
  }
  return list
}

const stripVolatile = (pXml) =>
  pXml
    .replace(/<w:bookmarkStart\b[^>]*\/>/g, '')
    .replace(/<w:bookmarkEnd\b[^>]*\/>/g, '')
    .replace(/<w:commentRangeStart\b[^>]*\/>/g, '')
    .replace(/<w:commentRangeEnd\b[^>]*\/>/g, '')
    .replace(/<w:proofErr\b[^>]*\/>/g, '')
    .replace(/<w:lastRenderedPageBreak\s*\/>/g, '')
    .replace(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/g, '')

// 保留段落原样式，只把文字换掉：第一个 w:t 写新内容，其余 w:t 清空
const setParagraphText = (pXml, text) => {
  let first = true
  const next = pXml.replace(/(<w:t\b)([^>]*)(>)([\s\S]*?)(<\/w:t>)/g, (full, open, attrs, close, inner, end) => {
    const cleanAttrs = attrs.replace(/\s+xml:space="[^"]*"/g, '')
    if (first) {
      first = false
      return `${open}${cleanAttrs} xml:space="preserve"${close}${encodeXml(text)}${end}`
    }
    return `${open}${cleanAttrs} xml:space="preserve"${close}${end}`
  })
  return first ? null : next
}

const cloneWithText = (pXml, text) => {
  if (!pXml || !text) return ''
  return setParagraphText(stripVolatile(pXml), text) || ''
}

const contactValue = (contacts, labels) => {
  const hit = (contacts || []).find((item) =>
    labels.some((label) => String(item?.label || '').includes(label))
  )
  return hit?.value ? String(hit.value) : ''
}

const placeholderMap = (resume) => {
  const contacts = resume.contacts || []
  const phone = contactValue(contacts, ['电话', '手机', '联系方式', '微信'])
  const email = contactValue(contacts, ['邮箱', '邮件', 'email', 'Email'])
  const map = {
    姓名: resume.name || '',
    name: resume.name || '',
    电话: phone,
    手机: phone,
    联系方式: phone,
    邮箱: email,
    邮件: email,
    email: email,
    学院: contactValue(contacts, ['学院', '院系']),
    院系: contactValue(contacts, ['学院', '院系']),
    专业: contactValue(contacts, ['专业']),
    班级: contactValue(contacts, ['班级']),
    学校: contactValue(contacts, ['学校', '院校']),
    院校: contactValue(contacts, ['学校', '院校']),
    城市: contactValue(contacts, ['城市', '所在地', '现居地']),
    求职意向: resume.headline || '',
    意向岗位: resume.headline || '',
    岗位: resume.headline || ''
  }
  return Object.fromEntries(Object.entries(map).filter(([, value]) => value))
}

// 占位符替换：{{姓名}}、{{电话}}、【姓名】、以及「姓名：___」这类空位
const fillParagraph = (pXml, map) => {
  const text = paraText(pXml)
  if (!text) return pXml

  const bare = text.replace(/[：:\s]+$/, '').trim()
  if (map[bare]) return setParagraphText(pXml, map[bare]) || pXml

  const blank = text.match(/^(姓名|电话|手机|邮箱|邮件|求职意向|意向岗位)[：:]\s*[_＿\s\-]*$/)
  if (blank && map[blank[1]]) return setParagraphText(pXml, `${blank[1]}：${map[blank[1]]}`) || pXml

  return pXml.replace(/(<w:t\b)([^>]*)(>)([\s\S]*?)(<\/w:t>)/g, (full, open, attrs, close, inner, end) => {
    let value = decodeXml(inner)
    let changed = false
    // 形如「电话：＿＿＿」的空位，直接填上真实信息
    value = value.replace(/(姓名|电话|手机|邮箱|邮件|求职意向|意向岗位)[：:]\s*[_＿]+/g, (whole, key) => {
      if (!map[key]) return whole
      changed = true
      return `${key}：${map[key]}`
    })
    Object.entries(map).forEach(([key, replacement]) => {
      const patterns = [
        new RegExp(`\\{\\{\\s*${key}\\s*\\}\\}`, 'g'),
        new RegExp(`【\\s*${key}\\s*】`, 'g')
      ]
      patterns.forEach((pattern) => {
        if (!pattern.test(value)) return
        pattern.lastIndex = 0
        value = value.replace(pattern, replacement)
        changed = true
      })
    })
    if (!changed) return full
    const cleanAttrs = attrs.replace(/\s+xml:space="[^"]*"/g, '')
    return `${open}${cleanAttrs} xml:space="preserve"${close}${encodeXml(value)}${end}`
  })
}

const buildSectionParagraphs = (section, titleStyle, bodyStyle) => {
  const numbered = /<w:numPr\b/.test(bodyStyle || '')
  const sectionKey = normalize(section.title)
  const out = []
  ;(section.items || []).forEach((item) => {
    const heading = [item.heading, item.meta].filter(Boolean).join('　　')
    // 技能类栏目常把标题写成栏目名，避免和栏目标题重复
    if (heading && normalize(item.heading) !== sectionKey) {
      out.push(cloneWithText(titleStyle || bodyStyle, heading))
    }
    ;(item.bullets || []).forEach((bullet) => {
      if (!bullet) return
      out.push(cloneWithText(bodyStyle || titleStyle, numbered ? bullet : `· ${bullet}`))
    })
  })
  return out.filter(Boolean)
}

const appendBeforeSectPr = (xml, extra) => {
  if (!extra) return xml
  const at = xml.lastIndexOf('<w:sectPr')
  if (at > -1) return `${xml.slice(0, at)}${extra}${xml.slice(at)}`
  const bodyEnd = xml.lastIndexOf('</w:body>')
  if (bodyEnd > -1) return `${xml.slice(0, bodyEnd)}${extra}${xml.slice(bodyEnd)}`
  return xml + extra
}

const applyResume = (xml, resume) => {
  const paras = paragraphsOf(xml)
  if (paras.length === 0) return xml

  const headings = paras.map((para) => classifyHeading(para.text))
  const nextHeading = paras.map((_, index) => {
    for (let i = index + 1; i < paras.length; i += 1) {
      if (headings[i]) return i
    }
    return paras.length
  })

  const nonEmpty = paras.filter((para) => para.text)
  const headingFallback =
    (paras[headings.findIndex(Boolean)] || {}).xml || (nonEmpty[0] || {}).xml || paras[0].xml
  const bodyFallback =
    (nonEmpty.find((para) => para.text.length > 18) || {}).xml ||
    (nonEmpty[1] || {}).xml ||
    (nonEmpty[0] || {}).xml ||
    paras[0].xml

  const used = new Set()
  const skipped = new Set()
  const emitAfter = new Map()
  const pending = []

  ;(resume.sections || []).forEach((section) => {
    const group = classifyHeading(section.title)
    let headingIndex = -1
    if (group) {
      headingIndex = headings.findIndex((item, index) => item && item.key === group.key && !used.has(index))
    }
    if (headingIndex < 0) {
      pending.push(section)
      return
    }
    used.add(headingIndex)
    const start = headingIndex + 1
    const end = Math.max(start, nextHeading[headingIndex])
    for (let i = start; i < end; i += 1) skipped.add(i)

    const titleStyle = (paras[start] || {}).xml || bodyFallback
    const bodyStyle = (paras[start + 1] || {}).xml || titleStyle
    emitAfter.set(headingIndex, buildSectionParagraphs(section, titleStyle, bodyStyle))
  })

  const map = placeholderMap(resume)

  let result = ''
  let cursor = 0
  paras.forEach((para, index) => {
    result += xml.slice(cursor, para.start)
    cursor = para.end
    if (skipped.has(index)) return
    result += fillParagraph(para.xml, map)
    const extra = emitAfter.get(index)
    if (extra && extra.length > 0) result += extra.join('')
  })
  result += xml.slice(cursor)

  // 模板里没有对应栏目的，按模板自身样式追加到文末
  if (pending.length > 0) {
    const extra = pending
      .map((section) => {
        const title = cloneWithText(headingFallback, section.title)
        return title + buildSectionParagraphs(section, bodyFallback, bodyFallback).join('')
      })
      .join('')
    result = appendBeforeSectPr(result, extra)
  }

  return result
}

// 读模板里的栏目名，作为 AI 组稿的栏目顺序
export async function extractDocxHeadings(buffer) {
  const zip = await JSZip.loadAsync(buffer)
  const file = zip.file('word/document.xml')
  if (!file) return []
  const xml = await file.async('string')
  const seen = new Set()
  const titles = []
  paragraphsOf(xml).forEach((para) => {
    const group = classifyHeading(para.text)
    if (!group || seen.has(group.key)) return
    seen.add(group.key)
    titles.push(para.text.replace(/[\s:：]+$/, '').trim())
  })
  return titles.slice(0, 8)
}

export async function fillDocxTemplate({ buffer, resume }) {
  const zip = await JSZip.loadAsync(buffer)
  const file = zip.file('word/document.xml')
  if (!file) throw new Error('NOT_DOCX')
  const xml = await file.async('string')
  zip.file('word/document.xml', applyResume(xml, resume || {}))
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
}
