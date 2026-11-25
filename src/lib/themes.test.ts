import { describe, expect, it } from 'vitest'
import { contrast, resolveDark, THEMES, themeOf, type ThemeId } from './themes'

const ids = Object.keys(THEMES) as ThemeId[]
// 字和底色至少要这么分得清（WCAG：一般字 4.5，正文用 7）
const PAIRS: [string, string, number][] = [
  ['ink', 'paper', 7], ['ink', 'cream', 7], ['muted', 'paper', 4.5], ['lav-deep', 'paper', 4.5], ['on-btn', 'btn', 4.5], ['on-lav', 'lav', 4.5],
  ['good', 'paper', 4.5], ['bad', 'paper', 4.5], ['note', 'paper', 4.5],
]

describe('主题颜色', () => {
  it('七套：紫 粉 蓝 绿 黄 杏 缤纷', () => {
    expect(ids).toEqual(['lav', 'pink', 'blue', 'green', 'yellow', 'apricot', 'mix'])
  })

  for (const id of ids) {
    for (const mode of ['light', 'dark'] as const) {
      it(`${THEMES[id].name}（${mode === 'light' ? '浅色' : '深色'}）：字都看得清楚`, () => {
        const p = THEMES[id][mode]
        const weak = PAIRS.filter(([a, b, need]) => contrast(p[a as keyof typeof p], p[b as keyof typeof p]) < need).map(([a, b]) => `${a}/${b}`)
        expect(weak).toEqual([])
      })
    }
  }

  it('紫色浅色和现在一样（只有小字的灰色调深一点）', () => {
    const p = THEMES.lav.light
    expect([p.cream, p.paper, p.lav, p['lav-deep'], p.muted]).toEqual(['#f5f0ea', '#faf7f3', '#a99bd0', '#6f5fa3', '#736b7d'])
  })

  it('色卡的颜色原封不动当主色', () => {
    expect([THEMES.pink, THEMES.blue, THEMES.green, THEMES.yellow, THEMES.apricot].map((t) => t.light.lav)).toEqual(['#f8e0e8', '#c3d9e8', '#c8e3cc', '#f1f0b0', '#f7c9a9'])
    expect(THEMES.mix.tiles?.light).toEqual(['#f8e0e8', '#c3d9e8', '#c8e3cc', '#f1f0b0', '#f7c9a9'])
    expect(THEMES.mix.tiles?.dark).toHaveLength(5)
  })

  it('认不得的主题用紫色', () => {
    expect(themeOf('nope')).toBe('lav')
    expect(themeOf(undefined)).toBe('lav')
    expect(themeOf('pink')).toBe('pink')
  })

  it('深色：跟着手机、一直浅色、一直深色', () => {
    expect([resolveDark('auto', true), resolveDark('auto', false)]).toEqual([true, false])
    expect([resolveDark('light', true), resolveDark('light', false)]).toEqual([false, false])
    expect([resolveDark('dark', true), resolveDark('dark', false)]).toEqual([true, true])
  })

  it('contrast：黑白是 21，同色是 1', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 0)
    expect(contrast('#a99bd0', '#a99bd0')).toBe(1)
  })
})
