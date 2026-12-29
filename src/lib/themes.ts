// 主题颜色（规则见 docs/2026-11-25-polish-themes-design.md 第 1 节）：七套，每套浅色、深色两份。
// lav 是主色：紫用原本的，其他五套就是色卡上的颜色（不调亮）；字和底色的对比都有测试
export type ThemeId = 'lav' | 'pink' | 'blue' | 'green' | 'yellow' | 'apricot' | 'mix'
export type DarkPref = 'auto' | 'light' | 'dark'

export const TOKENS = ['cream', 'paper', 'line', 'ink', 'muted', 'lav', 'lav-soft', 'lav-edge', 'lav-deep', 'btn', 'on-btn', 'on-lav', 'good', 'bad', 'star', 'note', 'field', 'scrim', 'shadow-d', 'shadow-l'] as const
export type Token = (typeof TOKENS)[number]
export type Palette = Record<Token, string>
// tiles：缤纷主题首页模块格子的底色，轮流用
export type Theme = { name: string; light: Palette; dark: Palette; tiles?: { light: string[]; dark: string[] } }

export const THEMES: Record<ThemeId, Theme> = {
  lav: {
    name: '紫',
    light: { 'cream': '#f5f2fa', 'paper': '#fdfcfe', 'line': '#e7e0d6', 'ink': '#3a3346', 'muted': '#625c6c', 'lav': '#a99bd0', 'lav-soft': '#ece7f6', 'lav-edge': '#917fc3', 'lav-deep': '#645696', 'btn': '#6f5fa3', 'on-btn': '#ffffff', 'on-lav': '#3a3346', 'good': '#2b7451', 'bad': '#af454d', 'star': '#c9a227', 'note': '#955d7e', 'field': 'rgb(255 255 255 / 0.7)', 'scrim': 'rgb(58 51 70 / 0.2)', 'shadow-d': '#dcd5e8', 'shadow-l': '#ffffff' },
    dark: { 'cream': '#1b191f', 'paper': '#26242b', 'line': '#3d3946', 'ink': '#eceaf0', 'muted': '#a29eac', 'lav': '#c9bde8', 'lav-soft': '#383248', 'lav-edge': '#c9bde8', 'lav-deep': '#c9bde8', 'btn': '#c9bde8', 'on-btn': '#1b191f', 'on-lav': '#1b191f', 'good': '#6fcf97', 'bad': '#f29da2', 'star': '#e8c35a', 'note': '#e0a3c4', 'field': 'rgb(255 255 255 / 0.06)', 'scrim': 'rgb(0 0 0 / 0.5)', 'shadow-d': '#0c0b0f', 'shadow-l': '#2e2c35' },
  },
  pink: {
    name: '粉',
    light: { 'cream': '#faf2f5', 'paper': '#fefcfd', 'line': '#e9dde1', 'ink': '#35272c', 'muted': '#6d5960', 'lav': '#f8e0e8', 'lav-soft': '#fbeef2', 'lav-edge': '#ce6c8d', 'lav-deep': '#9d3c5c', 'btn': '#f8e0e8', 'on-btn': '#35272c', 'on-lav': '#35272c', 'good': '#2b7451', 'bad': '#af454d', 'star': '#c9a227', 'note': '#985f81', 'field': 'rgb(255 255 255 / 0.7)', 'scrim': 'rgb(58 51 70 / 0.2)', 'shadow-d': '#e4d7dc', 'shadow-l': '#ffffff' },
    dark: { 'cream': '#1f191b', 'paper': '#2b2426', 'line': '#46393e', 'ink': '#f0eaec', 'muted': '#afa1a6', 'lav': '#f8e0e8', 'lav-soft': '#48323a', 'lav-edge': '#f8e0e8', 'lav-deep': '#f8e0e8', 'btn': '#f8e0e8', 'on-btn': '#1f191b', 'on-lav': '#1f191b', 'good': '#6fcf97', 'bad': '#f29da2', 'star': '#e8c35a', 'note': '#e0a3c4', 'field': 'rgb(255 255 255 / 0.06)', 'scrim': 'rgb(0 0 0 / 0.5)', 'shadow-d': '#0f0b0c', 'shadow-l': '#352c2f' },
  },
  blue: {
    name: '蓝',
    light: { 'cream': '#f2f7fa', 'paper': '#fcfdfe', 'line': '#dde4e9', 'ink': '#272f35', 'muted': '#57636a', 'lav': '#c3d9e8', 'lav-soft': '#e0ebf3', 'lav-edge': '#5594bd', 'lav-deep': '#346687', 'btn': '#c3d9e8', 'on-btn': '#272f35', 'on-lav': '#272f35', 'good': '#2b7451', 'bad': '#af454d', 'star': '#c9a227', 'note': '#985f81', 'field': 'rgb(255 255 255 / 0.7)', 'scrim': 'rgb(58 51 70 / 0.2)', 'shadow-d': '#d7dfe4', 'shadow-l': '#ffffff' },
    dark: { 'cream': '#191d1f', 'paper': '#24282b', 'line': '#394146', 'ink': '#eaeef0', 'muted': '#a4acb2', 'lav': '#c3d9e8', 'lav-soft': '#323f48', 'lav-edge': '#c3d9e8', 'lav-deep': '#c3d9e8', 'btn': '#c3d9e8', 'on-btn': '#191d1f', 'on-lav': '#191d1f', 'good': '#6fcf97', 'bad': '#f29da2', 'star': '#e8c35a', 'note': '#e0a3c4', 'field': 'rgb(255 255 255 / 0.06)', 'scrim': 'rgb(0 0 0 / 0.5)', 'shadow-d': '#0b0d0f', 'shadow-l': '#2c3135' },
  },
  green: {
    name: '绿',
    light: { 'cream': '#f3f9f4', 'paper': '#fcfefc', 'line': '#dde9df', 'ink': '#273529', 'muted': '#546656', 'lav': '#c8e3cc', 'lav-soft': '#e2f0e4', 'lav-edge': '#519d5c', 'lav-deep': '#376d3f', 'btn': '#c8e3cc', 'on-btn': '#273529', 'on-lav': '#273529', 'good': '#1f6f8b', 'bad': '#af454d', 'star': '#c9a227', 'note': '#985f81', 'field': 'rgb(255 255 255 / 0.7)', 'scrim': 'rgb(58 51 70 / 0.2)', 'shadow-d': '#d7e4d9', 'shadow-l': '#ffffff' },
    dark: { 'cream': '#191f1a', 'paper': '#242b25', 'line': '#39463b', 'ink': '#eaf0eb', 'muted': '#a7b4a9', 'lav': '#c8e3cc', 'lav-soft': '#324835', 'lav-edge': '#c8e3cc', 'lav-deep': '#c8e3cc', 'btn': '#c8e3cc', 'on-btn': '#191f1a', 'on-lav': '#191f1a', 'good': '#7cc4dd', 'bad': '#f29da2', 'star': '#e8c35a', 'note': '#e0a3c4', 'field': 'rgb(255 255 255 / 0.06)', 'scrim': 'rgb(0 0 0 / 0.5)', 'shadow-d': '#0b0f0b', 'shadow-l': '#2c352d' },
  },
  yellow: {
    name: '黄',
    light: { 'cream': '#fafaf2', 'paper': '#fefefc', 'line': '#e9e9dd', 'ink': '#353527', 'muted': '#656452', 'lav': '#f1f0b0', 'lav-soft': '#f8f7d6', 'lav-edge': '#959332', 'lav-deep': '#75602c', 'btn': '#f1f0b0', 'on-btn': '#353527', 'on-lav': '#353527', 'good': '#2b7451', 'bad': '#af454d', 'star': '#c9a227', 'note': '#985f81', 'field': 'rgb(255 255 255 / 0.7)', 'scrim': 'rgb(58 51 70 / 0.2)', 'shadow-d': '#e4e4d7', 'shadow-l': '#ffffff' },
    dark: { 'cream': '#1f1f19', 'paper': '#2b2b24', 'line': '#464639', 'ink': '#f0f0ea', 'muted': '#b8b8ac', 'lav': '#f1f0b0', 'lav-soft': '#484832', 'lav-edge': '#f1f0b0', 'lav-deep': '#f1f0b0', 'btn': '#f1f0b0', 'on-btn': '#1f1f19', 'on-lav': '#1f1f19', 'good': '#6fcf97', 'bad': '#f29da2', 'star': '#e8c35a', 'note': '#e0a3c4', 'field': 'rgb(255 255 255 / 0.06)', 'scrim': 'rgb(0 0 0 / 0.5)', 'shadow-d': '#0f0f0b', 'shadow-l': '#35352c' },
  },
  apricot: {
    name: '杏',
    light: { 'cream': '#faf5f2', 'paper': '#fefdfc', 'line': '#e9e2dd', 'ink': '#352d27', 'muted': '#695e56', 'lav': '#f7c9a9', 'lav-soft': '#fbe3d2', 'lav-edge': '#c27b49', 'lav-deep': '#865533', 'btn': '#f7c9a9', 'on-btn': '#352d27', 'on-lav': '#352d27', 'good': '#2b7451', 'bad': '#af454d', 'star': '#c9a227', 'note': '#985f81', 'field': 'rgb(255 255 255 / 0.7)', 'scrim': 'rgb(58 51 70 / 0.2)', 'shadow-d': '#e4ddd7', 'shadow-l': '#ffffff' },
    dark: { 'cream': '#1f1c19', 'paper': '#2b2724', 'line': '#463f39', 'ink': '#f0edea', 'muted': '#b2aaa4', 'lav': '#f7c9a9', 'lav-soft': '#483b32', 'lav-edge': '#f7c9a9', 'lav-deep': '#f7c9a9', 'btn': '#f7c9a9', 'on-btn': '#1f1c19', 'on-lav': '#1f1c19', 'good': '#6fcf97', 'bad': '#f29da2', 'star': '#e8c35a', 'note': '#e0a3c4', 'field': 'rgb(255 255 255 / 0.06)', 'scrim': 'rgb(0 0 0 / 0.5)', 'shadow-d': '#0f0c0b', 'shadow-l': '#35302c' },
  },
  mix: {
    name: '缤纷',
    light: { 'cream': '#fbf8f3', 'paper': '#fffdf9', 'line': '#ece6dc', 'ink': '#3a3346', 'muted': '#655f6e', 'lav': '#f8e0e8', 'lav-soft': '#fbeef2', 'lav-edge': '#cf6f90', 'lav-deep': '#a33e5f', 'btn': '#f8e0e8', 'on-btn': '#35272c', 'on-lav': '#35272c', 'good': '#2b7451', 'bad': '#af454d', 'star': '#c9a227', 'note': '#985f81', 'field': 'rgb(255 255 255 / 0.7)', 'scrim': 'rgb(58 51 70 / 0.2)', 'shadow-d': '#e6ded2', 'shadow-l': '#ffffff' },
    dark: { 'cream': '#1f191b', 'paper': '#2b2426', 'line': '#46393e', 'ink': '#f0eaec', 'muted': '#afa1a6', 'lav': '#f8e0e8', 'lav-soft': '#48323a', 'lav-edge': '#f8e0e8', 'lav-deep': '#f8e0e8', 'btn': '#f8e0e8', 'on-btn': '#1f191b', 'on-lav': '#1f191b', 'good': '#6fcf97', 'bad': '#f29da2', 'star': '#e8c35a', 'note': '#e0a3c4', 'field': 'rgb(255 255 255 / 0.06)', 'scrim': 'rgb(0 0 0 / 0.5)', 'shadow-d': '#0f0b0c', 'shadow-l': '#352c2f' },
    tiles: { light: ["#f8e0e8", "#c3d9e8", "#c8e3cc", "#f1f0b0", "#f7c9a9"], dark: ["#48323a", "#323f48", "#324835", "#484832", "#483b32"] },
  },
}

export const themeOf = (id: unknown): ThemeId => (typeof id === 'string' && id in THEMES ? (id as ThemeId) : 'lav')

// 两个颜色照比例混（t 份 a、1 - t 份 b），回传 #rrggbb
export function mixHex(a: string, b: string, t: number) {
  const ch = (c: string, i: number) => parseInt(c.slice(i, i + 2), 16)
  return '#' + [1, 3, 5].map((i) => Math.round(ch(a, i) * t + ch(b, i) * (1 - t)).toString(16).padStart(2, '0')).join('')
}

// 格子布：直条、横条是 lav-edge 盖在底色上（深色很淡），交叉的那格盖了两层最深；
// lav-fade 是渐变淡的那一头（浅色往白、深色往卡片色）。用不透明的颜色画，才能测字和最深那格的对比
export const CHECK_ALPHA = { light: 0.13, dark: 0.07 }
export function derivedColors(p: Palette, dark: boolean) {
  const a = CHECK_ALPHA[dark ? 'dark' : 'light']
  return {
    'check': mixHex(p['lav-edge'], p.cream, a),
    'check-x': mixHex(p['lav-edge'], p.cream, 1 - (1 - a) ** 2),
    'lav-fade': dark ? mixHex(p.lav, p.paper, 0.75) : mixHex(p.lav, '#ffffff', 0.28),
  }
}

export const resolveDark = (pref: DarkPref, systemDark: boolean) => (pref === 'auto' ? systemDark : pref === 'dark')

// WCAG 对比：两个颜色的相对亮度比，1（一样）到 21（黑白）
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

// 换上一套颜色：设在 <html> 上（Tailwind 的颜色都是读这些变数），手机状态栏跟着底色
export function applyTheme(id: ThemeId, dark: boolean) {
  const root = document.documentElement
  const p = THEMES[id][dark ? 'dark' : 'light']
  for (const t of TOKENS) root.style.setProperty(`--color-${t}`, p[t])
  const d = derivedColors(p, dark)
  for (const [k, v] of Object.entries(d)) root.style.setProperty(`--color-${k}`, v)
  // 缤纷：首页模块格子轮流用五种颜色；其他主题没有，格子用卡片色
  const tiles = THEMES[id].tiles?.[dark ? 'dark' : 'light']
  for (let i = 0; i < 5; i++) {
    if (tiles) root.style.setProperty(`--color-tile-${i}`, tiles[i])
    else root.style.removeProperty(`--color-tile-${i}`)
  }
  root.style.colorScheme = dark ? 'dark' : 'light'
  root.dataset.theme = id
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', p.cream)
  // index.html 最前面的小脚本读这个，程式还没载入就先换好底色（深色模式打开时不会先闪一下米白色）
  try {
    localStorage.setItem('mylife-paint', JSON.stringify({ cream: p.cream, ink: p.ink, check: d.check, checkX: d['check-x'], scheme: dark ? 'dark' : 'light' }))
  } catch {
    // 记不下来：打开时先是米白色，程式载入后再换
  }
}
