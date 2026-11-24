import { Component, useEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { createBackStack } from './lib/back'
import { nowTime, todayISO, watchToday } from './lib/dates'
import { firstEmoji } from './lib/habits'
import { graphemes } from './lib/text'

export { graphemes }

export const card = 'rounded-3xl bg-paper shadow-soft'
// 输入框字号至少 16px，否则 iPhone 会自动放大页面
export const input = 'w-full rounded-2xl border border-line bg-white/70 px-4 py-2.5 text-base outline-none focus:border-lav'
export const btn = 'rounded-full bg-lav-deep px-6 py-2.5 text-white active:opacity-80 disabled:opacity-50'
export const chip = (on: boolean) =>
  `shrink-0 rounded-full px-4 py-1.5 text-sm ${on ? 'bg-lav text-white' : 'bg-paper text-muted shadow-soft'}`
export const label = 'text-xs tracking-[0.25em] text-muted'
// 可以横向滑动的一排 chip：滑动的框会切掉 chip 的阴影，看起来后面多一块底色；
// 所以框比 chip 大一圈（左右到屏幕边、上下 24px），下面用负边距抵掉，排版不变
export const chipRow = '-mx-4 -mb-4 flex gap-2 overflow-x-auto px-4 py-6'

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
    <div className="fixed inset-0 z-20 flex items-end justify-center bg-ink/20 sm:items-center" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[85dvh] w-full max-w-xl overflow-y-auto rounded-t-[28px] bg-paper p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-[28px]"
      >
        {title && <h2 className="mb-4 font-serif text-2xl">{title}</h2>}
        {children}
      </div>
    </div>
  )
}

// App 一直开着过了午夜时更新"今天"：回到前台、窗口获得焦点、每分钟检查一次
// 现在几点 'HH:MM'，每分钟更新一次
export function useNow() {
  const [now, setNow] = useState(nowTime)
  useEffect(() => {
    const id = setInterval(() => setNow(nowTime()), 60_000)
    return () => clearInterval(id)
  }, [])
  return now
}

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
        <h2 className={label + ' mb-2 flex justify-between gap-3 px-1'}>
          <span>{title}</span>
          {right}
        </h2>
      )}
      <ul className={card + ' divide-y divide-line px-5'}>{children}</ul>
    </section>
  )
}

// emoji 圆圈；progress（0–1）画成外面一圈
export function EmojiCircle({ emoji, progress, done, dim, size = 46 }: { emoji: string; progress?: number; done?: boolean; dim?: boolean; size?: number }) {
  const r = 24
  const len = 2 * Math.PI * r
  return (
    <span
      className={`relative grid shrink-0 place-items-center rounded-full ${done ? 'bg-lav' : 'bg-lav-soft'} ${dim ? 'opacity-50' : ''}`}
      style={{ width: size, height: size, fontSize: size * 0.48 }}
    >
      {emoji}
      {progress !== undefined && !done && (
        <svg viewBox="0 0 52 52" className="absolute -inset-[3px] -rotate-90" style={{ width: size + 6, height: size + 6 }}>
          <circle cx="26" cy="26" r={r} fill="none" stroke="var(--color-line)" strokeWidth="3" />
          <circle cx="26" cy="26" r={r} fill="none" stroke="var(--color-lav)" strokeWidth="3" strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - Math.min(progress, 1))} />
        </svg>
      )}
    </span>
  )
}

// 输入框里打一个 emoji 就换成它（取最后打的那个）
export function EmojiInput({ value, onChange }: { value: string; onChange: (e: string) => void }) {
  return (
    <input
      aria-label="emoji"
      className="size-14 shrink-0 rounded-full bg-lav-soft text-center text-2xl outline-none"
      value={value}
      onChange={(e) => {
        const all = graphemes(e.target.value).filter((g) => firstEmoji(g))
        if (all.length) onChange(all[all.length - 1])
      }}
    />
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
        <p className="font-serif text-2xl">出了点问题</p>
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
