import { describe, expect, it } from 'vitest'
import { deletedEntries } from './sync'
import { ageText, expired, folderPurge, photosFreed, photosToDelete, shown, stillPurgeable, trashRows, type TrashRaw } from './trash'

const DAY = 86_400_000
const NOW = new Date(2026, 10, 25, 12).getTime()
const at = (daysAgo: number) => NOW - daysAgo * DAY
const photo = (id: string) => ({ id, bytes: 1 })

describe('deletedEntries', () => {
  it('有记号、内容还在、有 date 的才算；搬走的（只有记号）和残缺的不算', () => {
    const doc = {
      month: '2026-11',
      txs: { a: { date: '2026-11-01', amount: 1 }, b: { date: '2026-11-02', amount: 2 }, c: { note: '残缺' } },
      deleted: { a: 7, c: 8, moved: 9 },
    }
    expect(deletedEntries(doc, 'txs')).toEqual([{ date: '2026-11-01', amount: 1, id: 'a', deletedAt: 7 }])
  })
})

describe('trashRows', () => {
  const folders = [{ id: 'books', name: '想看的书', emoji: '📚' }]

  it('每一类都写出模块、emoji、名称和小字', () => {
    const raw: Record<string, TrashRaw[]> = {
      task: [{ id: 't', title: '交水电费', deletedAt: at(0) }],
      habit: [{ id: 'h', name: '早起', emoji: '🌅', deletedAt: at(1) }],
      tx: [{ id: 'x', month: '2026-11', date: '2026-11-10', amount: 1500, category: '餐饮', note: '午餐', currency: 'MYR', deletedAt: at(2) }],
      bill: [{ id: 'b', name: '网费', emoji: '📶', deletedAt: at(3) }],
      saving: [{ id: 's', name: '旅行', emoji: '✈️', deletedAt: at(4) }],
      goal: [{ id: 'g', title: '跑完半马', emoji: '🏃', deletedAt: at(5) }],
      event: [{ id: 'e', title: '妈妈生日', emoji: '🎂', deletedAt: at(6) }],
      entry: [{ id: 'j', month: '2026-11', date: '2026-11-20', title: '', body: '周末去 Cameron\n很冷', photos: [photo('p1'), photo('p2')], deletedAt: at(7) }],
      item: [{ id: 'i', folderId: 'books', title: '小王子', photos: [], deletedAt: at(8) }],
      recipe: [{ id: 'r', name: '番茄炒蛋', emoji: '🍅', photos: [photo('p3')], deletedAt: at(9) }],
      meal: [{ id: 'm', month: '2026-11', date: '2026-11-21', slot: 'dinner', title: '鸡汤', emoji: '🍲', deletedAt: at(10) }],
      grocery: [{ id: 'gl', name: '这周买菜', emoji: '🛒', deletedAt: at(11) }],
      food: [{ id: 'f', month: '2026-11', date: '2026-11-22', name: 'Roti Canai', emoji: '🫓', deletedAt: at(12) }],
      myFood: [{ id: 'mf', name: '妈妈的粥', emoji: '🥣', deletedAt: at(13) }],
    }
    const rows = trashRows(raw, folders)
    expect(rows.map((r) => [r.kind, r.module, r.emoji, r.title, r.note])).toEqual([
      ['task', 'tasks', '✅', '交水电费', '任务'],
      ['habit', 'habits', '🌅', '早起', '习惯（连打卡记录）'],
      ['tx', 'finance', '💰', '午餐 RM 15.00', '记账 · 11月10日那笔'],
      ['bill', 'finance', '📶', '网费', '固定支出'],
      ['saving', 'finance', '✈️', '旅行', '存钱目标（连存取记录）'],
      ['goal', 'goals', '🏃', '跑完半马', '目标'],
      ['event', 'calendar', '🎂', '妈妈生日', '日历事件'],
      ['entry', 'journal', '📖', '周末去 Cameron', '日记（2 张照片）'],
      ['item', 'collections', '📚', '小王子', '收藏 · 想看的书'],
      ['recipe', 'recipes', '🍅', '番茄炒蛋', '食谱（1 张照片）'],
      ['meal', 'recipes', '🍲', '鸡汤', '餐单 · 11月21日晚餐'],
      ['grocery', 'recipes', '🛒', '这周买菜', '买菜清单'],
      ['food', 'wellness', '🫓', 'Roti Canai', '饮食纪录 · 11月22日'],
      ['myFood', 'wellness', '🥣', '妈妈的粥', '我的食物'],
    ])
    expect(rows.find((r) => r.kind === 'entry')).toMatchObject({ month: '2026-11', photos: ['p1', 'p2'] })
  })

  it('没有备注的流水用分类当名称', () => {
    const [row] = trashRows({ tx: [{ id: 'x', month: '2026-11', date: '2026-11-10', amount: 1250, category: '交通', note: '', currency: 'MYR', deletedAt: 1 }] }, [])
    expect(row.title).toBe('交通 RM 12.50')
  })

  it('收藏夹和跟它一起删的项合成一行；之前单独删的项还是自己一行', () => {
    const t = at(8)
    const items = Array.from({ length: 12 }, (_, i) => ({ id: 'i' + i, folderId: 'books', title: '书' + i, photos: [], deletedAt: t }))
    const rows = trashRows({
      folder: [{ id: 'books', name: '想看的书', emoji: '📚', deletedAt: t }],
      item: [...items, { id: 'alone', folderId: 'books', title: '小王子', photos: [], deletedAt: at(9) }],
    }, [])
    expect(rows.map((r) => [r.kind, r.title, r.note])).toEqual([
      ['folder', '收藏夹「想看的书」', '连里面 12 项'],
      ['item', '小王子', '收藏 · 想看的书'],
    ])
    expect(rows[0].itemIds).toHaveLength(12)
    expect(rows[1].folderId).toBe('books')
  })

  it('收藏夹已经不在的项不列（但满 30 天照样清掉）；收藏夹清单里也有的那个回收站收藏夹不列', () => {
    const rows = trashRows({
      folder: [{ id: 'books', name: '想看的书', emoji: '📚', deletedAt: 5 }],
      item: [{ id: 'orphan', folderId: 'gone', title: '没有家', photos: [photo('p9')], deletedAt: 5 }],
    }, folders)
    expect(shown(rows)).toEqual([])
    expect(expired(rows, NOW).map((r) => [r.id, r.hidden, r.photos])).toEqual([['orphan', true, ['p9']]])
  })

  it('新删的在上面', () => {
    const rows = trashRows({ task: [{ id: 'old', title: '旧', deletedAt: at(5) }, { id: 'new', title: '新', deletedAt: at(1) }] }, [])
    expect(rows.map((r) => r.id)).toEqual(['new', 'old'])
  })
})

describe('ageText', () => {
  it('今天删的、几天前删的、只剩 7 天以内写还剩几天', () => {
    expect(ageText(NOW - 60_000, NOW)).toBe('今天删的')
    expect(ageText(at(3), NOW)).toBe('3 天前删的')
    expect(ageText(at(23), NOW)).toBe('还剩 7 天')
    expect(ageText(at(27), NOW)).toBe('还剩 3 天')
  })
})

describe('expired / stillPurgeable', () => {
  it('满 30 天的才挑出来', () => {
    const rows = trashRows({ task: [{ id: 'a', title: 'a', deletedAt: NOW - 30 * DAY - 1 }, { id: 'b', title: 'b', deletedAt: at(29) }] }, [])
    expect(expired(rows, NOW).map((r) => r.id)).toEqual(['a'])
  })
  it('交易里再确认：记号不在了不删；自动的要满 30 天，手动的不用', () => {
    expect(stillPurgeable(undefined, NOW, true)).toBe(false)
    expect(stillPurgeable(at(1), NOW, true)).toBe(true)
    expect(stillPurgeable(at(1), NOW, false)).toBe(false)
    expect(stillPurgeable(NOW - 30 * DAY - 1, NOW, false)).toBe(true)
  })
})

describe('photosToDelete', () => {
  it('只删没有别的记录用到的照片', () => {
    const rows = trashRows({ recipe: [{ id: 'r', name: '汤', emoji: '🍲', photos: [photo('p1'), photo('p2')], deletedAt: 1 }] }, [])
    expect(photosToDelete(rows, [{ photos: [photo('p2')] }, {}])).toEqual(['p1'])
  })
})

describe('folderPurge', () => {
  const items = [
    { id: 'with', folderId: 'f', deletedAt: 5 },
    { id: 'alone', folderId: 'f', deletedAt: 3 },
    { id: 'back', folderId: 'f' },
    { id: 'moved', folderId: 'g', deletedAt: 5 },
  ]
  it('收藏夹还在回收站、时间对：删收藏夹和回收站里属于它的项（没删的、搬走的不动）', () => {
    expect(folderPurge({ id: 'f', deletedAt: 5 }, 5, items, NOW, true)).toEqual({ ok: true, itemIds: ['with', 'alone'] })
  })
  it('收藏夹已经还原、或是又删了一次（时间不一样）：什么都不删', () => {
    expect(folderPurge(undefined, 5, items, NOW, true)).toEqual({ ok: false, itemIds: [] })
    expect(folderPurge({ id: 'f', deletedAt: 8 }, 5, items, NOW, true)).toEqual({ ok: false, itemIds: [] })
  })
  it('自动的要满 30 天', () => {
    expect(folderPurge({ id: 'f', deletedAt: at(1) }, at(1), [], NOW, false).ok).toBe(false)
  })
})

describe('photosFreed', () => {
  it('按 key 认：删掉的那几行和现在读到的是不同的物件也认得出来', () => {
    const raw = { recipe: [{ id: 'r', name: '汤', emoji: '🍲', photos: [photo('p1')], deletedAt: 1 }, { id: 's', name: '饭', emoji: '🍚', photos: [photo('p2')], deletedAt: 1 }] }
    const before = trashRows(raw, [])
    const now = trashRows(raw, []) // 监听更新后是新的物件
    expect(photosFreed(before.filter((r) => r.id === 'r'), now, [])).toEqual(['p1'])
  })
})
