import { beforeEach, expect, it, vi } from 'vitest'

const getDoc = vi.fn(() => Promise.resolve({ data: () => ({ data: 'server' }) }))
const getDocFromCache = vi.fn(() => Promise.resolve({ data: () => ({ data: 'cached' }) }))
const getDocsFromServer = vi.fn(() => Promise.reject(new Error('没网')))
vi.mock('./firebase', () => ({ auth: { currentUser: { uid: 'u' } }, db: {} }))
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => ({})),
  doc: vi.fn(() => ({})),
  getDoc,
  getDocFromCache,
  getDocs: vi.fn(() => Promise.resolve({ docs: [] })),
  getDocsFromServer,
}))

const { exportJournalPhotos, loadThumb } = await import('./store')

beforeEach(() => {
  globalThis.alert = vi.fn()
  getDoc.mockClear()
})

it('照片先从本机读，读到了就不再上网下载', async () => {
  expect(await loadThumb('a')).toBe('cached')
  expect(getDoc).not.toHaveBeenCalled()
})

it('本机没有才上网读', async () => {
  getDocFromCache.mockImplementationOnce(() => Promise.reject(new Error('not cached')))
  expect(await loadThumb('b')).toBe('server')
  expect(getDoc).toHaveBeenCalledTimes(1)
})

it('导出照片要从服务器读全部；失败会提示', async () => {
  await exportJournalPhotos()
  expect(getDocsFromServer).toHaveBeenCalled()
  expect(alert).toHaveBeenCalledWith('保存失败：没网')
})
