import { useState } from 'react'
import { parseBackupFile, restorePreview, restoreWrites, type Backup, type Data, type PreviewRow, type Write } from '../lib/backup'
import { todayISO } from '../lib/dates'
import { downloadBackup, fetchAll, restore, restorePhotos } from '../store'
import { btn, card, Sheet } from '../ui'

type Plan = { current: Data | null; writes: Write[]; rows: PreviewRow[] }
type Step = 'pick' | 'loading' | 'preview' | 'running' | 'done' | 'failed'

const pad = (n: number) => String(n).padStart(2, '0')
const when = (iso: string) => {
  const d = new Date(iso)
  return isNaN(+d) ? iso : `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`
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

  async function pick(files: FileList | null) {
    const errs: string[] = []
    for (const f of files ?? []) {
      const r = parseBackupFile(await f.text())
      if (r.kind === 'data') setBackup(r.backup)
      else if (r.kind === 'photos') setPhotos(r.photos)
      else errs.push(`${f.name}：${r.message}`)
    }
    setFileErrors(errs)
    setError('')
  }

  // 先从服务器读现在的资料：没网就停在这里，一条都不写
  async function preview() {
    setStep('loading')
    try {
      if (!navigator.onLine) throw new Error('offline')
      const current = backup ? await fetchAll(true) : null
      setPlan(backup && current ? { current, writes: restoreWrites(backup, current), rows: restorePreview(backup, current) } : { current: null, writes: [], rows: [] })
      setStep('preview')
    } catch {
      setError('恢复要连网：连上网再试一次。')
      setStep('pick')
    }
  }

  const photoCount = photos ? Object.keys(photos).length : 0
  const writes = plan?.writes.length ?? 0
  const total = writes + photoCount

  async function run() {
    if (!plan) return
    setStep('running')
    setDone(0)
    try {
      // 恢复前的资料只下载一次：再试一次时现在的资料已经写了一半，不能当成恢复前
      if (plan.current && !backedUp) {
        downloadBackup(plan.current, `mylife-恢复前-${todayISO()}.json`)
        setBackedUp(true)
      }
      await restore(plan.writes, setDone)
      if (photos) await restorePhotos(photos, (n) => setDone(writes + n))
      setStep('done')
    } catch (e) {
      setError((e as Error).message)
      setStep('failed')
    }
  }

  const note = (s: string) => <p className="mt-2 text-sm leading-relaxed text-muted">{s}</p>

  return (
    <Sheet title="从备份恢复" onClose={step === 'running' ? () => {} : onClose}>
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
          <label className="mt-5 block cursor-pointer rounded-full border border-line py-3 text-center text-sm text-lav-deep">
            选择文件
            <input type="file" accept=".json,application/json" multiple hidden onChange={(e) => { pick(e.target.files); e.target.value = '' }} />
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
          {backup && note('设置（分类、账户、收藏夹、SOP 等）会合并：同一项用备份的，现在才有的会保留。')}
          {plan.current && note(`按「恢复」后，会先下载一份现在的资料（mylife-恢复前-${todayISO()}.json），再开始写入。`)}
          <div className="mt-5 flex items-center gap-4">
            <button className="text-sm text-muted" onClick={() => setStep('pick')}>返回</button>
            <button className={btn + ' flex-1 disabled:opacity-50'} disabled={!total} onClick={run}>恢复</button>
          </div>
        </>
      )}

      {(step === 'running' || step === 'done' || step === 'failed') && (
        <>
          <p className="mt-2 font-serif text-2xl">{step === 'running' ? '正在恢复…' : step === 'done' ? '恢复好了' : '恢复到一半停了'}</p>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-lav-soft">
            <div className="h-full rounded-full bg-lav-deep transition-all" style={{ width: `${total ? (done / total) * 100 : 100}%` }} />
          </div>
          <p className="mt-2 text-sm text-muted">{done} / {total}</p>
          {step === 'running' && note('请不要关掉 App。')}
          {step === 'done' && note(`写回 ${writes} 项资料${photoCount ? `、${photoCount} 张照片` : ''}。`)}
          {step === 'failed' && (
            <>
              {note(`已写入 ${done} / ${total}。再按一次「再试一次」不会重复，已经写好的会原样再写一遍。`)}
              <p className="mt-2 text-xs text-muted">{error}</p>
            </>
          )}
          {step !== 'running' && (
            <div className="mt-5 flex items-center gap-4">
              {step === 'failed' && <button className="text-sm text-muted" onClick={onClose}>关闭</button>}
              <button className={btn + ' flex-1'} onClick={step === 'failed' ? run : onClose}>{step === 'failed' ? '再试一次' : '完成'}</button>
            </div>
          )}
        </>
      )}
    </Sheet>
  )
}
