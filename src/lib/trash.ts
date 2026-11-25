// 回收站：列出删掉的东西、算还剩几天、挑出满 30 天的；规则见 docs/2026-11-25-quick-add-search-trash-design.md 第 3 节
import type { Module } from '../types'
import { daysBetween, fromISO, toISO } from './dates'
import { formatMoney } from './finance'
import { SLOTS } from './meals'

export const PURGE_DAYS = 30
const DAY = 86_400_000

export type TrashKind = 'task' | 'habit' | 'tx' | 'bill' | 'saving' | 'goal' | 'event' | 'entry' | 'item' | 'folder' | 'recipe' | 'meal' | 'grocery' | 'food' | 'myFood'
// 监听读到的删掉的那一条：每条一份的是文档（deletedAt），每月一份的多了 month（文档 id），deletedAt 是记号的时间
export type TrashRaw = Record<string, unknown> & { id: string; deletedAt: number; month?: string }
export type TrashRow = {
  key: string
  kind: TrashKind
  id: string
  month?: string
  module: Module
  emoji: string
  title: string
  note: string // 小字：哪一类，加上照片几张、连里面几项这些
  deletedAt: number
  photos: string[] // 永久删除时要一起删的照片 id
  folderId?: string // 收藏项：属于哪个收藏夹
  itemIds?: string[] // 收藏夹：跟它一起删的项
  hidden?: true // 收藏夹已经不在的项：不列出来（还原不了），满 30 天照样清掉
}
type FolderInfo = { id: string; name: string; emoji: string }

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const photoIds = (r: TrashRaw) => (Array.isArray(r.photos) ? r.photos.map((p) => str((p as { id?: unknown }).id)).filter(Boolean) : [])
const withPhotos = (name: string, n: number) => (n ? `${name}（${n} 张照片）` : name)
const md = (iso: string) => {
  const d = fromISO(iso)
  return `${d.getMonth() + 1}月${d.getDate()}日`
}
const firstLine = (s: string) => s.split('\n').find((l) => l.trim())?.trim() ?? ''

// 每一类：模块、emoji、名称、小字
const DESCRIBE: Record<Exclude<TrashKind, 'folder' | 'item'>, (r: TrashRaw) => [Module, string, string, string]> = {
  task: (r) => ['tasks', '✅', str(r.title), '任务'],
  habit: (r) => ['habits', str(r.emoji), str(r.name), '习惯（连打卡记录）'],
  tx: (r) => ['finance', '💰', `${str(r.note) || str(r.category) || '一笔'} ${formatMoney(Number(r.amount) || 0)}`, `记账 · ${md(str(r.date))}那笔`],
  bill: (r) => ['finance', str(r.emoji), str(r.name), '固定支出'],
  saving: (r) => ['finance', str(r.emoji), str(r.name), '存钱目标（连存取记录）'],
  goal: (r) => ['goals', str(r.emoji), str(r.title), '目标'],
  event: (r) => ['calendar', str(r.emoji), str(r.title), '日历事件'],
  entry: (r) => ['journal', '📖', str(r.title) || firstLine(str(r.body)) || '（没有标题）', withPhotos('日记', photoIds(r).length)],
  recipe: (r) => ['recipes', str(r.emoji), str(r.name), withPhotos('食谱', photoIds(r).length)],
  meal: (r) => ['recipes', str(r.emoji), str(r.title), `餐单 · ${md(str(r.date))}${SLOTS.find(([s]) => s === r.slot)?.[1] ?? ''}`],
  grocery: (r) => ['recipes', str(r.emoji), str(r.name), '买菜清单'],
  food: (r) => ['wellness', str(r.emoji), str(r.name), `饮食纪录 · ${md(str(r.date))}`],
  myFood: (r) => ['wellness', str(r.emoji), str(r.name), '我的食物'],
}

const row = (kind: TrashKind, r: TrashRaw, [module, emoji, title, note]: [Module, string, string, string], extra: Partial<TrashRow> = {}): TrashRow => ({
  key: `${kind}:${r.month ?? ''}:${r.id}`, kind, id: r.id, ...(r.month ? { month: r.month } : {}), module, emoji, title, note, deletedAt: r.deletedAt, photos: photoIds(r), ...extra,
})

// 回收站的每一行，新删的在上面。folders = 现在的收藏夹（不在回收站的）
// 收藏夹和「跟它一起删的项」（deletedAt 一样）合成一行；收藏夹已经不在的项标 hidden；收藏夹清单里也有的回收站收藏夹不列
export function trashRows(raw: Partial<Record<TrashKind, TrashRaw[]>>, folders: FolderInfo[]): TrashRow[] {
  const out: TrashRow[] = []
  for (const kind of Object.keys(DESCRIBE) as (keyof typeof DESCRIBE)[]) for (const r of raw[kind] ?? []) out.push(row(kind, r, DESCRIBE[kind](r)))

  const live = new Map(folders.map((f) => [f.id, f]))
  const binned = new Map((raw.folder ?? []).filter((f) => !live.has(f.id)).map((f) => [f.id, f]))
  const items = raw.item ?? []
  for (const f of binned.values()) {
    const with_ = items.filter((i) => i.folderId === f.id && i.deletedAt === f.deletedAt)
    out.push(row('folder', f, ['collections', str(f.emoji), `收藏夹「${str(f.name)}」`, with_.length ? `连里面 ${with_.length} 项` : '收藏夹'], {
      itemIds: with_.map((i) => i.id),
      photos: with_.flatMap(photoIds),
    }))
  }
  for (const i of items) {
    const f = live.get(str(i.folderId)) ?? binned.get(str(i.folderId))
    if (!f) out.push(row('item', i, ['collections', '🔖', str(i.title), '收藏'], { folderId: str(i.folderId), hidden: true }))
    else if (!(binned.has(f.id) && i.deletedAt === binned.get(f.id)!.deletedAt))
      out.push(row('item', i, ['collections', str(f.emoji), str(i.title), withPhotos(`收藏 · ${str(f.name)}`, photoIds(i).length)], { folderId: f.id }))
  }
  return out.sort((a, b) => b.deletedAt - a.deletedAt)
}

// 回收站里列出来的（不含 hidden）
export const shown = (rows: TrashRow[]) => rows.filter((r) => !r.hidden)

// 小字：今天删的 / N 天前删的；只剩 7 天以内写还剩几天（按本地日子算）
export function ageText(deletedAt: number, now: number) {
  const days = daysBetween(toISO(new Date(deletedAt)), toISO(new Date(now)))
  const left = PURGE_DAYS - days
  if (left <= 7) return left > 0 ? `还剩 ${left} 天` : '马上会永久删除'
  return days ? `${days} 天前删的` : '今天删的'
}

const old = (deletedAt: number, now: number) => now - deletedAt > PURGE_DAYS * DAY
export const expired = (rows: TrashRow[], now: number) => rows.filter((r) => old(r.deletedAt, now))

// 永久删除前在交易里再确认一次：记号还在（没被别的设备还原）；自动删的还要满 30 天
export const stillPurgeable = (deletedAt: number | undefined, now: number, manual: boolean) => typeof deletedAt === 'number' && (manual || old(deletedAt, now))

// 要删的照片：这几行的照片里，没有别的记录（没删的，和回收站里留下的）用到的
export function photosToDelete(rows: TrashRow[], others: { photos?: { id: string }[] }[]) {
  const used = new Set(others.flatMap((o) => (o.photos ?? []).map((p) => p.id)))
  return [...new Set(rows.flatMap((r) => r.photos))].filter((id) => !used.has(id))
}

// 永久删除了 done 这几行以后可以删的照片：all 是回收站现在的每一行（按 key 认，不管是不是同一个物件），inUse 是没删的记录
export function photosFreed(done: TrashRow[], all: TrashRow[], inUse: { photos?: { id: string }[] }[]) {
  const gone = new Set(done.map((r) => r.key))
  return photosToDelete(done, [...inUse, ...all.filter((r) => !gone.has(r.key)).map((r) => ({ photos: r.photos.map((id) => ({ id })) }))])
}

// 永久删除收藏夹（交易里读到的）：要还在回收站、而且是同一次删的（时间一样），才删它和回收站里属于它的项
export function folderPurge(folder: { id: string; deletedAt: number } | undefined, rowDeletedAt: number, items: { id: string; folderId?: unknown; deletedAt?: unknown }[], now: number, manual: boolean) {
  if (!folder || folder.deletedAt !== rowDeletedAt || !stillPurgeable(folder.deletedAt, now, manual)) return { ok: false, itemIds: [] as string[] }
  return { ok: true, itemIds: items.filter((i) => i.folderId === folder.id && typeof i.deletedAt === 'number').map((i) => i.id) }
}
