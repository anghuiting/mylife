import { onAuthStateChanged, signOut, type User } from 'firebase/auth'
import { useEffect, useState, type ReactNode } from 'react'
import { auth } from './firebase'
import Finance from './pages/Finance'
import Habits from './pages/Habits'
import Journal, { PhotoUsage } from './pages/Journal'
import Login from './pages/Login'
import Wellness from './pages/Wellness'
import Tasks from './pages/Tasks'
import { exportData, exportJournalPhotos } from './store'
import { ErrorBoundary, Sheet } from './ui'

function NavButton({ icon, name, active, onClick }: { icon: ReactNode; name: string; active?: boolean; onClick?: () => void }) {
  return (
    <button onClick={onClick} className="flex flex-col items-center gap-1.5">
      <span className={`grid size-12 place-items-center rounded-full ${active ? 'bg-lav text-white' : 'bg-paper text-ink shadow-soft'}`}>{icon}</span>
      <span className="text-[11px] tracking-[0.25em] text-muted">{name}</span>
    </button>
  )
}

const svg = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const }
const TaskIcon = <svg {...svg}><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></svg>
const HabitIcon = <svg {...svg}><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" /><circle cx="12" cy="12" r="3" /></svg>
const FinanceIcon = <svg {...svg}><circle cx="12" cy="12" r="8.5" /><path d="M14.5 9.5h-4a1.5 1.5 0 0 0 0 3h3a1.5 1.5 0 0 1 0 3h-4M12 7.5V9M12 15v1.5" /></svg>
const JournalIcon = <svg {...svg}><path d="M4 20h4L19 9l-4-4L4 16v4z" /><path d="M13.5 6.5l4 4" /></svg>
const WellnessIcon = <svg {...svg}><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /></svg>
const MoreIcon = <svg {...svg} fill="currentColor" stroke="none">{[6, 12, 18].flatMap((x) => [6, 12, 18].map((y) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.4" />))}</svg>

type Module = 'tasks' | 'habits' | 'finance' | 'journal' | 'wellness'
const MODULES: Module[] = ['tasks', 'habits', 'finance', 'journal', 'wellness']

// 记住上次停在哪个模块；浏览器不让存就算了，默认任务
const MODULE_KEY = 'mylife.module'
function loadModule(): Module {
  try {
    const m = localStorage.getItem(MODULE_KEY) as Module
    return MODULES.includes(m) ? m : 'tasks'
  } catch {
    return 'tasks'
  }
}

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [more, setMore] = useState(false)
  const [mod, setMod] = useState<Module>(loadModule)
  const [exporting, setExporting] = useState(false)
  useEffect(() => onAuthStateChanged(auth, setUser), [])

  if (user === undefined) return null
  if (!user) return <Login />

  function go(m: Module) {
    setMod(m)
    try {
      localStorage.setItem(MODULE_KEY, m)
    } catch {
      // 存不了就只在这次打开时有效
    }
  }

  return (
    <div className="mx-auto max-w-xl px-4 pb-40">
      <ErrorBoundary key={mod}>{mod === 'tasks' ? <Tasks /> : mod === 'habits' ? <Habits /> : mod === 'finance' ? <Finance /> : mod === 'journal' ? <Journal /> : <Wellness />}</ErrorBoundary>
      {/* 底部导航：只放已经做好的模块，每做完一个加一个 */}
      <nav className="fixed inset-x-0 bottom-0 flex justify-center gap-2.5 bg-cream/90 pt-3 pb-[calc(env(safe-area-inset-bottom)+12px)] backdrop-blur">
        <NavButton icon={TaskIcon} name="任务" active={mod === 'tasks'} onClick={() => go('tasks')} />
        <NavButton icon={HabitIcon} name="习惯" active={mod === 'habits'} onClick={() => go('habits')} />
        <NavButton icon={FinanceIcon} name="记账" active={mod === 'finance'} onClick={() => go('finance')} />
        <NavButton icon={JournalIcon} name="日记" active={mod === 'journal'} onClick={() => go('journal')} />
        <NavButton icon={WellnessIcon} name="健康" active={mod === 'wellness'} onClick={() => go('wellness')} />
        <NavButton icon={MoreIcon} name="更多" onClick={() => setMore(true)} />
      </nav>
      {more && (
        <Sheet title="更多" onClose={() => setMore(false)}>
          <p className="mb-4 text-sm text-muted">已登录：{user.email}</p>
          <div className="space-y-3">
            <button className="block" onClick={exportData}>导出数据（备份成文件）</button>
            <button className="block disabled:opacity-50" disabled={exporting} onClick={() => { setExporting(true); exportJournalPhotos().finally(() => setExporting(false)) }}>
              {exporting ? '导出中…' : '导出日记照片（单独一个文件，比较大）'}
            </button>
            <PhotoUsage />
            <button className="block" onClick={() => signOut(auth)}>退出登录</button>
          </div>
        </Sheet>
      )}
    </div>
  )
}
