import { useState, type ReactNode } from 'react'
import { parseNumberField, parseOptions, remapItem } from '../lib/collections'
import { parseMoney } from '../lib/finance'
import { tagSuggestions, withPendingTag } from '../lib/journal'
import { compressImage } from '../lib/photo'
import { sameValue } from '../lib/wellness'
import { deleteFolderItems, deletePhotos, newId, saveCollections, saveItem, savePhoto } from '../store'

export type ItemPatch = Pick<Item, 'title' | 'status' | 'values' | 'photos' | 'link' | 'tags' | 'note'>
import type { CField, CollectionsSettings, FieldType, Folder, Item } from '../types'
import { btn, chip, EmojiInput, input, label, Sheet } from '../ui'
import { Thumb } from './Photos'

const MAX_PHOTOS = 4

function Field({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="mt-4">
      <p className={label + ' mb-2'}>{name}</p>
      {children}
    </div>
  )
}

export const blankItem = (f: Folder): Item => ({
  id: '', folderId: f.id, title: '', status: f.statuses[0] ?? null, values: {}, photos: [], link: '', tags: [], note: '', rating: null, review: '', notes: [],
  doneAt: null, createdAt: 0, updatedAt: 0,
})

type Pending = { id: string; full: string; thumb: string; bytes: number }

// 新建 / 修改一项（名称、状态、栏位、照片、链接、标签、备注）；感想和笔记在详情页写。
// 保存时只交出这几样，由收藏页合到最新的那一项上（别的地方刚改的感想、星星不会被盖掉）
export function ItemSheet({ item, folder, items, onSave, onClose }: {
  item: Item; folder: Folder; items: Item[]; onSave: (patch: ItemPatch) => void; onClose: () => void
}) {
  const [f, setF] = useState(item)
  // 数字栏位用文字框编辑（打得了小数点），保存时才换成数字；价格是 RM，保存时换成「分」
  const textOf = (x: CField) => {
    const v = item.values[x.id]
    return v === null || v === undefined ? '' : String(x.price && typeof v === 'number' ? v / 100 : v)
  }
  const [initialNums] = useState<Record<string, string>>(() => Object.fromEntries(folder.fields.filter((x) => x.type === 'number').map((x) => [x.id, textOf(x)])))
  const [nums, setNums] = useState(initialNums)
  const [pending, setPending] = useState<Pending[]>([])
  const [removed, setRemoved] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [tagText, setTagText] = useState('')
  const set = (p: Partial<Item>) => setF({ ...f, ...p })
  const setValue = (id: string, v: string | number | null) => set({ values: { ...f.values, [id]: v } })
  const known = tagSuggestions(items)
  const priceIds = new Set(folder.fields.filter((x) => x.price).map((x) => x.id))
  const badNumber = Object.entries(nums).some(([id, s]) => s.trim() !== '' && (priceIds.has(id) ? parseMoney(s) === null : parseNumberField(s) === 'invalid'))
  const ok = !!f.title.trim() && !busy && !badNumber
  const count = f.photos.length + pending.length

  async function addPhotos(files: FileList | null) {
    if (!files) return
    const room = MAX_PHOTOS - count
    if (files.length > room) alert(`每项最多 ${MAX_PHOTOS} 张，多出来的 ${files.length - room} 张没有加`)
    setBusy(true)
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

  function close() {
    if ((!sameValue(f, item) || !sameValue(nums, initialNums) || pending.length || removed.length || tagText.trim()) && !confirm('还没保存，确定不要了吗？')) return
    onClose()
  }

  function save() {
    if (!ok) return
    for (const p of pending) savePhoto(p.id, p.full, p.thumb)
    deletePhotos(removed)
    const values = { ...f.values }
    for (const [id, s] of Object.entries(nums)) {
      const n = priceIds.has(id) ? parseMoney(s) : parseNumberField(s)
      values[id] = s.trim() && n !== 'invalid' ? n : null
    }
    onSave({
      title: f.title.trim(), status: f.status, values, link: f.link.trim(), note: f.note.trim(), tags: withPendingTag(f.tags, tagText, known),
      photos: [...f.photos, ...pending.map(({ id, bytes }) => ({ id, bytes }))],
    })
    onClose()
  }

  return (
    <Sheet title={item.id ? '修改' : `加到「${folder.name}」`} onClose={close}>
      <input className={input + ' font-serif text-xl'} value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="名称" />

      {folder.statuses.length > 0 && (
        <Field name="状态">
          <div className="flex flex-wrap gap-2">
            {folder.statuses.map((s) => <button key={s} aria-pressed={f.status === s} className={chip(f.status === s)} onClick={() => set({ status: s })}>{s}</button>)}
          </div>
        </Field>
      )}

      {folder.fields.map((x) => (
        <Field key={x.id} name={x.name + (x.price ? '（RM）' : '')}>
          {x.type === 'select' ? (
            <div className="flex flex-wrap gap-2">
              {(x.options ?? []).map((o) => (
                <button key={o} aria-pressed={f.values[x.id] === o} className={chip(f.values[x.id] === o)} onClick={() => setValue(x.id, f.values[x.id] === o ? null : o)}>{o}</button>
              ))}
            </div>
          ) : x.type === 'number' ? (
            <input aria-label={x.name} className={input} inputMode="decimal" value={nums[x.id] ?? ''} onChange={(e) => setNums({ ...nums, [x.id]: e.target.value })} />
          ) : (
            <input
              aria-label={x.name}
              className={input}
              type={x.type === 'date' ? 'date' : 'text'}
              value={f.values[x.id] === null || f.values[x.id] === undefined ? '' : String(f.values[x.id])}
              onChange={(e) => setValue(x.id, e.target.value || null)}
            />
          )}
        </Field>
      ))}
      {badNumber && <p className="mt-1 text-xs text-[#b4474f]">数字格式不对（价格最多两位小数）</p>}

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

      <Field name="链接">
        <input className={input} type="url" inputMode="url" value={f.link} onChange={(e) => set({ link: e.target.value })} placeholder="https://…（可以不填）" />
      </Field>

      <Field name="标签">
        <div className="flex flex-wrap gap-2">
          {f.tags.map((t) => <button key={t} className={chip(true)} onClick={() => set({ tags: f.tags.filter((x) => x !== t) })}>#{t} ×</button>)}
          {known.filter((t) => !f.tags.includes(t)).slice(0, 8).map((t) => <button key={t} className={chip(false)} onClick={() => set({ tags: withPendingTag(f.tags, t, known) })}>#{t}</button>)}
        </div>
        <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); set({ tags: withPendingTag(f.tags, tagText, known) }); setTagText('') }}>
          <input className={input} value={tagText} onChange={(e) => setTagText(e.target.value)} placeholder="新标签" enterKeyHint="done" />
          <button className={chip(false) + ' shrink-0'} disabled={!tagText.trim()}>添加</button>
        </form>
      </Field>

      <Field name="备注">
        <textarea className={input} rows={2} value={f.note} onChange={(e) => set({ note: e.target.value })} />
      </Field>

      <button className={btn + ' mt-6 w-full'} disabled={!ok} onClick={save}>{busy ? '照片处理中…' : '保存'}</button>
    </Sheet>
  )
}

const TYPES: [FieldType, string][] = [['text', '文字'], ['number', '数字'], ['date', '日期'], ['select', '选项']]

type StatusRow = { orig: string | null; name: string }

// 新建 / 修改收藏夹：emoji、名称、状态（可以没有）、自己的栏位、排法；隐藏、删除
export function FolderSheet({ folder, settings, items, today, onDeleted, onClose }: {
  folder: Folder | null; settings: CollectionsSettings; items: Item[]; today: string; onDeleted: () => void; onClose: () => void
}) {
  const [f, setF] = useState<Folder>(folder ?? { id: '', name: '', emoji: '📁', statuses: [], fields: [], layout: 'list', hidden: false, createdAt: 0 })
  const [rows, setRows] = useState<StatusRow[]>(() => (folder?.statuses ?? ['想要', '完成']).map((s) => ({ orig: folder ? s : null, name: s })))
  const [optionText, setOptionText] = useState<Record<string, string>>(() => Object.fromEntries((folder?.fields ?? []).map((x) => [x.id, (x.options ?? []).join('、')])))
  const set = (p: Partial<Folder>) => setF({ ...f, ...p })
  const names = rows.map((r) => r.name.trim()).filter(Boolean)
  const ok = !!f.name.trim() && new Set(names).size === names.length && f.fields.every((x) => x.name.trim())

  const moveIn = <T,>(list: T[], i: number, d: -1 | 1) => {
    const l = [...list]
    ;[l[i], l[i + d]] = [l[i + d], l[i]]
    return l
  }
  const setFieldAt = (i: number, p: Partial<CField>) => set({ fields: f.fields.map((x, j) => (j === i ? { ...x, ...p } : x)) })

  function save() {
    if (!ok) return
    const statuses = rows.filter((r) => r.name.trim()).map((r) => r.name.trim())
    const fields: CField[] = f.fields.map((x) => {
      const out: CField = { id: x.id, name: x.name.trim(), type: x.type }
      if (x.type === 'select') out.options = parseOptions(optionText[x.id] ?? '')
      if (x.type === 'number' && x.price) out.price = true
      return out
    })
    const next: Folder = { ...f, name: f.name.trim(), statuses, fields, id: f.id || newId(), createdAt: f.createdAt || Date.now() }
    saveCollections({ folders: folder ? settings.folders.map((x) => (x.id === folder.id ? next : x)) : [...settings.folders, next] })
    // 里面的东西跟着改：状态改名 / 删掉 / 调顺序、完成日期、价格开关换算、栏位换了类型
    if (folder) {
      const renamed = new Map(rows.filter((r) => r.orig && r.name.trim() && r.orig !== r.name.trim()).map((r) => [r.orig!, r.name.trim()]))
      for (const it of items.filter((i) => i.folderId === folder.id)) {
        const changed = remapItem(folder, next, renamed, it, today)
        if (changed) saveItem({ ...changed, updatedAt: Date.now() }, it)
      }
    }
    onClose()
  }

  function remove() {
    if (!folder) return
    const n = items.filter((i) => i.folderId === folder.id).length
    if (!confirm(`删除「${folder.name}」${n ? `和里面的 ${n} 项（包括照片）` : ''}？删除后找不回来。`)) return
    deleteFolderItems(items, folder.id)
    saveCollections({ folders: settings.folders.filter((x) => x.id !== folder.id) })
    onDeleted()
  }

  const small = 'grid size-8 shrink-0 place-items-center rounded-full text-muted disabled:opacity-20'

  return (
    <Sheet title={folder ? '修改收藏夹' : '新收藏夹'} onClose={onClose}>
      <div className="flex items-center gap-3">
        <EmojiInput value={f.emoji} onChange={(emoji) => set({ emoji })} />
        <input className={input} value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="名称，比如 酒" />
      </div>

      <Field name="状态（最后一个算完成；也可以不要）">
        <div className="space-y-2">
          {rows.map((r, i) => (
            <div key={i} className="flex items-center gap-1">
              <input className={input} value={r.name} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder={`第 ${i + 1} 个状态`} />
              <button aria-label="上移" className={small} disabled={i === 0} onClick={() => setRows(moveIn(rows, i, -1))}>↑</button>
              <button aria-label="下移" className={small} disabled={i === rows.length - 1} onClick={() => setRows(moveIn(rows, i, 1))}>↓</button>
              <button aria-label="删除这个状态" className={small} onClick={() => setRows(rows.filter((_, j) => j !== i))}>×</button>
            </div>
          ))}
        </div>
        <button className="mt-2 rounded-full bg-lav-soft px-3 py-1 text-sm text-lav-deep" onClick={() => setRows([...rows, { orig: null, name: '' }])}>＋ 加一个状态</button>
        {new Set(names).size !== names.length && <p className="mt-1 text-xs text-[#b4474f]">有两个状态名字一样</p>}
      </Field>

      <Field name="自己的栏位">
        <div className="space-y-3">
          {f.fields.map((x, i) => (
            <div key={x.id} className="rounded-2xl border border-line p-2.5">
              <div className="flex items-center gap-1">
                <input className={input} value={x.name} onChange={(e) => setFieldAt(i, { name: e.target.value })} placeholder="栏位名称，比如 产区" />
                <button aria-label="上移" className={small} disabled={i === 0} onClick={() => set({ fields: moveIn(f.fields, i, -1) })}>↑</button>
                <button aria-label="下移" className={small} disabled={i === f.fields.length - 1} onClick={() => set({ fields: moveIn(f.fields, i, 1) })}>↓</button>
                <button aria-label="删除这个栏位" className={small} onClick={() => set({ fields: f.fields.filter((_, j) => j !== i) })}>×</button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {TYPES.map(([t, n]) => <button key={t} aria-pressed={x.type === t} className={chip(x.type === t) + ' px-3! py-1! text-xs'} onClick={() => x.type !== t && setFieldAt(i, { type: t, price: undefined })}>{n}</button>)}
              </div>
              {x.type === 'select' && <input className={input + ' mt-2'} value={optionText[x.id] ?? ''} onChange={(e) => setOptionText({ ...optionText, [x.id]: e.target.value })} placeholder="选项，用顿号隔开：便宜、中等、贵" />}
              {x.type === 'number' && (
                <label className="mt-2 flex items-center gap-2 text-sm text-muted">
                  <input type="checkbox" checked={!!x.price} onChange={(e) => setFieldAt(i, { price: e.target.checked || undefined })} />这是价格（RM，会算总价）
                </label>
              )}
            </div>
          ))}
        </div>
        <button className="mt-2 rounded-full bg-lav-soft px-3 py-1 text-sm text-lav-deep" onClick={() => set({ fields: [...f.fields, { id: newId(), name: '', type: 'text' }] })}>＋ 加一个栏位</button>
        <p className="mt-2 text-xs text-muted">名称、照片、链接、标签、备注、星星、感想、笔记每个收藏夹都自带</p>
      </Field>

      <Field name="排法">
        <div className="flex gap-2">
          <button aria-pressed={f.layout === 'list'} className={chip(f.layout === 'list')} onClick={() => set({ layout: 'list' })}>列表</button>
          <button aria-pressed={f.layout === 'grid'} className={chip(f.layout === 'grid')} onClick={() => set({ layout: 'grid' })}>大图格子</button>
        </div>
      </Field>

      {folder && (
        <Field name="在收藏首页">
          <div className="flex gap-2">
            <button aria-pressed={!f.hidden} className={chip(!f.hidden)} onClick={() => set({ hidden: false })}>显示</button>
            <button aria-pressed={f.hidden} className={chip(f.hidden)} onClick={() => set({ hidden: true })}>隐藏</button>
          </div>
        </Field>
      )}

      <div className="mt-6 flex items-center gap-4">
        {folder && <button className="text-sm text-muted" onClick={remove}>删除</button>}
        <button className={btn + ' flex-1'} disabled={!ok} onClick={save}>保存</button>
      </div>
    </Sheet>
  )
}
