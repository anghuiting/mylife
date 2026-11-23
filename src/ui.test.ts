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
