import { beforeEach, expect, it, vi } from 'vitest'

const updateDoc = vi.fn(() => Promise.reject(new Error('连不上')))
const setDoc = vi.fn(() => Promise.resolve())
const batch = { set: vi.fn(), update: vi.fn(), delete: vi.fn(), commit: vi.fn(() => Promise.resolve()) }
vi.mock('./firebase', () => ({ auth: { currentUser: { uid: 'u' } }, db: {} }))
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  doc: vi.fn(() => ({})),
  updateDoc,
  setDoc,
  deleteDoc: vi.fn(() => Promise.resolve()),
  arrayUnion: vi.fn((...items: unknown[]) => ({ union: items })),
  writeBatch: vi.fn(() => batch),
  deleteField: vi.fn(() => 'DELETE'),
  FieldPath: class {
    path: string
    constructor(...p: string[]) {
      this.path = p.join('.')
    }
  },
}))

const { deleteDoc } = (await import('firebase/firestore')) as unknown as { deleteDoc: ReturnType<typeof vi.fn> }
const { addCategory, cleanIncomplete, completeTask, deleteHabit, DEFAULT_CATEGORIES, editHabit, reopenTask, updateTask } = await import('./store')

beforeEach(() => {
  globalThis.alert = vi.fn()
  vi.clearAllMocks()
})

it('删除习惯只留删除记号（回收站），失败时会提示', async () => {
  deleteHabit('h')
  expect(updateDoc).toHaveBeenCalledWith({}, { deletedAt: expect.any(Number) })
  await vi.waitFor(() => expect(alert).toHaveBeenCalledWith('保存失败：连不上'))
})

const task = { id: 't', title: '买牛奶', notes: '', date: null, someday: false, repeat: 'none' as const, category: null, important: false, status: 'done' as const, closedAt: new Date(2026, 8, 5).getTime(), createdAt: 1 }

it('没改什么就不写', () => {
  updateTask(task, {})
  expect(updateDoc).not.toHaveBeenCalled()
})

it('改归档的任务：一批写入搬回任务清单（整份、已经改好），归档里拿掉并留记号；不用 updateDoc', () => {
  updateTask({ ...task, archived: true }, { status: 'open', closedAt: null })
  expect(updateDoc).not.toHaveBeenCalled()
  const { id: _, ...rest } = task
  expect(batch.set).toHaveBeenCalledWith({}, { ...rest, status: 'open', closedAt: null })
  expect(batch.set).toHaveBeenCalledWith({}, { tasks: { t: 'DELETE' }, deleted: { t: expect.any(Number) } }, { mergeFields: [{ path: 'tasks.t' }, { path: 'deleted.t' }] })
  expect(batch.commit).toHaveBeenCalled()
})

it('写入当下就出错（资料不对）也会提示', () => {
  setDoc.mockImplementationOnce(() => {
    throw new Error('资料不对')
  })
  addCategory([{ name: '自己的', color: '#000' }], '旅行')
  expect(alert).toHaveBeenCalledWith('保存失败：资料不对')
})

it('新增分类：还没有清单时连默认分类一起合并，已经有清单就只加新的', () => {
  addCategory(DEFAULT_CATEGORIES, '旅行')
  expect(setDoc).toHaveBeenLastCalledWith({}, { categories: { union: [...DEFAULT_CATEGORIES, { name: '旅行', color: expect.any(String) }] } }, { merge: true })
  const mine = [{ name: '自己的', color: '#000' }]
  addCategory(mine, '旅行')
  expect(setDoc).toHaveBeenLastCalledWith({}, { categories: { union: [{ name: '旅行', color: expect.any(String) }] } }, { merge: true })
})

it('重复任务完成后，下一次也属于同一个目标', () => {
  completeTask({ id: 't', title: '跑步', notes: '', date: '2026-11-24', someday: false, repeat: 'weekly', category: null, important: false, status: 'open', closedAt: null, goalId: 'g', createdAt: 1 })
  expect(setDoc).toHaveBeenCalledWith({}, expect.objectContaining({ title: '跑步', goalId: 'g', status: 'open' }))
})

it('撤销完成：下一次还没做才删掉，已经做完的留着', () => {
  const t = { id: 'a', title: '跑步', notes: '', date: '2026-11-20', someday: false, repeat: 'daily' as const, category: null, important: false, status: 'done' as const, closedAt: 1, nextId: 'b', createdAt: 1 }
  reopenTask(t, { ...t, id: 'b', status: 'done', nextId: 'c' })
  expect(deleteDoc).not.toHaveBeenCalled()
  reopenTask(t, { ...t, id: 'b', status: 'open', nextId: null })
  expect(deleteDoc).toHaveBeenCalledTimes(1)
})

it('改习惯的安排：原来的安排记成用到昨天；只改名字不记', () => {
  const h = { id: 'h', name: '跑步', emoji: '🏃', category: null, kind: 'check' as const, target: 1, unit: '', schedule: { type: 'daily' as const }, start: '2026-11-01', pauses: [], createdAt: 1 }
  editHabit(h, { schedule: { type: 'weekly', times: 3 } }, '2026-11-25')
  expect(updateDoc).toHaveBeenCalledWith({}, { schedule: { type: 'weekly', times: 3 }, 'past.2026-11-24': { schedule: { type: 'daily' }, target: 1 } })
  updateDoc.mockClear()
  editHabit(h, { name: '慢跑' }, '2026-11-25')
  expect(updateDoc).toHaveBeenCalledWith({}, { name: '慢跑' })
})

it('清理很多条不完整的资料：分几批写（一批最多 500 个，超过会整批失败）', () => {
  const refs = Array.from({ length: 900 }, (_, i) => (i % 2 ? { name: 'tasks', id: 't' + i } : { name: 'journal', id: '2026-11', field: 'entries', entry: 'e' + i }))
  cleanIncomplete(refs)
  expect(batch.commit).toHaveBeenCalledTimes(3)
  expect(batch.delete).toHaveBeenCalledTimes(450)
  expect(batch.set).toHaveBeenCalledTimes(450)
})
