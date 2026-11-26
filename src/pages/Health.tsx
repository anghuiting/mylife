import { useState, type ReactNode } from 'react'
import { DOC_LIMIT, PHOTO_LIMIT, type Issue } from '../lib/health'
import { cleanIncomplete, clearGoalLinks, exportData, ignoreDup, moveToFolder, useCollections, useHealth, useSavingGoals, useSyncStatus, useTasks } from '../store'
import type { Item, Module, Target } from '../types'
import { card, label, Sheet } from '../ui'
import { summary, SyncSheet } from './SyncSheet'

// 资料健康：规则在 lib/health；只给建议，修正都要按了、确认了才做
const KIND = { task: '任务', habit: '习惯', saving: '存钱目标' }
const md = (at: number) => `${new Date(at).getMonth() + 1}月${new Date(at).getDate()}日`
const names = (list: string[]) => list.slice(0, 3).join('、') + (list.length > 3 ? ` 等 ${list.length} 项` : '')

function Bar({ pct }: { pct: number }) {
  return (
    <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-line">
      <span className="block h-full rounded-full bg-lav-edge" style={{ width: `${Math.min(Math.max(pct, 1), 100)}%` }} />
    </span>
  )
}

function Tip({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className={card + ' mt-3 px-5 py-4 text-sm leading-relaxed'}>
      <p>{title}</p>
      {sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}
      {children && <div className="mt-3 flex flex-wrap gap-2">{children}</div>}
    </div>
  )
}

const action = 'rounded-full bg-lav-soft px-3.5 py-1.5 text-sm text-lav-deep active:opacity-70 disabled:opacity-50'

export default function Health({ onJump }: { onJump: (m: Module, t: Target) => void }) {
  const health = useHealth()
  const tasks = useTasks()
  const savings = useSavingGoals()
  const collections = useCollections()
  const sync = useSyncStatus()
  const [syncOpen, setSyncOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [homeless, setHomeless] = useState<Item[] | null>(null) // 要放进收藏夹的那几项

  const photoPct = health ? Math.round((health.photoBytes / PHOTO_LIMIT) * 100) : 0
  const mb = health ? health.photoBytes / 1024 / 1024 : 0

  function tip(i: Issue, n: number) {
    switch (i.kind) {
      case 'photos':
        return <Tip key={n} title={`📷 照片快满了：用了 ${i.pct}%`} sub="免费空间约 1 GB，满了就放不进新照片。" />
      case 'doc':
        return <Tip key={n} title={`📄 「${i.label}」快满了：用了 ${i.pct}%`} sub="每份资料最多约 1 MB，满了这一份就存不进去，要改 App 的存法。" />
      case 'backup':
        return (
          <Tip key={n} title={i.last ? `💾 上次下载备份是 ${md(i.last)}（${Math.floor((Date.now() - i.last) / 864e5)} 天前）` : '💾 还没有下载备份的纪录'} sub="备份成一个文件放在手机或电脑里，资料出问题时可以从备份恢复。">
            <button className={action} disabled={exporting} onClick={() => { setExporting(true); exportData().finally(() => setExporting(false)) }}>{exporting ? '下载中…' : '现在下载备份'}</button>
          </Tip>
        )
      case 'sync':
        return (
          <Tip key={n} title={`🔄 同步有 ${i.errors} 个错误`} sub="点开看是哪一条、为什么。">
            <button className={action} onClick={() => setSyncOpen(true)}>看看</button>
          </Tip>
        )
      case 'goals':
        return (
          <Tip key={n} title={`🔗 ${i.refs.length} 项关联的目标已经永久删除了`} sub={names(i.refs.map((r) => `${KIND[r.kind]}「${r.title}」`))}>
            <button className={action} disabled={!tasks || !savings} onClick={() => confirm('解除它们和目标的关联？它们本身不会删掉。') && clearGoalLinks(i.refs, tasks!, savings!)}>解除关联</button>
          </Tip>
        )
      case 'folder':
        return (
          <Tip key={n} title={`🔖 ${i.items.length} 项收藏找不到收藏夹（现在看不到）`} sub={names(i.items.map((x) => `「${x.title}」`))}>
            <button className={action} disabled={!collections?.folders.length} onClick={() => setHomeless(i.items)}>放进收藏夹…</button>
          </Tip>
        )
      case 'recipe':
        return (
          <Tip key={n} title={`🍳 餐单里 ${i.meals.length} 餐的食谱已经永久删除了`} sub="餐单上显示的是当时记下的名字，不影响使用。">
            <button className={action} onClick={() => onJump('recipes', { tab: 'meals', date: i.meals[0].date })}>去看看</button>
          </Tip>
        )
      case 'dup':
        return (
          <Tip key={i.key} title={`👯 可能记重了：${i.what}`} sub={i.sub}>
            <button className={action} onClick={() => onJump(i.go.page, i.go.target)}>去看看</button>
            <button className={action} onClick={() => ignoreDup(i.key)}>不是重复</button>
          </Tip>
        )
      case 'incomplete':
        return (
          <Tip key={n} title={`🧩 ${i.refs.length} 条不完整的资料`} sub="另一台设备没网时改了已经永久删除的东西，留下了残缺的资料，App 里看不到。">
            <button className={action} onClick={() => confirm(`删掉这 ${i.refs.length} 条不完整的资料？`) && cleanIncomplete(i.refs)}>清理</button>
          </Tip>
        )
    }
  }

  return (
    <>
      <header className="pt-10">
        <p className={label}>DATA</p>
        <h1 className="mt-1 font-title text-5xl">资料健康</h1>
      </header>

      {!health ? (
        <p className="mt-10 text-center text-sm text-muted">检查中…</p>
      ) : (
        <>
          <p className="mt-4 px-1 text-sm leading-relaxed text-muted">
            <span className="text-ink">{health.issues.length ? `${health.issues.length} 项建议` : '都没问题'}</span>
            {health.issues.length ? '，其他都正常。' : '。'}这里只给建议，不会自己改你的资料。
          </p>

          <div className={card + ' mt-4 space-y-4 px-5 py-4 text-sm'}>
            <div>
              <p className="flex justify-between gap-3"><span>📷 照片</span><span className="text-muted tabular-nums">{mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB / 1 GB</span></p>
              <Bar pct={photoPct} />
            </div>
            {health.largest && (
              <div>
                <p className="flex justify-between gap-3"><span className="min-w-0 break-words">📄 最大的一份：{health.largest.label}</span><span className="shrink-0 text-muted tabular-nums">{Math.round((health.largest.bytes / DOC_LIMIT) * 100)}%</span></p>
                <Bar pct={(health.largest.bytes / DOC_LIMIT) * 100} />
              </div>
            )}
            <p className="flex justify-between gap-3"><span>💾 上次下载备份</span><span className="text-muted">{health.lastBackup ? md(health.lastBackup) : '没有纪录'}</span></p>
            <button className="flex w-full justify-between gap-3 text-left active:opacity-60" onClick={() => setSyncOpen(true)}>
              <span>🔄 同步</span><span className="text-muted">{summary(sync)} ›</span>
            </button>
          </div>

          {health.issues.map(tip)}

          {health.checked.length > 0 && <p className="mt-5 px-1 text-sm text-muted">也检查了：{health.checked.join('、')} ✓</p>}
        </>
      )}

      {syncOpen && <SyncSheet onClose={() => setSyncOpen(false)} />}
      {homeless && collections && (
        <Sheet title="放进哪个收藏夹？" onClose={() => setHomeless(null)}>
          <p className="-mt-2 text-sm text-muted">这 {homeless.length} 项会放进你选的收藏夹；状态在那个收藏夹没有的会清掉。</p>
          <ul className={card + ' mt-4 divide-y divide-line px-4'}>
            {collections.folders.map((f) => (
              <li key={f.id}>
                <button className="flex w-full items-center gap-3 py-3 text-left active:opacity-60" onClick={() => { moveToFolder(homeless, f); setHomeless(null) }}>
                  <span className="text-lg">{f.emoji}</span>{f.name}
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </>
  )
}
