import { describe, expect, it } from 'vitest'
import { contrast, derivedColors, mixHex, resolveDark, THEMES, themeOf, type ThemeId } from './themes'

const ids = Object.keys(THEMES) as ThemeId[]
// 字和底色至少要这么分得清（WCAG：一般字 4.5，正文用 7）
const PAIRS: [string, string, number][] = [
  ['ink', 'paper', 7], ['ink', 'cream', 7], ['muted', 'paper', 4.5], ['lav-deep', 'paper', 4.5], ['on-btn', 'btn', 4.5], ['on-lav', 'lav', 4.5],
  ['good', 'paper', 4.5], ['bad', 'paper', 4.5], ['note', 'paper', 4.5],
  // 标签、+1 这些淡底上的字；分组标题在底色上；淡底上的小字
  ['lav-deep', 'lav-soft', 4.5], ['muted', 'cream', 4.5], ['muted', 'lav-soft', 4.5],
  // 不是字的：圆圈、细线、进度条要在卡片和底色上看得见（WCAG 非文字 3:1）
  ['lav-edge', 'paper', 3], ['lav-edge', 'cream', 3],
]

// 色相（0–360），用来检查两个颜色是不是同一种颜色
function hue(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  if (!d) return 0
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return (h * 60 + 360) % 360
}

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

      it(`${THEMES[id].name}（${mode === 'light' ? '浅色' : '深色'}）：格子最深那格、渐变、淡紫卡片上的字都看得清楚`, () => {
        const p = THEMES[id][mode]
        const d = derivedColors(p, mode === 'dark')
        const pairs: [string, string, string, number][] = [
          // 直接写在格子上的字（日期、首页、月份、空白提示、设置连结）
          ['ink', p.ink, d['check-x'], 7], ['muted', p.muted, d['check-x'], 4.5], ['lav-deep', p['lav-deep'], d['check-x'], 4.5],
          // 首页第一格的渐变：最深是 lav（上面 PAIRS 测过），最淡是 lav-fade
          ['on-lav', p['on-lav'], d['lav-fade'], 4.5],
          // 右下角 ＋ 的渐变中间（＋ 是大字，3 就够）
          ['on-btn', p['on-btn'], mixHex(p.btn, p.lav, 0.5), 3],
          // 记账「本月支出」淡紫到白的卡片：收入绿、超支红、大数字
          ['good', p.good, p['lav-soft'], 4.5], ['bad', p.bad, p['lav-soft'], 4.5], ['ink', p.ink, p['lav-soft'], 7],
        ]
        expect(pairs.filter(([, a, b, need]) => contrast(a, b) < need).map(([name, , b]) => `${name}/${b}`)).toEqual([])
      })
    }
  }

  it('紫色浅色：底色、卡片换成淡紫和白，主色、按钮不变', () => {
    const p = THEMES.lav.light
    expect([p.cream, p.paper, p.lav, p.btn]).toEqual(['#f5f2fa', '#fdfcfe', '#a99bd0', '#6f5fa3'])
    // 分隔线也从米色换成淡紫灰（白卡片上、格子旁边不会是一条米色线）
    expect(p.line).toBe('#e4dfee')
  })

  it('mixHex：照比例混两个颜色', () => {
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080')
    expect(mixHex('#a99bd0', '#ffffff', 1)).toBe('#a99bd0')
  })

  it('图表里收入（good）和主色分得开：绿色主题的收入不能也是绿的', () => {
    for (const id of ids) {
      for (const mode of ['light', 'dark'] as const) {
        const p = THEMES[id][mode]
        const d = Math.abs(hue(p.good) - hue(p['lav-deep']))
        expect(Math.min(d, 360 - d), `${id} ${mode}`).toBeGreaterThan(40)
      }
    }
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

it('index.css 的默认颜色和「紫 · 浅色」一样（还没套用主题前画出来的也对）', async () => {
  const { readFileSync } = await import('node:fs')
  const css = readFileSync('src/index.css', 'utf8')
  const p = THEMES.lav.light
  const all = { ...p, ...derivedColors(p, false) }
  const wrong = Object.entries(all).filter(([k, v]) => !css.includes(`--color-${k}: ${v};`)).map(([k]) => k)
  expect(wrong).toEqual([])
})

it('打开时先画格子：index.html 设格子颜色，只设 backgroundColor（background 会把格子洗掉）', async () => {
  const { readFileSync } = await import('node:fs')
  const html = readFileSync('index.html', 'utf8')
  expect(html).toContain("--color-check'")
  expect(html).toContain("--color-check-x'")
  expect(html).toContain('backgroundColor')
  expect(html).not.toMatch(/\.background\s*=/)
})

it('更新后第一次打开：旧的 mylife-paint 没有格子颜色，就先用底色（深色时不会先闪淡紫格子）', async () => {
  const { readFileSync } = await import('node:fs')
  const html = readFileSync('index.html', 'utf8')
  expect(html).toContain('p.check || p.cream')
  expect(html).toContain('p.checkX || p.cream')
})

it('安装到手机时的启动画面颜色和紫色浅色的底色一样', async () => {
  const { readFileSync } = await import('node:fs')
  const cfg = readFileSync('vite.config.ts', 'utf8')
  const cream = THEMES.lav.light.cream
  expect(cfg).toContain(`background_color: '${cream}'`)
  expect(cfg).toContain(`theme_color: '${cream}'`)
})
