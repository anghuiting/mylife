import { useEffect, useSyncExternalStore } from 'react'
import { orderedModules } from '../lib/modules'
import { DELETE } from '../lib/sync'
import { applyTheme, resolveDark, themeOf, type DarkPref, type ThemeId } from '../lib/themes'
import type { Module } from '../types'
import { meta, writeFields } from './core'
import { useSettings } from './tasks'

// 主题颜色和深色模式（规则见 docs/2026-11-25-polish-themes-design.md 第 1 节）：
// 记在 meta/settings（换一台手机也一样），本机另外记一份，打开 App 时先用（不会先闪一下紫色）
export type Appearance = { theme: ThemeId; dark: DarkPref }

const KEY = 'mylife-appearance'
const darkOf = (v: unknown): DarkPref => (v === 'light' || v === 'dark' ? v : 'auto')
const read = (x: { theme?: unknown; dark?: unknown } | null | undefined): Appearance => ({ theme: themeOf(x?.theme), dark: darkOf(x?.dark) })

function cached(): Appearance {
  try {
    return read(JSON.parse(localStorage.getItem(KEY) ?? 'null'))
  } catch {
    return read(null)
  }
}

// 手机的深色设定：跟着手机时，切换会马上跟着变
const media = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null
const subscribeSystem = (l: () => void) => {
  media?.addEventListener('change', l)
  return () => media?.removeEventListener('change', l)
}
const systemDark = () => media?.matches ?? false

export function applyCachedTheme() {
  const a = cached()
  applyTheme(a.theme, resolveDark(a.dark, systemDark()))
}

// 现在选的（还没读到设定时用本机记的）
export function useAppearanceChoice(): Appearance {
  const settings = useSettings()
  return settings ? read(settings) : cached()
}

// 登入后照设定换上颜色并记在本机（App 最上层用一次）
export function useAppearance(): Appearance {
  const a = useAppearanceChoice()
  const sys = useSyncExternalStore(subscribeSystem, systemDark)
  const dark = resolveDark(a.dark, sys)
  useEffect(() => {
    applyTheme(a.theme, dark)
    try {
      localStorage.setItem(KEY, JSON.stringify(a))
    } catch {
      // 记不下来：下次打开先用紫色，读到设定再换
    }
  }, [a.theme, a.dark, dark])
  return a
}

export const saveAppearance = (p: Partial<Appearance>) => writeFields(meta('settings'), Object.entries(p).map(([k, v]) => ({ path: [k], value: v })))

// 首页模块的顺序（还没读到设定时用原本的顺序）；null = 恢复原本的顺序
export const useHomeOrder = () => orderedModules(useSettings()?.homeOrder)
export const saveHomeOrder = (order: Module[] | null) => writeFields(meta('settings'), [{ path: ['homeOrder'], value: order ?? DELETE }])
