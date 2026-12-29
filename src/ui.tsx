import { Component, useEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { createBackStack } from './lib/back'
import { nowTime, todayISO, watchToday } from './lib/dates'
import { firstEmoji } from './lib/habits'
import { graphemes } from './lib/text'

export { graphemes }

export const card = 'rounded-3xl bg-paper shadow-soft'
// 输入框字号至少 16px，否则 iPhone 会自动放大页面
export const input = 'w-full rounded-2xl border border-line bg-field px-4 py-2.5 text-base outline-none focus:border-lav-edge'
export const btn = 'rounded-full bg-btn px-6 py-2.5 text-on-btn active:opacity-80 disabled:opacity-50'
export const chip = (on: boolean) =>
  `shrink-0 rounded-full px-4 py-1.5 text-sm ${on ? 'bg-lav text-on-lav' : 'bg-paper text-muted shadow-soft'}`
export const label = 'text-xs tracking-[0.25em] text-muted'
// 页面区块的小标题（「TODAY · 今天」「模块」、记账每天那一行）：粗一点、深色字（面板里每栏的小标题还是 label）
export const heading = 'text-xs font-bold tracking-[0.12em] text-ink'
// 页面最上面切换分页的那一排：一条半透明的底，选中的那格白底加粗；没选中的没有底色（滑过、按下只变淡）。
// 每格照字的长短分宽度（flex-auto）：一样宽的话「即将到来 12」、过去的日期会挤到隔壁那格
export const tabs = 'flex gap-0.5 rounded-2xl bg-paper/60 p-1'
export const tabBtn = (on: boolean) =>
  `min-w-0 flex-auto whitespace-nowrap rounded-xl px-1.5 py-1.5 text-[13px] ${on ? 'bg-paper font-semibold text-ink shadow-soft' : 'text-muted'}`
// 可以横向滑动的一排 chip：滑动的框会切掉 chip 的阴影，看起来后面多一块底色；
// 所以框比 chip 大一圈（左右到屏幕边、上下 24px），下面用负边距抵掉，排版不变
export const chipRow = 'no-scrollbar -mx-4 -mb-4 flex gap-2 overflow-x-auto px-4 py-6'

// 按 Esc 关面板；打中文时用 Esc 取消候选字不算
export const closesOnKey = (e: { key: string; isComposing: boolean; keyCode: number }) => e.key === 'Escape' && !e.isComposing && e.keyCode !== 229
// 按 Enter 送出；打中文时按 Enter 确认候选字不算（Safari 那次 isComposing 是 false，keyCode 是 229）
export const submitsOnEnter = (e: { key: string; nativeEvent: { isComposing: boolean }; keyCode: number }) => e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229

// 面板里的一栏：小标题 + 内容
export function Field({ name, children }: { name?: string; children: ReactNode }) {
  return (
    <div className="mt-4">
      {name && <p className={label + ' mb-2'}>{name}</p>}
      {children}
    </div>
  )
}

// 手机返回键：打开面板、进入模块时加一层浏览器历史，按返回关掉最上面那层（见 lib/back）
const backStack = createBackStack({
  get state() {
    return history.state
  },
  pushState: (s, u) => history.pushState(s, u),
  replaceState: (s, u) => history.replaceState(s, u),
  go: (n) => history.go(n),
})
if (typeof window !== 'undefined') {
  // 卷到哪由 App 自己管（换页卷回顶端，回顾、时间线回来卷回原来的地方）；浏览器自己的会在返回后又卷一次，把它关掉
  history.scrollRestoration = 'manual'
  backStack.start()
  addEventListener('popstate', () => backStack.pop())
}
// onBack 里的画面更新马上做完（面板马上卸载并 release），返回堆栈才知道它关了没有
export const pushBack = (onBack: () => void) => backStack.push(() => flushSync(onBack))

// 打开时（active）加一层，按返回调用 onBack；用别的方法关掉时拿掉那层。面板、看大图、菜单都算「盖在上面的」
let overlays = 0
export function useBack(onBack: () => void, active = true) {
  const latest = useRef(onBack)
  useEffect(() => {
    latest.current = onBack
  })
  useEffect(() => {
    if (!active) return
    overlays++
    const release = pushBack(() => latest.current())
    return () => {
      overlays--
      release()
    }
  }, [active])
}

// 按 Esc = 按返回：只关最上面那层（几个面板叠着时不会一次全关）；没有盖在上面的东西就不管
if (typeof window !== 'undefined')
  addEventListener('keydown', (e) => {
    if (closesOnKey(e) && overlays > 0) history.back()
  })

// 从底部弹出的面板（电脑上居中）
export function Sheet({ title, onClose, children }: { title?: string; onClose: () => void; children: ReactNode }) {
  useBack(onClose)

  return (
    <div className="fixed inset-0 z-20 flex items-end justify-center bg-scrim sm:items-center" onClick={onClose}>
      {/* 外框负责圆角；里面能滚动的那块上下、右边往内缩一点，滚动条才不会顶到圆角外面（内容的位置不变） */}
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-xl overflow-hidden rounded-t-[28px] bg-paper pt-3 pb-3 sm:rounded-[28px]">
        <div className="mr-1.5 max-h-[calc(85dvh-1.5rem)] overflow-y-auto pt-2 pr-3.5 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pl-5">
          {title && <h2 className="mb-4 font-title text-2xl">{title}</h2>}
          {children}
        </div>
      </div>
    </div>
  )
}

// 从日历跳过来时打开指定的那一项：资料读到、找到了才开，只开一次（找不到就只停在那一页）
export function useOpenOnce<T>(item: T | null | undefined, open: (it: T) => void) {
  const done = useRef(false)
  useEffect(() => {
    if (done.current || !item) return
    done.current = true
    open(item)
  })
}

// 现在几点 'HH:MM'，每分钟更新一次
export function useNow() {
  const [now, setNow] = useState(nowTime)
  useEffect(() => {
    const id = setInterval(() => setNow(nowTime()), 60_000)
    return () => clearInterval(id)
  }, [])
  return now
}

// App 一直开着过了午夜时更新"今天"：回到前台、窗口获得焦点、每分钟检查一次
export function useToday() {
  const [today, setToday] = useState(todayISO)
  useEffect(() => {
    const on = () => setToday(todayISO())
    document.addEventListener('visibilitychange', on)
    addEventListener('focus', on)
    const stop = watchToday(setToday)
    return () => {
      document.removeEventListener('visibilitychange', on)
      removeEventListener('focus', on)
      stop()
    }
  }, [])
  return today
}

export function Section({ title, right, children }: { title?: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-6">
      {title && (
        <h2 className={heading + ' mb-2 flex justify-between gap-3 px-1'}>
          <span>{title}</span>
          {right}
        </h2>
      )}
      <ul className={card + ' divide-y divide-line px-5'}>{children}</ul>
    </section>
  )
}

// 房子图示（回首页）：用画的，比文字符号 ⌂ 大、清楚
export function HomeIcon({ className = 'size-5' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3.5 10.5 12 3.5l8.5 7V20a1 1 0 0 1-1 1H15v-6H9v6H4.5a1 1 0 0 1-1-1z" />
    </svg>
  )
}

// emoji 圆圈；progress（0–1）画成外面一圈
export function EmojiCircle({ emoji, progress, done, dim, size = 46 }: { emoji: string; progress?: number; done?: boolean; dim?: boolean; size?: number }) {
  const r = 24
  const len = 2 * Math.PI * r
  return (
    <span
      className={`relative grid shrink-0 place-items-center rounded-full ${done ? 'bg-lav-edge' : 'bg-lav-soft'} ${dim ? 'opacity-50' : ''}`}
      style={{ width: size, height: size, fontSize: size * 0.48 }}
    >
      {emoji}
      {progress !== undefined && !done && (
        <svg viewBox="0 0 52 52" className="absolute -inset-[3px] -rotate-90" style={{ width: size + 6, height: size + 6 }}>
          <circle cx="26" cy="26" r={r} fill="none" stroke="var(--color-line)" strokeWidth="3" />
          <circle cx="26" cy="26" r={r} fill="none" stroke="var(--color-lav-edge)" strokeWidth="3" strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - Math.min(progress, 1))} />
        </svg>
      )}
    </span>
  )
}

// 圆圈里是现在的 emoji，点了打开选 emoji 的面板
export function EmojiInput({ value, onChange }: { value: string; onChange: (e: string) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" aria-label="选 emoji" className="grid size-14 shrink-0 place-items-center rounded-full bg-lav-soft text-2xl" onClick={() => setOpen(true)}>
        {value}
      </button>
      {open && <EmojiPicker value={value} onPick={(e) => { onChange(e); setOpen(false) }} onClose={() => setOpen(false)} />}
    </>
  )
}

// 全部 emoji 的资料比较大（约 70 KB），第一次打开面板才载入
type EmojiGroup = { name: string; icon: string; list: { e: string; words: string }[] }
let emojiGroups: Promise<EmojiGroup[]> | null = null
function loadEmoji() {
  emojiGroups ??= import('./lib/emojiData').then((m) =>
    m.EMOJI_GROUPS.map(([name, icon, text]) => ({
      name,
      icon,
      list: text.split('\n').map((line) => {
        const i = line.indexOf(' ')
        return i < 0 ? { e: line, words: '' } : { e: line.slice(0, i), words: line.slice(i + 1) }
      }),
    })),
  )
  emojiGroups.catch(() => (emojiGroups = null)) // 载入失败（离线又还没存过）下次再试
  return emojiGroups
}

// 最近用过的 emoji 记在这台设备上，只是方便；读不到就当没有
const RECENT_KEY = 'mylife.recentEmoji'
function recentEmoji(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}
function rememberEmoji(e: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([e, ...recentEmoji().filter((x) => x !== e)].slice(0, 24)))
  } catch {
    // 存不了就算了
  }
}

// 选 emoji：全部 emoji 分组、可以用中文搜索、最近用过；键盘输入的（例如有肤色的）也可以
export function EmojiPicker({ value, onPick, onClose }: { value: string; onPick: (e: string) => void; onClose: () => void }) {
  const [groups, setGroups] = useState<EmojiGroup[] | 'failed' | null>(null)
  const [recent] = useState(recentEmoji)
  const [tab, setTab] = useState(recent.length ? -1 : 0) // -1 是最近用过
  const [q, setQ] = useState('')
  useEffect(() => {
    loadEmoji().then(setGroups, () => setGroups('failed'))
  }, [])
  const pick = (e: string) => {
    rememberEmoji(e)
    onPick(e)
  }
  const query = q.trim()
  const loaded = Array.isArray(groups) ? groups : null
  const shown = query
    ? (loaded ?? []).flatMap((g) => g.list).filter((x) => x.e === query || x.words.includes(query)).map((x) => x.e)
    : tab < 0
      ? recent
      : (loaded?.[tab].list.map((x) => x.e) ?? [])
  const groupBtn = (on: boolean) => `grid size-8 place-items-center rounded-xl text-xl ${on ? 'bg-lav-soft' : 'opacity-60'}`
  return (
    <Sheet title="选 emoji" onClose={onClose}>
      <input className={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜索，例如 生日、猫、咖啡" />
      {!query && (
        <div className="mt-3 flex justify-between">
          {recent.length > 0 && <button aria-label="最近用过" aria-pressed={tab < 0} className={groupBtn(tab < 0)} onClick={() => setTab(-1)}>🕘</button>}
          {loaded?.map((g, i) => <button key={g.name} aria-label={g.name} aria-pressed={tab === i} className={groupBtn(tab === i)} onClick={() => setTab(i)}>{g.icon}</button>)}
        </div>
      )}
      <p className="mt-3 text-xs text-muted">
        {groups === 'failed' ? '没连上网，全部 emoji 还没载入；可以用下面的键盘输入' : !groups ? '载入中…' : query ? (shown.length ? `找到 ${shown.length} 个` : '没有找到，换个说法试试') : tab < 0 ? '最近用过' : loaded![tab].name}
      </p>
      <div className="mt-1 grid h-[min(45dvh,20rem)] grid-cols-8 content-start gap-1 overflow-y-auto">
        {shown.map((e) => (
          <button key={e} className={`h-10 rounded-xl text-[24px] ${e === value ? 'bg-lav-soft' : ''}`} onClick={() => pick(e)}>{e}</button>
        ))}
      </div>
      <label className="mt-4 flex items-center gap-3 text-sm text-muted">
        <span className="shrink-0">用键盘输入</span>
        <input
          className={input}
          placeholder="例如 👍🏽"
          onChange={(e) => {
            const all = graphemes(e.target.value).filter((g) => firstEmoji(g))
            if (all.length) pick(all[all.length - 1])
          }}
        />
      </label>
    </Sheet>
  )
}

// 页面出错时不白屏：显示一句话和重新载入按钮（数据都在 Firestore 里，重新载入不会丢）
export class ErrorBoundary extends Component<{ children: ReactNode; extra?: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="pt-24 text-center">
        <p className="font-title text-2xl">出了点问题</p>
        <p className="mt-2 text-sm text-muted">已经记下的内容不会丢</p>
        <button className={btn + ' mt-6'} onClick={() => location.reload()}>重新载入</button>
        {this.props.extra}
      </div>
    )
  }
}

// 体重、备注这类要打字的：离开输入框时保存；换页面、换日子（组件卸载）时没保存的也存上；
// 没在打字时，存的内容变了（别的设备、刚读回来）就跟着更新
export function Typed({ value, onSave, children }: { value: string; onSave: (s: string) => void; children: (v: string, set: (s: string) => void, blur: () => void, focus: () => void) => ReactNode }) {
  const [v, setV] = useState(value)
  const focused = useRef(false)
  const latest = useRef({ v, value, onSave })
  latest.current = { v, value, onSave }
  useEffect(() => {
    if (!focused.current) setV(value)
  }, [value])
  useEffect(() => () => {
    const l = latest.current
    if (l.v !== l.value) l.onSave(l.v)
  }, [])
  const blur = () => {
    focused.current = false
    if (v !== value) onSave(v)
  }
  return <>{children(v, setV, blur, () => (focused.current = true))}</>
}
