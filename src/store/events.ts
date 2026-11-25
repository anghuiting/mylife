import { arrayUnion, doc } from 'firebase/firestore'
import { eventWrites } from '../lib/calendar'
import type { CalEvent } from '../types'
import { col, docsSource, saveDoc, softDelete, useShared, writeFields } from './core'

// 每个日历事件一份：users/{uid}/events/{id}；deletedAt 的不显示（回收站）
const eventsCol = () => col('events')

const eventsSrc = docsSource<CalEvent>(eventsCol, 'event')
export const useEvents = () => useShared(eventsSrc)

// 新的写整份（createdAt 由呼叫的一方给）
export const saveEvent = (e: CalEvent) => saveDoc(eventsCol, { ...e, updatedAt: Date.now() })

// 改的只写改过的栏位（见 lib/calendar 的 eventWrites）；没改什么就不写
export function updateEvent(prev: CalEvent, next: CalEvent) {
  const writes = eventWrites(prev, next)
  if (writes.length) writeFields(doc(eventsCol(), prev.id), [...writes, { path: ['updatedAt'], value: Date.now() }])
}
export const deleteEvent = (id: string) => softDelete(doc(eventsCol(), id))

// 重复事件「只删这一次」：把那次的开始日期加进 skips，两台设备各删一次都会留下
export const skipOccurrence = (id: string, date: string) =>
  writeFields(doc(eventsCol(), id), [{ path: ['skips'], value: arrayUnion(date) }, { path: ['updatedAt'], value: Date.now() }])
