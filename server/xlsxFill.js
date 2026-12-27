// 在用户自己的 .xlsx 模板里就地填内容：只往已有单元格写文字、插入证件照与证明材料图片，
// 保留原有列宽、合并单元格、边框、底色与字体；内容放不下时按原行样式复制行。
import fs from 'node:fs'
import path from 'node:path'
import JSZip from 'jszip'
import { classifyHeading, fieldValue, normalize } from './sectionMatch.js'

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

const colToIndex = (letters) => {
  let index = 0
  for (const char of String(letters || '').toUpperCase()) {
    index = index * 26 + (char.charCodeAt(0) - 64)
  }
  return index
}

const indexToCol = (index) => {
  let value = index
  let out = ''
  while (value > 0) {
    const rest = (value - 1) % 26
    out = String.fromCharCode(65 + rest) + out
    value = Math.floor((value - 1) / 26)
  }
  return out
}

const CELL_RE = /<c\b([^>]*?)(\/>|>([\s\S]*?)<\/c>)/g
const ROW_RE = /<row\b([^>]*?)(\/>|>([\s\S]*?)<\/row>)/g

// 图片类栏目标题：这些区域放图，不写文字
const IMAGE_HEADING = /(截图|照片|荣誉证明|获奖证明|证明材料|荣誉证书)/
const HIGHLIGHT_SLOT = /^(亮点|优势|要点)\s*[0-9一二三四五六七八九十]/
const JOIN_HEADING = /(加入原因|申请原因|加入理由|报名原因|加入动机)/

const readShared = async (zip) => {
  const file = zip.file('xl/sharedStrings.xml')
  if (!file) return []
  const xml = await file.async('string')
  const list = []
  const re = /<si\b[^>]*>([\s\S]*?)<\/si>/g
  let match
  while ((match = re.exec(xml))) {
    list.push(
      [...match[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((item) => decodeXml(item[1])).join('')
    )
  }
  return list
}

const pickSheetPath = (zip) => {
  const names = Object.keys(zip.files).filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name))
  if (names.length === 0) return ''
  names.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  return names[0]
}

const cellText = (cell, shared) => {
  if (!cell) return ''
  if (cell.type === 's') {
    const index = Number((cell.inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/) || [])[1])
    return String(shared[index] ?? '')
  }
  if (cell.type === 'inlineStr') {
    return [...cell.inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)]
      .map((item) => decodeXml(item[1]))
      .join('')
  }
  const value = cell.inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/)
  return value ? decodeXml(value[1]) : ''
}

const parseRows = (xml, shared) => {
  const rows = []
  ROW_RE.lastIndex = 0
  let match
  while ((match = ROW_RE.exec(xml))) {
    const attrs = match[1] || ''
    const inner = match[3] || ''
    const r = Number((attrs.match(/\br="(\d+)"/) || [])[1] || rows.length + 1)
    const row = {
      r,
      attrs: attrs.replace(/\s*\br="\d+"/, ''),
      cells: []
    }
    CELL_RE.lastIndex = 0
    let cellMatch
    while ((cellMatch = CELL_RE.exec(inner))) {
      const cellAttrs = cellMatch[1] || ''
      const ref = (cellAttrs.match(/\br="([A-Z]+\d+)"/) || [])[1] || ''
      if (!ref) continue
      const col = colToIndex(ref.replace(/\d+$/, ''))
      const style = (cellAttrs.match(/\bs="(\d+)"/) || [])[1] || ''
      const type = (cellAttrs.match(/\bt="([^"]+)"/) || [])[1] || ''
      const cell = {
        ref,
        originalRef: ref,
        col,
        style,
        type,
        inner: cellMatch[3] || '',
        raw: cellMatch[0],
        dirty: false,
        text: ''
      }
      cell.text = cellText(cell, shared).trim()
      row.cells.push(cell)
    }
    rows.push(row)
  }
  return rows
}

const parseMerges = (xml) => {
  const list = []
  for (const match of xml.matchAll(/<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"\/>/g)) {
    list.push({
      c1: colToIndex(match[1]),
      r1: Number(match[2]),
      c2: colToIndex(match[3]),
      r2: Number(match[4])
    })
  }
  return list
}

const parseCols = (xml) => {
  const list = []
  const block = xml.match(/<cols>([\s\S]*?)<\/cols>/)
  if (!block) return list
  for (const match of block[1].matchAll(/<col\b([^>]*?)\/>/g)) {
    const attrs = match[1]
    const min = Number((attrs.match(/\bmin="(\d+)"/) || [])[1] || 0)
    const max = Number((attrs.match(/\bmax="(\d+)"/) || [])[1] || 0)
    const width = Number((attrs.match(/\bwidth="([\d.]+)"/) || [])[1] || 0)
    if (min && max && width) list.push({ min, max, width })
  }
  return list
}

const serializeRow = (row) => {
  const cells = row.cells
    .filter(Boolean)
    .sort((a, b) => a.col - b.col)
    .map((cell) => {
      if (!cell.dirty) {
        if (cell.ref === cell.originalRef) return cell.raw
        return cell.raw.replace(/(<c\b[^>]*\br=")[A-Z]+\d+/, `$1${cell.ref}`)
      }
      if (!cell.text) return `<c r="${cell.ref}"${cell.style ? ` s="${cell.style}"` : ''}/>`
      return `<c r="${cell.ref}"${cell.style ? ` s="${cell.style}"` : ''} t="inlineStr"><is><t xml:space="preserve">${encodeXml(
        cell.text
      )}</t></is></c>`
    })
    .join('')
  return `<row r="${row.r}"${row.attrs}>${cells}</row>`
}

const findCell = (row, col) => row?.cells.find((cell) => cell.col === col)

const setCellText = (row, col, text, styleId) => {
  if (!row) return null
  let cell = findCell(row, col)
  if (!cell) {
    const neighbour = [...row.cells].sort((a, b) => a.col - b.col)[0]
    cell = {
      ref: `${indexToCol(col)}${row.r}`,
      originalRef: '',
      col,
      style: styleId || neighbour?.style || '',
      type: '',
      inner: '',
      raw: '',
      dirty: true,
      text: ''
    }
    row.cells.push(cell)
  }
  if (styleId) cell.style = styleId
  cell.text = text
  cell.dirty = true
  return cell
}

const mergeAt = (sheet, rowNumber, col) =>
  sheet.merges.find((m) => col >= m.c1 && col <= m.c2 && rowNumber >= m.r1 && rowNumber <= m.r2)

// 在 indexAfter 之后复制一行：沿用原行样式，后面的行号（含合并单元格）整体 +1
const insertRowAfter = (sheet, indexAfter) => {
  const source = sheet.rows[indexAfter]
  if (!source) return null
  const newR = source.r + 1
  const sourceRow = source.r

  for (let i = indexAfter + 1; i < sheet.rows.length; i += 1) {
    const row = sheet.rows[i]
    row.r += 1
    row.cells.forEach((cell) => {
      cell.ref = `${indexToCol(cell.col)}${row.r}`
    })
  }
  sheet.merges.forEach((merge) => {
    if (merge.r1 >= newR) merge.r1 += 1
    if (merge.r2 >= newR) merge.r2 += 1
  })
  // 源行自身的横向合并（如 B16:C16）复制到新行，保证复制的行排版一致
  const clones = sheet.merges
    .filter((merge) => merge.r1 === merge.r2 && merge.r1 === sourceRow)
    .map((merge) => ({ c1: merge.c1, c2: merge.c2, r1: newR, r2: newR }))
  sheet.merges.push(...clones)

  const row = {
    r: newR,
    attrs: source.attrs,
    cells: source.cells.map((cell) => ({
      ref: `${indexToCol(cell.col)}${newR}`,
      originalRef: '',
      col: cell.col,
      style: cell.style,
      type: '',
      inner: '',
      raw: '',
      dirty: true,
      text: ''
    }))
  }
  sheet.rows.splice(indexAfter + 1, 0, row)
  return row
}

// ------- 样式：克隆一个带自动换行的 xf，长文本不会被截断 -------
const createStyleRegistry = (xml) => {
  const block = xml.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/)
  const baseXfs = block
    ? [...block[1].matchAll(/<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g)].map((match) => match[0])
    : []
  const fontsBlock = xml.match(/<fonts\b[^>]*>([\s\S]*?)<\/fonts>/)
  const baseFonts = fontsBlock
    ? [...fontsBlock[1].matchAll(/<font\b[^>]*?(?:\/>|>[\s\S]*?<\/font>)/g)].map((match) => match[0])
    : []
  const addedXfs = []
  const addedFonts = []
  const wrapCache = new Map()
  const plainCache = new Map()

  const pushXf = (raw) => {
    const id = String(baseXfs.length + addedXfs.length)
    addedXfs.push(raw)
    return id
  }

  // 模板里的邮箱格常被写成超链接样式（紫色 + 下划线），填进去的值要改成普通黑字
  const isLinkFont = (fontXml) =>
    /<u\b/.test(fontXml) ||
    /<color[^>]*rgb="(FF0000FF|FF800080|FF0563C1|FF1F4E79|FF4472C4)"/i.test(fontXml)

  const plain = (styleId) => {
    const id = Number(styleId || 0)
    if (baseXfs.length === 0) return ''
    if (plainCache.has(id)) return plainCache.get(id)
    const raw = baseXfs[id]
    if (!raw) return ''
    const fontId = Number((raw.match(/\bfontId="(\d+)"/) || [])[1] ?? -1)
    const fontXml = baseFonts[fontId] || ''
    if (!fontXml || !isLinkFont(fontXml)) return ''
    const fontKey = `plain-font-${fontId}`
    if (!plainCache.has(fontKey)) {
      const cleanFont = fontXml
        .replace(/<u\b[^>]*\/>/g, '')
        .replace(/<color\b[^>]*\/>/g, '<color theme="1"/>')
      plainCache.set(fontKey, baseFonts.length + addedFonts.length)
      addedFonts.push(cleanFont)
    }
    const newFontId = plainCache.get(fontKey)
    let next = raw
    if (/\/>$/.test(next)) next = next.replace(/\/>$/, '></xf>')
    next = next.replace(/(\bfontId=")\d+(")/, `$1${newFontId}$2`)
    if (!/\bapplyFont="/.test(next)) next = next.replace(/^<xf\b/, '<xf applyFont="1"')
    const newId = pushXf(next)
    plainCache.set(id, newId)
    return newId
  }

  const wrap = (styleId) => {
    const id = Number(styleId || 0)
    if (baseXfs.length === 0) return styleId || ''
    if (wrapCache.has(id)) return wrapCache.get(id)
    const raw = baseXfs[id]
    if (!raw) return styleId || ''
    let next = raw
    if (/\/>$/.test(next)) next = next.replace(/\/>$/, '></xf>')
    next = next.replace(/<alignment\b[\s\S]*?\/>/g, '')
    next = next.replace(/^<xf\b([^>]*)>/, (full, attrs) => {
      const clean = attrs.replace(/\s*applyAlignment="[^"]*"/g, '')
      return `<xf${clean} applyAlignment="1">`
    })
    const alignment = '<alignment horizontal="left" vertical="center" wrapText="1"/>'
    next = /<protection\b/.test(next)
      ? next.replace(/(<protection\b)/, `${alignment}$1`)
      : next.replace(/<\/xf>$/, `${alignment}</xf>`)
    const newId = pushXf(next)
    wrapCache.set(id, newId)
    return newId
  }

  const getXml = () => {
    let out = xml
    if (addedFonts.length > 0) {
      const all = [...baseFonts, ...addedFonts]
      out = out.replace(
        /<fonts\b[^>]*>[\s\S]*?<\/fonts>/,
        `<fonts count="${all.length}">${all.join('')}</fonts>`
      )
    }
    if (addedXfs.length > 0) {
      const all = [...baseXfs, ...addedXfs]
      out = out.replace(
        /<cellXfs\b[^>]*>[\s\S]*?<\/cellXfs>/,
        `<cellXfs count="${all.length}">${all.join('')}</cellXfs>`
      )
    }
    return out
  }
  return { wrap, plain, getXml, changed: () => addedXfs.length > 0 || addedFonts.length > 0 }
}

// ------- 尺寸计算：用于自动行高与图片排版 -------
const colWidthOf = (sheet, col) => {
  const def = sheet.cols.find((item) => col >= item.min && col <= item.max)
  return def ? def.width : 8.43
}
const colPx = (sheet, col) => Math.round(colWidthOf(sheet, col) * 7 + 5)
const regionPx = (sheet, c1, c2) => {
  let px = 0
  for (let col = c1; col <= c2; col += 1) px += colPx(sheet, col)
  return px
}
const rowHeightPt = (row) => {
  const ht = row?.attrs?.match(/\bht="([\d.]+)"/)
  return ht ? Number(ht[1]) : 15
}
// 行高单位是磅（pt），图片锚点单位是像素，换算后才能按格子大小铺满
const PT_TO_PX = 4 / 3
const rowPxByNumber = (sheet, rowNumber) => {
  const row = sheet.rows.find((item) => item.r === rowNumber)
  return rowHeightPt(row) * PT_TO_PX
}
const setRowHeight = (row, pt) => {
  const value = Math.min(420, Math.max(15, Math.round(pt * 10) / 10))
  row.attrs = /\bht="[\d.]+"/.test(row.attrs)
    ? row.attrs.replace(/\bht="[\d.]+"/, `ht="${value}"`)
    : `${row.attrs} ht="${value}" customHeight="1"`
}

const textUnits = (text) => {
  let units = 0
  for (const char of String(text || '')) {
    units += char.charCodeAt(0) < 256 ? 1 : 2
  }
  return units
}
const linesFor = (text, px) => {
  if (!text) return 0
  const perLine = Math.max(6, Math.floor((px - 8) / 6))
  return Math.max(1, Math.ceil(textUnits(text) / perLine))
}
const growRow = (row, lines) => {
  if (!lines) return
  const need = Math.min(420, lines * 14 + 8)
  if (need <= rowHeightPt(row) + 2) return
  setRowHeight(row, need)
}

// ------- ① 姓名：/电话：/邮箱：/绩点：这类字段，值写到右侧取值格（合并格取最后一列之后） -------
const fillLabelCells = (sheet, resume, profile) => {
  const context = { resume, profile }
  sheet.rows.forEach((row) => {
    row.cells.forEach((cell) => {
      const text = cell.text
      if (!text || text.length > 16) return
      if (HIGHLIGHT_SLOT.test(text)) return
      if (normalize(text).startsWith('照片')) return
      if (IMAGE_HEADING.test(normalize(text))) return
      const labelish = /[：:]\s*$/.test(text) || /^[\u4e00-\u9fa5]{2,7}$/.test(text)
      if (!labelish) return
      const value = fieldValue(text, context)
      if (!value) return
      const merge = mergeAt(sheet, row.r, cell.col)
      const targetCol = (merge ? merge.c2 : cell.col) + 1
      const target = findCell(row, targetCol)
      // 邮箱格常被模板做成超链接样式（紫色下划线），填进去的内容统一成普通黑字
      const isEmailLabel = /邮箱|邮件|e-?mail/i.test(text)
      const style = isEmailLabel ? sheet.style.plain(target?.style) : ''
      if (target) {
        if (target.text) return
        setCellText(row, targetCol, value, style || undefined)
        return
      }
      if (!text.includes(value)) setCellText(row, cell.col, `${text}${value}`, style || undefined)
    })
  })
}

// ------- ② 个人亮点：每条写「简短概括 + 详细说明」，条数按内容给 -------
const takeBrief = (text) => {
  const clean = String(text || '').replace(/\s+/g, '')
  const cut = clean.split(/[，。；;,：:]/)[0] || clean
  return cut.slice(0, 16)
}

const highlightEntries = (resume) => {
  const out = []
  ;(resume.sections || []).forEach((section) => {
    if (classifyHeading(section.title)?.key !== 'highlight') return
    ;(section.items || []).forEach((item) => {
      const detail = (item.bullets || []).filter(Boolean).join(' ')
      const brief = String(item.heading || '').trim()
      if (!brief && !detail) return
      out.push({ brief: brief || takeBrief(detail), detail: detail || brief })
    })
  })
  if (out.length === 0) {
    const summary = String(resume.summary || '').trim()
    if (summary) out.push({ brief: takeBrief(summary), detail: summary })
  }
  return out
}

const writeHighlight = (sheet, row, labelCell, entry) => {
  const labelCol = labelCell.col
  const region1 = sheet.merges.find(
    (merge) => merge.r1 <= row.r && merge.r2 >= row.r && merge.c1 === labelCol + 1
  )
  const startCol = region1 ? region1.c1 : labelCol + 1
  const endCol = region1 ? region1.c2 : startCol
  const region2 = sheet.merges.find(
    (merge) => merge.r1 <= row.r && merge.r2 >= row.r && merge.c1 === endCol + 1
  )

  const wrap1 = sheet.style.wrap(findCell(row, startCol)?.style)
  if (region2) {
    setCellText(row, startCol, entry.brief || '', wrap1)
    setCellText(row, region2.c1, entry.detail, sheet.style.wrap(findCell(row, region2.c1)?.style))
    growRow(row, Math.max(
      linesFor(entry.brief, regionPx(sheet, startCol, endCol)),
      linesFor(entry.detail, regionPx(sheet, region2.c1, region2.c2))
    ))
    return
  }
  const text = entry.brief ? `${entry.brief}\n${entry.detail}` : entry.detail
  setCellText(row, startCol, text, wrap1)
  growRow(row, linesFor(text, regionPx(sheet, startCol, endCol)))
}

const fillHighlightRows = (sheet, resume) => {
  const entries = highlightEntries(resume)
  if (entries.length === 0) return

  const slots = []
  sheet.rows.forEach((row, index) => {
    const cell = row.cells.find((item) => HIGHLIGHT_SLOT.test(item.text))
    if (cell) slots.push({ index, row, cell })
  })
  if (slots.length === 0) return

  let lastIndex = slots[slots.length - 1].index
  entries.forEach((entry, i) => {
    let slot = slots[i]
    if (!slot) {
      // 亮点比模板给的行多：按最后一行样式补一行，并补上对应的「亮点N：」标签
      const previous = slots[slots.length - 1]
      const row = insertRowAfter(sheet, lastIndex)
      if (!row) return
      lastIndex += 1
      setCellText(row, previous.cell.col, `亮点${i + 1}：`)
      slot = { index: lastIndex, row, cell: findCell(row, previous.cell.col) }
      slots.push(slot)
    }
    if (slot.cell) writeHighlight(sheet, slot.row, slot.cell, entry)
  })

  // 内容少于模板给的「亮点N：」行数时，多出来的行留白，不硬凑也不留空标签
  slots.slice(entries.length).forEach((slot) => {
    setCellText(slot.row, slot.cell.col, '')
  })
}

// ------- ③ 加入原因：用针对招新要求的 AI 文案填入作答区 -------
const findCellByText = (sheet, pattern, minLength = 0) => {
  for (let i = 0; i < sheet.rows.length; i += 1) {
    const row = sheet.rows[i]
    for (const cell of row.cells) {
      const value = normalize(cell.text)
      if (!value || value.length < minLength) continue
      if (pattern.test(value)) return { index: i, row, cell }
    }
  }
  return null
}

// 标题下面第一块空白区域（跳过模板的填写说明行）
const findContentRow = (sheet, hit) => {
  for (let i = hit.index + 1; i < sheet.rows.length; i += 1) {
    const row = sheet.rows[i]
    const merge = mergeAt(sheet, row.r, hit.cell.col)
    const col = merge ? merge.c1 : hit.cell.col
    const cell = findCell(row, col)
    if (!cell) return { index: i, row, col, merge }
    if (!cell.text) return { index: i, row, col, merge }
  }
  return null
}

const fillJoinReason = (sheet, resume) => {
  const text = String(resume.join_reason || '').trim()
  if (!text) return
  const hit = findCellByText(sheet, JOIN_HEADING, 3)
  if (!hit) return
  const area = findContentRow(sheet, hit)
  if (!area) return
  const wide = sheet.merges.find((merge) => merge.r1 <= area.row.r && merge.r2 >= area.row.r && merge.c1 === area.col)
  const endCol = wide ? wide.c2 : area.col
  setCellText(area.row, area.col, text, sheet.style.wrap(findCell(area.row, area.col)?.style))
  growRow(area.row, linesFor(text, regionPx(sheet, area.col, endCol)))
}

// ------- ④ 教育背景/实习经历等栏目：标题行下面逐行写内容，行不够就复制行 -------
const sectionLines = (section) => {
  const lines = []
  ;(section.items || []).forEach((item) => {
    const head = [item.heading, item.meta].filter(Boolean).join('　　')
    if (head) lines.push(head)
    ;(item.bullets || []).forEach((bullet) => {
      if (bullet) lines.push(`· ${bullet}`)
    })
  })
  return lines
}

const fillSections = (sheet, resume) => {
  // 模板里有「亮点1：」这类编号空位时，个人亮点由 fillHighlightRows 专门处理
  const hasHighlightSlots = sheet.rows.some((row) =>
    row.cells.some((cell) => HIGHLIGHT_SLOT.test(cell.text))
  )
  const headingRows = sheet.rows.map((row) => {
    const hit = row.cells
      .map((cell) => ({ cell, group: classifyHeading(cell.text) }))
      .find((item) => item.group)
    if (!hit) return null
    // 亮点、图片区、加入原因由各自的填充逻辑处理
    if (hit.group.key === 'highlight' && hasHighlightSlots) return null
    if (IMAGE_HEADING.test(normalize(hit.cell.text))) return null
    if (JOIN_HEADING.test(normalize(hit.cell.text))) return null
    return { group: hit.group.key, col: hit.cell.col }
  })

  const used = new Set()
  ;(resume.sections || []).forEach((section) => {
    const group = classifyHeading(section.title)
    if (!group) return
    if (group.key === 'highlight' && hasHighlightSlots) return
    const headingIndex = headingRows.findIndex(
      (item, index) => item && item.group === group.key && !used.has(index)
    )
    if (headingIndex < 0) return
    used.add(headingIndex)
    const heading = headingRows[headingIndex]
    const lines = sectionLines(section)
    if (lines.length === 0) return

    let endIndex = sheet.rows.length
    for (let i = headingIndex + 1; i < sheet.rows.length; i += 1) {
      if (headingRows[i]) {
        endIndex = i
        break
      }
    }

    let slot = headingIndex + 1
    let lineIndex = 0
    while (lineIndex < lines.length) {
      if (slot >= endIndex) {
        insertRowAfter(sheet, endIndex - 1)
        headingRows.splice(endIndex, 0, null)
        endIndex += 1
      }
      const row = sheet.rows[slot]
      const target = findCell(row, heading.col)
      const isLabelRow = target && /[：:]\s*$/.test(target.text)
      const col = isLabelRow ? heading.col + 1 : heading.col
      setCellText(row, col, lines[lineIndex], sheet.style.wrap(findCell(row, col)?.style))
      lineIndex += 1
      slot += 1
    }

    // 模板里多出来的示例行清空，避免出现假内容
    for (let i = slot; i < endIndex; i += 1) {
      const cell = findCell(sheet.rows[i], heading.col)
      if (cell && cell.text && !/[：:]$/.test(cell.text)) setCellText(sheet.rows[i], heading.col, '')
    }
  })
}

// ------- ⑤ 图片：证件照、教务处绩点截图、荣誉证明 -------
const MIME_BY_EXT = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png' }

const imageSize = (buffer) => {
  try {
    if (buffer.length > 24 && buffer[0] === 0x89 && buffer[1] === 0x50) {
      return { w: buffer.readUInt32BE(16), h: buffer.readUInt32BE(20) }
    }
    if (buffer[0] === 0xff && buffer[1] === 0xd8) {
      let i = 2
      while (i + 9 < buffer.length) {
        if (buffer[i] !== 0xff) {
          i += 1
          continue
        }
        const marker = buffer[i + 1]
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
          return { h: buffer.readUInt16BE(i + 5), w: buffer.readUInt16BE(i + 7) }
        }
        const len = buffer.readUInt16BE(i + 2)
        i += 2 + len
      }
    }
  } catch {
    // 尺寸识别失败时用默认比例
  }
  return null
}

const loadImage = (baseDir, url) => {
  const value = String(url || '')
  if (!value) return null
  const ext = path.extname(value).toLowerCase()
  const mime = MIME_BY_EXT[ext]
  if (!mime) return null
  const full = path.isAbsolute(value) ? value : path.join(baseDir, value)
  if (!fs.existsSync(full)) return null
  const data = fs.readFileSync(full)
  const size = imageSize(data) || { w: 300, h: 400 }
  return { data, mime, ext: ext === '.jpeg' ? 'jpeg' : ext.slice(1), w: size.w, h: size.h }
}

const placeImageGroup = (sheet, heading, urls, load, anchors, perRow = 3) => {
  const images = urls.map((url) => load(url)).filter(Boolean)
  if (images.length === 0) return
  const area = findContentRow(sheet, heading)
  if (!area) return

  let areaIndex = area.index
  const rowsNeeded = Math.ceil(images.length / perRow)
  for (let i = 1; i < rowsNeeded; i += 1) {
    insertRowAfter(sheet, areaIndex)
    areaIndex += 1
  }

  // 竖版截图（如手机截图）按格子宽度铺开需要更高的行，适度加高，避免缩成细条看不清
  for (let group = 0; group < rowsNeeded; group += 1) {
    const rowNumber = area.row.r + group
    const row = sheet.rows.find((item) => item.r === rowNumber)
    if (!row) continue
    let need = 0
    images.slice(group * perRow, (group + 1) * perRow).forEach((image, index) => {
      if (!image.w) return
      const boxW = regionPx(sheet, area.col + index * 2, area.col + index * 2 + 1) - 8
      need = Math.max(need, (boxW * image.h) / image.w)
    })
    const needPx = Math.min(need + 8, 200)
    if (needPx > rowHeightPt(row) * PT_TO_PX + 2) setRowHeight(row, needPx / PT_TO_PX)
  }

  images.forEach((image, index) => {
    const col = area.col + (index % perRow) * 2
    const rowNumber = area.row.r + Math.floor(index / perRow)
    anchors.push({
      col,
      row: rowNumber,
      boxW: regionPx(sheet, col, col + 1),
      boxH: rowPxByNumber(sheet, rowNumber),
      image
    })
  })
}

const fillImages = (sheet, assets, load) => {
  const anchors = []

  // 证件照：模板右侧「照片」合并格里插入照片，并清掉占位文字
  const photoHit = findCellByText(sheet, /^照片/, 2)
  const photo = assets.photo ? load(assets.photo) : null
  if (photoHit && photo) {
    const merge = mergeAt(sheet, photoHit.row.r, photoHit.cell.col)
    const c1 = merge ? merge.c1 : photoHit.cell.col
    const c2 = merge ? merge.c2 : photoHit.cell.col
    const r1 = merge ? merge.r1 : photoHit.row.r
    const r2 = merge ? merge.r2 : photoHit.row.r
    let height = 0
    for (let row = r1; row <= r2; row += 1) height += rowPxByNumber(sheet, row)
    setCellText(photoHit.row, photoHit.cell.col, '')
    anchors.push({ col: c1, row: r1, boxW: regionPx(sheet, c1, c2), boxH: height, image: photo })
  }

  const groups = [
    { pattern: /(绩点截图|绩点证明|成绩单截图|成绩截图)/, urls: assets.gpaProofs || [] },
    { pattern: /(荣誉证明|获奖证明|荣誉证书|证明材料)/, urls: assets.honorProofs || [] }
  ]
  groups.forEach((group) => {
    if (group.urls.length === 0) return
    const heading = findCellByText(sheet, group.pattern, 3)
    if (!heading) return
    placeImageGroup(sheet, heading, group.urls, load, anchors)
  })
  return anchors
}

const EMU = 9525

const buildDrawingXml = (anchors) => {
  const items = anchors.map((anchor, index) => {
    const boxW = Math.max(24, anchor.boxW - 8)
    const boxH = Math.max(24, anchor.boxH - 8)
    const scale = Math.min(boxW / anchor.image.w, boxH / anchor.image.h)
    const cx = Math.max(1, Math.round(anchor.image.w * scale))
    const cy = Math.max(1, Math.round(anchor.image.h * scale))
    const offX = Math.max(0, Math.round((anchor.boxW - cx) / 2))
    const offY = Math.max(0, Math.round((anchor.boxH - cy) / 2))
    return [
      '<xdr:oneCellAnchor>',
      `<xdr:from><xdr:col>${anchor.col - 1}</xdr:col><xdr:colOff>${offX * EMU}</xdr:colOff>`,
      `<xdr:row>${anchor.row - 1}</xdr:row><xdr:rowOff>${offY * EMU}</xdr:rowOff></xdr:from>`,
      `<xdr:ext cx="${cx * EMU}" cy="${cy * EMU}"/>`,
      '<xdr:pic><xdr:nvPicPr>',
      `<xdr:cNvPr id="${index + 2}" name="Picture ${index + 1}"/>`,
      '<xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>',
      `<xdr:blipFill><a:blip r:embed="rId${index + 1}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>`,
      `<xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx * EMU}" cy="${cy * EMU}"/></a:xfrm>`,
      '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic>',
      '<xdr:clientData/></xdr:oneCellAnchor>'
    ].join('')
  })
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${items.join(
    ''
  )}</xdr:wsDr>`
}

const buildDrawingRels = (medias) =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${medias
    .map(
      (name, index) =>
        `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${name}"/>`
    )
    .join('')}</Relationships>`

const serializeMerges = (xml, merges) => {
  if (merges.length === 0) return xml
  const body = merges
    .map((merge) => `<mergeCell ref="${indexToCol(merge.c1)}${merge.r1}:${indexToCol(merge.c2)}${merge.r2}"/>`)
    .join('')
  const block = `<mergeCells count="${merges.length}">${body}</mergeCells>`
  if (/<mergeCells\b[\s\S]*?<\/mergeCells>/.test(xml)) {
    return xml.replace(/<mergeCells\b[\s\S]*?<\/mergeCells>/, block)
  }
  return xml.replace(/(<\/sheetData>)/, `$1${block}`)
}

const serializeSheet = (xml, sheet) => {
  const body = sheet.rows.map(serializeRow).join('')
  let next = xml.replace(/<sheetData>[\s\S]*<\/sheetData>/, `<sheetData>${body}</sheetData>`)
  next = serializeMerges(next, sheet.merges)
  const maxRow = sheet.rows.reduce((max, row) => Math.max(max, row.r), 0)
  next = next.replace(
    /<dimension ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"\/>/,
    (full, c1, r1, c2, r2) => `<dimension ref="${c1}${r1}:${c2}${Math.max(Number(r2), maxRow)}"/>`
  )
  return next
}

// 写 drawing 部件：图片、关系、内容类型、sheet 上的 drawing 引用
const attachDrawings = async (zip, sheetPath, sheetXml, anchors) => {
  const medias = []
  anchors.forEach((anchor, index) => {
    const name = `image${index + 1}.${anchor.image.ext}`
    zip.file(`xl/media/${name}`, anchor.image.data)
    medias.push(name)
  })
  zip.file('xl/drawings/drawing1.xml', buildDrawingXml(anchors))
  zip.file('xl/drawings/_rels/drawing1.xml.rels', buildDrawingRels(medias))

  const relsPath = sheetPath.replace(/([^/]+)$/, '_rels/$1.rels')
  const relsFile = zip.file(relsPath)
  let relsXml = relsFile
    ? await relsFile.async('string')
    : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>'
  const used = [...relsXml.matchAll(/Id="rId(\d+)"/g)].map((match) => Number(match[1]))
  const relId = `rId${(used.length ? Math.max(...used) : 0) + 1}`
  relsXml = relsXml.replace(
    '</Relationships>',
    `<Relationship Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>`
  )
  zip.file(relsPath, relsXml)

  const typesFile = zip.file('[Content_Types].xml')
  if (typesFile) {
    let types = await typesFile.async('string')
    const exts = new Set(anchors.map((anchor) => anchor.image.ext.toLowerCase()))
    exts.forEach((ext) => {
      const mime = ext === 'png' ? 'image/png' : 'image/jpeg'
      if (new RegExp(`<Default\\s+Extension="${ext}"`, 'i').test(types)) return
      types = types.replace(/<Types\b[^>]*>/, (full) => `${full}<Default Extension="${ext}" ContentType="${mime}"/>`)
    })
    if (!/PartName="\/xl\/drawings\/drawing1\.xml"/.test(types)) {
      types = types.replace(
        '</Types>',
        '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>'
      )
    }
    zip.file('[Content_Types].xml', types)
  }

  return sheetXml.replace(/<\/worksheet>/, `<drawing r:id="${relId}"/></worksheet>`)
}

export async function extractXlsxHeadings(buffer) {
  const zip = await JSZip.loadAsync(buffer)
  const sheetPath = pickSheetPath(zip)
  if (!sheetPath) return []
  const xml = await zip.file(sheetPath).async('string')
  const shared = await readShared(zip)
  const rows = parseRows(xml, shared)
  const seen = new Set()
  const titles = []
  rows.forEach((row) => {
    row.cells.forEach((cell) => {
      const group = classifyHeading(cell.text)
      if (!group || seen.has(group.key)) return
      seen.add(group.key)
      titles.push(cell.text.trim())
    })
  })
  return titles.slice(0, 8)
}

// 模板里的表单文字（栏目名 + 填写说明），给 AI 判断该填什么内容
export async function extractXlsxNotes(buffer) {
  const zip = await JSZip.loadAsync(buffer)
  const sheetPath = pickSheetPath(zip)
  if (!sheetPath) return []
  const xml = await zip.file(sheetPath).async('string')
  const shared = await readShared(zip)
  const rows = parseRows(xml, shared)
  const seen = new Set()
  const notes = []
  rows.forEach((row) => {
    row.cells.forEach((cell) => {
      const text = cell.text
      if (!text || text.length > 80 || seen.has(text)) return
      seen.add(text)
      notes.push(text)
    })
  })
  return notes.slice(0, 42)
}

export async function fillXlsxTemplate({ buffer, resume, profile, assets }) {
  const zip = await JSZip.loadAsync(buffer)
  const sheetPath = pickSheetPath(zip)
  if (!sheetPath) throw new Error('NOT_XLSX')
  const xml = await zip.file(sheetPath).async('string')
  const shared = await readShared(zip)
  const stylesFile = zip.file('xl/styles.xml')
  const styles = createStyleRegistry(stylesFile ? await stylesFile.async('string') : '')

  const sheet = {
    rows: parseRows(xml, shared),
    merges: parseMerges(xml),
    cols: parseCols(xml),
    style: styles
  }
  if (sheet.rows.length === 0) throw new Error('NOT_XLSX')

  const safeResume = resume || {}
  fillLabelCells(sheet, safeResume, profile || {})
  fillHighlightRows(sheet, safeResume)
  fillJoinReason(sheet, safeResume)
  fillSections(sheet, safeResume)

  const baseDir = assets?.baseDir || process.cwd()
  const load = (url) => loadImage(baseDir, url)
  const anchors = fillImages(sheet, assets || {}, load)

  let next = serializeSheet(xml, sheet)
  if (styles.changed()) zip.file('xl/styles.xml', styles.getXml())
  if (anchors.length > 0 && !/<drawing\b/.test(xml)) {
    next = await attachDrawings(zip, sheetPath, next, anchors)
  }
  zip.file(sheetPath, next)
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
}
