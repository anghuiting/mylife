import { expect, it } from 'vitest'
import { closesOnKey } from './ui'

it('打中文时按 Esc 取消候选字，不会把面板关掉', () => {
  expect(closesOnKey({ key: 'Escape', isComposing: false, keyCode: 27 })).toBe(true)
  expect(closesOnKey({ key: 'Escape', isComposing: true, keyCode: 27 })).toBe(false)
  expect(closesOnKey({ key: 'Escape', isComposing: false, keyCode: 229 })).toBe(false)
  expect(closesOnKey({ key: 'Enter', isComposing: false, keyCode: 13 })).toBe(false)
})

it('拆字：没有 Intl.Segmenter 的旧浏览器也能用', async () => {
  const { graphemes } = await import('./ui')
  expect(graphemes('🏋️‍♀️喝水')).toEqual(['🏋️‍♀️', '喝', '水'])
  const saved = Intl.Segmenter
  // @ts-expect-error 模拟旧浏览器
  delete Intl.Segmenter
  try {
    expect(graphemes('喝水')).toEqual(['喝', '水'])
  } finally {
    ;(Intl as unknown as Record<string, unknown>).Segmenter = saved
  }
})

it('effect 不直接回传算式：新的 Chrome 里 scrollTo 会回传 Promise，React 会把它当成清理函数而出错', async () => {
  const { readdirSync, readFileSync } = await import('node:fs')
  const { join } = await import('node:path')
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(join(dir, d.name)) : /\.tsx?$/.test(d.name) && !/\.test\./.test(d.name) ? [join(dir, d.name)] : []))
  const bad = files('src').flatMap((f) => readFileSync(f, 'utf8').split('\n').map((l, i) => [f, i + 1, l] as const)).filter(([, , l]) => /use(Layout)?Effect\(\(\) => [^{(\s]/.test(l))
  expect(bad.map(([f, n]) => `${f}:${n}`)).toEqual([])
})

it('颜色都用主题的名字：不写死白色和 #颜色（换主题、深色模式才会跟着变）', async () => {
  const { readdirSync, readFileSync } = await import('node:fs')
  const { join } = await import('node:path')
  // 看大图的画面固定是黑底白字，不跟主题
  const ALLOW = new Set(['src/pages/Photos.tsx'])
  // 白、黑、Tailwind 内建的颜色（red-700 这种）、#颜色（3 位或 6 位）
  const COLORS = 'white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\\d{2,3}'
  const FIXED = new RegExp(`\\b(?:text|bg|border|divide|ring|fill|stroke|outline|from|via|to|accent|caret|decoration|shadow)-(?:${COLORS})\\b|#[0-9a-fA-F]{6}\\b|['"(\\[]#[0-9a-fA-F]{3}\\b`)
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(join(dir, d.name)) : d.name.endsWith('.tsx') && !d.name.includes('.test.') ? [join(dir, d.name)] : []))
  const bad = files('src').filter((f) => !ALLOW.has(f)).flatMap((f) => readFileSync(f, 'utf8').split('\n').map((l, i) => [f, i + 1, l] as const)).filter(([, , l]) => FIXED.test(l))
  expect(bad.map(([f, n]) => `${f}:${n}`)).toEqual([])
})

it('存资料不放在 onSaved?.(…) 的括号里：没有 onSaved 时括号里的不会执行，等于没存（模块里新增的任务、事件、目标、饮食曾经因此存不了）', async () => {
  const { readdirSync, readFileSync } = await import('node:fs')
  const { join } = await import('node:path')
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(join(dir, d.name)) : /\.tsx?$/.test(d.name) && !/\.test\./.test(d.name) ? [join(dir, d.name)] : []))
  const bad = files('src').flatMap((f) => readFileSync(f, 'utf8').split('\n').map((l, i) => [f, i + 1, l] as const)).filter(([, , l]) => /\?\.\([^)]*\b(?:save|add|update|write|delete|set|record|log)[A-Z]\w*\(/.test(l))
  expect(bad.map(([f, n]) => `${f}:${n}`)).toEqual([])
})

it('分页按钮：选中的是白底；没选中的没有底色（滑过、按下只变淡，不出现灰块）', async () => {
  const { tabBtn: tab, heading } = await import('./ui')
  expect(tab(true)).toMatch(/\bbg-paper\b/)
  expect(tab(false)).not.toMatch(/\bbg-/)
  expect(heading).toContain('font-bold')
  expect(heading).toContain('text-ink')
})

it('分页按钮按字的长短分宽度：「即将到来 12」、过去的日期不会挤到隔壁那格', async () => {
  const { tabBtn } = await import('./ui')
  expect(tabBtn(true)).toMatch(/\bflex-auto\b/)
  expect(tabBtn(false)).not.toMatch(/\bflex-1\b/)
})

it('页面上卡片上面那行小标题用 heading（label + mb-2 px-1 是旧的灰色小标题）', async () => {
  const { readdirSync, readFileSync } = await import('node:fs')
  const bad = readdirSync('src/pages').filter((f) => f.endsWith('.tsx')).flatMap((f) => readFileSync(`src/pages/${f}`, 'utf8').split('\n').map((l, i) => [f, i + 1, l] as const)).filter(([, , l]) => l.includes("label + ' mb-2 px-1'"))
  expect(bad.map(([f, n]) => `${f}:${n}`)).toEqual([])
})
