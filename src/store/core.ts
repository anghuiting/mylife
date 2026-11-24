import { collection, deleteField, disableNetwork, doc, enableNetwork, FieldPath, onSnapshot, setDoc, updateDoc, waitForPendingWrites, writeBatch, type CollectionReference, type DocumentReference } from 'firebase/firestore'
import { useSyncExternalStore } from 'react'
import { auth, db } from '../firebase'
import { createShared, type Shared } from '../lib/shared'
import { changes, DELETE, live, monthSave, type FieldWrite } from '../lib/sync'

// 资料结构见 README；规则见 docs/2026-11-24-write-rules-design.md
export const uid = () => auth.currentUser!.uid
export const col = (name: string) => collection(db, 'users', uid(), name)
export const meta = (name: string) => doc(db, 'users', uid(), 'meta', name)
export const newId = () => doc(col('bills')).id

// ---------- 同步状态 ----------

export type SyncState = { online: boolean; pending: number; backlog: boolean; errors: { at: number; message: string }[] }
let sync: SyncState = { online: typeof navigator === 'undefined' || navigator.onLine, pending: 0, backlog: false, errors: [] }
const syncListeners = new Set<() => void>()
const setSync = (p: Partial<SyncState>) => {
  sync = { ...sync, ...p }
  syncListeners.forEach((l) => l())
}
if (typeof window !== 'undefined') {
  addEventListener('online', () => setSync({ online: true }))
  addEventListener('offline', () => setSync({ online: false }))
}

// 读写出错：记下最近 10 个（同步状态面板看得到），也跳出提示
export function fail(e: Error) {
  setSync({ errors: [{ at: Date.now(), message: e.message }, ...sync.errors].slice(0, 10) })
  alert('保存失败：' + e.message)
}

// 每次写入都经过这里。写入不等服务器确认：没网时先存在本机、界面立刻更新，联网后自动同步；这里算还没确认的有几处
export function track(p: Promise<unknown>) {
  setSync({ pending: sync.pending + 1 })
  p.catch(fail).finally(() => setSync({ pending: sync.pending - 1 }))
}

const subscribeSync = (l: () => void) => {
  syncListeners.add(l)
  return () => {
    syncListeners.delete(l)
  }
}
export const useSyncStatus = () => useSyncExternalStore(subscribeSync, () => sync)

// 关网络再开：让 Firestore 马上重新连线、重试上传
export const reconnect = () => disableNetwork(db).then(() => enableNetwork(db)).catch(fail)

// 上次关 App 前还有没上传的修改：1.5 秒内还没传完才显示，免得一闪
function checkBacklog() {
  let done = false
  waitForPendingWrites(db).then(() => {
    done = true
    setSync({ backlog: false })
  }, () => {})
  setTimeout(() => !done && setSync({ backlog: true }), 1500)
}

// ---------- 共用监听 ----------

const sources: Shared<unknown>[] = []
export function shared<T>(start: (set: (value: T) => void) => () => void) {
  const s = createShared(start)
  sources.push(s as Shared<unknown>)
  return s
}
export const useShared = <T>(s: Shared<T>) => useSyncExternalStore(s.subscribe, s.get)

// App 的登录状态变了时调用：登入后检查上次没上传的修改；登出时关掉全部监听、清空资料
export function authChanged(loggedIn: boolean) {
  if (loggedIn) checkBacklog()
  else for (const s of sources) s.reset()
}

// ---------- 写入工具 ----------

// 改过的栏位里拿掉的（undefined）换成删除，Firestore 不收 undefined
export const clean = (p: object) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v === undefined ? deleteField() : v]))

// 栏位路径 → setDoc 的资料和 mergeFields
function toSet(writes: FieldWrite[]) {
  const data: Record<string, unknown> = {}
  for (const { path, value } of writes) {
    let o = data
    for (const k of path.slice(0, -1)) o = (o[k] ??= {}) as Record<string, unknown>
    o[path[path.length - 1]] = value === DELETE ? deleteField() : value
  }
  return { data, mergeFields: writes.map((w) => new FieldPath(...w.path)) }
}

// 每月一份的文档（记账、日记）里存一条，规则见 lib/sync 的 monthSave；换月份时两份一起写，不会只成功一半
export function saveInMonth<T extends { id: string; date: string }>(c: () => CollectionReference, field: string, item: T, prev?: T) {
  const id = item.id || newId()
  const docs = monthSave(field, { ...item, id }, prev, Date.now())
  if (!docs.length) return id
  const batch = writeBatch(db)
  for (const d of docs) {
    const { data, mergeFields } = toSet(d.writes)
    batch.set(doc(c(), d.month), data, { mergeFields })
  }
  track(batch.commit())
  return id
}

// 每月一份的删除：留记号，内容先留着（回收站）
export function deleteInMonth(c: () => CollectionReference, item: { id: string; date: string }) {
  const { data, mergeFields } = toSet([{ path: ['deleted', item.id], value: Date.now() }])
  track(setDoc(doc(c(), item.date.slice(0, 7)), data, { mergeFields }))
}

// 每条一份的删除：写 deletedAt（回收站）；以后的修改只写给到的栏位，不会把它盖掉
export const softDelete = (ref: DocumentReference) => track(updateDoc(ref, { deletedAt: Date.now() }))

// 每条一份的清单，按建立时间排；deletedAt 的不显示
export function docsSource<T extends { createdAt: number }>(c: () => CollectionReference): Shared<T[]> {
  return shared<T[]>((set) => onSnapshot(c(), (s) => set(live(s.docs.map((d) => ({ ...d.data(), id: d.id }) as unknown as T)).sort((a, b) => a.createdAt - b.createdAt)), fail))
}

// 新的写整份；改的有 prev 就只写改过的栏位，没有就写全部栏位（都不碰 deletedAt）
export function saveDoc<T extends { id: string }>(c: () => CollectionReference, item: T, prev?: T) {
  const { id, ...data } = item
  const ref = doc(c(), id || newId())
  if (!id) track(setDoc(ref, data))
  else {
    const p = prev ? changes(prev, item) : data
    delete (p as { id?: string }).id
    if (Object.keys(p).length) track(setDoc(ref, clean(p), { mergeFields: Object.keys(p) }))
  }
  return ref.id
}

// ---------- 下载 ----------

export function download(data: unknown, name: string) {
  downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), name)
}

export function downloadBlob(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
}
