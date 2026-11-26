import { useState } from 'react'
import { ageText, shown, type TrashRow } from '../lib/trash'
import { noteError, purgeTrash, restoreFromTrash, useTrash } from '../store'
import { card, Sheet } from '../ui'

// 回收站：删掉的东西放 30 天，可以还原；规则在 lib/trash 和 store/trash
export default function TrashSheet({ onClose }: { onClose: () => void }) {
  const trash = useTrash()
  const [picked, setPicked] = useState<TrashRow | null>(null)
  const [busy, setBusy] = useState(false)
  const now = Date.now()
  const rows = trash ? shown(trash.rows) : []

  // 永久删除要连网；没网时说清楚
  async function purge(list: TrashRow[], ask: string) {
    if (!trash || !confirm(ask)) return
    setBusy(true)
    try {
      await purgeTrash(list, true, trash)
      setPicked(null)
    } catch (e) {
      // 原本的错误记在同步状态面板；跟人说的是要怎么办
      noteError('永久删除', e as Error)
      alert('永久删除没有成功：要连网，网络不稳时等一下再试。')
    } finally {
      setBusy(false)
    }
  }
  const restore = (r: TrashRow) => {
    if (trash) restoreFromTrash(r, trash)
    setPicked(null)
  }

  return (
    <Sheet title="回收站" onClose={onClose}>
      <p className="-mt-2 text-sm leading-relaxed text-muted">删掉的东西放在这里 30 天，之后自动永久删除（照片也一起删）。点「还原」放回原来的地方；永久删除要连网。</p>
      {!trash ? (
        <p className="py-8 text-center text-sm text-muted">载入中…</p>
      ) : rows.length ? (
        <>
          <ul className={card + ' mt-4 divide-y divide-line px-4'}>
            {rows.map((r) => {
              const age = ageText(r.deletedAt, now)
              return (
                <li key={r.key} className="flex items-center gap-3 py-2.5">
                  <button className="flex min-w-0 flex-1 items-center gap-3 text-left active:opacity-60" onClick={() => setPicked(r)}>
                    <span className="w-6 shrink-0 text-center text-lg">{r.emoji}</span>
                    <span className="min-w-0">
                      <span className="block break-words">{r.title || '（没有名称）'}</span>
                      <span className={`line-clamp-2 break-words text-xs ${age.startsWith('还剩') || age.startsWith('马上') ? 'text-note' : 'text-muted'}`}>{r.note} · {age}</span>
                    </span>
                  </button>
                  <button className="shrink-0 rounded-full bg-lav-soft px-3 py-1.5 text-sm text-lav-deep active:opacity-70" onClick={() => restore(r)}>还原</button>
                </li>
              )
            })}
          </ul>
          <button
            className="mx-auto mt-4 block rounded-full border border-line px-5 py-2 text-sm text-muted disabled:opacity-50"
            disabled={busy}
            onClick={() => purge(trash.rows, `永久删除回收站里的 ${rows.length} 项（包括照片）？删了就找不回来。`)}
          >
            {busy ? '删除中…' : '清空回收站'}
          </button>
        </>
      ) : (
        <p className="py-8 text-center text-sm text-muted">回收站是空的</p>
      )}

      {picked && (
        <Sheet title={picked.title || '（没有名称）'} onClose={() => setPicked(null)}>
          <p className="-mt-2 text-sm text-muted">{picked.note} · {ageText(picked.deletedAt, now)}</p>
          <div className="mt-5 flex gap-3 pb-2">
            <button className="flex-1 rounded-full bg-btn py-2.5 text-on-btn active:opacity-80" onClick={() => restore(picked)}>还原</button>
            <button className="flex-1 rounded-full border border-line py-2.5 text-muted disabled:opacity-50" disabled={busy} onClick={() => purge([picked], `永久删除「${picked.title}」${picked.photos.length ? '和它的照片' : ''}？删了就找不回来。`)}>
              {busy ? '删除中…' : '永久删除'}
            </button>
          </div>
        </Sheet>
      )}
    </Sheet>
  )
}
