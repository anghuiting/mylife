import { collection, deleteField, disableNetwork, doc, enableNetwork, FieldPath, onSnapshot, setDoc, updateDoc, waitForPendingWrites, writeBatch, type CollectionReference, type DocumentReference, type Transaction, type WriteBatch } from 'firebase/firestore'
import { useSyncExternalStore } from 'react'
import { auth, db } from '../firebase'
import { createShared, type Shared } from '../lib/shared'
import { deletedEntries, editFields, live, monthSave, nest, type DocWrite, type FieldWrite } from '../lib/sync'
import type { Raw, RawDoc } from '../lib/health'
import type { TrashKind, TrashRaw } from '../lib/trash'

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

// 出错：记下最近 10 个（同步状态面板看得到），也跳出提示
function report(what: string, e: Error) {
  setSync({ errors: [{ at: Date.now(), message: `${what}：${e.message}` }, ...sync.errors].slice(0, 10) })
  alert(`${what}：${e.message}`)
}
export const fail = (e: Error) => report('保存失败', e)
const failRead = (e: Error) => report('读取失败', e)
// 背景里做的事（每天的归档、清回收站）出错：只记在同步状态面板，不跳提示
export const noteError = (what: string, e: Error) => setSync({ errors: [{ at: Date.now(), message: `${what}：${e.message}` }, ...sync.errors].slice(0, 10) })

// 每次写入都经过这里。写入不等服务器确认：没网时先存在本机、界面立刻更新，联网后自动同步；这里算还没确认的有几处。
// 传进来的是函数：资料不对时 Firestore 当下就会出错，也接得到
export function track(write: () => Promise<unknown>) {
  let p: Promise<unknown>
  try {
    p = write()
  } catch (e) {
    fail(e as Error)
    return
  }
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
  const finish = () => {
    done = true
    setSync({ backlog: false })
  }
  waitForPendingWrites(db).then(finish, finish)
  setTimeout(() => !done && setSync({ backlog: true }), 1500)
}

// ---------- 共用监听 ----------

const sources: Shared<unknown>[] = []
// 读出错时提示，并让这份监听下次有使用者时重新开始（不会一直停在旧资料）
export function shared<T>(start: (set: (value: T) => void, err: (e: Error) => void) => () => void) {
  const s = createShared<T>((set, broken) =>
    start(set, (e) => {
      failRead(e)
      broken()
    }),
  )
  sources.push(s as Shared<unknown>)
  return s
}
export const useShared = <T>(s: Shared<T>) => useSyncExternalStore(s.subscribe, s.get)

// ---------- 回收站 ----------
// 监听本来就读到删掉的东西，留一份在这里给回收站用（不另外开监听）；每一类由它的监听报上来
let trash: Partial<Record<TrashKind, TrashRaw[]>> = {}
const trashListeners = new Set<() => void>()
export function reportTrash(kind: TrashKind, raw: TrashRaw[]) {
  trash = { ...trash, [kind]: raw }
  trashListeners.forEach((l) => l())
}
const subscribeTrash = (l: () => void) => {
  trashListeners.add(l)
  return () => {
    trashListeners.delete(l)
  }
}
export const useTrashRaw = () => useSyncExternalStore(subscribeTrash, () => trash)

// ---------- 原样的文档（资料健康用）----------
// 监听读到的每一份文档原样留一份（不另外开监听）：资料健康用来估大小、找残缺的资料。
// name 是集合 id（tasks、finance…），单份的是 meta/finance 这种
let raw: Raw = {}
const rawListeners = new Set<() => void>()
export function reportRaw(name: string, docs: RawDoc[]) {
  raw = { ...raw, [name]: docs }
  rawListeners.forEach((l) => l())
}
const subscribeRaw = (l: () => void) => {
  rawListeners.add(l)
  return () => {
    rawListeners.delete(l)
  }
}
export const useRawDocs = () => useSyncExternalStore(subscribeRaw, () => raw)

// App 的登录状态变了时调用：登入后检查上次没上传的修改；登出时关掉全部监听、清空资料
export function authChanged(loggedIn: boolean) {
  if (loggedIn) checkBacklog()
  else {
    for (const s of sources) s.reset()
    trash = {}
    raw = {}
    setSync({ backlog: false, errors: [] })
  }
}

// ---------- 写入工具 ----------

// 改过的栏位里拿掉的（undefined）换成删除，Firestore 不收 undefined
export const clean = (p: object) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v === undefined ? deleteField() : v]))

// 栏位路径 → setDoc 的资料和 mergeFields（见 lib/sync 的 nest）
function toSet(writes: FieldWrite[]) {
  const { data, paths } = nest(writes, deleteField())
  return { data, mergeFields: paths.map((p) => new FieldPath(...p)) }
}

// 一批（或交易里）写好几份每月一份的文档；同一份的合在一起写，同一个栏位路径只写一次（后面的为准）
export function setDocWrites(w: WriteBatch | Transaction, c: () => CollectionReference, docs: DocWrite[]) {
  const byMonth = new Map<string, Map<string, FieldWrite>>()
  for (const d of docs) {
    const m = byMonth.get(d.month) ?? new Map<string, FieldWrite>()
    for (const x of d.writes) m.set(JSON.stringify(x.path), x)
    byMonth.set(d.month, m)
  }
  for (const [month, writes] of byMonth) {
    const { data, mergeFields } = toSet([...writes.values()])
    ;(w as WriteBatch).set(doc(c(), month), data, { mergeFields })
  }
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
  track(() => batch.commit())
  return id
}

// 只写给到的栏位路径（例如 ['milestones', id]、['progress', 'pct']），其他栏位不动
export function writeFields(ref: DocumentReference, writes: FieldWrite[]) {
  track(() => {
    const { data, mergeFields } = toSet(writes)
    return setDoc(ref, data, { mergeFields })
  })
}

// 每月一份的删除：留记号，内容先留着（回收站）
export function deleteInMonth(c: () => CollectionReference, item: { id: string; date: string }) {
  const { data, mergeFields } = toSet([{ path: ['deleted', item.id], value: Date.now() }])
  track(() => setDoc(doc(c(), item.date.slice(0, 7)), data, { mergeFields }))
}

// 每条一份的删除：写 deletedAt（回收站）；以后的修改只写给到的栏位，不会把它盖掉。
// at：一起删的用同一个时间（收藏夹和里面的项），回收站靠它认出「一起删的」
export const softDelete = (ref: DocumentReference, at = Date.now()) => track(() => updateDoc(ref, { deletedAt: at }))

// 每条一份里删掉的（在回收站）：有 deletedAt、资料完整
export const binned = <T extends { id: string }>(list: T[]) =>
  list.filter((x) => typeof (x as { deletedAt?: unknown }).deletedAt === 'number' && typeof (x as { createdAt?: unknown }).createdAt === 'number') as unknown as TrashRaw[]

// 每月一份的：有删除记号、内容还在的报给回收站（month = 文档 id）
export const reportMonthTrash = (kind: TrashKind, docs: { id: string; data: () => Record<string, unknown> }[], field: string) =>
  reportTrash(kind, docs.flatMap((d) => deletedEntries<Record<string, unknown>>(d.data(), field).map((e) => ({ ...e, month: d.id }))))

// 每条一份的清单，按建立时间排；deletedAt 的不显示。kind：删掉的报给回收站
export function docsSource<T extends { id: string; createdAt: number }>(c: () => CollectionReference, kind?: TrashKind): Shared<T[]> {
  return shared<T[]>((set, err) =>
    onSnapshot(c(), (s) => {
      reportRaw(c().id, s.docs)
      const all = s.docs.map((d) => ({ ...d.data(), id: d.id }) as unknown as T)
      if (kind) reportTrash(kind, binned(all))
      set(live(all).sort((a, b) => a.createdAt - b.createdAt))
    }, err),
  )
}

// 新的写整份；改的有 prev 就只写改过的栏位，没有就写全部栏位（都不碰 deletedAt）；没改什么就不写
export function saveDoc<T extends { id: string }>(c: () => CollectionReference, item: T, prev?: T) {
  const ref = doc(c(), item.id || newId())
  if (!item.id) {
    const { id: _, ...data } = item
    track(() => setDoc(ref, data))
  } else {
    const p = editFields(item, prev)
    if (Object.keys(p).length) track(() => setDoc(ref, clean(p), { mergeFields: Object.keys(p) }))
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
