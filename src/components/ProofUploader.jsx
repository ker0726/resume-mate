import { useRef, useState } from 'react'
import ProofPreview, { isImageProof, proofSrc } from './ProofPreview.jsx'
import EmptyState from './EmptyState.jsx'

const ACCEPT =
  '.jpg,.jpeg,.png,.gif,.webp,.bmp,.tif,.tiff,.svg,.heic,.pdf,.doc,.docx,.wps,.rtf,.txt,.md,.ofd,.xls,.xlsx,.csv,.et,.ppt,.pptx,.dps,.zip,.rar,.7z,.tar,.gz,.mp3,.wav,.m4a,.mp4,.mov'

function FileCard({ item, onOpen, onRemove }) {
  const src = proofSrc(item)
  return (
    <div className="relative overflow-hidden rounded-xl border border-primary/15 bg-white/90">
      <button
        type="button"
        onClick={() => onOpen(item)}
        className="block w-full text-left"
        aria-label={`预览 ${item.name}`}
      >
        {src && isImageProof(item) ? (
          <img src={src} alt={item.name} className="h-20 w-full object-cover" />
        ) : (
          <div className="flex h-20 w-full flex-col items-center justify-center gap-1 bg-primary-light/30">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M6 2.5h8l4 4v15H6z"
                stroke="#C9432E"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
              <path d="M14 2.5v4h4" stroke="#C9432E" strokeWidth="1.4" strokeLinejoin="round" />
            </svg>
            <span className="text-[10px] text-stone-500">点击预览</span>
          </div>
        )}
        <p className="truncate px-2 py-1.5 text-[10px] text-stone-500">{item.name}</p>
      </button>
      <button
        type="button"
        onClick={() => onRemove(item.key)}
        aria-label={`移除 ${item.name}`}
        className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-stone-900/55 text-[11px] text-white transition-colors hover:bg-red-600"
      >
        ×
      </button>
    </div>
  )
}

export default function ProofUploader({
  items,
  onAdd,
  onRemove,
  addLabel = '添加证明材料',
  hint = ''
}) {
  const inputRef = useRef(null)
  const [preview, setPreview] = useState(null)
  const [dragging, setDragging] = useState(false)

  const handleFiles = (files) => {
    const list = Array.from(files || [])
    if (list.length > 0) onAdd(list)
  }

  const handleChange = (event) => {
    handleFiles(event.target.files)
    event.target.value = ''
  }

  const handleDrop = (event) => {
    event.preventDefault()
    setDragging(false)
    handleFiles(event.dataTransfer?.files)
  }

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
    >
      <div
        className={`grid grid-cols-3 gap-2 rounded-2xl transition-colors ${
          dragging ? 'bg-primary-light/40 ring-2 ring-primary/30' : ''
        }`}
      >
        {items.map((item) => (
          <FileCard key={item.key} item={item} onOpen={setPreview} onRemove={onRemove} />
        ))}
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex h-full min-h-[104px] flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-primary/30 bg-white/60 text-primary transition-colors hover:border-primary/50 hover:bg-white"
        >
          <span className="text-lg leading-none">＋</span>
          <span className="text-[11px]">{dragging ? '松手即可上传' : addLabel}</span>
        </button>
      </div>

      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPT}
        onChange={handleChange}
        className="hidden"
      />

      {items.length === 0 ? (
        <div className="mt-2">
          <EmptyState
            size="sm"
            title="暂无证明材料"
            desc={hint || '可以把文件从微信或文件夹直接拖进来，AI 会自动识别图中的文字'}
          />
        </div>
      ) : (
        <p className="mt-1.5 text-[11px] text-stone-400">
          {hint || '支持图片、PDF、Word、Excel、PPT、压缩包等，个数不限；点击右上角 × 可以移除。'}
        </p>
      )}

      <ProofPreview proof={preview} onClose={() => setPreview(null)} />
    </div>
  )
}
