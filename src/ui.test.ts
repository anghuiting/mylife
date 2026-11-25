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
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(join(dir, d.name)) : d.name.endsWith('.tsx') && !d.name.includes('.test.') ? [join(dir, d.name)] : []))
  const bad = files('src').filter((f) => !ALLOW.has(f)).flatMap((f) => readFileSync(f, 'utf8').split('\n').map((l, i) => [f, i + 1, l] as const)).filter(([, , l]) => /text-white|bg-white|#[0-9a-fA-F]{6}\b/.test(l))
  expect(bad.map(([f, n]) => `${f}:${n}`)).toEqual([])
})
