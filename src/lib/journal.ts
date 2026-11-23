import type { Entry, JournalPhoto, JournalType, Mood } from '../types'
import { daysInMonth } from './dates'

// 规则见 docs/2026-11-23-journal-design.md

export const MOODS = [
  { emoji: '✨', name: '很好' },
  { emoji: '🌤️', name: '不错' },
  { emoji: '☁️', name: '一般' },
  { emoji: '🌧️', name: '低落' },
  { emoji: '☔️', name: '很差' },
]

export const TYPES: [JournalType, string][] = [['diary', '日记'], ['note', '随手记'], ['gratitude', '感恩'], ['reflection', '反思']]

export const hasContent = (e: Entry) => [e.title, e.body, ...e.items].some((s) => s.trim())

// 写日记时有没有改过（改过才在关掉时问「确定不要了吗」）
export const entryChanged = (before: Entry, now: Entry, added: number, removed: number) =>
  added > 0 || removed > 0 || JSON.stringify(before) !== JSON.stringify(now)

// 去掉开头的 #；和用过的标签不分大小写合并
export function normalizeTag(s: string, known: string[]) {
  const t = s.trim().replace(/^#+/, '').trim()
  if (!t) return null
  return known.find((k) => k.toLowerCase() === t.toLowerCase()) ?? t
}

function countTags(entries: Entry[]) {
  const m = new Map<string, number>()
  for (const e of entries) for (const t of e.tags) m.set(t, (m.get(t) ?? 0) + 1)
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
}

export const tagSuggestions = (entries: Entry[]) => countTags(entries).map(([t]) => t)

// 把输入框里的标签加进去（打了字没点「添加」就保存也算）；这次已经加的也一起不分大小写合并
export function withPendingTag(tags: string[], text: string, known: string[]) {
  const t = normalizeTag(text, [...tags, ...known])
  return t && !tags.includes(t) ? [...tags, t] : tags
}

const newestFirst = (a: Entry, b: Entry) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt

// 往年同一天的日记，从近到远；非闰年的 2 月 28 日也显示往年 2 月 29 日的
export function onThisDay(entries: Entry[], today: string) {
  const year = Number(today.slice(0, 4))
  const md = today.slice(5)
  const days = md === '02-28' && daysInMonth(`${year}-02`) === 28 ? ['02-28', '02-29'] : [md]
  return entries
    .filter((e) => Number(e.date.slice(0, 4)) < year && days.includes(e.date.slice(5)))
    .sort(newestFirst)
    .map((entry) => ({ entry, years: year - Number(entry.date.slice(0, 4)) }))
}

const tally = (entries: Entry[]) => {
  const c = [0, 0, 0, 0, 0]
  for (const e of entries) if (e.mood) c[e.mood - 1]++
  return c
}

export function monthRecap(entries: Entry[], month: string) {
  const es = entries.filter((e) => e.date.startsWith(month)).sort(newestFirst)
  // 同一天几篇：取最后写的、有填心情的那篇
  const moodByDay: Record<string, Mood> = {}
  for (const e of [...es].sort((a, b) => a.createdAt - b.createdAt)) if (e.mood) moodByDay[e.date] = e.mood
  return {
    count: es.length,
    days: new Set(es.map((e) => e.date)).size,
    photos: es.flatMap((e) => e.photos),
    moodByDay,
    moodCounts: tally(es),
    topTags: countTags(es).slice(0, 5).map(([tag, count]) => ({ tag, count })),
  }
}

export function yearRecap(entries: Entry[], year: number) {
  return Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, '0')}`
    const es = entries.filter((e) => e.date.startsWith(month)).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
    const c = tally(es)
    const top = Math.max(...c)
    return {
      month,
      count: es.length,
      mood: top ? ((c.indexOf(top) + 1) as Mood) : null, // 一样多取比较好的那档
      photo: (es.find((e) => e.photos.length)?.photos[0] ?? null) as JournalPhoto | null,
    }
  })
}

export function searchEntries(entries: Entry[], q: { text: string; mood: Mood | null; tag: string | null }) {
  const t = q.text.trim().replace(/^#+/, '').toLowerCase() // 卡片上标签显示成 #朋友，搜的时候也可能带 #
  return entries
    .filter(
      (e) =>
        (!q.mood || e.mood === q.mood) &&
        (!q.tag || e.tags.includes(q.tag)) &&
        (!t || [e.title, e.body, ...e.items, ...e.tags, e.place].join('\n').toLowerCase().includes(t)),
    )
    .sort(newestFirst)
}

// 照片大概占多少空间：大图加上小图（按大图的 1/10 估算）
export const photoBytes = (entries: Entry[]) => Math.round(entries.reduce((s, e) => s + e.photos.reduce((p, x) => p + x.bytes, 0), 0) * 1.1)
