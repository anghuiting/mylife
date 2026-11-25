import { describe, expect, it } from 'vitest'
import type { Folder, Item } from '../types'
import { applyDoneAt, collectionsLoaded, DEFAULT_COLLECTIONS, deleteFolderLists, folderBackLists, folderStats, homeCollectionText, onlyTimeChanged, parseNumberField, parseOptions, remapItem, searchItems, setStatus, shownFilter, sortItems, subtitle } from './collections'
import { safely } from './text'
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
  const c = it_({ title: 'Nasi Lemak 店', note: '在 Bangsar', values: { gone: '删掉的栏位里的字' } })
  it('名称、感想、笔记、标签、栏位、备注，不分大小写，开头的 # 不算', () => {
    const all = [a, b, c]
    expect(searchItems(all, DEFAULT_COLLECTIONS.folders, '岸见')).toEqual([a])
    expect(searchItems(all, DEFAULT_COLLECTIONS.folders, '#心理学')).toEqual([a])
    expect(searchItems(all, DEFAULT_COLLECTIONS.folders, '狐狸')).toEqual([b])
    expect(searchItems(all, DEFAULT_COLLECTIONS.folders, '摘抄')).toEqual([b])
    expect(searchItems(all, DEFAULT_COLLECTIONS.folders, 'bangsar')).toEqual([c])
    expect(searchItems(all, DEFAULT_COLLECTIONS.folders, '  ')).toEqual([])
    expect(searchItems(all, DEFAULT_COLLECTIONS.folders, '删掉的栏位')).toEqual([]) // 删掉的栏位不再搜得到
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

describe('审查发现的问题', () => {
  const books = F('books')
  it('新加的一项直接放在最后一个状态，也记下完成日期；本来就完成的保留原来的日期', () => {
    expect(applyDoneAt(books, null, it_({ status: '读完' }), T).doneAt).toBe(T)
    const done = it_({ status: '读完', doneAt: '2026-11-01' })
    expect(applyDoneAt(books, done, { ...done, title: '改名' }, T).doneAt).toBe('2026-11-01')
    expect(applyDoneAt(books, done, { ...done, status: '在读' }, T).doneAt).toBe(null)
  })
  it('只改了时间不算改动（不重复写、不跳到最上面）', () => {
    const a = it_({ updatedAt: 1 })
    expect(onlyTimeChanged(a, { ...a, updatedAt: 99 })).toBe(true)
    expect(onlyTimeChanged(a, { ...a, rating: 3, updatedAt: 99 })).toBe(false)
  })
  it('筛选的状态被改名或删掉了，就当成「全部」', () => {
    expect(shownFilter(books, '在读')).toBe('在读')
    expect(shownFilter(books, '读过')).toBe(null)
    expect(shownFilter(books, null)).toBe(null)
  })
  it('数字栏位：可以有小数；看不懂的不存', () => {
    expect(parseNumberField('13.5')).toBe(13.5)
    expect(parseNumberField('0.5')).toBe(0.5)
    expect(parseNumberField('1,000')).toBe(1000)
    expect(parseNumberField('')).toBe(null)
    expect(parseNumberField('abc')).toBe('invalid')
  })
  it('选项去掉重复和空的', () => {
    expect(parseOptions('便宜、中等，贵、便宜, ')).toEqual(['便宜', '中等', '贵'])
  })
  it('改收藏夹：状态改名、删掉、调顺序后，里面的东西跟着改，完成日期也对', () => {
    const next = { ...books, statuses: ['想读', '读完', '在读'] } // 「在读」变成最后一个
    const reading = it_({ status: '在读' })
    const finished = it_({ status: '读完', doneAt: '2026-11-01' })
    expect(remapItem(books, next, new Map(), reading, T)).toMatchObject({ status: '在读', doneAt: T })
    expect(remapItem(books, next, new Map(), finished, T)).toMatchObject({ status: '读完', doneAt: null })
    const renamed = { ...books, statuses: ['想读', '在读', '看完'] }
    expect(remapItem(books, renamed, new Map([['读完', '看完']]), finished, T)).toMatchObject({ status: '看完', doneAt: '2026-11-01' })
    const fewer = { ...books, statuses: ['在读', '读完'] }
    expect(remapItem(books, fewer, new Map(), it_({ status: '想读' }), T)).toMatchObject({ status: '在读', doneAt: null })
    expect(remapItem(books, books, new Map(), reading, T)).toBe(null) // 没变就不用写
  })
  it('改收藏夹：栏位打开 / 关掉「价格」会换算；换了类型看不懂的值就清掉', () => {
    const f = { ...books, fields: [{ id: 'p', name: '价', type: 'number' as const }, { id: 'd', name: '日', type: 'text' as const }] }
    const priced = { ...f, fields: [{ id: 'p', name: '价', type: 'number' as const, price: true }, { id: 'd', name: '日', type: 'date' as const }] }
    const a = it_({ status: '想读', values: { p: 129, d: '下个月' } })
    expect(remapItem(f, priced, new Map(), a, T)?.values).toEqual({ p: 12900, d: null })
    expect(remapItem(priced, f, new Map(), it_({ status: '想读', values: { p: 12900 } }), T)?.values).toEqual({ p: 129 })
  })
  it('日期栏位里不是日期的值不会显示成 NaN', () => {
    const tr = F('travel')
    expect(subtitle(tr, it_({ values: { [tr.fields[0].id]: '槟城', [tr.fields[1].id]: '下个月' } }))).toBe('槟城')
  })
  it('首页某一格算错了也不会让整个首页出错', () => {
    expect(safely(() => { throw new Error('坏数据') })).toBe('—')
    expect(safely(() => '今天 3 件')).toBe('今天 3 件')
  })
})

describe('收藏夹进回收站、还原', () => {
  const f = (id: string, name = id) => ({ id, name, emoji: '📚', statuses: [], fields: [], layout: 'list', hidden: false, createdAt: 1 }) as Folder
  it('删除：从 folders 搬到 deletedFolders；回收站里同一个 id 的旧记录拿掉，不会有两份', () => {
    const out = deleteFolderLists({ folders: [f('a'), f('b', '新名字')], deletedFolders: [{ ...f('b', '旧名字'), deletedAt: 1 }] }, f('b', '新名字'), 9)
    expect(out.folders.map((x) => x.id)).toEqual(['a'])
    expect(out.deletedFolders).toEqual([{ ...f('b', '新名字'), deletedAt: 9 }])
  })
  it('还原：搬回 folders；folders 里已经有了就不再加', () => {
    expect(folderBackLists({ folders: [f('a')], deletedFolders: [{ ...f('b'), deletedAt: 1 }] }, 'b')).toEqual({ folders: [f('a'), f('b')], deletedFolders: [] })
    expect(folderBackLists({ folders: [f('b')], deletedFolders: [{ ...f('b'), deletedAt: 1 }] }, 'b')).toEqual({ folders: [f('b')], deletedFolders: [] })
    expect(folderBackLists({ folders: [f('a')] }, 'b')).toBeNull()
  })
})
