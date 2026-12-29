import { useEffect, useRef, useState } from 'react'
import { applyDoneAt, folderStats, isDone, onlyTimeChanged, searchItems, setStatus, shownFilter, sortItems, subtitle } from '../lib/collections'
import { fromISO } from '../lib/dates'
import { formatMoney } from '../lib/finance'
import { reconcile } from '../lib/wellness'
import { addTask, deleteItem, newId, saveItem, useCollections, useFinanceSettings, useItems } from '../store'
import type { CollectionsSettings, Folder, Item, Target } from '../types'
import { card, chip, chipRow, input, label, Typed, useToday } from '../ui'
import { blankItem, FolderSheet, ItemSheet, type ItemPatch } from './CollectionSheets'
import { PhotoViewer, Thumb } from './Photos'
import TxSheet, { blankTx } from './TxSheet'

const fullDate = (s: string) => `${fromISO(s).getFullYear()}年${fromISO(s).getMonth() + 1}月${fromISO(s).getDate()}日`

function Stars({ value, onChange, size = 'text-base' }: { value: number | null; onChange?: (v: number | null) => void; size?: string }) {
  return (
    <span className={`inline-flex ${size}`} aria-label={value ? `${value} 星` : '还没打分'}>
      {[1, 2, 3, 4, 5].map((n) =>
        onChange ? (
          <button key={n} aria-label={`${n} 星`} aria-pressed={value === n} className={`px-0.5 ${value && n <= value ? 'text-star' : 'text-line'}`} onClick={() => onChange(value === n ? null : n)}>★</button>
        ) : (
          <span key={n} className={value && n <= value ? 'text-star' : 'text-line'}>★</span>
        ),
      )}
    </span>
  )
}

// 收藏夹格子里的一行字：两个状态的件数，或者没完成的总价
function folderText(f: Folder, items: Item[]) {
  const s = folderStats(f, items)
  if (!f.statuses.length) return `${s.total} 个`
  const first = `${f.statuses[0]} ${s.counts[f.statuses[0]]}`
  if (s.openPrice !== null) return `${first} · ${formatMoney(s.openPrice)}`
  const last = f.statuses[f.statuses.length - 1]
  return f.statuses.length > 1 ? `${first} · ${last} ${s.counts[last]}` : first
}

function ItemRow({ it, f, onOpen, showFolder }: { it: Item; f: Folder; onOpen: () => void; showFolder?: boolean }) {
  const sub = subtitle(f, it)
  return (
    <button className={card + ' mt-3 flex w-full gap-3 p-2.5 text-left'} onClick={onOpen}>
      {it.photos[0] ? <Thumb id={it.photos[0].id} size={56} /> : <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-lav-soft text-2xl">{f.emoji}</span>}
      <span className="min-w-0 flex-1 py-0.5">
        <span className="block break-words font-semibold">{showFolder && `${f.emoji} `}{it.title}</span>
        <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
          {sub && <span className="line-clamp-2 break-words">{sub}</span>}
          {it.status && <span className={`shrink-0 rounded-full px-2 py-px text-[11px] ${isDone(f, it.status) ? 'text-muted' : 'bg-lav-soft text-lav-deep'}`}>{isDone(f, it.status) && it.doneAt ? `${it.status} ${fromISO(it.doneAt).getMonth() + 1}月${fromISO(it.doneAt).getDate()}日` : it.status}</span>}
        </span>
        {it.rating && <Stars value={it.rating} size="text-xs" />}
        {it.review ? <span className="mt-0.5 line-clamp-2 text-xs">{it.review}</span> : it.notes.length > 0 && <span className="mt-0.5 line-clamp-2 break-words text-xs text-muted">📝 {it.notes.length} 条笔记 · {it.notes[0].text}</span>}
      </span>
    </button>
  )
}

function ItemCard({ it, f, onOpen }: { it: Item; f: Folder; onOpen: () => void }) {
  return (
    <button className={card + ' overflow-hidden text-left'} onClick={onOpen}>
      {it.photos[0] ? <Thumb id={it.photos[0].id} size="100%" /> : <span className="grid aspect-square w-full place-items-center bg-lav-soft text-4xl">{f.emoji}</span>}
      <span className="block px-3 py-2">
        <span className="line-clamp-2 break-words text-sm font-semibold">{it.title}</span>
        <span className="line-clamp-2 break-words text-[11px] text-muted">{[subtitle(f, it), it.status].filter(Boolean).join(' · ')}</span>
      </span>
    </button>
  )
}

function Detail({ it, f, today, onBack, onEdit, write, onPhoto }: {
  it: Item; f: Folder; today: string; onBack: () => void; onEdit: () => void; write: (next: Item) => void; onPhoto: (ids: string[], i: number) => void
}) {
  const [noteText, setNoteText] = useState('')
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)
  const change = (p: Partial<Item>) => write({ ...it, ...p, updatedAt: Date.now() })
  // 离开这一项（返回、换模块）时，还没点「记下」的笔记和正在改的笔记也存上
  const draft = useRef({ noteText, editing, it, change, today })
  draft.current = { noteText, editing, it, change, today }
  useEffect(
    () => () => {
      const d = draft.current
      let notes = d.it.notes
      const e = d.editing
      if (e && e.text.trim()) notes = notes.map((x) => (x.id === e.id ? { ...x, text: e.text.trim() } : x))
      if (d.noteText.trim()) notes = [{ id: newId(), date: d.today, text: d.noteText.trim() }, ...notes]
      if (notes !== d.it.notes) d.change({ notes })
    },
    [],
  )
  const values = f.fields.filter((x) => it.values[x.id] !== null && it.values[x.id] !== undefined && it.values[x.id] !== '')
  const ids = it.photos.map((p) => p.id)

  function addNote() {
    if (!noteText.trim()) return
    change({ notes: [{ id: newId(), date: today, text: noteText.trim() }, ...it.notes] })
    setNoteText('')
  }

  return (
    <>
      <button className="mt-10 text-sm text-muted" onClick={onBack}>‹ {f.emoji} {f.name}</button>
      {ids.length > 0 && (
        <div className="mt-3 grid grid-cols-3 gap-2">
          {ids.map((id, i) => <Thumb key={id} id={id} size="100%" onClick={() => onPhoto(ids, i)} />)}
        </div>
      )}
      <h1 className="mt-4 font-title text-4xl">{it.title}</h1>
      {subtitle(f, it) && <p className="mt-1 text-sm text-muted">{subtitle(f, it)}</p>}

      {f.statuses.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {f.statuses.map((s) => <button key={s} aria-pressed={it.status === s} className={chip(it.status === s)} onClick={() => { const n = setStatus(f, it, s, today); if (n !== it) write({ ...n, updatedAt: Date.now() }) }}>{s}</button>)}
        </div>
      )}
      {it.doneAt && <p className="mt-2 text-xs text-muted">{it.status} · {fullDate(it.doneAt)}</p>}

      <section className={card + ' mt-4 px-4 py-3'}>
        <p className={label}>评分 · 感想</p>
        <div className="mt-1"><Stars value={it.rating} onChange={(rating) => change({ rating })} size="text-2xl" /></div>
        <Typed value={it.review} onSave={(review) => change({ review })}>
          {(v, set, blur, focus) => (
            <textarea aria-label="感想" className={input + ' mt-2 leading-relaxed'} rows={Math.min(14, Math.max(3, v.split('\n').length + 1))} value={v} onChange={(e) => set(e.target.value)} onFocus={focus} onBlur={blur} placeholder="写下你的感想，不限字数…" />
          )}
        </Typed>
      </section>

      <section className={card + ' mt-3 px-4 py-3'}>
        <p className={label}>笔记 · {it.notes.length}</p>
        <div className="mt-2 flex gap-2">
          <textarea aria-label="新笔记" className={input} rows={2} value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="比如：第三章讲课题分离，很有道理" />
          <button className={chip(false) + ' shrink-0 self-end'} disabled={!noteText.trim()} onClick={addNote}>记下</button>
        </div>
        <ul className="mt-2 divide-y divide-line">
          {it.notes.map((n) => (
            <li key={n.id} className="py-2 text-sm">
              <p className="text-[11px] text-muted">{fullDate(n.date)}</p>
              {editing?.id === n.id ? (
                <>
                  <textarea aria-label="改笔记" className={input + ' mt-1'} rows={3} value={editing.text} onChange={(e) => setEditing({ ...editing, text: e.target.value })} />
                  <div className="mt-1 flex gap-3 text-xs">
                    <button className="text-lav-deep" disabled={!editing.text.trim()} onClick={() => { change({ notes: it.notes.map((x) => (x.id === n.id ? { ...x, text: editing.text.trim() } : x)) }); setEditing(null) }}>保存</button>
                    <button className="text-muted" onClick={() => setEditing(null)}>取消</button>
                    <button className="ml-auto text-muted" onClick={() => { if (confirm('删除这条笔记？（不会进回收站）')) { change({ notes: it.notes.filter((x) => x.id !== n.id) }); setEditing(null) } }}>删除</button>
                  </div>
                </>
              ) : (
                <button className="mt-0.5 block w-full text-left whitespace-pre-wrap" onClick={() => setEditing({ id: n.id, text: n.text })}>{n.text}</button>
              )}
            </li>
          ))}
        </ul>
      </section>

      {(values.length > 0 || it.link || it.tags.length > 0 || it.note) && (
        <section className={card + ' mt-3 space-y-1.5 px-4 py-3 text-sm'}>
          {values.map((x) => <p key={x.id}><span className="text-muted">{x.name}：</span>{x.price ? formatMoney(Number(it.values[x.id])) : x.type === 'date' ? fullDate(String(it.values[x.id])) : String(it.values[x.id])}</p>)}
          {it.link && <p className="break-all">🔗 <a className="text-lav-deep underline" href={/^https?:\/\//.test(it.link) ? it.link : `https://${it.link}`} target="_blank" rel="noreferrer">{it.link}</a></p>}
          {it.tags.length > 0 && <p className="text-lav-deep">{it.tags.map((t) => `#${t}`).join(' ')}</p>}
          {it.note && <p className="whitespace-pre-wrap text-muted">{it.note}</p>}
        </section>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button className={chip(false)} onClick={() => { addTask({ title: it.title }); alert('已经加到任务的收件箱') }}>✅ 加到任务</button>
        <button className={chip(false)} onClick={onEdit}>编辑</button>
        <button className="ml-auto text-sm text-muted" onClick={() => { if (confirm(`删除「${it.title}」和它的照片、笔记？30 天内可以在首页「回收站」还原。`)) { deleteItem(it); onBack() } }}>删除</button>
      </div>
    </>
  )
}

// 心愿单买了：打开记一笔（金额、名称自动填好）
function BuyTx({ it, price, today, onClose }: { it: Item; price: number; today: string; onClose: () => void }) {
  const settings = useFinanceSettings()
  if (!settings) return null
  const cat = settings.expenseCats.find((c) => c.name === '购物')?.name ?? null
  return <TxSheet tx={{ ...blankTx(settings, today), amount: price, category: cat, note: it.title }} settings={settings} today={today} onClose={onClose} />
}

export default function Collections({ target }: { target?: Target | null }) {
  const settings = useCollections()
  const items = useItems()
  const today = useToday()
  const [folderId, setFolderId] = useState<string | null>(target?.folderId ?? null)
  const [itemId, setItemId] = useState<string | null>(target?.id ?? null)
  const [filter, setFilter] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [showHidden, setShowHidden] = useState(false)
  const [editItem, setEditItem] = useState<Item | null>(null)
  const [editFolder, setEditFolder] = useState<Folder | 'new' | null>(null)
  const [buying, setBuying] = useState<{ it: Item; price: number } | null>(null)
  const [viewer, setViewer] = useState<{ ids: string[]; start: number } | null>(null)
  // 刚改的先显示，读回来一样了就拿掉（连续点星星、状态不会互相覆盖）
  const pending = useRef<Record<string, Item>>({})
  const [, rerender] = useState(0)

  if (!settings || !items) return <p className="pt-24 text-center text-muted">载入中…</p>
  const stored = Object.fromEntries(items.map((i) => [i.id, i]))
  pending.current = reconcile(pending.current, stored)
  const all = [...items.map((i) => pending.current[i.id] ?? i), ...Object.values(pending.current).filter((p) => !stored[p.id])]
  const folders = (settings as CollectionsSettings).folders
  const folderOf = (id: string) => folders.find((f) => f.id === id)
  const folder = folderId ? folderOf(folderId) : undefined
  const item = itemId ? all.find((i) => i.id === itemId) : undefined

  // 变成完成状态、有价格的（心愿单买了）：问要不要记一笔；新加的一项直接放在完成状态也问
  function afterSave(next: Item, before: Item | null) {
    const f = folderOf(next.folderId)
    if (!f || !isDone(f, next.status) || (before && isDone(f, before.status))) return
    const p = f.fields.find((x) => x.price)
    const price = p ? Number(next.values[p.id]) : 0
    if (price > 0 && confirm(`「${next.title}」买了，要记一笔支出吗？`)) setBuying({ it: next, price })
  }

  // 每次都从最新的内容改；只改了时间（比如再点一次已选的状态）就不写
  function write(next: Item) {
    const before = next.id ? (pending.current[next.id] ?? stored[next.id] ?? null) : null
    if (before && onlyTimeChanged(before, next)) return
    const saved = { ...next, id: saveItem(next, before ?? undefined) }
    pending.current[saved.id] = saved
    rerender((x) => x + 1)
    afterSave(saved, before)
  }

  // 编辑面板只交出它管的几样，合到最新的那一项上（感想、星星、笔记不会被盖掉）
  function saveFromSheet(base: Item, patch: ItemPatch) {
    const f = folderOf(base.folderId)!
    const latest = base.id ? (pending.current[base.id] ?? stored[base.id] ?? base) : base
    write(applyDoneAt(f, base.id ? latest : null, { ...latest, ...patch, createdAt: latest.createdAt || Date.now(), updatedAt: Date.now() }, today))
  }

  const sheets = (
    <>
      {editItem && folderOf(editItem.folderId) && (
        <ItemSheet key={editItem.id || 'new'} item={editItem} folder={folderOf(editItem.folderId)!} items={all} onSave={(patch) => saveFromSheet(editItem, patch)} onClose={() => setEditItem(null)} />
      )}
      {editFolder && (
        <FolderSheet key={editFolder === 'new' ? 'new' : editFolder.id} folder={editFolder === 'new' ? null : editFolder} settings={settings} items={all} today={today} onDeleted={() => { setEditFolder(null); setFolderId(null) }} onClose={() => setEditFolder(null)} />
      )}
      {buying && <BuyTx it={buying.it} price={buying.price} today={today} onClose={() => setBuying(null)} />}
      {viewer && <PhotoViewer ids={viewer.ids} start={viewer.start} onClose={() => setViewer(null)} />}
    </>
  )

  if (item && folder) {
    return (
      <>
        <Detail key={item.id} it={item} f={folder} today={today} onBack={() => setItemId(null)} onEdit={() => setEditItem(item)} write={write} onPhoto={(ids, start) => setViewer({ ids, start })} />
        {sheets}
      </>
    )
  }

  if (folder) {
    const mine = sortItems(folder, all.filter((i) => i.folderId === folder.id))
    const active = shownFilter(folder, filter) // 筛选的状态被改名或删掉了就当成「全部」
    const shown = active === null ? mine : mine.filter((i) => i.status === active)
    const stats = folderStats(folder, all)
    const open = (i: Item) => setItemId(i.id)
    return (
      <>
        <div className="mt-10 flex items-center">
          <button className="text-sm text-muted" onClick={() => { setFolderId(null); setFilter(null) }}>‹ 收藏</button>
          <button className="ml-auto text-sm text-lav-deep" onClick={() => setEditFolder(folder)}>编辑收藏夹</button>
        </div>
        <h1 className="mt-2 font-title text-5xl">{folder.emoji} {folder.name}</h1>
        {stats.openPrice !== null && stats.openPrice > 0 && <p className="mt-1 text-sm text-muted">还没买的加起来 {formatMoney(stats.openPrice)}</p>}
        {folder.statuses.length > 0 && (
          <nav className={chipRow}>
            <button aria-pressed={active === null} className={chip(active === null)} onClick={() => setFilter(null)}>全部 <span className="opacity-70">{stats.total}</span></button>
            {folder.statuses.map((s) => <button key={s} aria-pressed={active === s} className={chip(active === s)} onClick={() => setFilter(active === s ? null : s)}>{s} <span className="opacity-70">{stats.counts[s]}</span></button>)}
          </nav>
        )}
        <button className="mt-3 w-full rounded-full bg-btn py-3 text-on-btn active:opacity-80" onClick={() => setEditItem({ ...blankItem(folder), status: active ?? folder.statuses[0] ?? null })}>＋ 加一项</button>
        {shown.length === 0 && <p className="mt-10 text-center font-title text-xl text-muted">还没有，加第一个吧</p>}
        {folder.layout === 'grid' ? (
          <div className="mt-3 grid grid-cols-2 gap-3">{shown.map((i) => <ItemCard key={i.id} it={i} f={folder} onOpen={() => open(i)} />)}</div>
        ) : (
          shown.map((i) => <ItemRow key={i.id} it={i} f={folder} onOpen={() => open(i)} />)
        )}
        {sheets}
      </>
    )
  }

  const visible = folders.filter((f) => !f.hidden)
  const hidden = folders.filter((f) => f.hidden)
  const results = searchItems(all, folders, query)

  return (
    <>
      <header className="pt-10">
        <p className={label}>COLLECTIONS</p>
        <h1 className="mt-1 font-title text-5xl">收藏</h1>
      </header>
      <div className={card + ' mt-5 flex items-center gap-2 px-4 py-2.5'}>
        <span className="text-muted">🔍</span>
        <input aria-label="搜全部收藏" className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜全部收藏…" />
      </div>

      {query.trim() ? (
        <>
          <p className="mt-4 px-1 text-sm text-muted">找到 {results.length} 项</p>
          {results.map((i) => {
            const f = folderOf(i.folderId)
            return f && <ItemRow key={i.id} it={i} f={f} showFolder onOpen={() => { setFolderId(f.id); setItemId(i.id) }} />
          })}
        </>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3">
            {[...visible, ...(showHidden ? hidden : [])].map((f) => (
              <button key={f.id} className={card + ` flex min-h-24 flex-col items-start px-4 py-3 text-left ${f.hidden ? '*:opacity-60' : ''}`} onClick={() => setFolderId(f.id)}>
                <span className="text-xl">{f.emoji}</span>
                <span className="mt-0.5 font-semibold">{f.name}</span>
                <span className="mt-auto pt-1 text-xs text-muted">{folderText(f, all)}</span>
              </button>
            ))}
            <button className="flex min-h-24 items-center justify-center rounded-3xl border-2 border-dashed border-lav-edge text-lav-deep" onClick={() => setEditFolder('new')}>＋ 新收藏夹</button>
          </div>
          {hidden.length > 0 && (
            <button className="mt-5 block w-full text-center text-sm text-muted" onClick={() => setShowHidden(!showHidden)}>{showHidden ? '收起隐藏的收藏夹' : `显示隐藏的收藏夹（${hidden.length}）`}</button>
          )}
        </>
      )}
      {sheets}
    </>
  )
}
