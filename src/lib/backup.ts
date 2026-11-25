// 备份文件的检查、版本升级和恢复规则；规则见 docs/2026-11-24-backup-restore-design.md
// 恢复只加不删：同一个 id 用备份的版本，备份之后新加的保留

import { sameValue } from './wellness'

// 2：删除改成留记号（每条一份的 deletedAt；每月一份的 deleted.{id}），旧版 App 不认得，所以升版本
// 3：完成很久的任务搬进 taskArchive，旧版 App 看不到也导出不了，所以升版本
export const SCHEMA_VERSION = 4

type Doc = Record<string, unknown>
export type Rec = Doc & { id: string }

// 每条一份
const WHOLE = ['tasks', 'habits', 'bills', 'savings', 'items', 'goals', 'events', 'recipes', 'foods'] as const
// 每月 / 每年一份，里面一条条记录：集合 → 记录所在的栏位
const MAPS = { finance: 'txs', journal: 'entries', wellness: 'days', habitLogs: 'days', sopRuns: 'runs', meals: 'meals', grocery: 'items', food: 'foods', taskArchive: 'tasks' } as const
// 改日期会换到别的月份的记录（key 是记录 id）；其他的 key 是日期，不会换文档
// 归档的任务：key 是任务 id，同一个任务可能在别的月份、或在任务清单里
const MOVABLE = new Set<string>(['finance', 'journal', 'meals', 'food', 'taskArchive'])
// 设置：备份里的栏位 → meta 里的文档
const SETTINGS = { settings: 'settings', financeSettings: 'finance', wellnessSettings: 'wellness', collectionsSettings: 'collections' } as const

type ListKey = (typeof WHOLE)[number] | keyof typeof MAPS
export type SettingsKey = keyof typeof SETTINGS
const LISTS: ListKey[] = [...WHOLE, ...(Object.keys(MAPS) as (keyof typeof MAPS)[])]

export type Data = Record<ListKey, Rec[]> & Record<SettingsKey, Doc | null>
export type Backup = Data & { app: 'mylife'; schemaVersion: number; exportedAt: string }

// 以后改资料结构时，在这里加一步：把版本 n 的备份转成 n + 1
const UPGRADES: Record<number, (b: Backup) => Backup> = {
  1: (b) => b, // 版本 1 没有删除记号，不用转换
  2: (b) => b, // 版本 2 没有归档，不用转换
  3: (b) => b, // 版本 3 没有以前的习惯安排、以前的预算、回顾的反思，都是新加的栏位，不用转换
}

// 服务器确认的资料版本比 App 旧（或还没有）时，升到 App 的版本
export const needsUpgrade = (stored: number | undefined, fromCache: boolean) => !fromCache && (stored ?? 0) < SCHEMA_VERSION

export function upgradeBackup(b: Backup): Backup {
  let out = b
  for (let v = b.schemaVersion; v < SCHEMA_VERSION; v++) out = { ...(UPGRADES[v]?.(out) ?? out), schemaVersion: v + 1 }
  return out
}

const isObj = (v: unknown): v is Doc => typeof v === 'object' && v !== null && !Array.isArray(v)

export type Parsed =
  | { kind: 'data'; backup: Backup }
  | { kind: 'photos'; photos: Record<string, string> }
  | { kind: 'error'; message: string }

const NOT_BACKUP: Parsed = { kind: 'error', message: '这不是 MyLife 的备份文件' }

// 资料文件有 exportedAt；照片文件是「照片 id → 大图」
export function parseBackupFile(text: string): Parsed {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return NOT_BACKUP
  }
  if (!isObj(raw)) return NOT_BACKUP
  if (typeof raw.exportedAt !== 'string') {
    const vals = Object.values(raw)
    return vals.every((v) => typeof v === 'string' && v.startsWith('data:image/')) ? { kind: 'photos', photos: raw as Record<string, string> } : NOT_BACKUP
  }
  if (raw.app !== undefined && raw.app !== 'mylife') return NOT_BACKUP
  const version = raw.schemaVersion ?? 1 // 加版本号以前导出的备份
  if (!Number.isInteger(version) || (version as number) < 1) return NOT_BACKUP
  if ((version as number) > SCHEMA_VERSION) return { kind: 'error', message: '这份备份来自较新的 App，请先更新 App' }
  const data = {} as Data
  for (const k of LISTS) {
    const list = raw[k] ?? [] // 旧备份里没有后来才做的模块
    if (!Array.isArray(list) || !list.every((r) => isObj(r) && typeof r.id === 'string')) return NOT_BACKUP
    data[k] = list as Rec[]
  }
  for (const k of Object.keys(SETTINGS) as SettingsKey[]) {
    const v = raw[k] ?? null
    if (v !== null && !isObj(v)) return NOT_BACKUP
    data[k] = v
  }
  return { kind: 'data', backup: upgradeBackup({ ...data, app: 'mylife', schemaVersion: version as number, exportedAt: raw.exportedAt }) }
}

// 清单里每一项的身份：有 id 用 id，有 name 用 name，文字用自己；认不出就整个用备份的
const itemKey = (v: unknown) =>
  isObj(v) ? (typeof v.id === 'string' ? 'id:' + v.id : typeof v.name === 'string' ? 'name:' + v.name : null) : typeof v === 'string' ? 's:' + v : null

// 现在才有的项接在后面；和默认值一模一样的不算（新设备打开页面时自动存的，不是自己加的）
function mergeList(cur: unknown, bak: unknown[], defaults: unknown) {
  if (!Array.isArray(cur) || [...bak, ...cur].some((v) => itemKey(v) === null)) return bak
  const have = new Set(bak.map(itemKey))
  const auto = (v: unknown) => Array.isArray(defaults) && defaults.some((d) => sameValue(d, v))
  return [...bak, ...cur.filter((v) => !have.has(itemKey(v)) && !auto(v))]
}

// 设置合并：清单按身份合并（同一项整项用备份的，现在才有的接在后面），其他栏位用备份的，只有现在才有的栏位保留
export function mergeSettings(current: Doc | null, backup: Doc, defaults?: Doc): Doc {
  const out: Doc = { ...current }
  for (const [k, v] of Object.entries(backup)) out[k] = Array.isArray(v) ? mergeList(current?.[k], v, defaults?.[k]) : v
  return out
}

// path 从 users/{uid} 往下；fields 有值时用 mergeFields，[栏位, key] 是一条记录；remove 是要从这份拿掉的记录
export type Write = { path: string[]; data: Doc; fields?: (string | [string, string])[]; remove?: [string, string][] }

const entriesOf = (d: Doc, field: string): Doc => (isObj(d[field]) ? d[field] : {})

// defaults：各设置的默认值，和默认值一样的「现在才有的项」不保留
export function restoreWrites(backup: Data, current: Data, defaults: Partial<Record<SettingsKey, Doc>> = {}, now = Date.now()): Write[] {
  const out: Write[] = []
  for (const col of WHOLE) for (const { id, ...data } of backup[col]) out.push({ path: [col, id], data })
  // 备份里归档的任务，现在在任务清单里（有没有删都算）：写回任务清单（备份的版本），下次归档时会再搬
  const inTasks = new Set(current.tasks.filter((t) => typeof t.createdAt === 'number').map((t) => t.id))
  for (const [col, field] of Object.entries(MAPS) as [keyof typeof MAPS, string][]) {
    // 备份之后改了日期、换到别的月份的记录：从那个月拿掉，不然会有两份
    const where = new Map<string, string>()
    if (MOVABLE.has(col)) for (const r of current[col]) for (const k of Object.keys(entriesOf(r, field))) where.set(k, r.id)
    const remove = new Map<string, [string, string][]>()
    const drop = (docId: string, path: [string, string]) => remove.set(docId, [...(remove.get(docId) ?? []), path])
    const marksNow = new Map(current[col].map((r) => [r.id, entriesOf(r, 'deleted')]))
    for (const { id, ...data } of backup[col]) {
      let entries = entriesOf(data, field)
      if (col === 'taskArchive') {
        for (const [k, v] of Object.entries(entries)) if (inTasks.has(k)) out.push({ path: ['tasks', k], data: v as Doc })
        entries = Object.fromEntries(Object.entries(entries).filter(([k]) => !inTasks.has(k)))
      }
      const marks = entriesOf(data, 'deleted') // 删除记号也一条条写
      const fields: Write['fields'] = [
        ...Object.keys(data).filter((k) => k !== field && k !== 'deleted'),
        ...Object.keys(entries).map((k): [string, string] => [field, k]),
        ...Object.keys(marks).map((k): [string, string] => ['deleted', k]),
      ]
      if (fields.length) out.push({ path: [col, id], data: { ...data, [field]: entries, deleted: marks }, fields })
      for (const k of Object.keys(entries)) {
        const at = where.get(k)
        if (at && at !== id) {
          // 从现在的月份拿掉，并留删除记号：另一台设备离线时对那个月的修改不会变成残缺的第二份
          drop(at, [field, k])
          out.push({ path: [col, at], data: { deleted: { [k]: now } }, fields: [['deleted', k]] })
        }
        // 备份里没删的记录，现在有删除记号：清掉，以备份为准
        if (!marks[k] && marksNow.get(id)?.[k]) drop(id, ['deleted', k])
      }
    }
    for (const [id, r] of remove) out.push({ path: [col, id], data: {}, remove: r })
  }
  // 备份里在任务清单的任务，现在已经归档：归档里那份拿掉并留记号（不然以后在回收站永久删除它，归档的那份会冒出来）
  const backupTasks = new Set(backup.tasks.map((t) => t.id))
  for (const r of current.taskArchive) {
    const marks = entriesOf(r, 'deleted')
    const ids = Object.keys(entriesOf(r, 'tasks')).filter((k) => backupTasks.has(k) && !marks[k])
    if (!ids.length) continue
    out.push({ path: ['taskArchive', r.id], data: {}, remove: ids.map((k): [string, string] => ['tasks', k]) })
    out.push({ path: ['taskArchive', r.id], data: { deleted: Object.fromEntries(ids.map((k) => [k, now])) }, fields: ids.map((k): [string, string] => ['deleted', k]) })
  }
  for (const [key, docId] of Object.entries(SETTINGS) as [SettingsKey, string][]) {
    const b = backup[key]
    if (!b) continue
    const data = mergeSettings(current[key], b, defaults[key])
    // 收藏夹：恢复后 folders 里有的，从回收站（deletedFolders）拿掉，不会两边都有
    if (key === 'collectionsSettings' && Array.isArray(data.deletedFolders) && Array.isArray(data.folders)) {
      const live = new Set((data.folders as Rec[]).map((f) => f.id))
      data.deletedFolders = (data.deletedFolders as Rec[]).filter((f) => !live.has(f.id))
    }
    out.push({ path: ['meta', docId], data })
  }
  return out
}

export type PreviewRow = { label: string; total: number; existing: number }

// 任务那一行连归档的一起算（见 restorePreview）
const ROWS: [string, ListKey][] = [
  ['目标', 'goals'], ['日历事件', 'events'], ['任务', 'tasks'], ['习惯', 'habits'], ['习惯打卡', 'habitLogs'], ['记账流水', 'finance'], ['固定支出', 'bills'], ['存钱目标', 'savings'],
  ['日记', 'journal'], ['身心健康', 'wellness'], ['SOP 记录', 'sopRuns'], ['收藏', 'items'], ['食谱', 'recipes'], ['餐单', 'meals'], ['买菜清单', 'grocery'], ['饮食纪录', 'food'], ['我的食物', 'foods'],
]

// 每条记录的身份：每条一份的用 id；会换月份的用记录 id；其他用「文档 id / 记录 key」
function keys(data: Data, col: ListKey) {
  const field = (MAPS as Record<string, string>)[col]
  if (!field) return data[col].map((r) => r.id)
  return data[col].flatMap((r) => Object.keys(entriesOf(r, field)).map((k) => (MOVABLE.has(col) ? k : `${r.id}/${k}`)))
}

// 备份里每个模块几条，其中几条现在已经有（会被盖掉）；备份里没有的模块不列
export function restorePreview(backup: Data, current: Data): PreviewRow[] {
  const keysOf = (data: Data, col: ListKey) => (col === 'tasks' ? [...keys(data, 'tasks'), ...keys(data, 'taskArchive')] : keys(data, col))
  return ROWS.flatMap(([label, col]) => {
    const have = new Set(keysOf(current, col))
    const ks = keysOf(backup, col)
    return ks.length ? [{ label, total: ks.length, existing: ks.filter((k) => have.has(k)).length }] : []
  })
}

// 分批：每批最多 maxOps 项、maxBytes 大小；单项超过上限时自己一批
export function chunk<T>(items: T[], size: (t: T) => number, maxOps = 200, maxBytes = 4_000_000): T[][] {
  const out: T[][] = []
  let cur: T[] = []
  let bytes = 0
  for (const it of items) {
    const s = size(it)
    if (cur.length && (cur.length >= maxOps || bytes + s > maxBytes)) {
      out.push(cur)
      cur = []
      bytes = 0
    }
    cur.push(it)
    bytes += s
  }
  if (cur.length) out.push(cur)
  return out
}
