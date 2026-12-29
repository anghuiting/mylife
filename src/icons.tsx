import type { ReactNode } from 'react'
import type { Module } from './types'

// 细线条图示（首页模块格子、切换模块的菜单、首页的搜索 / 设置 / 资料健康）：
// 颜色跟着字（currentColor），粗细、圆头和 ui 的 HomeIcon 一样。用户自己选的 emoji 不换
function Line({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={className ?? 'size-6'}>
      {children}
    </svg>
  )
}

const MODULE_SHAPES: Record<Module, ReactNode> = {
  goals: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r=".8" />
    </>
  ),
  tasks: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" />
      <path d="M8 12.5l3 3 5-6" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
      <path d="M12 17.2s-2.6-1.5-2.6-3.2a1.3 1.3 0 0 1 2.6-.4 1.3 1.3 0 0 1 2.6.4c0 1.7-2.6 3.2-2.6 3.2z" />
    </>
  ),
  habits: (
    <>
      <path d="M12 21v-8" />
      <path d="M12 13c0-4 3-6.5 7-6.5 0 4-3 6.5-7 6.5z" />
      <path d="M12 15.5c0-3-2.3-5-5.5-5 0 3 2.3 5 5.5 5z" />
    </>
  ),
  finance: (
    <>
      <rect x="3" y="6.5" width="18" height="13.5" rx="3.5" />
      <path d="M3 10.5h18" />
      <path d="M7 6.5l8.5-3 1.2 3" />
      <circle cx="16.5" cy="15" r="1" />
    </>
  ),
  journal: (
    <>
      <path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5z" />
      <path d="M12 6.5V19" />
    </>
  ),
  wellness: (
    <>
      <path d="M12 20s-7.5-4.5-7.5-10A4.3 4.3 0 0 1 12 7.5 4.3 4.3 0 0 1 19.5 10c0 5.5-7.5 10-7.5 10z" />
      <path d="M7.5 12.5h2.3l1.4-2.3 1.9 3.6 1.3-1.3h2.1" />
    </>
  ),
  collections: <path d="M7.5 3.5h9a1 1 0 0 1 1 1v16L12 16.5l-5.5 4v-16a1 1 0 0 1 1-1z" />,
  recipes: (
    <>
      <circle cx="10" cy="13" r="6.5" />
      <circle cx="10" cy="13" r="2.2" />
      <path d="M16.5 13H21" />
    </>
  ),
}

export function ModuleIcon({ id, className }: { id: Module; className?: string }) {
  return <Line className={className}>{MODULE_SHAPES[id]}</Line>
}

export function SearchIcon({ className }: { className?: string }) {
  return (
    <Line className={className}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4 4" />
    </Line>
  )
}

export function SettingsIcon({ className }: { className?: string }) {
  return (
    <Line className={className}>
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
    </Line>
  )
}

export function HealthIcon({ className }: { className?: string }) {
  return (
    <Line className={className}>
      <path d="M3 12h4l2-5 4 10 2-5h6" />
    </Line>
  )
}
