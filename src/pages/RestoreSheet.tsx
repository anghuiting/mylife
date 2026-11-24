import { useEffect, useState } from 'react'
import { parseBackupFile, restorePreview, restoreWrites, type Backup, type Data, type PreviewRow, type Write } from '../lib/backup'
import { todayISO } from '../lib/dates'
import { checkOnline, downloadBackup, fetchAll, restore, restorePhotos, SETTINGS_DEFAULTS } from '../store'
import { btn, card, Sheet } from '../ui'

type Plan = { current: Data | null; writes: Write[]; rows: PreviewRow[] }
type Step = 'pick' | 'loading' | 'preview' | 'running' | 'done' | 'failed'

const pad = (n: number) => String(n).padStart(2, '0')
const when = (iso: string) => {
  const d = new Date(iso)
  return isNaN(+d) ? iso : `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    addEventListener('online', update)
    addEventListener('offline', update)
    return () => {
      removeEventListener('online', update)
      removeEventListener('offline', update)
    }
  }, [])
  return online
}

// 从备份恢复：选文件 → 预览 → 先下载现在的资料 → 分批写回；规则见 docs/2026-11-24-backup-restore-design.md
export default function RestoreSheet({ onClose }: { onClose: () => void }) {
  const [backup, setBackup] = useState<Backup | null>(null)
  const [photos, setPhotos] = useState<Record<string, string> | null>(null)
  const [fileErrors, setFileErrors] = useState<string[]>([])
  const [step, setStep] = useState<Step>('pick')
  const [plan, setPlan] = useState<Plan | null>(null)
  const [done, setDone] = useState(0)
  const [backedUp, setBackedUp] = useState(false)
  const [error, setError] = useState('')
  const [skipped, setSkipped] = useState(0)
  const online = useOnline()

  async function pick(files: FileList | null) {
    const errs: string[] = []
    // 先复制一份：清空 input 时浏览器会把同一个 FileList 清空
    for (const f of [...(files ?? [])]) {
      try {
        const r = parseBackupFile(await f.text())
        if (r.kind === 'data') setBackup(r.backup)
        else if (r.kind === 'photos') setPhotos(r.photos)
        else errs.push(`${f.name}：${r.message}`)
      } catch (e) {
        errs.push(`${f.name}：读不了这个文件（${(e as Error).message}）`)
      }
    }
    setFileErrors(errs)
    setError('')
  }

  // 先从服务器读现在的资料：没网就停在这里，一条都不写
  async function preview() {
    setStep('loading')
    try {
      const current = backup ? await fetchAll(true) : null
      if (!current) await checkOnline()
      setPlan(backup && current ? { current, writes: restoreWrites(backup, current, SETTINGS_DEFAULTS), rows: restorePreview(backup, current) } : { current: null, writes: [], rows: [] })
      setBackedUp(false)
      setStep('preview')
    } catch (e) {
      const offline = !navigator.onLine || (e as { code?: string }).code === 'unavailable'
      setError(offline ? '恢复要连网：连上网再试一次。' : `读取现在的资料失败：${(e as Error).message}`)
      setStep('pick')
    }
  }

  const photoCount = photos ? Object.keys(photos).length : 0
  const writes = plan?.writes.length ?? 0
  const total = writes + photoCount
  const records = (plan?.rows ?? []).reduce((n, r) => n + r.total, 0)
  const pct = total ? Math.round((done / total) * 100) : 100

  // 恢复前的资料要先下载（单独一个按钮，确定下载了才能恢复）
  function saveCurrent() {
    if (!plan?.current) return
    downloadBackup(plan.current, `mylife-恢复前-${todayISO()}.json`)
    setBackedUp(true)
  }

  async function run() {
    if (!plan) return
    setStep('running')
    setDone(0)
    try {
      await restore(plan.writes, setDone)
      if (photos) setSkipped(await restorePhotos(photos, (n) => setDone(writes + n)))
      setStep('done')
    } catch (e) {
      setError((e as Error).message)
      setStep('failed')
    }
  }

  const note = (s: string) => <p className="mt-2 text-sm leading-relaxed text-muted">{s}</p>

  return (
    <Sheet title="从备份恢复" onClose={onClose}>
      {(step === 'pick' || step === 'loading') && (
        <>
          {note('选之前导出的文件：资料备份（mylife-日期.json）、照片备份（mylife-photos-日期.json），可以只选一个，也可以分两次选。')}
          <ul className="mt-3 space-y-1 text-sm leading-relaxed">
            <li>· 备份里的东西会放回来，同一条用备份的版本。</li>
            <li>· 备份之后新加的东西会保留，不会被删。</li>
            <li>· 开始写入前，会先下载一份现在的资料。</li>
          </ul>
          {backup && <p className={card + ' mt-4 px-4 py-3 text-sm'}>📄 资料备份 · {when(backup.exportedAt)} 导出</p>}
          {photos && <p className={card + ' mt-3 px-4 py-3 text-sm'}>🖼️ 照片备份 · {photoCount} 张</p>}
          {[...fileErrors, ...(error ? [error] : [])].map((e) => (
            <p key={e} className="mt-3 text-sm text-ink">⚠ {e}</p>
          ))}
          <label className={`mt-5 block rounded-full border border-line py-3 text-center text-sm text-lav-deep ${step === 'loading' ? 'pointer-events-none opacity-50' : 'cursor-pointer'}`}>
            选择文件
            <input type="file" accept=".json,application/json" multiple hidden disabled={step === 'loading'} onChange={(e) => { pick(e.target.files); e.target.value = '' }} />
          </label>
          <button className={btn + ' mt-3 w-full disabled:opacity-50'} disabled={(!backup && !photos) || step === 'loading'} onClick={preview}>
            {step === 'loading' ? '正在读取现在的资料…' : '下一步：预览'}
          </button>
        </>
      )}

      {step === 'preview' && plan && (
        <>
          {note('会恢复这些：')}
          <div className={card + ' mt-3 divide-y divide-line px-4 text-sm'}>
            {plan.rows.map((r) => (
              <div key={r.label} className="flex items-baseline gap-3 py-2.5">
                <span className="w-20 shrink-0">{r.label}</span>
                <span className="font-semibold">{r.total} 条</span>
                <span className="ml-auto text-right text-xs text-muted">{r.existing ? `${r.existing} 条现在已经有，会换成备份的` : '都是新的'}</span>
              </div>
            ))}
            {photoCount > 0 && (
              <div className="flex items-baseline gap-3 py-2.5">
                <span className="w-20 shrink-0">照片</span>
                <span className="font-semibold">{photoCount} 张</span>
              </div>
            )}
            {!plan.rows.length && !photoCount && <p className="py-3 text-muted">备份里没有资料。</p>}
          </div>
          {backup && note('设置（分类、账户、收藏夹、SOP 等）会合并：同一项整项用备份的（收藏夹的栏位和状态、SOP 的步骤也以备份为准），现在才有的会保留。')}
          {plan.current && (
            <>
              {note('先把现在的资料下载成一个文件，万一恢复的结果不对，还能用它再恢复回来。')}
              <button className={`mt-3 w-full rounded-full border border-line py-3 text-sm ${backedUp ? 'text-muted' : 'text-lav-deep'}`} onClick={saveCurrent}>
                {backedUp ? '✓ 已下载现在的资料（mylife-恢复前）' : '① 下载现在的资料'}
              </button>
            </>
          )}
          <div className="mt-3 flex items-center gap-4">
            <button className="text-sm text-muted" onClick={() => setStep('pick')}>返回</button>
            <button className={btn + ' flex-1 disabled:opacity-50'} disabled={!total || (!!plan.current && !backedUp)} onClick={run}>
              {plan.current ? '② 恢复' : '恢复'}
            </button>
          </div>
        </>
      )}

      {(step === 'running' || step === 'done' || step === 'failed') && (
        <>
          <p className="mt-2 font-serif text-2xl">{step === 'running' ? '正在恢复…' : step === 'done' ? '恢复好了' : '恢复到一半停了'}</p>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-lav-soft">
            <div className="h-full rounded-full bg-lav-deep transition-all" style={{ width: `${total ? (done / total) * 100 : 100}%` }} />
          </div>
          <p className="mt-2 text-sm text-muted">{pct}%</p>
          {step === 'running' && note(online ? '关掉这个面板也会在后台继续。如果 App 被关掉了，再恢复一次就好，不会重复。' : '网络断了：连上网后会自动继续写完，已经写好的不会丢。')}
          {step === 'done' && note(`恢复了 ${records} 条资料${photoCount ? `、${photoCount - skipped} 张照片` : ''}。${skipped ? `有 ${skipped} 张照片读不了，跳过了。` : ''}`)}
          {step === 'failed' && (
            <>
              {note(`完成了 ${pct}%。按「再试一次」不会重复，已经写好的会原样再写一遍。`)}
              <p className="mt-2 text-xs text-muted">{error}</p>
            </>
          )}
          <div className="mt-5 flex items-center gap-4">
            {step === 'failed' && <button className="text-sm text-muted" onClick={onClose}>关闭</button>}
            <button className={btn + ' flex-1'} onClick={step === 'failed' ? run : onClose}>{step === 'failed' ? '再试一次' : step === 'running' ? '关闭面板' : '完成'}</button>
          </div>
        </>
      )}
    </Sheet>
  )
}
