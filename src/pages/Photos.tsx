import { useEffect, useState } from 'react'
import { getPhoto, useThumb } from '../store'
import { useBack } from '../ui'

// 小图：先显示占位色块，读到再换成照片
export function Thumb({ id, src, size, onClick }: { id: string; src?: string; size: number | string; onClick?: () => void }) {
  const loaded = useThumb(src ? '' : id)
  const url = src ?? loaded
  const style = { width: size, height: typeof size === 'number' ? size : undefined, aspectRatio: '1' }
  // 没有点击动作时只是一张图，不做成按钮（避免按钮套按钮）
  if (!onClick) {
    return <span className="block shrink-0 overflow-hidden rounded-xl bg-lav-soft" style={style}>{url && <img src={url} alt="" className="size-full object-cover" />}</span>
  }
  return (
    <button
      type="button"
      aria-label="看照片"
      className="shrink-0 overflow-hidden rounded-xl bg-lav-soft"
      style={style}
      onClick={(e) => {
        e.stopPropagation()
        onClick?.()
      }}
    >
      {url && <img src={url} alt="" className="size-full object-cover" />}
    </button>
  )
}

// 全屏看大图，左右切换
export function PhotoViewer({ ids, start, onClose }: { ids: string[]; start: number; onClose: () => void }) {
  const [i, setI] = useState(start)
  const [full, setFull] = useState<Record<string, string>>({})
  const thumb = useThumb(ids[i])
  useBack(onClose)
  useEffect(() => {
    const id = ids[i]
    if (full[id]) return
    getPhoto(id).then((d) => d && setFull((f) => ({ ...f, [id]: d })))
  }, [i, ids, full])
  useEffect(() => {
    // 先接到按键并拦下来，Esc 只关看图，不会连后面的日记面板一起关掉
    const onKey = (e: KeyboardEvent) => {
      if (!['Escape', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return
      e.stopImmediatePropagation()
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowLeft') setI((x) => Math.max(0, x - 1))
      if (e.key === 'ArrowRight') setI((x) => Math.min(ids.length - 1, x + 1))
    }
    addEventListener('keydown', onKey, true)
    return () => removeEventListener('keydown', onKey, true)
  }, [ids.length, onClose])
  const url = full[ids[i]] ?? thumb
  const nav = 'absolute top-1/2 -translate-y-1/2 px-4 py-8 text-3xl text-white/80 disabled:opacity-0'
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/90" onClick={onClose}>
      {url && <img src={url} alt="" className="max-h-full max-w-full object-contain" />}
      <button aria-label="关闭" className="absolute top-4 right-4 p-3 text-2xl text-white/80" onClick={onClose}>×</button>
      <button aria-label="上一张" className={nav + ' left-0'} disabled={i === 0} onClick={(e) => { e.stopPropagation(); setI(i - 1) }}>‹</button>
      <button aria-label="下一张" className={nav + ' right-0'} disabled={i === ids.length - 1} onClick={(e) => { e.stopPropagation(); setI(i + 1) }}>›</button>
      {ids.length > 1 && <p className="absolute bottom-6 text-sm text-white/70">{i + 1} / {ids.length}</p>}
    </div>
  )
}
