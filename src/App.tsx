import { onAuthStateChanged, type User } from 'firebase/auth'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { auth } from './firebase'
import Calendar from './pages/Calendar'
import Collections from './pages/Collections'
import Finance from './pages/Finance'
import Goals from './pages/Goals'
import Habits from './pages/Habits'
import Health from './pages/Health'
import { MODULES } from './lib/modules'
import Home from './pages/Home'
import Journal from './pages/Journal'
import Login from './pages/Login'
import QuickAdd from './pages/QuickAdd'
import Recipes from './pages/Recipes'
import Review from './pages/Review'
import Settings from './pages/Settings'
import Tasks from './pages/Tasks'
import Timeline from './pages/Timeline'
import Wellness from './pages/Wellness'
import { authChanged, useAppearance, useHomeOrder, useNewerData } from './store'
import type { Module, Page, Target } from './types'
import { ErrorBoundary, HomeIcon, pushBack, useBack } from './ui'
import { ModuleIcon } from './icons'

// 从一页跳到另一页（模块，或设置里点资料健康）打开某一项；按返回回到原来那页（back 是回去时要停在哪里）
type Jump = (page: Exclude<Page, 'home'>, target: Target, from: Page, back: Target) => void

// 左上角「‹ 原来那页」的名字
const NAMES: Record<Exclude<Page, 'home'>, string> = { ...Object.fromEntries(MODULES.map((m) => [m.id, m.name])) as Record<Module, string>, review: '回顾', timeline: '时间线', health: '资料健康', settings: '设置' }

// target：跳过来时要打开的那一项（回到原来的模块时是当时停的地方，例如日历的那一天）
const PAGES: Record<Exclude<Page, 'home'>, (target: Target | null, jump: Jump, email: string) => ReactNode> = {
  goals: (t) => <Goals target={t} />,
  tasks: (t) => <Tasks target={t} />,
  calendar: (t, jump) => <Calendar target={t} onJump={(p, x, sel) => jump(p, x, 'calendar', { date: sel })} />,
  habits: (t) => <Habits target={t} />,
  finance: (t) => <Finance target={t} />,
  journal: (t) => <Journal target={t} />,
  wellness: (t) => <Wellness target={t} />,
  collections: (t) => <Collections target={t} />,
  recipes: (t, jump) => <Recipes target={t} onJump={(p, x, back) => jump(p, x, 'recipes', back)} />,
  // 回顾、时间线：跳去模块再回来时 target 是 {}，页面自己记得停在哪
  review: (t, jump) => <Review target={t} onJump={(p, x) => jump(p, x, 'review', {})} />,
  timeline: (t, jump) => <Timeline target={t} onJump={(p, x) => jump(p, x, 'timeline', {})} />,
  health: (_, jump) => <Health onJump={(p, x) => jump(p, x, 'health', {})} />,
  settings: (_, jump, email) => <Settings email={email} onJump={(p, x) => jump(p, x, 'settings', {})} />,
}

// 右下角圆按钮（＋ 快速添加的右边）：点开弹出首页和各模块，直接切换
// 放在 z-10：弹出面板（z-20）和看大图（z-30）会盖住它，不会挡住面板里的「保存」
function Switcher({ page, go }: { page: Page; go: (p: Page) => void }) {
  const [open, setOpen] = useState(false)
  const order = useHomeOrder() // 和首页格子同一个顺序
  const menu = useRef<HTMLDivElement>(null)
  useBack(() => setOpen(false), open)
  const pick = (p: Page) => {
    setOpen(false)
    if (p !== page) go(p)
  }
  // 打开时焦点移到菜单里；方向键在格子里移动（Esc 和返回键一样，见 ui 的 useBack）
  useEffect(() => {
    if (!open) return
    menu.current?.querySelector('button')?.focus()
    const onKey = (e: KeyboardEvent) => {
      const items = [...(menu.current?.querySelectorAll('button') ?? [])]
      const i = items.indexOf(document.activeElement as HTMLButtonElement)
      const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 3, ArrowUp: -3 }[e.key]
      if (step && i >= 0) {
        e.preventDefault()
        items[Math.min(Math.max(i + step, 0), items.length - 1)].focus()
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [open])
  return (
    <>
      {open && <div className="fixed inset-0 z-10 bg-scrim" onClick={() => setOpen(false)} />}
      {open && (
        <div ref={menu} role="menu" className="fixed right-4 bottom-[calc(env(safe-area-inset-bottom)+88px)] z-10 grid w-60 grid-cols-3 gap-1 rounded-3xl bg-paper p-2.5 shadow-xl">
          {[{ id: 'home' as Page, emoji: '⌂', name: '首页' }, ...order].map((m) => (
            <button key={m.id} role="menuitem" aria-current={m.id === page} className={`flex flex-col items-center gap-0.5 rounded-2xl py-2 text-[11px] ${m.id === page ? 'bg-lav-soft text-lav-deep' : 'text-muted'}`} onClick={() => pick(m.id)}>
              <span className="grid h-8 place-items-center">{m.id === 'home' ? <HomeIcon className="size-6 text-ink" /> : <ModuleIcon id={m.id as Module} className="size-6" />}</span>
              {m.name}
            </button>
          ))}
        </div>
      )}
      <button
        aria-label={open ? '关闭' : '切换模块'}
        aria-expanded={open}
        className="fixed right-4 bottom-[calc(env(safe-area-inset-bottom)+16px)] z-10 grid size-14 place-items-center rounded-full bg-paper text-2xl text-lav-deep shadow-lg active:opacity-80"
        onClick={() => setOpen(!open)}
      >
        {open ? '×' : '⋯'}
      </button>
    </>
  )
}

// 登入后照设定换上主题颜色和深色模式（登入前用这台设备记的，见 main.tsx）
function Appearance() {
  useAppearance()
  return null
}

// 首页出错时的模块按钮（和首页格子同一个顺序）
function ModuleButtons({ go }: { go: (p: Page) => void }) {
  const order = useHomeOrder()
  return <>{order.map((m) => <button key={m.id} className="inline-flex items-center gap-1.5 rounded-full bg-paper px-4 py-2 text-sm shadow-soft" onClick={() => go(m.id)}><ModuleIcon id={m.id} className="size-4" />{m.name}</button>)}</>
}

// 资料是新版 App 存的（这台设备还开着旧版）：提示重新打开，免得旧版把新栏位弄丢
function NewerData() {
  const newer = useNewerData()
  return newer ? <p className="mt-4 rounded-2xl bg-lav-soft px-4 py-3 text-sm text-lav-deep">资料是新版 App 存的，这个版本可能显示不全。请关掉 App 再打开，更新到新版。</p> : null
}

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [page, setPage] = useState<Page>('home') // 打开 App 先看到首页
  const pageBack = useRef<(() => void) | null>(null) // 在模块里时有一层历史：按返回回到首页
  const jumps = useRef<{ release: () => void; from: Page }[]>([]) // 从一个模块跳到另一个时多一层（可以连着跳好几次）：按返回一层一层回去
  const [target, setTarget] = useState<Target | null>(null)
  const [jumpedFrom, setJumpedFrom] = useState<Page | null>(null) // 跳过来的：左上角写「‹ 原来的模块」
  useEffect(
    () =>
      onAuthStateChanged(auth, (u) => {
        authChanged(!!u)
        setUser(u)
      }),
    [],
  )

  if (user === undefined) return null
  if (!user) return <Login />

  // 拿掉「回原来的模块」那几层（用按钮回首页、切到别的模块时）
  function dropJump() {
    const all = jumps.current
    jumps.current = []
    for (const j of [...all].reverse()) j.release()
    setJumpedFrom(null)
  }

  // t：从首页点某一行时要打开的那一项
  function go(p: Page, t?: Target) {
    dropJump()
    setTarget(t ?? null)
    if (p === 'home') {
      // 用按钮回首页：拿掉那层历史
      const release = pageBack.current
      pageBack.current = null
      release?.()
    } else if (!pageBack.current) {
      // 从首页进模块才加一层；模块之间切换不加，所以按返回一定先回首页
      pageBack.current = pushBack(() => {
        const release = pageBack.current
        pageBack.current = null
        release?.()
        setPage('home')
        scrollTo(0, 0)
      })
    }
    setPage(p)
    scrollTo(0, 0)
  }

  // 从某个模块点了别的模块的东西（例如日历上的任务、买菜清单的「记到记账」）：去那里打开它；按返回回到原来的地方
  function jump(p: Exclude<Page, 'home'>, t: Target, from: Page, back: Target) {
    const layer = { release: () => {}, from }
    layer.release = pushBack(() => {
      jumps.current = jumps.current.filter((x) => x !== layer)
      layer.release()
      scrollTo(0, 0) // 先卷回顶端；日程视图画好后自己卷到那一天
      setJumpedFrom(jumps.current.at(-1)?.from ?? null) // 之前还跳过的话，左上角写再前一个模块
      setTarget(back)
      setPage(from)
    })
    jumps.current = [...jumps.current, layer]
    setJumpedFrom(from)
    setTarget(t)
    setPage(p)
    scrollTo(0, 0)
  }

  return (
    <div className="mx-auto max-w-xl px-4 pb-28">
      <Appearance />
      <NewerData />
      {/* 首页出错时也能直接进各个模块，不会整个 App 进不去 */}
      <ErrorBoundary
        key={page}
        extra={page === 'home' && (
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <ModuleButtons go={go} />
          </div>
        )}
      >
        {page === 'home' ? (
          <Home go={go} />
        ) : (
          <>
            {jumpedFrom ? (
              <button className="mt-5 -mb-6 flex items-center gap-2 text-sm text-muted" onClick={() => history.back()}>
                <span className="grid size-9 place-items-center rounded-full bg-paper text-lg text-ink shadow-soft">‹</span>{jumpedFrom !== 'home' && NAMES[jumpedFrom]}
              </button>
            ) : (
              <button className="mt-5 -mb-6 flex items-center gap-2 text-sm text-muted" onClick={() => go('home')}>
                <span className="grid size-9 place-items-center rounded-full bg-paper text-ink shadow-soft"><HomeIcon /></span>首页
              </button>
            )}
            {PAGES[page](target, jump, user.email ?? '')}
          </>
        )}
      </ErrorBoundary>
      {page !== 'home' && <Switcher page={page} go={go} />}
      {/* 「去看看」：在首页时和首页点一行一样；在模块里时和日历跳转一样，按返回回到原来那页 */}
      <QuickAdd page={page} look={(m, t) => (page === 'home' ? go(m, t) : jump(m, t, page, {}))} />
    </div>
  )
}
