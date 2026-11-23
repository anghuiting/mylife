import { describe, expect, it } from 'vitest'
import type { Folder, Item } from '../types'
import { collectionsLoaded, DEFAULT_COLLECTIONS, folderStats, homeCollectionText, searchItems, setStatus, sortItems, subtitle } from './collections'
import { photoBytes } from './journal'

const T = '2026-11-23'
const F = (id: string) => DEFAULT_COLLECTIONS.folders.find((f) => f.id === id)!
let n = 0
const it_ = (p: Partial<Item>): Item => ({
  id: `i${++n}`, folderId: 'books', title: '书', status: null, values: {}, photos: [], link: '', tags: [], note: '', rating: null, review: '', notes: [],
  doneAt: null, createdAt: 0, updatedAt: 0, ...p,
})

describe('默认收藏夹', () => {
  it('8 个，状态和栏位', () => {
    expect(DEFAULT_COLLECTIONS.folders.map((f) => f.emoji + f.name).join(' ')).toBe('✈️旅行 🎁心愿单 📍想去的地方 🍜美食发现 🎬电影和剧 📚书 🎟️体验 💡灵感')
    expect(F('books').statuses).toEqual(['想读', '在读', '读完'])
    expect(F('ideas').statuses).toEqual([])
    expect(F('wishlist').fields.find((f) => f.price)?.name).toBe('价格')
    expect(F('travel').layout).toBe('grid')
  })
})

describe('状态', () => {
  const books = F('books')
  it('变成最后一个状态记下完成日期，改回去清掉；点同一个不变', () => {
    const a = it_({ status: '想读' })
    const done = setStatus(books, a, '读完', T)
    expect([done.status, done.doneAt]).toEqual(['读完', T])
    expect(setStatus(books, done, '在读', '2026-11-30')).toMatchObject({ status: '在读', doneAt: null })
    expect(setStatus(books, done, '读完', '2026-11-30')).toBe(done)
  })
})

describe('收藏夹统计和排序', () => {
  const wish = F('wishlist')
  const price = wish.fields.find((f) => f.price)!.id
  it('每个状态几项；没完成的总价', () => {
    const items = [
      it_({ folderId: 'wishlist', status: '想买', values: { [price]: 10000 } }),
      it_({ folderId: 'wishlist', status: '打算买', values: { [price]: 5000 } }),
      it_({ folderId: 'wishlist', status: '买了', values: { [price]: 20000 } }),
      it_({ folderId: 'books', status: '想读' }),
    ]
    expect(folderStats(wish, items)).toEqual({ counts: { 想买: 1, 打算买: 1, 买了: 1 }, total: 3, openPrice: 15000 })
    expect(folderStats(F('books'), items).openPrice).toBe(null)
  })
  it('没完成的按更新时间、完成的按完成日期，新的在前', () => {
    const a = it_({ status: '想读', updatedAt: 1 })
    const b = it_({ status: '在读', updatedAt: 3 })
    const c = it_({ status: '读完', doneAt: '2026-11-01', updatedAt: 9 })
    const d = it_({ status: '读完', doneAt: '2026-11-20', updatedAt: 2 })
    expect(sortItems(F('books'), [a, c, b, d]).map((x) => x.id)).toEqual([b.id, a.id, d.id, c.id])
  })
})

describe('副标题', () => {
  it('第一个文字 / 选项栏位 + 日期 + 价格', () => {
    const books = F('books')
    expect(subtitle(books, it_({ values: { [books.fields[0].id]: '岸见一郎' } }))).toBe('岸见一郎')
    const tr = F('travel')
    const [place, date] = tr.fields
    expect(subtitle(tr, it_({ values: { [place.id]: '槟城', [date.id]: '2026-12-20' } }))).toBe('槟城 · 12月20日')
    const w = F('wishlist')
    expect(subtitle(w, it_({ values: { [w.fields[0].id]: 19900 } }))).toBe('RM 199.00')
    expect(subtitle(books, it_({}))).toBe('')
  })
})

describe('搜索', () => {
  const books = F('books')
  const a = it_({ title: '被讨厌的勇气', values: { [books.fields[0].id]: '岸见一郎' }, tags: ['心理学'] })
  const b = it_({ title: '小王子', review: '最喜欢狐狸那一段', notes: [{ id: 'n', date: T, text: '摘抄：只有用心才能看清' }] })
  const c = it_({ title: 'Nasi Lemak 店', note: '在 Bangsar' })
  it('名称、感想、笔记、标签、栏位、备注，不分大小写，开头的 # 不算', () => {
    const all = [a, b, c]
    expect(searchItems(all, '岸见')).toEqual([a])
    expect(searchItems(all, '#心理学')).toEqual([a])
    expect(searchItems(all, '狐狸')).toEqual([b])
    expect(searchItems(all, '摘抄')).toEqual([b])
    expect(searchItems(all, 'bangsar')).toEqual([c])
    expect(searchItems(all, '  ')).toEqual([])
  })
})

describe('首页收藏格', () => {
  it('件数最多的两个没完成的状态（一样多时进行中的在前）', () => {
    const items = [
      ...Array.from({ length: 5 }, () => it_({ folderId: 'movies', status: '想看' })),
      it_({ folderId: 'books', status: '想读' }),
      it_({ folderId: 'books', status: '在读' }),
      it_({ folderId: 'books', status: '读完' }),
    ]
    expect(homeCollectionText(DEFAULT_COLLECTIONS.folders, items)).toBe('想看 5 · 在读 1')
    expect(homeCollectionText(DEFAULT_COLLECTIONS.folders, [])).toBe('还没有收藏')
    expect(homeCollectionText(DEFAULT_COLLECTIONS.folders, [it_({ folderId: 'ideas' })])).toBe('共 1 项')
  })
})

describe('设置和照片', () => {
  it('设置要等服务器确认才用默认值', () => {
    expect(collectionsLoaded({ exists: false, fromCache: true })).toBe(null)
    expect(collectionsLoaded({ exists: false, fromCache: false })?.folders).toHaveLength(8)
    const mine: Folder = { ...F('books'), id: 'wine', name: '酒' }
    expect(collectionsLoaded({ exists: true, fromCache: true, data: { folders: [mine] } })?.folders.map((f) => f.name)).toEqual(['酒'])
  })
  it('照片空间也算收藏里的照片', () => {
    expect(photoBytes([it_({ photos: [{ id: 'p', bytes: 100000 }] })])).toBe(110000)
  })
})
