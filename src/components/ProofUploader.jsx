import { useRef, useState } from 'react'
import ProofPreview, { isImageProof, proofSrc } from './ProofPreview.jsx'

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
  max = 6,
  addLabel = '添加证明材料',
  hint = ''
}) {
  const inputRef = useRef(null)
  const [preview, setPreview] = useState(null)

  const handleChange = (event) => {
    const files = Array.from(event.target.files || [])
    if (files.length > 0) onAdd(files)
    event.target.value = ''
  }

  return (
    <div>
      <div className="grid grid-cols-3 gap-2">
        {items.map((item) => (
          <FileCard key={item.key} item={item} onOpen={setPreview} onRemove={onRemove} />
        ))}
        {items.length < max && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex h-full min-h-[104px] flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-primary/30 bg-white/60 text-primary transition-colors hover:border-primary/50 hover:bg-white"
          >
            <span className="text-lg leading-none">＋</span>
            <span className="text-[11px]">{addLabel}</span>
          </button>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx"
        onChange={handleChange}
        className="hidden"
      />

      <p className="mt-1.5 text-[11px] text-stone-400">
        {hint || `最多 ${max} 份，单份不超过 5MB；点击右上角 × 可以移除或更换。`}
      </p>

      <ProofPreview proof={preview} onClose={() => setPreview(null)} />
    </div>
  )
}
