import type { CField, CollectionsSettings, Folder, Item } from '../types'
import { fromISO } from './dates'
import { formatMoney } from './finance'
import { sameValue } from './wellness'

// 规则见 docs/2026-11-23-collections-design.md

const field = (id: string, name: string, type: CField['type'], extra: Partial<CField> = {}): CField => ({ id, name, type, ...extra })
const folder = (id: string, emoji: string, name: string, statuses: string[], fields: CField[], layout: Folder['layout'] = 'list', i = 0): Folder => ({
  id, emoji, name, statuses, fields, layout, hidden: false, createdAt: i,
})

// 删收藏夹：从 folders 搬到 deletedFolders（回收站里同一个 id 的旧记录先拿掉，不会有两份）
export function deleteFolderLists(c: CollectionsSettings, folder: Folder, at: number) {
  return { folders: c.folders.filter((f) => f.id !== folder.id), deletedFolders: [...(c.deletedFolders ?? []).filter((f) => f.id !== folder.id), { ...folder, deletedAt: at }] }
}

// 还原收藏夹：从 deletedFolders 搬回 folders（folders 里已经有了就不再加）；回收站里没有就是 null
export function folderBackLists(c: CollectionsSettings, id: string) {
  const f = (c.deletedFolders ?? []).find((x) => x.id === id)
  if (!f) return null
  const { deletedAt: _, ...folder } = f
  return { folders: c.folders.some((x) => x.id === id) ? c.folders : [...c.folders, folder], deletedFolders: c.deletedFolders!.filter((x) => x.id !== id) }
}

export const DEFAULT_COLLECTIONS: CollectionsSettings = {
  folders: [
    folder('travel', '✈️', '旅行', ['想去', '计划中', '去过'], [field('travel-place', '地点', 'text'), field('travel-date', '日期', 'date')], 'grid', 1),
    folder('wishlist', '🎁', '心愿单', ['想买', '打算买', '买了'], [field('wish-price', '价格', 'number', { price: true })], 'list', 2),
    folder('places', '📍', '想去的地方', ['想去', '去过'], [field('places-area', '地区', 'text')], 'list', 3),
    folder('food', '🍜', '美食发现', ['想吃', '吃过'], [field('food-shop', '店名', 'text'), field('food-address', '地址', 'text'), field('food-price', '价位', 'select', { options: ['便宜', '中等', '贵'] })], 'list', 4),
    folder('movies', '🎬', '电影和剧', ['想看', '在看', '看完'], [field('movie-kind', '类型', 'select', { options: ['电影', '剧集', '综艺', '动画'] }), field('movie-where', '平台', 'text')], 'list', 5),
    folder('books', '📚', '书', ['想读', '在读', '读完'], [field('book-author', '作者', 'text')], 'list', 6),
    folder('experiences', '🎟️', '体验', ['想做', '计划中', '做过'], [field('exp-date', '日期', 'date')], 'list', 7),
    folder('ideas', '💡', '灵感', [], [], 'grid', 8),
  ],
}

export const isDone = (f: Folder, status: string | null) => f.statuses.length > 0 && status === f.statuses[f.statuses.length - 1]

// 完成日期：变成完成状态时记今天（新加的一项也是）；本来就完成的保留原来的日期；不是完成状态就清掉
export function applyDoneAt(f: Folder, before: Item | null, next: Item, today: string): Item {
  const keep = before && isDone(f, before.status) && before.doneAt
  const doneAt = isDone(f, next.status) ? (keep ? before.doneAt : today) : null
  return next.doneAt === doneAt ? next : { ...next, doneAt }
}

// 只改了更新时间、别的都一样 → 不用写，也不让它跳到列表最上面
export const onlyTimeChanged = (a: Item, b: Item) => sameValue({ ...a, updatedAt: 0 }, { ...b, updatedAt: 0 })

// 筛选的状态被改名或删掉了，就当成「全部」
export const shownFilter = (f: Folder, filter: string | null) => (filter !== null && f.statuses.includes(filter) ? filter : null)

// 数字栏位：可以有小数、千分位逗号；空的 → null；看不懂 → 'invalid'
export function parseNumberField(s: string): number | null | 'invalid' {
  const t = s.trim().replace(/,/g, '')
  if (!t) return null
  return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : 'invalid'
}

// 选项：用顿号、逗号或换行隔开，去掉空的和重复的
export const parseOptions = (text: string) => [...new Set(text.split(/[、,，\n]/).map((x) => x.trim()).filter(Boolean))]

const isDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

// 改了收藏夹以后，一项要怎么跟着改：状态改名 / 删掉 / 调顺序、完成日期、价格开关换算、栏位换了类型；没变返回 null
export function remapItem(oldF: Folder, newF: Folder, renamed: Map<string, string>, item: Item, today: string): Item | null {
  let status = item.status
  if (status !== null) status = renamed.get(status) ?? (newF.statuses.includes(status) ? status : (newF.statuses[0] ?? null))
  const values = { ...item.values }
  for (const x of newF.fields) {
    const v = values[x.id]
    const old = oldF.fields.find((o) => o.id === x.id)
    if (v === null || v === undefined || !old) continue
    if (old.type !== x.type) {
      if (x.type === 'date') values[x.id] = isDate(v) ? v : null
      else if (x.type === 'number') values[x.id] = String(v).trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null
      else if (x.type === 'select') values[x.id] = (x.options ?? []).includes(String(v)) ? String(v) : null
      else values[x.id] = String(v)
    } else if (x.type === 'number' && !!old.price !== !!x.price && Number.isFinite(Number(v))) {
      values[x.id] = x.price ? Math.round(Number(v) * 100) : Number(v) / 100
    }
  }
  const wasDone = isDone(oldF, item.status) && item.doneAt
  const doneAt = isDone(newF, status) ? (wasDone ? item.doneAt : today) : null
  if (status === item.status && doneAt === item.doneAt && sameValue(values, item.values)) return null
  return { ...item, status, doneAt, values }
}

// 换状态：变成最后一个状态记下完成日期，改回去清掉；点同一个不变
export function setStatus(f: Folder, item: Item, status: string | null, today: string): Item {
  if (status === item.status) return item
  return { ...item, status, doneAt: isDone(f, status) ? today : null }
}

const priceField = (f: Folder) => f.fields.find((x) => x.type === 'number' && x.price)

export function folderStats(f: Folder, items: Item[]) {
  const mine = items.filter((i) => i.folderId === f.id)
  const counts: Record<string, number> = {}
  for (const s of f.statuses) counts[s] = mine.filter((i) => i.status === s).length
  const p = priceField(f)
  const openPrice = p ? mine.filter((i) => !isDone(f, i.status)).reduce((s, i) => s + (Number(i.values[p.id]) || 0), 0) : null
  return { counts, total: mine.length, openPrice }
}

// 没完成的按更新时间、完成的按完成日期，新的在前
export function sortItems(f: Folder, items: Item[]) {
  const open = items.filter((i) => !isDone(f, i.status)).sort((a, b) => b.updatedAt - a.updatedAt)
  const done = items.filter((i) => isDone(f, i.status)).sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? '') || b.updatedAt - a.updatedAt)
  return [...open, ...done]
}

const md = (s: string) => `${fromISO(s).getMonth() + 1}月${fromISO(s).getDate()}日`

// 列表里名称下面那一行：第一个文字 / 选项栏位、第一个日期、价格
export function subtitle(f: Folder, item: Item) {
  const val = (x: CField | undefined) => (x ? item.values[x.id] : null)
  const text = val(f.fields.find((x) => (x.type === 'text' || x.type === 'select') && item.values[x.id]))
  const date = val(f.fields.find((x) => x.type === 'date' && isDate(item.values[x.id])))
  const price = val(priceField(f))
  return [text, date ? md(String(date)) : null, price !== null && price !== '' ? formatMoney(Number(price)) : null].filter(Boolean).join(' · ')
}

// 搜名称、备注、感想、笔记、标签、自己栏位的值（删掉的栏位不算）；不分大小写，开头的 # 不算
export function searchItems(items: Item[], folders: Folder[], text: string) {
  const t = text.trim().replace(/^#+/, '').toLowerCase()
  if (!t) return []
  const fieldsOf = (i: Item) => folders.find((f) => f.id === i.folderId)?.fields ?? []
  return items.filter((i) =>
    [i.title, i.note, i.review, ...i.notes.map((x) => x.text), ...i.tags, ...fieldsOf(i).map((x) => (i.values[x.id] == null ? '' : String(i.values[x.id])))]
      .join('\n')
      .toLowerCase()
      .includes(t),
  )
}

// 首页收藏格：件数最多的两个没完成的状态（同名状态合在一起；一样多时进行中的在前）
export function homeCollectionText(folders: Folder[], items: Item[]) {
  if (!items.length) return '还没有收藏'
  const m = new Map<string, { n: number; order: number }>()
  for (const f of folders.filter((x) => !x.hidden)) {
    f.statuses.slice(0, -1).forEach((s, order) => {
      const n = items.filter((i) => i.folderId === f.id && i.status === s).length
      if (n) m.set(s, { n: (m.get(s)?.n ?? 0) + n, order: Math.max(order, m.get(s)?.order ?? 0) })
    })
  }
  const top = [...m].sort((a, b) => b[1].n - a[1].n || b[1].order - a[1].order).slice(0, 2)
  return top.length ? top.map(([s, x]) => `${s} ${x.n}`).join(' · ') : `共 ${items.length} 项`
}

// 设置要等服务器确认才用默认值（同身心健康）
export function collectionsLoaded(snap: { exists: boolean; fromCache: boolean; data?: Partial<CollectionsSettings> }): CollectionsSettings | null {
  if (!snap.exists && snap.fromCache) return null
  return { ...DEFAULT_COLLECTIONS, ...snap.data }
}
