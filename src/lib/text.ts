// 按「字」拆开（组合 emoji 如 🏋️‍♀️ 不会被拆坏）；没有 Intl.Segmenter 的旧浏览器退回按字符拆，App 照样能打开
export function graphemes(s: string) {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) return [...new Intl.Segmenter().segment(s)].map((g) => g.segment)
  return Array.from(s)
}
