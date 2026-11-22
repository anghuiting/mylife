import { onAuthStateChanged, signOut, type User } from 'firebase/auth'
import { useEffect, useState, type ReactNode } from 'react'
import { auth } from './firebase'
import Login from './pages/Login'
import Tasks from './pages/Tasks'
import { exportData } from './store'
import { Sheet } from './ui'

function NavButton({ icon, name, active, onClick }: { icon: ReactNode; name: string; active?: boolean; onClick?: () => void }) {
  return (
    <button onClick={onClick} className="flex flex-col items-center gap-1.5">
      <span className={`grid size-14 place-items-center rounded-full ${active ? 'bg-lav text-white' : 'bg-paper text-ink shadow-soft'}`}>{icon}</span>
      <span className="text-[11px] tracking-[0.25em] text-muted">{name}</span>
    </button>
  )
}

const svg = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const }
const TaskIcon = <svg {...svg}><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></svg>
const MoreIcon = <svg {...svg} fill="currentColor" stroke="none">{[6, 12, 18].flatMap((x) => [6, 12, 18].map((y) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.4" />))}</svg>

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [more, setMore] = useState(false)
  useEffect(() => onAuthStateChanged(auth, setUser), [])

  if (user === undefined) return null
  if (!user) return <Login />

  return (
    <div className="mx-auto max-w-xl px-4 pb-40">
      <Tasks />
      {/* 底部导航：只放已经做好的模块，每做完一个加一个 */}
      <nav className="fixed inset-x-0 bottom-0 flex justify-center gap-10 bg-cream/90 pt-3 pb-[calc(env(safe-area-inset-bottom)+12px)] backdrop-blur">
        <NavButton icon={TaskIcon} name="任务" active />
        <NavButton icon={MoreIcon} name="更多" onClick={() => setMore(true)} />
      </nav>
      {more && (
        <Sheet title="更多" onClose={() => setMore(false)}>
          <p className="mb-4 text-sm text-muted">已登录：{user.email}</p>
          <div className="space-y-3">
            <button className="block" onClick={exportData}>导出数据（备份成文件）</button>
            <button className="block" onClick={() => signOut(auth)}>退出登录</button>
          </div>
        </Sheet>
      )}
    </div>
  )
}
