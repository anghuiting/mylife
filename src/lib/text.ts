// 按「字」拆开（组合 emoji 如 🏋️‍♀️ 不会被拆坏）；没有 Intl.Segmenter 的旧浏览器退回按字符拆，App 照样能打开
export function graphemes(s: string) {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) return [...new Intl.Segmenter().segment(s)].map((g) => g.segment)
  return Array.from(s)
}

// 算不出来（比如某份数据坏了）就显示「—」，不让整个页面出错
export function safely(fn: () => string, fallback = '—') {
  try {
    return fn()
  } catch {
    return fallback
  }
}

// 同上，算不出来就是 null（那一块不显示）
export function orNull<T>(fn: () => T): T | null {
  try {
    return fn()
  } catch {
    return null
  }
}
