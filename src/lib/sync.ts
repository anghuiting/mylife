// 写入规则：只写改过的栏位、删除留记号；规则见 docs/2026-11-24-write-rules-design.md
import { sameValue } from './wellness'

type Doc = Record<string, unknown>

// 改过的最上层栏位 → 新的值（拿掉的栏位是 undefined，写的时候换成删除）；不管栏位顺序
export function changes<T extends object>(prev: T, next: T): Partial<T> {
  const a = prev as Doc
  const b = next as Doc
  const out: Doc = {}
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!sameValue(a[k], b[k])) out[k] = b[k]
  return out as Partial<T>
}

// 每条一份的：有 deletedAt 的是删掉的（在回收站里）
export const live = <T extends object>(list: T[]) => list.filter((x) => !(x as { deletedAt?: number }).deletedAt)

// 每月一份的：field 里的记录，跳过 deleted 里有记号的
export function liveEntries<T>(data: Doc, field: string): (T & { id: string })[] {
  const deleted = (data.deleted ?? {}) as Doc
  return Object.entries((data[field] ?? {}) as Record<string, T>)
    .filter(([id]) => !deleted[id])
    .map(([id, v]) => ({ ...v, id }))
}

export const DELETE = Symbol('delete')
// 一份文档里要写的栏位：path 是栏位路径，value 为 DELETE 时删掉那个栏位
export type FieldWrite = { path: string[]; value: unknown }
export type DocWrite = { month: string; writes: FieldWrite[] }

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
