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
