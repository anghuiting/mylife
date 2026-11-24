// 产生 src/lib/emojiData.ts：全部 emoji（分组）和中文名称、关键字，给选 emoji 的面板用。
// App 本身不连网拿资料；这个脚本只在想更新 emoji 时手动跑一次：
//   curl -o emoji-test.txt https://unicode.org/Public/emoji/15.0/emoji-test.txt
//   curl -o zh.xml https://raw.githubusercontent.com/unicode-org/cldr/release-44/common/annotations/zh.xml
//   curl -o zh-derived.xml https://raw.githubusercontent.com/unicode-org/cldr/release-44/common/annotationsDerived/zh.xml
//   node scripts/emoji-data.mjs emoji-test.txt zh.xml zh-derived.xml
// 用 Emoji 15.0：iPhone iOS 16.4 以后都显示得出来；不放肤色变化（要的话可以用键盘输入）
import { readFileSync, writeFileSync } from 'node:fs'

const [testFile, ...xmlFiles] = process.argv.slice(2)
const GROUPS = {
  'Smileys & Emotion': ['表情', '😀'],
  'People & Body': ['人物', '🧑'],
  'Animals & Nature': ['动植物', '🐶'],
  'Food & Drink': ['食物', '🍔'],
  'Travel & Places': ['旅行', '✈️'],
  Activities: ['活动', '⚽'],
  Objects: ['物品', '💡'],
  Symbols: ['符号', '💯'],
  Flags: ['旗帜', '🏳️'],
}
const SKIN = /[\u{1F3FB}-\u{1F3FF}]/u
const strip = (s) => s.replace(/️/g, '')

// 中文：cp → 「名称 关键字 关键字」
const names = new Map()
for (const f of xmlFiles) {
  for (const m of readFileSync(f, 'utf8').matchAll(/<annotation cp="([^"]+)"( type="tts")?>([^<]*)<\/annotation>/g)) {
    const cp = strip(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'))
    const words = m[3].split('|').map((w) => w.trim().replace(/\s+/g, '')).filter(Boolean)
    const e = names.get(cp) ?? { tts: '', keys: [] }
    if (m[2]) e.tts = words[0] ?? ''
    else e.keys.push(...words)
    names.set(cp, e)
  }
}

const out = []
let group = null
for (const line of readFileSync(testFile, 'utf8').split('\n')) {
  const g = line.match(/^# group: (.+)$/)
  if (g) {
    group = GROUPS[g[1]] ? { name: GROUPS[g[1]][0], icon: GROUPS[g[1]][1], list: [] } : null
    if (group) out.push(group)
    continue
  }
  const m = line.match(/^[0-9A-F ]+;\s*fully-qualified\s*#\s*(\S+)/)
  if (!m || !group || SKIN.test(m[1])) continue
  const n = names.get(strip(m[1]))
  const words = n ? [...new Set([n.tts, ...n.keys])].filter(Boolean) : []
  group.list.push([m[1], ...words].join(' '))
}

const body = out.map((g) => `  [${JSON.stringify(g.name)}, ${JSON.stringify(g.icon)}, ${JSON.stringify(g.list.join('\n'))}],`).join('\n')
writeFileSync(
  new URL('../src/lib/emojiData.ts', import.meta.url),
  `// 由 scripts/emoji-data.mjs 产生（Emoji 15.0 + CLDR 44 中文名称），不要手改
// 每组：[名称, 代表的 emoji, 一行一个「emoji 名称 关键字…」]
export const EMOJI_GROUPS: [string, string, string][] = [
${body}
]
`,
)
console.log(out.map((g) => `${g.name} ${g.list.length}`).join(', '))
