import { useState } from 'react'
import { budgetFor, budgetRows, dailySpend, formatMoney, incomeVsSpend, monthSummary, parseMoney } from '../lib/finance'
import { saveBudget } from '../store'
import type { FinanceSettings, Tx } from '../types'
import { btn, card, input, label, Sheet } from '../ui'

// 图表颜色按规范验证过（卡片底色上色弱也分得清）；超预算用斜线纹 + ⚠ 文字，不只靠颜色
const SPEND = 'var(--color-lav-deep)'
const INCOME = 'var(--color-good)'
const OVER = 'repeating-linear-gradient(45deg,var(--color-bad) 0 3px,color-mix(in srgb,var(--color-bad) 45%,transparent) 3px 5px)'

const ringgit = (cents: number) => Math.round(cents / 100).toLocaleString('en-US')

function BudgetSheet({ settings, month, onClose }: { settings: FinanceSettings; month: string; onClose: () => void }) {
  const show = (c: number | null | undefined) => (c ? String(c / 100) : '')
  const [total, setTotal] = useState(show(settings.budget.total))
  const [by, setBy] = useState<Record<string, string>>(() => Object.fromEntries(settings.expenseCats.map((c) => [c.name, show(settings.budget.byCategory[c.name])])))
  const parse = (s: string) => (s.trim() === '' ? null : parseMoney(s))
  const bad = [total, ...Object.values(by)].some((s) => s.trim() !== '' && parse(s) === null)

  function save() {
    const byCategory: Record<string, number> = {}
    for (const [name, s] of Object.entries(by)) {
      const v = parse(s)
      if (v) byCategory[name] = v
    }
    saveBudget(settings, { total: parse(total) || null, byCategory }, month)
    onClose()
  }

  const row = (name: string, value: string, onChange: (v: string) => void) => (
    <label key={name} className="flex items-center gap-3 py-1.5">
      <span className="w-24 shrink-0 text-sm">{name}</span>
      <span className="text-sm text-muted">RM</span>
      <input className={input + ' py-1.5'} inputMode="decimal" placeholder="不设" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  )

  return (
    <Sheet title="每月预算" onClose={onClose}>
      <p className="mb-3 text-sm text-muted">从这个月起用这一套；以前的月份不变。空着就是不设预算。</p>
      {row('总预算', total, setTotal)}
      <p className={label + ' mt-4 mb-1'}>分类</p>
      {settings.expenseCats.map((c) => row(`${c.emoji} ${c.name}`, by[c.name] ?? '', (v) => setBy({ ...by, [c.name]: v })))}
      {bad && <p className="mt-2 text-xs text-bad">有金额格式不对，最多两位小数</p>}
      <button className={btn + ' mt-5 w-full'} disabled={bad} onClick={save}>保存</button>
    </Sheet>
  )
}

export default function FinanceReport({ txs, settings, month, today }: { txs: Tx[]; settings: FinanceSettings; month: string; today: string }) {
  const [budgeting, setBudgeting] = useState(false)
  const months = incomeVsSpend(txs, `${month}-01`, 6)
  const days = dailySpend(txs, month)
  const lastDay = month === today.slice(0, 7) ? Number(today.slice(8)) : days.length
  const [selMonth, setSelMonth] = useState(months.length - 1)
  const [selDay, setSelDay] = useState(lastDay - 1)
  const s = monthSummary(txs, month)
  const rows = budgetRows(txs, month, budgetFor(settings, month)) // 以前的月份用那个月的预算
  const emoji = (name: string) => settings.expenseCats.find((c) => c.name === name)?.emoji ?? '📦'

  const max = Math.max(1, ...rows.map((r) => Math.max(r.spent, r.budget ?? 0)))
  const pct = (v: number) => `${(v / max) * 100}%`
  const top = Math.max(1, ...months.map((m) => Math.max(m.income, m.spend))) * 1.05
  const dayTop = Math.max(1, ...days)
  const m = months[selMonth]

  return (
    <>
      {/* 金额很大、屏幕很窄时放不下三格：自动换到下一行，不会被切掉 */}
      <div className="mt-5 flex flex-wrap gap-2">
        {([['支出', s.spend, ''], ['收入', s.income, 'text-good'], ['结余', s.net, '']] as const).map(([name, v, cls]) => (
          <div key={name} className={card + ' min-w-[5.5rem] flex-auto px-3 py-3'}>
            <p className={label}>{name}</p>
            <p className={`mt-0.5 font-title text-2xl whitespace-nowrap tabular-nums ${cls}`}>{ringgit(v)}</p>
          </div>
        ))}
      </div>

      <div className={card + ' mt-3 p-4'}>
        <div className="flex items-center justify-between">
          <p className={label}>钱花在哪 · 对比预算</p>
          {/* 预算从这个月起生效，所以只在这个月改 */}
          {month === today.slice(0, 7) && <button className="rounded-full bg-lav-soft px-3 py-1 text-xs text-lav-deep" onClick={() => setBudgeting(true)}>设预算</button>}
        </div>
        {rows.length ? (
          <div className="mt-3 space-y-2.5">
            {rows.map((r) => {
              const within = r.budget === null ? r.spent : Math.min(r.spent, r.budget)
              return (
                <div key={r.category} className="grid grid-cols-[4.5rem_1fr_minmax(5.5rem,auto)] items-center gap-2 text-sm" title={`${r.category}：已花 ${formatMoney(r.spent)}${r.budget !== null ? `，预算 ${formatMoney(r.budget)}` : ''}`}>
                  <span className="break-words">{emoji(r.category)} {r.category}</span>
                  <span className="relative h-3.5">
                    <span className="absolute inset-y-0 left-0 rounded-r" style={{ width: pct(within), background: SPEND, borderRadius: r.over ? 0 : undefined }} />
                    {r.over > 0 && <span className="absolute inset-y-0 rounded-r" style={{ left: `calc(${pct(within)} + 2px)`, width: `calc(${pct(r.over)} - 2px)`, background: OVER }} />}
                    {r.budget !== null && <span className="absolute -inset-y-1 w-0.5 bg-ink" style={{ left: pct(r.budget) }} />}
                  </span>
                  <span className="text-right whitespace-nowrap tabular-nums">
                    {formatMoney(r.spent)}
                    <span className={`block text-[10px] ${r.over ? 'text-bad' : 'text-muted'}`}>
                      {r.budget === null ? '没设预算' : r.over ? `⚠ 超出 ${formatMoney(r.over)}` : `预算 ${formatMoney(r.budget)}`}
                    </span>
                  </span>
                </div>
              )
            })}
          </div>
        ) : (
          <p className="mt-4 text-center text-sm text-muted">{txs.some((t) => t.date.startsWith(month)) ? '这个月还没有支出' : '这个月还没有记账'}</p>
        )}
        <p className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-muted">
          <span><i className="mr-1 inline-block size-2.5 rounded-sm align-[-1px]" style={{ background: SPEND }} />已花</span>
          <span><i className="mr-1 inline-block h-2.5 w-0.5 bg-ink align-[-1px]" />预算</span>
          <span><i className="mr-1 inline-block size-2.5 rounded-sm align-[-1px]" style={{ background: OVER }} />超出预算</span>
        </p>
      </div>

      <div className={card + ' mt-3 p-4'}>
        <p className={label}>收入和支出 · 近 6 个月</p>
        <div className="mt-4 flex h-32 items-end gap-2.5 border-b border-line">
          {months.map((x, i) => (
            <button
              key={x.month}
              aria-label={`${Number(x.month.slice(5))}月 收入 ${formatMoney(x.income)} 支出 ${formatMoney(x.spend)}`}
              className={`flex h-full flex-1 items-end gap-0.5 rounded-t-md ${i === selMonth ? 'bg-lav-soft/60' : ''}`}
              onMouseEnter={() => setSelMonth(i)}
              onClick={() => setSelMonth(i)}
            >
              <span className="flex-1 rounded-t" style={{ height: `${(x.income / top) * 100}%`, background: INCOME }} />
              <span className="flex-1 rounded-t" style={{ height: `${(x.spend / top) * 100}%`, background: SPEND }} />
            </button>
          ))}
        </div>
        <div className="mt-1 flex gap-2.5 text-center text-[10px] text-muted">
          {months.map((x) => <span key={x.month} className="flex-1">{Number(x.month.slice(5))}月</span>)}
        </div>
        <p className="mt-2 text-xs tabular-nums">
          {Number(m.month.slice(5))}月：收入 <span className="text-good">{formatMoney(m.income)}</span> · 支出 {formatMoney(m.spend)}
        </p>
        <p className="mt-2 flex gap-3 text-[11px] text-muted">
          <span><i className="mr-1 inline-block size-2.5 rounded-sm align-[-1px]" style={{ background: INCOME }} />收入</span>
          <span><i className="mr-1 inline-block size-2.5 rounded-sm align-[-1px]" style={{ background: SPEND }} />支出</span>
        </p>
      </div>

      <div className={card + ' mt-3 p-4'}>
        <p className={label}>这个月每天花了多少</p>
        <div className="mt-4 flex h-20 items-end gap-[2px] border-b border-line">
          {days.map((v, i) => (
            <button
              key={i}
              aria-label={`${i + 1}日 ${formatMoney(v)}`}
              disabled={i >= lastDay}
              className="flex h-full flex-1 items-end"
              onMouseEnter={() => setSelDay(i)}
              onClick={() => setSelDay(i)}
            >
              {i < lastDay && <span className="w-full rounded-t-sm" style={{ height: v ? `${Math.max((v / dayTop) * 100, 3)}%` : 0, background: SPEND, opacity: i === selDay ? 1 : 0.75 }} />}
            </button>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[10px] text-muted"><span>1日</span><span>{days.length}日</span></div>
        <p className="mt-2 text-xs tabular-nums">{Number(month.slice(5))}月{selDay + 1}日：{formatMoney(days[selDay] ?? 0)}</p>
      </div>

      {budgeting && <BudgetSheet settings={settings} month={today.slice(0, 7)} onClose={() => setBudgeting(false)} />}
    </>
  )
}
