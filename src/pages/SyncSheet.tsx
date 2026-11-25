import { useState } from 'react'
import { reconnect, useSyncStatus, type SyncState } from '../store'
import { btn, card, Sheet } from '../ui'

const pad = (n: number) => String(n).padStart(2, '0')
const time = (at: number) => {
  const d = new Date(at)
  return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export const summary = (s: SyncState) =>
  !s.online ? `离线${s.pending ? ` · ${s.pending} 处待上传` : ''}` : s.pending ? `${s.pending} 处待上传` : s.backlog ? '有上次没上传的修改' : '已同步'

// 首页右上角：同步状态，点开看详情
export function SyncBadge() {
  const s = useSyncStatus()
  const [open, setOpen] = useState(false)
  const busy = !s.online || s.pending > 0 || s.backlog
  return (
    <>
      <button className={`shrink-0 rounded-full px-3 py-1.5 text-xs ${busy ? 'bg-lav-soft text-lav-deep' : 'text-muted'}`} onClick={() => setOpen(true)}>
        {busy ? '↑ ' : '✓ '}
        {summary(s)}
      </button>
      {open && <SyncSheet onClose={() => setOpen(false)} />}
    </>
  )
}

export function SyncSheet({ onClose }: { onClose: () => void }) {
  const s = useSyncStatus()
  const row = (k: string, v: string) => (
    <div className="flex items-baseline gap-3 py-2.5">
      <span className="w-24 shrink-0 text-muted">{k}</span>
      <span>{v}</span>
    </div>
  )
  return (
    <Sheet title="同步状态" onClose={onClose}>
      <p className="text-sm leading-relaxed text-muted">修改会先存在这台设备上，所以没网也能用；连上网后会自动上传，其他设备也会跟着更新。</p>
      <div className={card + ' mt-4 divide-y divide-line px-4 text-sm'}>
        {row('网络', s.online ? '在线' : '离线')}
        {row('待上传', s.pending ? `${s.pending} 处（这次打开后改的，还没被服务器确认）` : '没有')}
        {s.backlog && row('上次的修改', '还有没上传的，连上网后会自动上传')}
      </div>
      <p className="mt-5 text-sm text-muted">最近的错误</p>
      {s.errors.length ? (
        <ul className="mt-2 space-y-2 text-sm">
          {s.errors.map((e) => (
            <li key={e.at + e.message} className="leading-relaxed">
              <span className="text-xs text-muted">{time(e.at)}</span>
              <br />
              {e.message}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm">没有</p>
      )}
      <button className={btn + ' mt-5 w-full'} onClick={() => reconnect()}>
        重新连线
      </button>
      <p className="mt-2 text-xs text-muted">一直显示待上传时可以按一下，让它马上重试。</p>
    </Sheet>
  )
}
