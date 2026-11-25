// 首页的搜索：一次找遍所有模块；规则见 docs/2026-11-25-quick-add-search-trash-design.md 第 2 节
import type { Bill, CalEvent, Entry, FinanceSettings, Folder, Goal, GoalStatus, GroceryList, Habit, Item, Module, Recipe, SavingGoal, Target, Task, Tx, WellDay } from '../types'
import { fromISO, toISO } from './dates'
import { dueOf } from './goals'
import { formatMoney } from './finance'
import { MODULES } from './modules'

export type Hit = { key: string; emoji: string; title: string; sub: string; date: string | null; go: { page: Module; target: Target } }
export type Group = { module: Module; emoji: string; name: string; hits: Hit[] }
// null = 还没读到
export type SearchData = {
  goals: Goal[] | null
  tasks: Task[] | null
  events: CalEvent[] | null
  habits: Habit[] | null
  txs: Tx[] | null
  bills: Bill[] | null
  savings: SavingGoal[] | null
  financeSettings: FinanceSettings | null // 只拿分类的 emoji，没读到用 💰
  entries: Entry[] | null
  days: Record<string, WellDay> | null
  folders: Folder[] | null
  items: Item[] | null
  recipes: Recipe[] | null
  grocery: GroceryList[] | null
}

// 全形半形当一样、不分大小写
const norm = (s: string) => s.normalize('NFKC').toLowerCase()
export const terms = (q: string) => norm(q).split(/\s+/).filter(Boolean)

// 比对到的那一段：前后各 radius 个字，截掉的加「…」；换行变空格
export function snippet(text: string, term: string, radius = 12) {
  const flat = text.replace(/\s+/g, ' ').trim()
  const n = norm(flat)
  const src = n.length === flat.length ? flat : n
  const i = n.indexOf(term)
  if (i < 0) return src
  const start = Math.max(0, i - radius)
  const end = Math.min(src.length, i + term.length + radius)
  return (start > 0 ? '…' : '') + src.slice(start, end) + (end < src.length ? '…' : '')
}

// 标出比对到的字：[开始, 结束] 的位置，按开始排（不分大小写、全半形）
export function markRanges(text: string, ts: string[]): [number, number][] {
  const n = norm(text)
  const hay = n.length === text.length ? n : text.toLowerCase()
  const out: [number, number][] = []
  for (const t of ts) for (let i = hay.indexOf(t); t && i >= 0; i = hay.indexOf(t, i + t.length)) out.push([i, i + t.length])
  return out.sort((a, b) => a[0] - b[0])
}

// 一个候选：fields 是要搜的文字；sub 是平常的小字；open = 没做的任务（排最前面）
type Cand = { key: string; emoji: string; title: string; sub: string; fields: string[]; date: string | null; open?: boolean; go: { page: Module; target: Target } }

const STATUS: Record<GoalStatus, string> = { todo: '还没开始', doing: '进行中', paused: '暂停', done: '完成', cancelled: '取消' }
const firstLine = (s: string) => s.split('\n').find((l) => l.trim())?.trim() ?? ''
const alive = <T>(list: T[] | null) => (list ?? []).filter((x) => !(x as { deletedAt?: number }).deletedAt)

function candidates(d: SearchData, today: string): Partial<Record<Module, Cand[]>> {
  const year = today.slice(0, 4)
  const day = (iso: string) => {
    const x = fromISO(iso)
    return `${iso.slice(0, 4) === year ? '' : `${x.getFullYear()}年`}${x.getMonth() + 1}月${x.getDate()}日`
  }
  const folders = new Map((d.folders ?? []).map((f) => [f.id, f]))
  const catEmoji = new Map([...(d.financeSettings?.expenseCats ?? []), ...(d.financeSettings?.incomeCats ?? [])].map((c) => [c.name, c.emoji]))

  return {
    goals: alive(d.goals).map((g) => {
      const due = dueOf(g)
      return { key: 'goal:' + g.id, emoji: g.emoji, title: g.title, sub: due ? `截止 ${day(due)}` : STATUS[g.status], fields: [g.title, g.note, ...Object.values(g.milestones ?? {}).map((m) => m.text)], date: null, go: { page: 'goals', target: { id: g.id } } }
    }),
    tasks: alive(d.tasks).map((t) => {
      const closed = t.closedAt ? toISO(new Date(t.closedAt)) : null
      const sub = t.status === 'open' ? (t.date ? day(t.date) : t.someday ? '以后再说' : '收件箱') : `${t.status === 'done' ? '已完成' : '已取消'}${closed ? ` · ${day(closed)}` : ''}`
      return { key: 'task:' + t.id, emoji: t.status === 'open' ? '○' : '✓', title: t.title, sub, fields: [t.title, t.notes], date: t.status === 'open' ? t.date : closed, open: t.status === 'open', go: { page: 'tasks', target: { id: t.id } } }
    }),
    calendar: alive(d.events).map((e) => ({
      key: 'event:' + e.id, emoji: e.emoji, title: e.title, sub: `${day(e.start)} ${e.time ?? '全天'}`, fields: [e.title, e.note], date: e.start, go: { page: 'calendar', target: { date: e.start, id: e.id } },
    })),
    habits: alive(d.habits).map((h) => ({ key: 'habit:' + h.id, emoji: h.emoji, title: h.name, sub: '习惯', fields: [h.name], date: null, go: { page: 'habits', target: { id: h.id } } })),
    finance: [
      ...alive(d.bills).map((b) => ({ key: 'bill:' + b.id, emoji: b.emoji, title: b.name, sub: `固定支出 · ${formatMoney(b.amount)}`, fields: [b.name], date: null, go: { page: 'finance' as Module, target: { editBill: b.id } } })),
      ...alive(d.savings).map((s) => ({ key: 'saving:' + s.id, emoji: s.emoji, title: s.name, sub: '存钱目标', fields: [s.name], date: null, go: { page: 'finance' as Module, target: { tab: 'savings' as const, id: s.id } } })),
      ...alive(d.txs).map((t) => ({
        key: 'tx:' + t.id, emoji: (t.category && catEmoji.get(t.category)) || '💰', title: `${day(t.date)} · ${formatMoney(t.amount)}`,
        sub: [t.category, t.note].filter(Boolean).join(' · '), fields: [t.note, t.category ?? '', (t.amount / 100).toFixed(2)], date: t.date, go: { page: 'finance' as Module, target: { id: t.id } },
      })),
    ],
    journal: alive(d.entries).map((e) => ({
      key: 'entry:' + e.id, emoji: '📖', title: `${day(e.date)} · ${e.title || firstLine(e.body) || '（没有标题）'}`, sub: e.title ? firstLine(e.body) : '',
      fields: [e.title, e.body, ...(e.items ?? []), ...(e.tags ?? []), e.place ?? ''], date: e.date, go: { page: 'journal', target: { id: e.id } },
    })),
    wellness: Object.entries(d.days ?? {}).filter(([, w]) => w.note?.trim()).map(([date, w]) => ({
      key: 'day:' + date, emoji: '🌿', title: day(date), sub: firstLine(w.note), fields: [w.note], date, go: { page: 'wellness', target: { date } },
    })),
    collections: alive(d.items).filter((i) => folders.has(i.folderId)).map((i) => {
      const f = folders.get(i.folderId)!
      const values = Object.values(i.values ?? {}).filter((v): v is string => typeof v === 'string')
      return { key: 'item:' + i.id, emoji: f.emoji, title: i.title, sub: f.name, fields: [i.title, i.note, i.review, ...(i.notes ?? []).map((n) => n.text), ...(i.tags ?? []), ...values], date: null, go: { page: 'collections', target: { folderId: f.id, id: i.id } } }
    }),
    recipes: [
      ...alive(d.recipes).map((r) => ({ key: 'recipe:' + r.id, emoji: r.emoji, title: r.name, sub: r.category ?? '', fields: [r.name, ...r.ingredients.map((x) => x.name), ...r.tags, r.note], date: null, go: { page: 'recipes' as Module, target: { id: r.id } } })),
      ...alive(d.grocery).map((g) => ({ key: 'grocery:' + g.id, emoji: g.emoji, title: g.name, sub: '买菜清单', fields: [g.name, ...Object.values(g.items ?? {}).map((x) => x.name)], date: null, go: { page: 'recipes' as Module, target: { tab: 'grocery' as const, id: g.id } } })),
    ],
  }
}

// 每组里面：没做的任务在前；有日期的新的在前；其他按名称
function order(a: Cand, b: Cand) {
  if (!!a.open !== !!b.open) return a.open ? -1 : 1
  if (a.date && b.date) return b.date.localeCompare(a.date)
  if (a.date || b.date) return a.date ? -1 : 1
  return a.title.localeCompare(b.title, 'zh')
}

// 还没读到资料时写的模块名
const LOADING: [keyof SearchData, string][] = [
  ['goals', '目标'], ['tasks', '任务'], ['events', '日历'], ['habits', '习惯'], ['txs', '记账'], ['bills', '记账'], ['savings', '记账'],
  ['entries', '日记'], ['days', '健康'], ['folders', '收藏'], ['items', '收藏'], ['recipes', '食谱'], ['grocery', '食谱'],
]

// 几个词都要出现在同一条里（可以在不同栏位）；组的顺序和首页模块格子一样，没有结果的组不出现
export function search(q: string, d: SearchData, today: string): { groups: Group[]; loading: string[] } {
  const loading = [...new Set(LOADING.filter(([k]) => d[k] === null).map(([, name]) => name))]
  const ts = terms(q)
  if (!ts.length) return { groups: [], loading }
  const all = candidates(d, today)
  const groups: Group[] = []
  for (const m of MODULES) {
    const hits = (all[m.id] ?? [])
      .filter((c) => {
        const hay = norm(c.fields.join('\n'))
        return ts.every((t) => hay.includes(t))
      })
      .sort(order)
      .map(({ key, emoji, title, sub, fields, date, go }): Hit => {
        // 比对到的不在标题时，小字写比对到的那一段（平常的小字很短又有那个字就照旧）
        const t = ts.find((x) => !norm(title).includes(x))
        if (!t || (norm(sub).includes(t) && sub.length <= 24)) return { key, emoji, title, sub, date, go }
        return { key, emoji, title, sub: snippet(fields.find((f) => norm(f).includes(t)) ?? sub, t), date, go }
      })
    if (hits.length) groups.push({ module: m.id, emoji: m.emoji, name: m.name, hits })
  }
  return { groups, loading }
}
