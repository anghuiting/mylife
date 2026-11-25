import type { BinnedFolder, CalEvent, Entry, FoodEntry, Folder, Habit, Item, Meal, Module, SavingGoal, Target, Task, Tx } from '../types'
import { formatMoney } from './finance'
import { entryTitle } from './journal'

// 资料健康（规则见 docs/2026-11-25-review-timeline-health-design.md 第 4 节）：只找出要注意的地方，不改资料

export const DOC_LIMIT = 1024 * 1024 // 每份资料最多 1 MB
export const PHOTO_LIMIT = 1024 * 1024 * 1024 // 免费空间约 1 GB

// 监听读到的每一份文档原样（见 store/core 的 reportRaw）：name 是集合（tasks、finance…）或 meta/finance 这种单份的
export type RawDoc = { id: string; data: () => Record<string, unknown> | undefined }
export type Raw = Record<string, RawDoc[]>

// 大小用 JSON 的 UTF-8 字节数估（和 Firestore 算法差不多，略偏大）
export const jsonBytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v ?? null)).length

// 同一批文档（监听没有新资料）不重算：只重算有改动的那一类
const sized = new WeakMap<RawDoc[], { id: string; bytes: number }[]>()
export function docSizes(raw: Raw) {
  const out: { name: string; id: string; bytes: number }[] = []
  for (const [name, docs] of Object.entries(raw)) {
    let list = sized.get(docs)
    if (!list) {
      list = docs.map((d) => ({ id: d.id, bytes: jsonBytes(d.data()) }))
      sized.set(docs, list)
    }
    for (const x of list) out.push({ name, ...x })
  }
  return out.sort((a, b) => b.bytes - a.bytes)
}

const MONTHLY: Record<string, string> = { finance: '账', journal: '日记', food: '饮食纪录', meals: '餐单', wellness: '身心健康纪录', taskArchive: '归档的任务' }
const SINGLE: Record<string, string> = { tasks: '任务', events: '事件', goals: '目标', recipes: '食谱', items: '收藏', habits: '习惯', bills: '固定支出', savings: '存钱目标', grocery: '买菜清单', foods: '我的食物' }
const META: Record<string, string> = { 'meta/finance': '记账设定', 'meta/collections': '收藏设定', 'meta/wellness': '身心健康设定', 'meta/settings': '任务和习惯设定', 'meta/system': '系统资料' }

// 一份资料看得懂的名字：「2026 年 11 月的账」「习惯「喝水」2026 年的打卡」「收藏「…」」
export function docLabel(name: string, id: string, data: Record<string, unknown> | undefined, habits: Habit[]) {
  if (MONTHLY[name] && /^\d{4}-\d{2}$/.test(id)) return `${id.slice(0, 4)} 年 ${Number(id.slice(5))} 月的${MONTHLY[name]}`
  if (name === 'habitLogs' || name === 'sopRuns') {
    const i = id.lastIndexOf('_')
    const year = id.slice(i + 1)
    if (name === 'sopRuns') return `SOP 清单 ${year} 年的打勾记录`
    return `习惯「${habits.find((h) => h.id === id.slice(0, i))?.name ?? '已删除的习惯'}」${year} 年的打卡`
  }
  if (SINGLE[name]) return `${SINGLE[name]}「${String(data?.title ?? data?.name ?? id)}」`
  return META[name] ?? `${name}/${id}`
}

// ---------- 不完整的资料 ----------
// 另一台设备离线时改了已经永久删除的东西，只写回了改的栏位：App 里看不到（见 lib/sync 的 live）

export type Broken = { name: string; id: string; field?: string; entry?: string }

const PER_RECORD = ['tasks', 'events', 'goals', 'recipes', 'items', 'habits', 'bills', 'savings', 'grocery', 'foods']
// 每月一份的：放记录的栏位、每一条一定有的栏位
const PER_MONTH: [string, string, 'date' | 'createdAt'][] = [['finance', 'txs', 'date'], ['journal', 'entries', 'date'], ['food', 'foods', 'date'], ['meals', 'meals', 'date'], ['taskArchive', 'tasks', 'createdAt']]
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

// 同一批文档（那一类没有新资料）不重看，和 docSizes 一样
const checked = new WeakMap<RawDoc[], Broken[]>()
function brokenIn(name: string, docs: RawDoc[]): Broken[] {
  let out = checked.get(docs)
  if (out) return out
  out = []
  const month = PER_MONTH.find(([n]) => n === name)
  for (const d of docs) {
    const x = d.data()
    if (!x) continue
    if (!month) {
      if (typeof x.createdAt !== 'number') out.push({ name, id: d.id })
      continue
    }
    const [, field, key] = month
    const entries = x[field]
    if (!isObj(entries)) continue
    for (const [entry, v] of Object.entries(entries)) {
      const ok = isObj(v) && (key === 'date' ? typeof v.date === 'string' : typeof v.createdAt === 'number')
      if (!ok) out.push({ name, id: d.id, field, entry })
    }
  }
  checked.set(docs, out)
  return out
}

export const incomplete = (raw: Raw): Broken[] =>
  [...PER_RECORD, ...PER_MONTH.map(([n]) => n)].flatMap((name) => (raw[name] ? brokenIn(name, raw[name]) : []))

// ---------- 断掉的关联 ----------

export type GoalRef = { kind: 'task' | 'habit' | 'saving'; id: string; title: string }

// 关联的目标不在目标里、也不在回收站（永久删除了）；归档的任务不查（不会再显示进度，搬回来又太费事）
export function goalOrphans(d: { tasks: Task[]; habits: Habit[]; savings: SavingGoal[]; goals: string[]; binnedGoals: Set<string> }): GoalRef[] {
  const known = new Set(d.goals)
  const gone = (id: string | null | undefined) => !!id && !known.has(id) && !d.binnedGoals.has(id)
  return [
    ...d.tasks.filter((t) => !t.archived && gone(t.goalId)).map((t) => ({ kind: 'task' as const, id: t.id, title: t.title })),
    ...d.habits.filter((h) => gone(h.goalId)).map((h) => ({ kind: 'habit' as const, id: h.id, title: h.name })),
    ...d.savings.filter((s) => gone(s.goalId)).map((s) => ({ kind: 'saving' as const, id: s.id, title: s.name })),
  ]
}

// 收藏夹不在了、也不在回收站：这些收藏现在看不到
export const folderOrphans = (items: Item[], folders: Folder[], binned: BinnedFolder[]) =>
  items.filter((i) => !folders.some((f) => f.id === i.folderId) && !binned.some((f) => f.id === i.folderId))

// 餐单用的食谱永久删除了（餐单显示的是当时记下的名字）
export const recipeOrphans = (meals: Meal[], recipes: string[], binned: Set<string>) =>
  meals.filter((m) => m.recipeId && !recipes.includes(m.recipeId) && !binned.has(m.recipeId))

// ---------- 可能记重了 ----------

export type Dup = { key: string; what: string; sub: string; go: { page: Module; target: Target } }

const NEAR = 60_000 // 一分钟内

// 内容一模一样、建立时间一个接一个相隔一分钟内的算一组
function groups<T extends { id: string; createdAt: number }>(list: T[], sig: (x: T) => unknown[]) {
  const same = new Map<string, T[]>()
  for (const x of list) {
    const k = JSON.stringify(sig(x))
    same.set(k, [...(same.get(k) ?? []), x])
  }
  const out: T[][] = []
  for (const g of same.values()) {
    g.sort((a, b) => a.createdAt - b.createdAt)
    let run = [g[0]]
    for (const x of g.slice(1)) {
      if (x.createdAt - run[run.length - 1].createdAt <= NEAR) run.push(x)
      else {
        if (run.length > 1) out.push(run)
        run = [x]
      }
    }
    if (run.length > 1) out.push(run)
  }
  return out
}

const md = (d: string) => `${Number(d.slice(5, 7))}月${Number(d.slice(8))}日`
const count = (n: number) => (n === 2 ? '两' : ` ${n} `)
const apart = (g: { createdAt: number }[]) => `相隔 ${Math.round((g[g.length - 1].createdAt - g[0].createdAt) / 1000)} 秒`
const TX_NAME: Partial<Record<Tx['type'], string>> = { expense: '支出', income: '收入', refund: '退款', transfer: '转账' }

export function duplicates(d: { txs: Tx[]; tasks: Task[]; entries: Entry[]; events: CalEvent[]; foods: FoodEntry[] }, ignored: Set<string>): Dup[] {
  const out: Dup[] = []
  const add = (kind: string, g: { id: string; createdAt: number }[], what: string, sub: string, go: Dup['go']) => {
    const key = `${kind}:${g.map((x) => x.id).sort().join(',')}`
    if (!ignored.has(key)) out.push({ key, what, sub, go })
  }
  for (const g of groups(d.txs, (t) => [t.date, t.type, t.amount, t.account, t.toAccount, t.category, t.note])) {
    const t = g[0]
    add('tx', g, `${md(t.date)}${count(g.length)}笔一样的${TX_NAME[t.type] ?? '记账'}`, `${[t.category, t.note].filter(Boolean).join(' ')} ${formatMoney(t.amount)} · ${apart(g)}`.trim(), { page: 'finance', target: { id: t.id } })
  }
  for (const g of groups(d.tasks, (t) => [t.title, t.date, t.notes])) add('task', g, `${count(g.length)}件一样的任务「${g[0].title}」`.trim(), apart(g), { page: 'tasks', target: { id: g[0].id } })
  for (const g of groups(d.entries, (e) => [e.date, e.type, e.title, e.body, e.items])) {
    add('entry', g, `${md(g[0].date)}${count(g.length)}篇一样的日记`, `${entryTitle(g[0])} · ${apart(g)}`, { page: 'journal', target: { id: g[0].id } })
  }
  for (const g of groups(d.events, (e) => [e.title, e.start, e.time])) {
    add('event', g, `${count(g.length)}个一样的事件「${g[0].title}」`.trim(), `${md(g[0].start)} · ${apart(g)}`, { page: 'calendar', target: { date: g[0].start, id: g[0].id } })
  }
  for (const g of groups(d.foods, (f) => [f.date, f.slot, f.name, f.qty])) {
    add('food', g, `${md(g[0].date)}${count(g.length)}笔一样的饮食`, `${g[0].name} · ${apart(g)}`, { page: 'wellness', target: { tab: 'diet', date: g[0].date } })
  }
  return out
}

// ---------- 要提醒的 ----------

export const backupDue = (last: number | null, now: number) => last === null || now - last > 30 * 864e5

export type Issue =
  | { kind: 'photos'; pct: number }
  | { kind: 'doc'; label: string; pct: number }
  | { kind: 'backup'; last: number | null }
  | { kind: 'sync'; errors: number }
  | { kind: 'goals'; refs: GoalRef[] }
  | { kind: 'folder'; items: Item[] }
  | { kind: 'recipe'; meals: Meal[] }
  | ({ kind: 'dup' } & Dup)
  | { kind: 'incomplete'; refs: Broken[] }

export type HealthInput = {
  photoBytes: number
  largest: { label: string; bytes: number } | null
  lastBackup: number | null
  now: number
  syncErrors: number
  goals: GoalRef[]
  folders: Item[]
  recipes: Meal[]
  dups: Dup[]
  incomplete: Broken[]
}

// 照片用到 80%、最大的一份用到 70%、超过 30 天没备份、同步有错误，加上找到的问题；顺序就是页面上的顺序
export function healthIssues(x: HealthInput): Issue[] {
  const out: Issue[] = []
  if (x.photoBytes >= 0.8 * PHOTO_LIMIT) out.push({ kind: 'photos', pct: Math.round((x.photoBytes / PHOTO_LIMIT) * 100) })
  if (x.largest && x.largest.bytes >= 0.7 * DOC_LIMIT) out.push({ kind: 'doc', label: x.largest.label, pct: Math.round((x.largest.bytes / DOC_LIMIT) * 100) })
  if (backupDue(x.lastBackup, x.now)) out.push({ kind: 'backup', last: x.lastBackup })
  if (x.syncErrors) out.push({ kind: 'sync', errors: x.syncErrors })
  if (x.goals.length) out.push({ kind: 'goals', refs: x.goals })
  if (x.folders.length) out.push({ kind: 'folder', items: x.folders })
  if (x.recipes.length) out.push({ kind: 'recipe', meals: x.recipes })
  for (const d of x.dups) out.push({ kind: 'dup', ...d })
  if (x.incomplete.length) out.push({ kind: 'incomplete', refs: x.incomplete })
  return out
}
