import { renderToString } from 'react-dom/server'
import { expect, it } from 'vitest'
import { HealthIcon, ModuleIcon, SearchIcon, SettingsIcon } from './icons'
import { MODULES } from './lib/modules'

it('九个模块都有自己的线条图（读屏不念：aria-hidden）', () => {
  const html = MODULES.map((m) => renderToString(<ModuleIcon id={m.id} />))
  for (const h of html) {
    expect(h).toContain('<svg')
    expect(h).toContain('aria-hidden')
  }
  expect(new Set(html).size).toBe(MODULES.length)
})

it('搜索、设置、资料健康也有线条图', () => {
  for (const Icon of [SearchIcon, SettingsIcon, HealthIcon]) expect(renderToString(<Icon />)).toContain('<svg')
})
