import { describe, expect, it } from 'vitest'
import type { Entry } from '../types'
import { entryChanged, hasContent, monthRecap, MOODS, normalizeTag, onThisDay, photoBytes, searchEntries, tagSuggestions, withPendingTag, yearRecap } from './journal'
import { chooseStep } from './photo'

let n = 0
const en = (p: Partial<Entry>): Entry => ({
  id: `e${++n}`, type: 'diary', date: '2026-11-23', mood: null, title: '', body: '', items: [], photos: [], tags: [], place: '',
  createdAt: 0, updatedAt: 0, ...p,
})

describe('心情', () => {
  it('5 档 emoji 和名称', () => {
    expect(MOODS.map((m) => m.emoji).join('')).toBe('✨🌤️☁️🌧️☔️')
    expect(MOODS.map((m) => m.name).join(' ')).toBe('很好 不错 一般 低落 很差')
  })
})

describe('内容和标签', () => {
  it('标题、正文、感恩三行至少写一样', () => {
    expect(hasContent(en({ title: '标题' }))).toBe(true)
    expect(hasContent(en({ body: '正文' }))).toBe(true)
    expect(hasContent(en({ type: 'gratitude', items: ['', '一件事', ''] }))).toBe(true)
    expect(hasContent(en({ title: '  ', body: ' \n ', items: [' ', '', ''] }))).toBe(false)
  })
  it('标签去掉 #、空格，和用过的不分大小写合并', () => {
    expect(normalizeTag('#Work ', ['work'])).toBe('work')
    expect(normalizeTag('##旅行', [])).toBe('旅行')
    expect(normalizeTag('  ', [])).toBe(null)
  })
  it('标签建议按用过的次数排', () => {
    const es = [en({ tags: ['工作', '朋友'] }), en({ tags: ['工作'] }), en({ tags: ['家人', '朋友'] }), en({ tags: ['工作'] })]
    expect(tagSuggestions(es)).toEqual(['工作', '朋友', '家人'])
  })
})

describe('那年今天', () => {
  it('往年同一天，从近到远，今年的不算', () => {
    const es = [en({ date: '2023-11-23' }), en({ date: '2025-11-23' }), en({ date: '2026-11-23' }), en({ date: '2025-11-22' })]
    expect(onThisDay(es, '2026-11-23').map((x) => [x.entry.date, x.years])).toEqual([['2025-11-23', 1], ['2023-11-23', 3]])
  })
  it('2 月 29 日的日记在非闰年的 2 月 28 日出现', () => {
    const es = [en({ date: '2024-02-29' })]
    expect(onThisDay(es, '2027-02-28').map((x) => x.years)).toEqual([3])
    expect(onThisDay(es, '2028-02-28')).toEqual([])
    expect(onThisDay(es, '2028-02-29').map((x) => x.years)).toEqual([4])
  })
})

describe('回顾', () => {
  it('按月：篇数、写了几天、照片、每天的心情、心情分布、常用标签', () => {
    const es = [
      en({ date: '2026-11-23', createdAt: 1, mood: 4 }),
      en({ date: '2026-11-23', createdAt: 2, mood: 2 }),
      en({ date: '2026-11-23', createdAt: 3, mood: null }),
      en({ date: '2026-11-20', mood: 3, photos: [{ id: 'p1', bytes: 1 }, { id: 'p2', bytes: 1 }] }),
      en({ date: '2026-11-02', mood: 3, tags: ['a'] }),
      en({ date: '2026-10-31', mood: 1, tags: ['b'] }),
    ]
    const r = monthRecap(es, '2026-11')
    expect([r.count, r.days, r.photos.length]).toEqual([5, 3, 2])
    expect(r.moodByDay).toEqual({ '2026-11-23': 2, '2026-11-20': 3, '2026-11-02': 3 })
    expect(r.moodCounts).toEqual([0, 1, 2, 1, 0])
    expect(r.topTags).toEqual([{ tag: 'a', count: 1 }])
  })
  it('按年：12 个月，各月篇数、最多的心情（一样多取好的）、第一张照片', () => {
    const es = [
      en({ date: '2026-03-20', mood: 4, photos: [{ id: 'late', bytes: 1 }] }),
      en({ date: '2026-03-05', mood: 1, photos: [{ id: 'early', bytes: 1 }] }),
      en({ date: '2025-03-01', mood: 5 }),
    ]
    const y = yearRecap(es, 2026)
    expect(y).toHaveLength(12)
    expect(y[2]).toEqual({ month: '2026-03', count: 2, mood: 1, photo: { id: 'early', bytes: 1 } })
    expect(y[0]).toEqual({ month: '2026-01', count: 0, mood: null, photo: null })
  })
})

describe('搜索', () => {
  const a = en({ date: '2026-11-23', createdAt: 2, body: '晚上吃了 Nasi Lemak', mood: 2, tags: ['朋友'] })
  const b = en({ date: '2026-11-23', createdAt: 1, place: '槟城', mood: 1 })
  const c = en({ date: '2026-11-22', type: 'gratitude', items: ['妈妈煮的汤', '', ''], tags: ['家人'] })
  const es = [c, b, a]
  it('文字搜标题、正文、感恩、标签、地点，不分大小写，新的在前', () => {
    expect(searchEntries(es, { text: 'nasi', mood: null, tag: null })).toEqual([a])
    expect(searchEntries(es, { text: '槟城', mood: null, tag: null })).toEqual([b])
    expect(searchEntries(es, { text: '汤', mood: null, tag: null })).toEqual([c])
    expect(searchEntries(es, { text: '家人', mood: null, tag: null })).toEqual([c])
    expect(searchEntries(es, { text: '', mood: null, tag: null })).toEqual([a, b, c])
  })
  it('按心情、标签筛选', () => {
    expect(searchEntries(es, { text: '', mood: 1, tag: null })).toEqual([b])
    expect(searchEntries(es, { text: '', mood: null, tag: '朋友' })).toEqual([a])
  })
})

describe('照片空间', () => {
  it('大图加上小图（按大图的 1/10 估算）', () => {
    expect(photoBytes([en({ photos: [{ id: 'a', bytes: 150000 }] }), en({ photos: [{ id: 'b', bytes: 100000 }] })])).toBe(275000)
  })
})

describe('审查发现的问题', () => {
  it('有没有改过：改了才需要问「确定不要了吗」', () => {
    const a = en({ body: '原来' })
    expect(entryChanged(a, { ...a }, 0, 0)).toBe(false)
    expect(entryChanged(a, { ...a, body: '改了' }, 0, 0)).toBe(true)
    expect(entryChanged(a, { ...a }, 1, 0)).toBe(true)
    expect(entryChanged(a, { ...a }, 0, 1)).toBe(true)
  })
  it('打了字没点「添加」的标签，保存时也加上；同一次加的不分大小写合并', () => {
    expect(withPendingTag(['工作'], ' #旅行 ', [])).toEqual(['工作', '旅行'])
    expect(withPendingTag(['Travel'], 'travel', [])).toEqual(['Travel'])
    expect(withPendingTag(['工作'], '  ', [])).toEqual(['工作'])
    expect(withPendingTag([], 'work', ['Work'])).toEqual(['Work'])
  })
  it('搜索时开头的 # 不影响', () => {
    const a = en({ tags: ['朋友'] })
    expect(searchEntries([a, en({})], { text: '#朋友', mood: null, tag: null })).toEqual([a])
  })
  it('照片压缩：选第一个够小的；都不够小但没超过上限就用最后一个；超过上限就放弃', () => {
    expect(chooseStep([400, 300, 200, 100], 250, 700)).toBe(2)
    expect(chooseStep([900, 800, 600], 250, 700)).toBe(2)
    expect(chooseStep([900, 800, 750], 250, 700)).toBe(null)
  })
})
