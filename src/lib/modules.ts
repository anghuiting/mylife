import type { Module } from '../types'

// 模块的顺序、emoji 和名称：首页格子、切换菜单、搜索结果的组都按这个
export const MODULES: { id: Module; emoji: string; name: string }[] = [
  { id: 'goals', emoji: '🎯', name: '目标' },
  { id: 'tasks', emoji: '✅', name: '任务' },
  { id: 'calendar', emoji: '📅', name: '日历' },
  { id: 'habits', emoji: '🌱', name: '习惯' },
  { id: 'finance', emoji: '💰', name: '记账' },
  { id: 'journal', emoji: '📖', name: '日记' },
  { id: 'wellness', emoji: '🌿', name: '健康' },
  { id: 'collections', emoji: '🔖', name: '收藏' },
  { id: 'recipes', emoji: '🍳', name: '食谱' },
]

// 首页模块的顺序（设定里可以改，存在 meta/settings.homeOrder）：照存的排，
// 没存到的（以后新加的模块）按原本的顺序排在后面，认不得的、重复的拿掉
export function orderedModules(saved: unknown) {
  const ids = Array.isArray(saved) ? saved : []
  const picked = [...new Set(ids)].flatMap((id) => MODULES.filter((m) => m.id === id))
  return [...picked, ...MODULES.filter((m) => !picked.includes(m))]
}

export function moveModule(order: Module[], id: Module, by: -1 | 1): Module[] {
  const i = order.indexOf(id)
  const j = i + by
  if (i < 0 || j < 0 || j >= order.length) return order
  const out = [...order]
  ;[out[i], out[j]] = [out[j], out[i]]
  return out
}

// 首页格子两栏：第一个占整行；剩下的是单数时，最后一个也占整行（不会落单）
export const wideTiles = (n: number) => (n > 1 && (n - 1) % 2 === 1 ? [0, n - 1] : [0])
