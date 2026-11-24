import { collection, deleteDoc, deleteField, doc, FieldPath, getDoc, getDocFromCache, getDocFromServer, getDocs, getDocsFromServer, onSnapshot, query, runTransaction, setDoc, updateDoc, where, writeBatch, type CollectionReference, type DocumentReference } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { auth, db } from './firebase'
import { chunk, SCHEMA_VERSION, type Backup, type Data, type Write } from './lib/backup'
import { todayISO } from './lib/dates'
import { collectionsLoaded, DEFAULT_COLLECTIONS } from './lib/collections'
import { DEFAULT_FINANCE, loadedSettings } from './lib/finance'
import { DEFAULT_WELLNESS, shouldWriteDefaults, wellnessLoaded } from './lib/wellness'
import { groupLogs, newStart } from './lib/habits'
import { thumbOf } from './lib/photo'
import { nextAfter } from './lib/tasks'
import type { Bill, Category, CollectionsSettings, DayLog, Entry, FinanceSettings, Goal, Habit, Item, Logs, SopRun, Task, Tx, WellDay, WellnessSettings } from './types'

// 数据结构见 README：tasks、habits、habitLogs、finance / journal（每月一份）、bills、savings、journalPhotos / journalThumbs、meta/settings、meta/finance、meta/system（资料版本）
const uid = () => auth.currentUser!.uid
const tasksCol = () => collection(db, 'users', uid(), 'tasks')
const settingsDoc = () => doc(db, 'users', uid(), 'meta', 'settings')
const habitsCol = () => collection(db, 'users', uid(), 'habits')
const habitLogsCol = () => collection(db, 'users', uid(), 'habitLogs')
const financeCol = () => collection(db, 'users', uid(), 'finance')
const financeDoc = () => doc(db, 'users', uid(), 'meta', 'finance')
const billsCol = () => collection(db, 'users', uid(), 'bills')
const savingsCol = () => collection(db, 'users', uid(), 'savings')
const journalCol = () => collection(db, 'users', uid(), 'journal')
const photosCol = () => collection(db, 'users', uid(), 'journalPhotos')
const thumbsCol = () => collection(db, 'users', uid(), 'journalThumbs')
const wellnessCol = () => collection(db, 'users', uid(), 'wellness')
const wellnessDoc = () => doc(db, 'users', uid(), 'meta', 'wellness')
const sopRunsCol = () => collection(db, 'users', uid(), 'sopRuns')
const itemsCol = () => collection(db, 'users', uid(), 'items')
const collectionsDoc = () => doc(db, 'users', uid(), 'meta', 'collections')
const systemDoc = () => doc(db, 'users', uid(), 'meta', 'system')

// 写入不等服务器确认：没网时先存在本机、界面立刻更新，联网后自动同步
const fail = (e: Error) => alert('保存失败：' + e.message)

export function useTasks() {
  const [tasks, setTasks] = useState<Task[] | null>(null)
  useEffect(
    () => onSnapshot(tasksCol(), (s) => setTasks(s.docs.map((d) => ({ ...(d.data() as Task), id: d.id }))), fail),
    [],
  )
  return tasks
}

const PALETTE = ['#a99bd0', '#d9a5b3', '#d8b878', '#9db89a', '#93aecb', '#e0b49a', '#8fb8b5', '#c7a3c9']

export const DEFAULT_CATEGORIES: Category[] = ['个人', '家庭', '购物', '健康', '学习'].map((name, i) => ({
  name,
  color: PALETTE[i],
}))

export function useCategories() {
  const [cats, setCats] = useState(DEFAULT_CATEGORIES)
  useEffect(() => onSnapshot(settingsDoc(), (s) => setCats(s.data()?.categories ?? DEFAULT_CATEGORIES), fail), [])
  return cats
}

// 任务和习惯的分类分开存：settings.categories / settings.habitCategories
export function addCategory(cats: Category[], name: string, field: 'categories' | 'habitCategories' = 'categories') {
  const next = [...cats, { name, color: PALETTE[cats.length % PALETTE.length] }]
  setDoc(settingsDoc(), { [field]: next }, { merge: true }).catch(fail)
}

export function addTask(p: Partial<Task> & { title: string }) {
  const ref = doc(tasksCol())
  const { id: _, ...data } = {
    notes: '', date: null, someday: false, repeat: 'none', category: null, important: false,
    status: 'open', closedAt: null, nextId: null, createdAt: Date.now(), ...p,
  } as Task
  setDoc(ref, data).catch(fail)
  return ref.id
}

export const updateTask = (id: string, p: Partial<Task>) => updateDoc(doc(tasksCol(), id), p).catch(fail)
export const deleteTask = (id: string) => deleteDoc(doc(tasksCol(), id)).catch(fail)

// 完成任务；重复任务同时生成下一次，并记下它，方便撤销
export function completeTask(t: Task) {
  let nextId: string | null = null
  if (t.repeat !== 'none' && t.date) {
    const { id: _, ...rest } = t
    nextId = addTask({ ...rest, date: nextAfter(t.date, t.repeat, todayISO()), status: 'open', closedAt: null, nextId: null, createdAt: Date.now() })
  }
  updateTask(t.id, { status: 'done', closedAt: Date.now(), nextId })
}

// 撤销完成；如果当时生成了下一次，一并删掉
export function reopenTask(t: Task) {
  if (t.nextId) deleteTask(t.nextId)
  updateTask(t.id, { status: 'open', closedAt: null, nextId: null })
}

// 读出全部资料（照片另外导出）；恢复前要从服务器读，没网就失败
export async function fetchAll(fromServer = false): Promise<Data> {
  const many = fromServer ? getDocsFromServer : getDocs
  const one = fromServer ? getDocFromServer : getDoc
  const all = async (col: CollectionReference) => (await many(col)).docs.map((d) => ({ ...d.data(), id: d.id }))
  const data = async (ref: DocumentReference) => (await one(ref)).data() ?? null
  const [tasks, habits, habitLogs, finance, bills, savings, journal, wellness, sopRuns, items] = await Promise.all(
    [tasksCol, habitsCol, habitLogsCol, financeCol, billsCol, savingsCol, journalCol, wellnessCol, sopRunsCol, itemsCol].map((c) => all(c())),
  )
  const [settings, financeSettings, wellnessSettings, collectionsSettings] = await Promise.all(
    [settingsDoc, financeDoc, wellnessDoc, collectionsDoc].map((d) => data(d())),
  )
  return { tasks, habits, habitLogs, finance, bills, savings, journal, wellness, sopRuns, items, settings, financeSettings, wellnessSettings, collectionsSettings }
}

export const backupFile = (data: Data): Backup => ({ app: 'mylife', schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), ...data })

export async function exportData() {
  download(backupFile(await fetchAll()), `mylife-${todayISO()}.json`)
}

export const downloadBackup = (data: Data, name: string) => download(backupFile(data), name)

function download(data: unknown, name: string) {
  downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), name)
}

function downloadBlob(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
}

export function useHabits() {
  const [habits, setHabits] = useState<Habit[] | null>(null)
  useEffect(() => onSnapshot(habitsCol(), (s) => setHabits(s.docs.map((d) => ({ ...(d.data() as Habit), id: d.id }))), fail), [])
  return habits
}

// 每个习惯每年一份记录，读进来合并成「习惯 id → 每天的记录」
export function useHabitLogs() {
  const [logs, setLogs] = useState<Record<string, Logs> | null>(null)
  useEffect(
    () => onSnapshot(habitLogsCol(), (s) => setLogs(groupLogs(s.docs.map((d) => d.data() as { habitId: string; days?: Logs }))), fail),
    [],
  )
  return logs
}

export const DEFAULT_HABIT_CATEGORIES: Category[] = [
  { name: '健康', color: '#9db89a' },
  { name: '心态', color: '#a99bd0' },
  { name: '生活', color: '#e0b49a' },
  { name: '学习', color: '#93aecb' },
]

export function useHabitCategories() {
  const [cats, setCats] = useState(DEFAULT_HABIT_CATEGORIES)
  useEffect(() => onSnapshot(settingsDoc(), (s) => setCats(s.data()?.habitCategories ?? DEFAULT_HABIT_CATEGORIES), fail), [])
  return cats
}

export type HabitInput = Pick<Habit, 'name' | 'emoji' | 'category' | 'kind' | 'target' | 'unit' | 'schedule'>

export function addHabit(p: HabitInput, today: string) {
  const ref = doc(habitsCol())
  setDoc(ref, { ...p, start: today, pauses: [], createdAt: Date.now() }).catch(fail)
  return ref.id
}

export const updateHabit = (id: string, p: Partial<Habit>) => updateDoc(doc(habitsCol(), id), p).catch(fail)

// 删习惯时一并删掉它每一年的记录
export async function deleteHabit(id: string) {
  try {
    const logs = await getDocs(query(habitLogsCol(), where('habitId', '==', id)))
    for (const d of logs.docs) deleteDoc(d.ref).catch(fail)
    deleteDoc(doc(habitsCol(), id)).catch(fail)
  } catch (e) {
    fail(e as Error)
  }
}

// 写某一天：整条替换，不是合并，否则改掉的「跳过」「备注」会留下来；log 为 null 就删掉这天。
// 补记早于开始日期的天，开始日期提前到那天
export function setDayLog(h: Habit, date: string, log: DayLog | null) {
  const year = Number(date.slice(0, 4))
  const day = new FieldPath('days', date)
  setDoc(doc(habitLogsCol(), `${h.id}_${year}`), { habitId: h.id, year, days: { [date]: log ?? deleteField() } }, { mergeFields: ['habitId', 'year', day] }).catch(fail)
  const start = newStart(h, date, log)
  if (start) updateHabit(h.id, { start })
}

export const pauseHabit = (h: Habit, from: string) => updateHabit(h.id, { pauses: [...h.pauses, { from, to: null }] })

export const resumeHabit = (h: Habit, today: string) =>
  updateHabit(h.id, { pauses: h.pauses.map((p) => (p.to === null ? { ...p, to: today } : p)) })

// ---------- 记账 ----------

export const newId = () => doc(billsCol()).id

// null = 还没从服务器确认（见 loadedSettings）
export function useFinanceSettings() {
  const [s, setS] = useState<FinanceSettings | null>(null)
  useEffect(
    () =>
      onSnapshot(
        financeDoc(),
        { includeMetadataChanges: true },
        (d) => {
          const snap = { exists: d.exists(), fromCache: d.metadata.fromCache }
          // 服务器确认还没建过：存一次默认值，以后没网打开也能从本机读到
          if (shouldWriteDefaults(snap)) setDoc(financeDoc(), DEFAULT_FINANCE).catch(fail)
          const loaded = loadedSettings({ ...snap, data: d.data() as Partial<FinanceSettings> | undefined })
          if (loaded) setS(loaded)
        },
        fail,
      ),
    [],
  )
  return s
}

// 只替换传进来的那几项（整项替换，不是合并，删掉的分类预算才不会留下来）
export const saveFinanceSettings = (p: Partial<FinanceSettings>) => setDoc(financeDoc(), p, { mergeFields: Object.keys(p) }).catch(fail)

// 每个月的账存成一份：users/{uid}/finance/{YYYY-MM}，txs 里一笔一项
export function useTxs() {
  const [txs, setTxs] = useState<Tx[] | null>(null)
  useEffect(
    () =>
      onSnapshot(
        financeCol(),
        (s) => setTxs(s.docs.flatMap((d) => Object.entries((d.data().txs ?? {}) as Record<string, Omit<Tx, 'id'>>).map(([id, t]) => ({ ...t, id })))),
        fail,
      ),
    [],
  )
  return txs
}

// 每月一份的文档（记账、日记）里存一项：新的 id 为空；改一项是整条替换。
// 改了日期跨月时，写进新月份和从旧月份删掉一起保存，不会只成功一半
function saveInMonth<T extends { id: string; date: string }>(col: () => CollectionReference, field: string, item: T, prev?: T) {
  const id = item.id || newId()
  const { id: _, ...data } = item
  const month = item.date.slice(0, 7)
  const ref = doc(col(), month)
  const value = { month, [field]: { [id]: data } }
  const fields = { mergeFields: ['month', new FieldPath(field, id)] }
  if (prev && prev.date.slice(0, 7) !== month) {
    const batch = writeBatch(db)
    batch.set(ref, value, fields)
    batch.update(doc(col(), prev.date.slice(0, 7)), new FieldPath(field, prev.id), deleteField())
    batch.commit().catch(fail)
  } else setDoc(ref, value, fields).catch(fail)
  return id
}

export const saveTx = (tx: Tx, prev?: Tx) => saveInMonth(financeCol, 'txs', tx, prev)

export const deleteTx = (tx: Tx) => updateDoc(doc(financeCol(), tx.date.slice(0, 7)), new FieldPath('txs', tx.id), deleteField()).catch(fail)

function useDocs<T extends { createdAt: number }>(col: () => CollectionReference) {
  const [items, setItems] = useState<T[] | null>(null)
  useEffect(
    () => onSnapshot(col(), (s) => setItems(s.docs.map((d) => ({ ...d.data(), id: d.id }) as unknown as T).sort((a, b) => a.createdAt - b.createdAt)), fail),
    [col],
  )
  return items
}

function saveDoc<T extends { id: string }>(col: () => CollectionReference, item: T) {
  const { id, ...data } = item
  setDoc(doc(col(), id || newId()), data).catch(fail)
}

export const useBills = () => useDocs<Bill>(billsCol)
export const saveBill = (b: Bill) => saveDoc(billsCol, b)
export const deleteBill = (id: string) => deleteDoc(doc(billsCol(), id)).catch(fail)

export const useGoals = () => useDocs<Goal>(savingsCol)
export const saveGoal = (g: Goal) => saveDoc(savingsCol, g)
export const deleteGoal = (id: string) => deleteDoc(doc(savingsCol(), id)).catch(fail)

// ---------- 日记 ----------

// 每个月一份：users/{uid}/journal/{YYYY-MM}，entries 里一篇一项
export function useEntries() {
  const [entries, setEntries] = useState<Entry[] | null>(null)
  useEffect(
    () =>
      onSnapshot(
        journalCol(),
        (s) => setEntries(s.docs.flatMap((d) => Object.entries((d.data().entries ?? {}) as Record<string, Omit<Entry, 'id'>>).map(([id, e]) => ({ ...e, id })))),
        fail,
      ),
    [],
  )
  return entries
}

export const saveEntry = (e: Entry, prev?: Entry) => saveInMonth(journalCol, 'entries', e, prev)

// 删一篇时一并删掉它的照片
export function deleteEntry(e: Entry) {
  updateDoc(doc(journalCol(), e.date.slice(0, 7)), new FieldPath('entries', e.id), deleteField()).catch(fail)
  deletePhotos(e.photos.map((p) => p.id))
}

// 照片：大图 journalPhotos/{id}，小图 journalThumbs/{id}；列表只读小图
const thumbCache = new Map<string, string>()

export function savePhoto(id: string, full: string, thumb: string) {
  thumbCache.set(id, thumb)
  setDoc(doc(photosCol(), id), { data: full }).catch(fail)
  setDoc(doc(thumbsCol(), id), { data: thumb }).catch(fail)
}

export function deletePhotos(ids: string[]) {
  for (const id of ids) {
    thumbCache.delete(id)
    deleteDoc(doc(photosCol(), id)).catch(fail)
    deleteDoc(doc(thumbsCol(), id)).catch(fail)
  }
}

// 照片存好就不会再改，所以先从本机缓存读，读不到才上网（每次打开 App 不用重新下载）
async function cacheFirst(ref: DocumentReference) {
  const cached = await getDocFromCache(ref).then((d) => d.data()?.data as string | undefined).catch(() => undefined)
  if (cached) return cached
  return getDoc(ref)
    .then((d) => (d.data()?.data as string | undefined) ?? null)
    .catch(() => null)
}

export async function loadThumb(id: string) {
  const v = thumbCache.get(id) ?? (await cacheFirst(doc(thumbsCol(), id)))
  if (v) thumbCache.set(id, v)
  return v
}

export const getPhoto = (id: string) => cacheFirst(doc(photosCol(), id))

export function useThumb(id: string) {
  const [got, setGot] = useState<{ id: string; src: string | null }>({ id, src: thumbCache.get(id) ?? null })
  useEffect(() => {
    if (!id) return
    let live = true
    loadThumb(id).then((src) => live && setGot({ id, src }))
    return () => {
      live = false
    }
  }, [id])
  return got.id === id ? got.src : (thumbCache.get(id) ?? null) // 换了照片就不显示上一张
}

// 照片单独导出成一个文件（比较大）：{ 照片 id: 图片数据 }。从服务器读全部，没网就提示，不会只导出一部分
export async function exportJournalPhotos() {
  try {
    const s = await getDocsFromServer(photosCol())
    const parts = ['{']
    s.docs.forEach((d, i) => parts.push(`${i ? ',' : ''}\n${JSON.stringify(d.id)}:${JSON.stringify(d.data().data)}`))
    parts.push('\n}')
    downloadBlob(new Blob(parts, { type: 'application/json' }), `mylife-photos-${todayISO()}.json`)
  } catch (e) {
    fail(e as Error)
  }
}

// 设置的默认值：恢复时和默认值一样的「现在才有的项」不保留（见 lib/backup 的 mergeSettings）
export const SETTINGS_DEFAULTS = {
  settings: { categories: DEFAULT_CATEGORIES, habitCategories: DEFAULT_HABIT_CATEGORIES },
  financeSettings: DEFAULT_FINANCE,
  wellnessSettings: DEFAULT_WELLNESS,
  collectionsSettings: DEFAULT_COLLECTIONS,
}

// 读一份很小的资料确认连得上服务器（只恢复照片时用；恢复资料时 fetchAll(true) 已经确认过）
export const checkOnline = () => getDocFromServer(systemDoc())

// 批次大小按字节算：中文一个字 3 个字节，请求上限约 10 MB
const encoder = new TextEncoder()
const bytes = (w: Write) => encoder.encode(JSON.stringify(w.data)).length

// 恢复：分批写入，每批等服务器确认后再写下一批；中途失败可以再跑一次（都按 id 写，不会重复）
// 没网时 commit 会一直等到连上网再继续（本机缓存会记住已经交出去的批次）
export async function restore(writes: Write[], onProgress: (done: number) => void) {
  let done = 0
  for (const part of chunk(writes, bytes)) {
    const batch = writeBatch(db)
    for (const w of part) {
      const ref = doc(db, 'users', uid(), ...(w.path as [string, ...string[]]))
      if (w.remove) {
        // 和 setDayLog 一样：mergeFields 指到那一条，值是 deleteField
        const data: Record<string, Record<string, unknown>> = {}
        for (const [m, k] of w.remove) data[m] = { ...data[m], [k]: deleteField() }
        batch.set(ref, data, { mergeFields: w.remove.map(([m, k]) => new FieldPath(m, k)) })
      } else if (w.fields) batch.set(ref, w.data, { mergeFields: w.fields.map((f) => (typeof f === 'string' ? f : new FieldPath(...f))) })
      else batch.set(ref, w.data)
    }
    await batch.commit()
    onProgress((done += part.length))
  }
}

// 照片：大图写回去，小图从大图重新做；读不了的照片跳过，不挡住后面的。返回跳过了几张
export async function restorePhotos(photos: Record<string, string>, onProgress: (done: number) => void) {
  let done = 0
  let failed = 0
  for (const part of chunk(Object.entries(photos), ([, full]) => full.length, 10)) {
    const batch = writeBatch(db)
    for (const [id, full] of part) {
      const thumb = await thumbOf(full).catch(() => null)
      if (!thumb) {
        failed++
        continue
      }
      thumbCache.set(id, thumb)
      batch.set(doc(photosCol(), id), { data: full })
      batch.set(doc(thumbsCol(), id), { data: thumb })
    }
    await batch.commit()
    onProgress((done += part.length))
  }
  return failed
}

// 资料版本：服务器确认还没有时写入；资料比 App 新（旧版 App 开在别的设备上）返回 true
export function useNewerData() {
  const [newer, setNewer] = useState(false)
  useEffect(
    () =>
      onSnapshot(
        systemDoc(),
        { includeMetadataChanges: true },
        (d) => {
          // 用交易写：另一台设备上的新版 App 刚好先写了更高的版本时，不会被盖掉；失败了下次打开再写
          if (shouldWriteDefaults({ exists: d.exists(), fromCache: d.metadata.fromCache }))
            runTransaction(db, async (t) => {
              if (!(await t.get(systemDoc())).exists()) t.set(systemDoc(), { schemaVersion: SCHEMA_VERSION })
            }).catch(() => {})
          setNewer((d.data()?.schemaVersion ?? 0) > SCHEMA_VERSION)
        },
        fail,
      ),
    [],
  )
  return newer
}

// ---------- 身心健康 ----------

// 每个月一份：users/{uid}/wellness/{YYYY-MM}，days 里一天一项
export function useWellDays() {
  const [days, setDays] = useState<Record<string, WellDay> | null>(null)
  useEffect(() => onSnapshot(wellnessCol(), (s) => setDays(Object.assign({}, ...s.docs.map((d) => d.data().days ?? {}))), fail), [])
  return days
}

// 写某一天：整天替换
export function saveDay(date: string, day: WellDay) {
  const month = date.slice(0, 7)
  setDoc(doc(wellnessCol(), month), { month, days: { [date]: day } }, { mergeFields: ['month', new FieldPath('days', date)] }).catch(fail)
}

// null = 还没从服务器确认（见 wellnessLoaded）
export function useWellnessSettings() {
  const [s, setS] = useState<WellnessSettings | null>(null)
  useEffect(
    () =>
      onSnapshot(
        wellnessDoc(),
        { includeMetadataChanges: true },
        (d) => {
          const snap = { exists: d.exists(), fromCache: d.metadata.fromCache }
          if (shouldWriteDefaults(snap)) setDoc(wellnessDoc(), DEFAULT_WELLNESS).catch(fail)
          const loaded = wellnessLoaded({ ...snap, data: d.data() as Partial<WellnessSettings> | undefined })
          if (loaded) setS(loaded)
        },
        fail,
      ),
    [],
  )
  return s
}

export const saveWellnessSettings = (p: Partial<WellnessSettings>) => setDoc(wellnessDoc(), p, { mergeFields: Object.keys(p) }).catch(fail)

// SOP 打勾记录：每个清单每年一份 users/{uid}/sopRuns/{sopId}_{YYYY}；读进来合并成「清单 id → 周期 → 记录」
export function useSopRuns() {
  const [runs, setRuns] = useState<Record<string, Record<string, SopRun>> | null>(null)
  useEffect(
    () =>
      onSnapshot(
        sopRunsCol(),
        (s) => {
          const out: Record<string, Record<string, SopRun>> = {}
          for (const d of s.docs) {
            const { sopId, runs: r } = d.data() as { sopId: string; runs?: Record<string, SopRun> }
            out[sopId] = { ...out[sopId], ...r }
          }
          setRuns(out)
        },
        fail,
      ),
    [],
  )
  return runs
}

// 周期 → 年份：'W2026-11-23' / 'M2026-11' / '2026-11-23' / '2026-11-23#id'
const yearOf = (key: string) => (key[0] === 'W' || key[0] === 'M' ? key.slice(1, 5) : key.slice(0, 4))

export function saveRun(sopId: string, key: string, run: SopRun | null) {
  const year = yearOf(key)
  setDoc(
    doc(sopRunsCol(), `${sopId}_${year}`),
    { sopId, year: Number(year), runs: { [key]: run ?? deleteField() } },
    { mergeFields: ['sopId', 'year', new FieldPath('runs', key)] },
  ).catch(fail)
}

// 删清单时一并删掉它的打勾记录
export async function deleteSopRuns(sopId: string) {
  try {
    const s = await getDocs(query(sopRunsCol(), where('sopId', '==', sopId)))
    for (const d of s.docs) deleteDoc(d.ref).catch(fail)
  } catch (e) {
    fail(e as Error)
  }
}

// ---------- 收藏 ----------

// null = 还没从服务器确认；确认还没建过就存一次默认值（同身心健康）
export function useCollections() {
  const [s, setS] = useState<CollectionsSettings | null>(null)
  useEffect(
    () =>
      onSnapshot(
        collectionsDoc(),
        { includeMetadataChanges: true },
        (d) => {
          const snap = { exists: d.exists(), fromCache: d.metadata.fromCache }
          if (shouldWriteDefaults(snap)) setDoc(collectionsDoc(), DEFAULT_COLLECTIONS).catch(fail)
          const loaded = collectionsLoaded({ ...snap, data: d.data() as Partial<CollectionsSettings> | undefined })
          if (loaded) setS(loaded)
        },
        fail,
      ),
    [],
  )
  return s
}

export const saveCollections = (p: Partial<CollectionsSettings>) => setDoc(collectionsDoc(), p, { mergeFields: Object.keys(p) }).catch(fail)

// 每一项一份（感想可以很长）：users/{uid}/items/{id}
export function useItems() {
  const [items, setItems] = useState<Item[] | null>(null)
  useEffect(() => onSnapshot(itemsCol(), (s) => setItems(s.docs.map((d) => ({ ...(d.data() as Item), id: d.id }))), fail), [])
  return items
}

export function saveItem(item: Item) {
  const { id, ...data } = item
  const ref = doc(itemsCol(), id || newId())
  setDoc(ref, data).catch(fail)
  return ref.id
}

// 删一项时一并删掉它的照片
export function deleteItem(item: Item) {
  deleteDoc(doc(itemsCol(), item.id)).catch(fail)
  deletePhotos(item.photos.map((p) => p.id))
}

// 删收藏夹：一并删掉里面的东西和它们的照片
export function deleteFolderItems(items: Item[], folderId: string) {
  for (const i of items.filter((x) => x.folderId === folderId)) deleteItem(i)
}
