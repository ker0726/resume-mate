// 按模板版式把 AI 填充后的简历渲染成 A4 页面（打印 / 导出 Word 共用同一份 HTML）
const esc = (value) =>
  String(value ?? '').replace(/[&<>"]/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;'
  })[char])

// #C9432E → rgba(201,67,46,.12)，用来做大标题底纹
const tint = (hex, alpha) => {
  const value = String(hex || '#C9432E').replace('#', '')
  const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value
  const num = Number.parseInt(full || 'C9432E', 16)
  return `rgba(${(num >> 16) & 255},${(num >> 8) & 255},${num & 255},${alpha})`
}

// 证件照位：有照片放照片，没有就留一个虚线框，不会挤掉原有排版
const photoHtml = (photo) =>
  `<div class="photo">${
    photo ? `<img src="${esc(photo)}" alt="证件照" />` : '<span>证件照</span>'
  }</div>`

const infoGrid = (contacts) =>
  (contacts || []).length > 0
    ? `<div class="info-grid">${(contacts || [])
        .map(
          (item) =>
            `<span class="info"><i>${esc(item.label)}</i>${esc(item.value)}</span>`
        )
        .join('')}</div>`
    : ''

const headHtml = (data) => `
  <div class="cv-head">
    ${photoHtml(data.photo)}
    <div class="cv-head-main">
      <h1>${esc(data.name || '姓名')}</h1>
      ${data.headline ? `<p class="headline">${esc(data.headline)}</p>` : ''}
      ${infoGrid(data.contacts)}
    </div>
  </div>
`

const itemsHtml = (section) =>
  (section.items || [])
    .map(
      (item) => `
      <div class="item">
        <div class="item-head">
          <b>${esc(item.heading)}</b>
          <span class="meta">${esc(item.meta)}</span>
        </div>
        ${
          (item.bullets || []).length > 0
            ? `<ul>${item.bullets.map((bullet) => `<li>${esc(bullet)}</li>`).join('')}</ul>`
            : ''
        }
      </div>`
    )
    .join('')

const sectionsHtml = (sections) =>
  (sections || [])
    .map(
      (section) => `
      <section>
        <h2>${esc(section.title)}</h2>
        ${itemsHtml(section)}
      </section>`
    )
    .join('')

const timelineHtml = (sections) =>
  (sections || [])
    .map(
      (section) => `
      <section>
        <h2>${esc(section.title)}</h2>
        ${(section.items || [])
          .map(
            (item) => `
            <div class="tl">
              <div class="tl-meta">${esc(item.meta)}</div>
              <div class="tl-body">
                <b>${esc(item.heading)}</b>
                ${
                  (item.bullets || []).length > 0
                    ? `<ul>${item.bullets.map((bullet) => `<li>${esc(bullet)}</li>`).join('')}</ul>`
                    : ''
                }
              </div>
            </div>`
          )
          .join('')}
      </section>`
    )
    .join('')

const baseCss = (style) => `
  @page { size: A4; margin: 13mm 12mm; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #f3efe8; color: ${style.ink}; font-family: "Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Hiragino Sans GB", sans-serif; }
  .toolbar { position: sticky; top: 0; z-index: 9; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 16px; background: #fff; border-bottom: 1px solid #eee7dc; font-family: -apple-system, "Microsoft YaHei", sans-serif; font-size: 12px; color: #78716c; }
  .toolbar button { margin-left: 8px; border: 0; border-radius: 999px; padding: 6px 14px; font-size: 12px; color: #fff; background: ${style.accent}; cursor: pointer; }
  .toolbar button:last-child { background: #fff; color: ${style.accent}; border: 1px solid #eadcd4; }
  .page { width: 210mm; min-height: 297mm; margin: 16px auto; background: #fff; box-shadow: 0 10px 30px rgba(60,45,35,.12); }

  .cv-head { display: flex; align-items: flex-start; gap: 16px; }
  .cv-head-main { flex: 1; min-width: 0; }
  .photo { width: 25mm; height: 32mm; flex-shrink: 0; border: 1px dashed #cbbfae; border-radius: 4px; background: #faf7f2; color: #b4a998; font-size: 8pt; letter-spacing: 1px; display: flex; align-items: center; justify-content: center; overflow: hidden; }
  .photo img { width: 100%; height: 100%; object-fit: cover; display: block; }

  h1 { margin: 0; font-size: 20pt; letter-spacing: 2px; font-weight: 700; }
  .headline { margin: 5px 0 0; font-size: 9.5pt; color: #8a7f74; letter-spacing: .5px; }
  .info-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 18px; margin-top: 9px; font-size: 9pt; color: #5b5048; }
  .info { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .info i { font-style: normal; color: #9a9086; margin-right: 6px; }

  .summary { margin: 12px 0 0; font-size: 9.8pt; line-height: 1.85; color: #4a423b; }
  h2 { margin: 15px 0 7px; font-size: 10.5pt; font-weight: 600; letter-spacing: .6px; }
  .item { margin-top: 7px; }
  .item-head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; font-size: 10.2pt; }
  .meta { flex-shrink: 0; color: #8a7f74; font-size: 8.8pt; }
  ul { margin: 4px 0 0 15px; padding: 0; font-size: 9.5pt; line-height: 1.75; }
  li { margin-bottom: 2px; }
  @media print {
    body { background: #fff; }
    .toolbar { display: none; }
    .page { width: auto; min-height: auto; margin: 0; box-shadow: none; }
  }
`

const layoutCss = (style) => {
  const accent = style.accent
  // WPS 稻壳儿那种淡色标签条 + 左侧竖条，最常用也最耐看
  const pillTitle = `
    h2 { display: flex; align-items: center; gap: 7px; padding: 5px 10px; border-radius: 4px; background: ${tint(
      accent,
      0.11
    )}; color: ${style.ink}; }
    h2::before { content: ""; width: 3px; height: 12px; border-radius: 2px; background: ${accent}; }
  `
  switch (style.layout) {
    case 'band':
      return `
        ${pillTitle}
        .band { background: ${accent}; color: #fff; padding: 18px 20px 16px; }
        .band h1 { color: #fff; }
        .band .headline { color: rgba(255,255,255,.85); }
        .band .info-grid { color: rgba(255,255,255,.9); }
        .band .info i { color: rgba(255,255,255,.66); }
        .band .photo { border-color: rgba(255,255,255,.5); background: rgba(255,255,255,.12); color: rgba(255,255,255,.75); }
        .band h2 { background: rgba(255,255,255,.16); color: #fff; }
        .band h2::before { background: #fff; }
        .body { padding: 16px 20px 24px; }
      `
    case 'sidebar':
      return `
        ${pillTitle}
        .page { display: flex; }
        .aside { width: 34%; background: ${style.rail}; color: #fff; padding: 20px 15px; }
        .aside .cv-head { flex-direction: column; gap: 12px; }
        .aside .photo { width: 100%; height: 34mm; border-color: rgba(255,255,255,.42); background: rgba(255,255,255,.1); color: rgba(255,255,255,.72); }
        .aside h1 { color: #fff; font-size: 16pt; letter-spacing: 1px; }
        .aside .headline { color: rgba(255,255,255,.76); }
        .aside .info-grid { grid-template-columns: 1fr; gap: 5px; color: rgba(255,255,255,.88); }
        .aside .info i { color: rgba(255,255,255,.6); }
        .aside h2 { background: rgba(255,255,255,.14); color: #fff; }
        .aside h2::before { background: rgba(255,255,255,.85); }
        .aside .item-head { color: rgba(255,255,255,.94); }
        .aside ul { color: rgba(255,255,255,.84); }
        .aside .meta { color: rgba(255,255,255,.64); }
        .main { flex: 1; padding: 20px 20px 24px; min-width: 0; }
      `
    case 'twocol':
      return `
        ${pillTitle}
        .head { padding: 20px 22px 12px; border-bottom: 2px solid ${accent}; }
        .cols { display: flex; gap: 18px; padding: 14px 22px 24px; }
        .col-main { flex: 1.75; min-width: 0; }
        .col-side { width: 32%; background: ${style.rail}; border-radius: 8px; padding: 12px 12px 14px; }
        .col-side h2 { background: rgba(255,255,255,.75); }
        .col-side ul { margin-left: 13px; }
      `
    case 'card':
      return `
        ${pillTitle}
        .head { padding: 20px 22px 6px; }
        .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 11px; padding: 12px 22px 24px; }
        .grid section { border: 1px solid #e8ded1; border-radius: 6px; padding: 10px 12px 12px; background: #fffdfa; }
        .grid h2 { margin-top: 0; margin-bottom: 2px; background: transparent; padding: 0 0 6px; }
        .grid section:first-child { grid-column: 1 / -1; }
        .summary { padding: 0 22px; }
      `
    case 'timeline':
      return `
        ${pillTitle}
        .head { padding: 20px 22px 10px; border-bottom: 2px solid ${accent}; }
        .body { padding: 12px 22px 24px; }
        .tl { display: flex; gap: 14px; margin-top: 8px; }
        .tl-meta { width: 25%; flex-shrink: 0; color: #8a7f74; font-size: 8.8pt; line-height: 1.7; }
        .tl-body { flex: 1; min-width: 0; font-size: 10.2pt; }
        .tl-body b { font-weight: 600; }
      `
    default:
      return `
        ${pillTitle}
        .head { padding: 22px 24px 14px; border-bottom: 1px solid #eee6da; }
        .body { padding: 12px 24px 26px; }
      `
  }
}

// 缩略图预览：按 A4 原尺寸排版，由外层缩放，去掉纸张阴影与页边距
const previewCss = () => `
  html, body { background: #fff; }
  .page { margin: 0; box-shadow: none; }
`

const asideForSidebar = (resume) => {
  const sections = resume.sections || []
  const sideCount = sections.length >= 3 ? 1 : 0
  const side = sideCount > 0 ? sections.slice(-sideCount) : []
  const main = sideCount > 0 ? sections.slice(0, -sideCount) : sections
  return { side, main }
}

const splitForTwoCol = (resume) => {
  const sections = resume.sections || []
  const splitAt = Math.max(1, Math.ceil(sections.length * 0.65))
  return { main: sections.slice(0, splitAt), side: sections.slice(splitAt) }
}

export function renderResumeHtml({ resume, style, withToolbar = false, preview = false }) {
  const data = resume || {}
  const head = headHtml(data)

  let body = ''

  if (style.layout === 'sidebar') {
    const { side, main } = asideForSidebar(data)
    body = `
      <div class="page">
        <aside class="aside">
          ${head}
          ${data.summary ? `<p class="summary" style="color:rgba(255,255,255,.85)">${esc(data.summary)}</p>` : ''}
          ${sectionsHtml(side)}
        </aside>
        <div class="main">${sectionsHtml(main)}</div>
      </div>`
  } else if (style.layout === 'twocol') {
    const { main, side } = splitForTwoCol(data)
    body = `
      <div class="page">
        <div class="head">${head}</div>
        ${data.summary ? `<p class="summary">${esc(data.summary)}</p>` : ''}
        <div class="cols">
          <div class="col-main">${sectionsHtml(main)}</div>
          <div class="col-side">${sectionsHtml(side)}</div>
        </div>
      </div>`
  } else if (style.layout === 'band') {
    body = `
      <div class="page">
        <div class="band">${head}</div>
        <div class="body">
          ${data.summary ? `<p class="summary">${esc(data.summary)}</p>` : ''}
          ${sectionsHtml(data.sections)}
        </div>
      </div>`
  } else if (style.layout === 'card') {
    body = `
      <div class="page">
        <div class="head">${head}</div>
        ${data.summary ? `<p class="summary">${esc(data.summary)}</p>` : ''}
        <div class="grid">${sectionsHtml(data.sections)}</div>
      </div>`
  } else if (style.layout === 'timeline') {
    body = `
      <div class="page">
        <div class="head">${head}</div>
        <div class="body">
          ${data.summary ? `<p class="summary">${esc(data.summary)}</p>` : ''}
          ${timelineHtml(data.sections)}
        </div>
      </div>`
  } else {
    body = `
      <div class="page">
        <div class="head">${head}</div>
        <div class="body">
          ${data.summary ? `<p class="summary">${esc(data.summary)}</p>` : ''}
          ${sectionsHtml(data.sections)}
        </div>
      </div>`
  }

  const toolbar = withToolbar
    ? `<div class="toolbar">
         <span>${esc(data.name || '我的简历')} · ${esc(style.label || '简历')}</span>
         <div>
           <button onclick="window.print()">打印 / 另存为 PDF</button>
           <button onclick="if (window.opener) { window.close() } else if (history.length > 1) { history.back() } else { location.replace('/') }">返回 ResumeMate</button>
         </div>
       </div>`
    : ''

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>${esc(data.name || '我的简历')} · 简历</title>
<style>${baseCss(style)}${layoutCss(style)}${preview ? previewCss() : ''}</style>
</head>
<body>
${toolbar}
${body}
</body>
</html>`
}
