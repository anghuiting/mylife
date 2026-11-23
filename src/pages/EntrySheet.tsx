import { useState, type ReactNode } from 'react'
import { addDays } from '../lib/dates'
import { entryChanged, hasContent, MOODS, tagSuggestions, TYPES, withPendingTag } from '../lib/journal'
import { compressImage } from '../lib/photo'
import { deletePhotos, newId, saveEntry, savePhoto } from '../store'
import type { Entry, JournalType, Mood } from '../types'
import { btn, chip, input, label, Sheet } from '../ui'
import { Thumb } from './Photos'
import { DatePick } from './TaskSheet'

const MAX_PHOTOS = 4

type Pending = { id: string; full: string; thumb: string; bytes: number }

export function blankEntry(today: string): Entry {
  return { id: '', type: 'diary', date: today, mood: null, title: '', body: '', items: ['', '', ''], photos: [], tags: [], place: '', createdAt: 0, updatedAt: 0 }
}

function Field({ name, children }: { name?: string; children: ReactNode }) {
  return (
    <div className="mt-4">
      {name && <p className={label + ' mb-2'}>{name}</p>}
      {children}
    </div>
  )
}

// 写日记 / 改日记；取消时什么都不写，新加的照片也不会存
export default function EntrySheet({ entry, entries, today, onClose }: { entry: Entry; entries: Entry[]; today: string; onClose: () => void }) {
  const [initial] = useState<Entry>(() => ({ ...entry, items: entry.items.length === 3 ? entry.items : ['', '', ''] }))
  const [f, setF] = useState(initial)
  const [pending, setPending] = useState<Pending[]>([])
  const [removed, setRemoved] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [tagText, setTagText] = useState('')
  const set = (p: Partial<Entry>) => setF({ ...f, ...p })
  const known = tagSuggestions(entries)
  const count = f.photos.length + pending.length
  const clean: Entry = { ...f, title: f.title.trim(), place: f.place.trim(), body: f.type === 'gratitude' ? '' : f.body, items: f.type === 'gratitude' ? f.items.map((s) => s.trim()) : [] }
  const ok = hasContent(clean) && !busy

  async function addPhotos(files: FileList | null) {
    if (!files) return
    setBusy(true)
    const room = MAX_PHOTOS - count
    if (files.length > room) alert(`每篇最多 ${MAX_PHOTOS} 张，多出来的 ${files.length - room} 张没有加`)
    const added: Pending[] = []
    for (const file of [...files].slice(0, room)) {
      try {
        added.push({ id: newId(), ...(await compressImage(file)) })
      } catch {
        alert('这张照片处理不了，换一张试试')
      }
    }
    setPending((p) => [...p, ...added])
    setBusy(false)
  }

  function removePhoto(id: string) {
    if (pending.some((p) => p.id === id)) setPending(pending.filter((p) => p.id !== id))
    else {
      setRemoved([...removed, id])
      set({ photos: f.photos.filter((p) => p.id !== id) })
    }
  }

  function addTag(s: string) {
    set({ tags: withPendingTag(f.tags, s, known) })
    setTagText('')
  }

  // 点面板外面、按 Esc 关掉时：改过就先问，免得一篇日记不小心没了
  function close() {
    if (entryChanged(initial, f, pending.length, removed.length) || tagText.trim()) {
      if (!confirm('这篇还没保存，确定不要了吗？')) return
    }
    onClose()
  }

  function save() {
    if (!ok) return
    for (const p of pending) savePhoto(p.id, p.full, p.thumb)
    deletePhotos(removed)
    const now = Date.now()
    saveEntry({ ...clean, tags: withPendingTag(f.tags, tagText, known), photos: [...f.photos, ...pending.map(({ id, bytes }) => ({ id, bytes }))], createdAt: f.createdAt || now, updatedAt: now }, entry.id ? entry : undefined)
    onClose()
  }

  const yesterday = addDays(today, -1)

  return (
    <Sheet onClose={close}>
      <div className="flex flex-wrap gap-2">
        {TYPES.map(([t, name]) => (
          <button key={t} className={chip(f.type === t)} onClick={() => set({ type: t as JournalType })}>{name}</button>
        ))}
      </div>

      <Field name="心情">
        <div className="flex justify-between">
          {MOODS.map((m, i) => (
            <button
              key={m.name}
              aria-pressed={f.mood === i + 1}
              className={`flex w-14 flex-col items-center gap-0.5 rounded-2xl py-1.5 text-[11px] ${f.mood === i + 1 ? 'bg-lav-soft text-lav-deep outline-2 outline-lav' : 'text-muted'}`}
              onClick={() => set({ mood: f.mood === i + 1 ? null : ((i + 1) as Mood) })}
            >
              <span className="text-2xl">{m.emoji}</span>
              {m.name}
            </button>
          ))}
        </div>
      </Field>

      <Field>
        <input className={input + ' font-serif text-xl'} value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="标题（可以不写）" />
      </Field>

      {f.type === 'gratitude' ? (
        <Field name="今天感恩的事">
          <div className="space-y-2">
            {f.items.map((s, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="w-4 text-muted">{i + 1}.</span>
                <input className={input} value={s} onChange={(e) => set({ items: f.items.map((x, j) => (j === i ? e.target.value : x)) })} />
              </div>
            ))}
          </div>
        </Field>
      ) : (
        <Field>
          {f.type === 'reflection' && <p className="mb-2 text-sm text-muted">今天学到了什么？下次想怎么改进？</p>}
          <textarea
            className={input + ' leading-relaxed'}
            rows={f.type === 'note' ? 3 : 6}
            value={f.body}
            onChange={(e) => set({ body: e.target.value })}
            placeholder={f.type === 'note' ? '随手记一下…' : '今天发生了什么…'}
          />
        </Field>
      )}

      <Field name={`照片 · ${count}/${MAX_PHOTOS}`}>
        <div className="flex flex-wrap gap-2">
          {[...f.photos.map((p) => ({ id: p.id, src: undefined })), ...pending.map((p) => ({ id: p.id, src: p.thumb }))].map((p) => (
            <span key={p.id} className="relative">
              <Thumb id={p.id} src={p.src} size={70} />
              <button aria-label="移除照片" className="absolute -top-1.5 -right-1.5 grid size-6 place-items-center rounded-full bg-ink text-sm text-white" onClick={() => removePhoto(p.id)}>×</button>
            </span>
          ))}
          {count < MAX_PHOTOS && (
            <label className="grid size-[70px] cursor-pointer place-items-center rounded-xl border-2 border-dashed border-lav text-center text-xs text-lav-deep">
              {busy ? '处理中…' : <span>＋<br />加照片</span>}
              <input type="file" accept="image/*" multiple className="hidden" disabled={busy} onChange={(e) => { addPhotos(e.target.files); e.target.value = '' }} />
            </label>
          )}
        </div>
      </Field>

      <Field name="标签">
        <div className="flex flex-wrap gap-2">
          {f.tags.map((t) => (
            <button key={t} className={chip(true)} onClick={() => set({ tags: f.tags.filter((x) => x !== t) })}>#{t} ×</button>
          ))}
          {known.filter((t) => !f.tags.includes(t)).slice(0, 8).map((t) => (
            <button key={t} className={chip(false)} onClick={() => addTag(t)}>#{t}</button>
          ))}
        </div>
        <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); addTag(tagText) }}>
          <input className={input} value={tagText} onChange={(e) => setTagText(e.target.value)} placeholder="新标签" enterKeyHint="done" />
          <button className={chip(false) + ' shrink-0'} disabled={!tagText.trim()}>添加</button>
        </form>
      </Field>

      <Field name="地点 · 日期">
        <input className={input} value={f.place} onChange={(e) => set({ place: e.target.value })} placeholder="📍 比如 吉隆坡（可以不写）" />
        <div className="mt-2 flex flex-wrap gap-2">
          <button className={chip(f.date === today)} onClick={() => set({ date: today })}>今天</button>
          <button className={chip(f.date === yesterday)} onClick={() => set({ date: yesterday })}>昨天</button>
          <DatePick value={f.date} on={f.date !== today && f.date !== yesterday} today={today} onPick={(date) => set({ date })} />
        </div>
      </Field>

      <button className={btn + ' mt-6 w-full'} disabled={!ok} onClick={save}>{busy ? '照片处理中…' : '保存'}</button>
    </Sheet>
  )
}
