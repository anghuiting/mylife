import { useEffect } from 'react'
import { todayISO } from '../lib/dates'
import { expired } from '../lib/trash'
import { useArchiveStarted } from './backup'
import { noteError } from './core'
import { archiveOld, useTasks } from './tasks'
import { purgeTrash, useTrash } from './trash'

// 每台设备每天最多一次（本机记下做完的那天）：把完成满 30 天的任务归档（第一次要先在首页按开始），
// 再把回收站里满 30 天的永久删除。都要连网；出错只记在同步状态面板，首页照常，下次打开再试
const KEY = 'mylife-maintenance'
let tried = false // 这次打开 App 已经试过（不管成功没有），资料一直更新也不会一直重跑

const doneToday = () => {
  try {
    return localStorage.getItem(KEY) === todayISO()
  } catch {
    return false
  }
}

export function useMaintenance() {
  const tasks = useTasks()
  const trash = useTrash()
  const started = useArchiveStarted()
  useEffect(() => {
    if (tried || !tasks || !trash || started === null || !navigator.onLine || doneToday()) return
    tried = true
    ;(async () => {
      if (started) await archiveOld()
      await purgeTrash(expired(trash.rows, Date.now()), false, trash)
      try {
        localStorage.setItem(KEY, todayISO())
      } catch {
        // 记不下来：下次打开再做一次，结果一样
      }
    })().catch((e: Error) => noteError('整理资料', e))
  }, [tasks, trash, started])
}
