import type { CalEvent, Entry, Folder, Goal, Item, Module, Recipe, SavingGoal, Target } from '../types'
import { monthDay } from './calendar'
import { isDone } from './collections'
import { toISO } from './dates'
import { formatMoney } from './finance'
import { closedOn, milestoneList } from './goals'
import { entryTitle, MOODS, TYPES } from './journal'

// 生活时间线：把重要的事排成一条（规则见 docs/2026-11-25-review-timeline-health-design.md 第 3 节）。
// 不放任务、记账、习惯打卡、每天的健康记录（每天都有，太多），也不放今天以后的

export type TLKind = 'journal' | 'goal' | 'collection' | 'event' | 'recipe' | 'saving'
// 顺序也是同一天里的先后
export const TL_KINDS: [TLKind, string][] = [['journal', '日记'], ['goal', '目标'], ['collection', '收藏'], ['event', '事件'], ['recipe', '食谱'], ['saving', '存钱']]

export type TLItem = { key: string; kind: TLKind; date: string; emoji: string; title: string; sub: string; photo: string | null; go: { page: Module; target: Target } }

export type TLData = { entries: Entry[]; goals: Goal[]; folders: Folder[]; items: Item[]; events: CalEvent[]; recipes: Recipe[]; savings: SavingGoal[] }

// 跨日的事件：同一个月写「8–10 日」，跨月写「1月30日 – 2月2日」
function span(e: CalEvent) {
  if (e.end === e.start) return ''
  return e.start.slice(0, 7) === e.end.slice(0, 7) ? ` · ${Number(e.start.slice(8))}–${Number(e.end.slice(8))} 日` : ` · ${monthDay(e.start)} – ${monthDay(e.end)}`
}

// 累计存入第一次够目标的那天（后来取出也照样算达成过）
function reachedOn(s: SavingGoal) {
  if (s.target <= 0) return null
  let sum = 0
  for (const m of [...s.moves].sort((a, b) => a.date.localeCompare(b.date))) {
    sum += m.amount
    if (sum >= s.target) return m.date
  }
  return null
}

export function timeline(d: TLData, today: string): TLItem[] {
  const out: TLItem[] = []
  for (const e of d.entries) {
    out.push({
      key: 'entry:' + e.id, kind: 'journal', date: e.date, emoji: e.mood ? MOODS[e.mood - 1].emoji : '📖', title: entryTitle(e),
      sub: [TYPES.find(([t]) => t === e.type)?.[1] ?? '日记', e.place?.trim()].filter(Boolean).join(' · '), photo: e.photos?.[0]?.id ?? null,
      go: { page: 'journal', target: { id: e.id } },
    })
  }
  for (const g of d.goals) {
    const go = { page: 'goals' as Module, target: { id: g.id } }
    if (g.status === 'done') out.push({ key: 'goal:' + g.id, kind: 'goal', date: closedOn(g) || toISO(new Date(g.updatedAt)), emoji: g.emoji, title: `完成目标「${g.title}」`, sub: '', photo: null, go })
    for (const m of milestoneList(g)) {
      if (m.done && m.doneAt) out.push({ key: `milestone:${g.id}:${m.id}`, kind: 'goal', date: m.doneAt, emoji: g.emoji, title: `完成里程碑「${m.text}」`, sub: g.title, photo: null, go })
    }
  }
  const folders = new Map(d.folders.map((f) => [f.id, f]))
  for (const i of d.items) {
    const f = folders.get(i.folderId)
    if (!f || !i.doneAt || !isDone(f, i.status)) continue
    out.push({
      key: 'item:' + i.id, kind: 'collection', date: i.doneAt, emoji: f.emoji, title: i.title, sub: f.name + (i.rating ? ` · ${'★'.repeat(i.rating)}` : ''),
      photo: i.photos?.[0]?.id ?? null, go: { page: 'collections', target: { folderId: f.id, id: i.id } },
    })
  }
  for (const e of d.events) {
    if (e.repeat !== 'none') continue
    out.push({ key: 'event:' + e.id, kind: 'event', date: e.start, emoji: e.emoji, title: e.title, sub: '日历' + span(e), photo: null, go: { page: 'calendar', target: { date: e.start, id: e.id } } })
  }
  for (const r of d.recipes) {
    const first = r.cooked.map((c) => c.date).sort()[0]
    if (first) out.push({ key: 'recipe:' + r.id, kind: 'recipe', date: first, emoji: r.emoji, title: `第一次煮 ${r.name}`, sub: '食谱', photo: r.photos?.[0]?.id ?? null, go: { page: 'recipes', target: { id: r.id } } })
  }
  for (const s of d.savings) {
    const date = reachedOn(s)
    if (date) out.push({ key: 'saving:' + s.id, kind: 'saving', date, emoji: s.emoji, title: `存够了「${s.name}」`, sub: formatMoney(s.target), photo: null, go: { page: 'finance', target: { tab: 'savings', id: s.id } } })
  }
  const order = (k: TLKind) => TL_KINDS.findIndex(([x]) => x === k)
  return out.filter((x) => x.date <= today).sort((a, b) => b.date.localeCompare(a.date) || order(a.kind) - order(b.kind))
}

// 按月分组（已经是新的在前）：每年的第一组写「2026 · 11 月」，同一年后面的只写「10 月」
export function byMonth(list: TLItem[]) {
  const groups: { month: string; title: string; items: TLItem[] }[] = []
  for (const x of list) {
    const month = x.date.slice(0, 7)
    const last = groups.at(-1)
    if (last?.month === month) last.items.push(x)
    else {
      const m = `${Number(month.slice(5))} 月`
      groups.push({ month, title: last?.month.slice(0, 4) === month.slice(0, 4) ? m : `${month.slice(0, 4)} · ${m}`, items: [x] })
    }
  }
  return groups
}
