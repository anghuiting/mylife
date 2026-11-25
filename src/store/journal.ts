import { deleteDoc, doc, getDoc, getDocFromCache, getDocsFromServer, onSnapshot, setDoc, type DocumentReference } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { todayISO } from '../lib/dates'
import { liveEntries } from '../lib/sync'
import type { Entry } from '../types'
import { col, deleteInMonth, downloadBlob, fail, reportMonthTrash, reportRaw, saveInMonth, shared, track, useShared } from './core'

const journalCol = () => col('journal')
export const photosCol = () => col('journalPhotos')
export const thumbsCol = () => col('journalThumbs')

// 每个月一份：users/{uid}/journal/{YYYY-MM}，entries 里一篇一项；deleted 里有记号的是删掉的
const entriesSrc = shared<Entry[]>((set, err) =>
  onSnapshot(journalCol(), (s) => {
    reportRaw('journal', s.docs)
    reportMonthTrash('entry', s.docs, 'entries')
    set(s.docs.flatMap((d) => liveEntries<Omit<Entry, 'id'>>(d.data(), 'entries')))
  }, err),
)
export const useEntries = () => useShared(entriesSrc)

export const saveEntry = (e: Entry, prev?: Entry) => saveInMonth(journalCol, 'entries', e, prev)

// 删一篇：留记号（回收站），照片先留着，清回收站时才删
export const deleteEntry = (e: Entry) => deleteInMonth(journalCol, e)

// 照片：大图 journalPhotos/{id}，小图 journalThumbs/{id}；列表只读小图
const thumbCache = new Map<string, string>()
export const rememberThumb = (id: string, thumb: string) => thumbCache.set(id, thumb)

export function savePhoto(id: string, full: string, thumb: string) {
  thumbCache.set(id, thumb)
  track(() => setDoc(doc(photosCol(), id), { data: full }))
  track(() => setDoc(doc(thumbsCol(), id), { data: thumb }))
}

// 编辑时拿掉的照片真的删掉（不是删整篇）
export function deletePhotos(ids: string[]) {
  for (const id of ids) {
    thumbCache.delete(id)
    track(() => deleteDoc(doc(photosCol(), id)))
    track(() => deleteDoc(doc(thumbsCol(), id)))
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
