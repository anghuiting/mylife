import { expect, it } from 'vitest'
import { closesOnKey } from './ui'

it('打中文时按 Esc 取消候选字，不会把面板关掉', () => {
  expect(closesOnKey({ key: 'Escape', isComposing: false, keyCode: 27 })).toBe(true)
  expect(closesOnKey({ key: 'Escape', isComposing: true, keyCode: 27 })).toBe(false)
  expect(closesOnKey({ key: 'Escape', isComposing: false, keyCode: 229 })).toBe(false)
  expect(closesOnKey({ key: 'Enter', isComposing: false, keyCode: 13 })).toBe(false)
})
