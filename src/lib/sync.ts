// 写入规则：只写改过的栏位、删除留记号；规则见 docs/2026-11-24-write-rules-design.md
import { sameValue } from './wellness'

type Doc = Record<string, unknown>

export const DELETE = Symbol('delete')
// 一份文档里要写的栏位：path 是栏位路径，value 为 DELETE 时删掉那个栏位
export type FieldWrite = { path: string[]; value: unknown }
export type DocWrite = { month: string; writes: FieldWrite[] }

// 改动和删除不会让另一台设备离线改过的东西复活；例外（接受）：一台删掉，另一台离线时把它改到别的月份，搬过去的那份会出现

// 改过的最上层栏位 → 新的值（拿掉的栏位是 undefined，写的时候换成删除）；不管栏位顺序
export function changes<T extends object>(prev: T, next: T): Partial<T> {
  const a = prev as Doc
  const b = next as Doc
  const out: Doc = {}
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!sameValue(a[k], b[k])) out[k] = b[k]
  return out as Partial<T>
}

// 每条一份的：有 deletedAt 的是删掉的（在回收站里）；没有 createdAt 的是残缺的
// （另一台设备离线改了已经删掉的东西，只写回了改的栏位），也不显示
export const live = <T extends object>(list: T[]) => list.filter((x) => !(x as { deletedAt?: number }).deletedAt && (x as { createdAt?: number }).createdAt)

// 每月一份的：field 里的记录，跳过 deleted 里有记号的；没有 date 的是残缺的（同上），也跳过
export function liveEntries<T>(data: Doc, field: string): (T & { id: string })[] {
  const deleted = (data.deleted ?? {}) as Doc
  return Object.entries((data[field] ?? {}) as Record<string, T>)
    .filter(([id, v]) => !deleted[id] && typeof (v as { date?: unknown }).date === 'string')
    .map(([id, v]) => ({ ...v, id }))
}

// 每月一份的回收站：有删除记号、内容还在、有 date 的记录（只有记号的是改日期搬走或已经永久删除的），deletedAt 是记号的时间
export function deletedEntries<T>(data: Doc, field: string): (T & { id: string; deletedAt: number })[] {
  const deleted = (data.deleted ?? {}) as Record<string, unknown>
  const entries = (data[field] ?? {}) as Record<string, T>
  return Object.entries(entries)
    .filter(([id, v]) => typeof deleted[id] === 'number' && typeof (v as { date?: unknown }).date === 'string')
    .map(([id, v]) => ({ ...v, id, deletedAt: deleted[id] as number }))
}

// 改每条一份的：有 prev 只留改过的栏位，没有就是全部栏位（都不含 id，也不碰 deletedAt）；拿掉的栏位是 undefined
export function editFields<T extends { id: string }>(item: T, prev?: T): Doc {
  const { id: _, ...data } = item
  if (!prev) return data
  const ch = changes(prev, item) as Doc
  delete ch.id
  return ch
}

// 栏位路径 → 嵌套的资料和路径清单（mergeFields 用）；DELETE 换成 del（Firestore 的 deleteField()）
export function nest(writes: FieldWrite[], del: unknown) {
  const data: Doc = {}
  for (const { path, value } of writes) {
    let o = data
    for (const k of path.slice(0, -1)) o = (o[k] ??= {}) as Doc
    o[path[path.length - 1]] = value === DELETE ? del : value
  }
  return { data, paths: writes.map((w) => w.path) }
}


// 每月一份的文档里存一条（新的 id 已经给好）：
// - 新的：写整条；
// - 同月份改：只写改过的栏位，不碰删除记号（另一台设备删掉的不会复活）；
// - 换月份：新月份写整条并清掉以前留的记号，旧月份拿掉内容并留记号（另一台设备对旧月份的修改不会变成第二份）
export function monthSave<T extends { id: string; date: string }>(field: string, item: T, prev: T | undefined, now: number): DocWrite[] {
  const { id, ...data } = item
  const month = item.date.slice(0, 7)
  const whole: FieldWrite[] = [{ path: ['month'], value: month }, { path: [field, id], value: data }]
  if (!prev) return [{ month, writes: whole }]
  const from = prev.date.slice(0, 7)
  if (from !== month) {
    return [
      { month, writes: [...whole, { path: ['deleted', id], value: DELETE }] },
      { month: from, writes: [{ path: [field, id], value: DELETE }, { path: ['deleted', id], value: now }] },
    ]
  }
  const ch = Object.entries(changes(prev, item) as Doc).filter(([k]) => k !== 'id')
  return ch.length ? [{ month, writes: ch.map(([k, v]) => ({ path: [field, id, k], value: v === undefined ? DELETE : v })) }] : []
}
