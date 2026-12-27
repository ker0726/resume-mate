import path from 'node:path'

// 证明材料、简历模板、JD 附件共用的可上传类型（按扩展名判断，覆盖常见办公与素材格式）
export const ALLOWED_EXTENSIONS = new Set([
  // 图片
  'jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'tif', 'tiff', 'svg', 'heic', 'heif',
  // 文档
  'pdf', 'doc', 'docx', 'wps', 'rtf', 'txt', 'md', 'ofd', 'pages',
  // 表格
  'xls', 'xlsx', 'csv', 'et', 'numbers',
  // 演示
  'ppt', 'pptx', 'dps', 'key',
  // 压缩包
  'zip', 'rar', '7z', 'tar', 'gz',
  // 音视频（宣讲录音、录屏）
  'mp3', 'wav', 'm4a', 'mp4', 'mov'
])

// 可执行文件一律拒绝
export const BLOCKED_EXTENSIONS = new Set([
  'exe', 'msi', 'bat', 'cmd', 'com', 'scr', 'pif', 'vbs', 'vbe', 'js', 'jse',
  'wsf', 'wsh', 'ps1', 'jar', 'apk', 'dll', 'sh', 'reg'
])

export const extensionOf = (name = '') => path.extname(name).toLowerCase().replace('.', '')

export const isAllowedFile = (file) => {
  const ext = extensionOf(file?.originalname || file?.name || '')
  if (!ext || BLOCKED_EXTENSIONS.has(ext)) return false
  return ALLOWED_EXTENSIONS.has(ext)
}

// multer 的 originalname 默认按 latin1 解码，中文文件名会变成乱码，这里还原成 UTF-8
export const decodeFilename = (name = '') => {
  // 已经含中文等多字节字符时说明无需转换
  if (/[^\x00-\xff]/.test(name)) return name
  const utf8 = Buffer.from(name, 'latin1').toString('utf8')
  return utf8.includes('\uFFFD') ? name : utf8
}

export const SUPPORTED_HINT =
  '支持图片、PDF、Word、Excel、PPT、压缩包、音视频等常见格式'
