import { deleteField, doc, FieldPath, getDoc, getDocFromServer, getDocs, getDocsFromServer, onSnapshot, runTransaction, setDoc, writeBatch, type CollectionReference, type DocumentReference } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { db } from '../firebase'
import { chunk, needsUpgrade, SCHEMA_VERSION, type Backup, type Data, type Write } from '../lib/backup'
import { DEFAULT_COLLECTIONS } from '../lib/collections'
import { todayISO } from '../lib/dates'
import { DEFAULT_FINANCE } from '../lib/finance'
import { thumbOf } from '../lib/photo'
import { DEFAULT_WELLNESS } from '../lib/wellness'
import { col, download, fail, meta, noteError, reportRaw, shared, track, uid, useShared, writeFields } from './core'
import { photosCol, rememberThumb, thumbsCol } from './journal'
import { archiveOld, DEFAULT_CATEGORIES, DEFAULT_HABIT_CATEGORIES } from './tasks'

const systemDoc = () => meta('system')

// 读出全部资料（照片另外导出），删掉的（回收站里的）也一起；恢复前要从服务器读，没网就失败
export async function fetchAll(fromServer = false): Promise<Data> {
  const many = fromServer ? getDocsFromServer : getDocs
  const one = fromServer ? getDocFromServer : getDoc
  const all = async (c: CollectionReference) => (await many(c)).docs.map((d) => ({ ...d.data(), id: d.id }))
  const data = async (ref: DocumentReference) => (await one(ref)).data() ?? null
  const [tasks, habits, habitLogs, finance, bills, savings, journal, wellness, sopRuns, items, goals, events, recipes, meals, grocery, food, foods, taskArchive] = await Promise.all(
    ['tasks', 'habits', 'habitLogs', 'finance', 'bills', 'savings', 'journal', 'wellness', 'sopRuns', 'items', 'goals', 'events', 'recipes', 'meals', 'grocery', 'food', 'foods', 'taskArchive'].map((c) => all(col(c))),
  )
  const [settings, financeSettings, wellnessSettings, collectionsSettings] = await Promise.all(
    ['settings', 'finance', 'wellness', 'collections'].map((d) => data(meta(d))),
  )
  return { tasks, habits, habitLogs, finance, bills, savings, journal, wellness, sopRuns, items, goals, events, recipes, meals, grocery, food, foods, taskArchive, settings, financeSettings, wellnessSettings, collectionsSettings }
}

export const backupFile = (data: Data): Backup => ({ app: 'mylife', schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), ...data })

// 成功返回 true（出错已经提示过）
export async function exportData() {
  try {
    download(backupFile(await fetchAll()), `mylife-${todayISO()}.json`)
    noteBackup()
    return true
  } catch (e) {
    fail(e as Error)
    return false
  }
}

export function downloadBackup(data: Data, name: string) {
  download(backupFile(data), name)
  noteBackup()
}

// 上次下载备份的时间记在 meta/system（哪台设备下载都算），资料健康用来提醒
export const noteBackup = () => writeFields(systemDoc(), [{ path: ['lastBackup'], value: Date.now() }])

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
      rememberThumb(id, thumb)
      batch.set(doc(photosCol(), id), { data: full })
      batch.set(doc(thumbsCol(), id), { data: thumb })
    }
    await batch.commit()
    onProgress((done += part.length))
  }
  return failed
}

// 资料版本：服务器确认版本比 App 旧（或还没有）时升到现在的版本；资料比 App 新（旧版 App 开在别的设备上）返回 true
export function useNewerData() {
  const [newer, setNewer] = useState(false)
  useEffect(
    () =>
      onSnapshot(
        systemDoc(),
        { includeMetadataChanges: true },
        (d) => {
          const v = d.data()?.schemaVersion as number | undefined
          // 用交易写：另一台设备上的新版 App 刚好先写了更高的版本时，不会被盖掉；失败了下次打开再写
          if (needsUpgrade(v, d.metadata.fromCache))
            runTransaction(db, async (t) => {
              if (needsUpgrade((await t.get(systemDoc())).data()?.schemaVersion, false)) t.set(systemDoc(), { schemaVersion: SCHEMA_VERSION }, { merge: true })
            }).catch(() => {})
          setNewer((v ?? 0) > SCHEMA_VERSION)
        },
        fail,
      ),
    [],
  )
  return newer
}

// 归档开始了没有（meta/system.archiveStarted）：第一次归档前先在首页问要不要下载备份，按了才开始，别的设备不再问。
// 本机缓存说「还没」不算数（可能是旧的），等服务器确认；还不知道时是 null，不问也不归档
const startedSrc = shared<boolean | null>((set, err) =>
  onSnapshot(systemDoc(), { includeMetadataChanges: true }, (d) => {
    reportRaw('meta/system', [d])
    const started = d.data()?.archiveStarted === true
    set(started ? true : d.metadata.fromCache ? null : false)
  }, err),
)
export const useArchiveStarted = () => useShared(startedSrc) ?? null

// 资料健康要的：上次下载备份的时间、按过「不是重复」的那几组
const systemSrc = shared<{ lastBackup: number | null; ignored: Set<string> }>((set, err) =>
  onSnapshot(systemDoc(), { includeMetadataChanges: true }, (d) => {
    if (!d.exists() && d.metadata.fromCache) return // 这台设备还没有这份：等服务器回答，不先说「没备份过」
    const x = d.data() ?? {}
    set({ lastBackup: typeof x.lastBackup === 'number' ? x.lastBackup : null, ignored: new Set(Object.keys(x.healthIgnore ?? {})) })
  }, err),
)
export const useSystemInfo = () => useShared(systemSrc)

// 按了就马上归档一次（不用等明天的检查）；没网或出错只记在同步状态面板
// 备份没下载成功就不开始（会再问）
export async function startArchive(withBackup: boolean) {
  if (withBackup && !(await exportData())) return
  track(() => setDoc(systemDoc(), { archiveStarted: true }, { merge: true }))
  archiveOld().catch((e: Error) => noteError('整理资料', e))
}
