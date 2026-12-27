import { removeDataFile } from './paths.js'

// 删除 uploads 目录下的文件，url 形如 uploads/xxx.png
export function removeUpload(url) {
  removeDataFile(url)
}

export function removeUploads(urls) {
  for (const url of urls || []) removeUpload(url)
}
