import { useState } from 'react'
import { dateLabel, fromISO, shiftMonth, weekday } from '../lib/dates'
import { formatMoney, groupByDay, monthSummary, upcomingBills } from '../lib/finance'
import { useBills, useFinanceSettings, useTxs } from '../store'
import type { FinanceSettings, Tx } from '../types'
import { card, chip, label, Section, useToday } from '../ui'
import Accounts from './Accounts'
import FinanceReport from './FinanceReport'
import TxSheet, { blankTx } from './TxSheet'

type Tab = 'ledger' | 'report' | 'accounts' | 'savings'
const TABS: [Tab, string][] = [['ledger', '明细'], ['report', '报表'], ['accounts', '账户'], ['savings', '存钱']]

const md = (s: string) => `${fromISO(s).getMonth() + 1}月${fromISO(s).getDate()}日`

export function MonthSwitch({ month, current, onChange }: { month: string; current: string; onChange: (m: string) => void }) {
  return (
    <span className="flex items-center gap-1 text-sm text-muted">
      <button aria-label="上个月" className="px-2" onClick={() => onChange(shiftMonth(month, -1))}>‹</button>
      {Number(month.slice(5))}月
      <button aria-label="下个月" className="px-2 disabled:opacity-30" disabled={month >= current} onClick={() => onChange(shiftMonth(month, 1))}>›</button>
    </span>
  )
}

export function TxRow({ t, settings, onOpen }: { t: Tx; settings: FinanceSettings; onOpen: () => void }) {
  const cat = (t.type === 'income' ? settings.incomeCats : settings.expenseCats).find((c) => c.name === t.category)
  const acc = (id: string | null) => settings.accounts.find((a) => a.id === id)?.name ?? '已删除的账户'
  const icon = t.type === 'transfer' ? '↔️' : t.type === 'adjust' ? '⚖️' : (cat?.emoji ?? '📦')
  const title = t.type === 'transfer' ? '转账' : t.type === 'adjust' ? '调整余额' : t.type === 'refund' ? `退款 · ${t.category}` : t.category
  const sub = t.type === 'transfer' ? `${acc(t.account)} → ${acc(t.toAccount)}` : [t.note, acc(t.account)].filter(Boolean).join(' · ')
  const plus = t.type === 'income' || t.type === 'refund'
  const amount = t.type === 'expense' ? formatMoney(-t.amount) : plus ? '+' + formatMoney(t.amount) : formatMoney(t.amount)
  return (
    <li>
      <button className="flex w-full items-center gap-3 py-3 text-left" onClick={onOpen}>
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-lav-soft text-lg">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate">{title}</span>
          <span className="mt-0.5 block truncate text-xs text-muted">{sub}</span>
        </span>
        <span className={`shrink-0 text-right tabular-nums ${plus ? 'text-[#3a9d6e]' : t.type === 'expense' ? '' : 'text-muted'}`}>
          {amount}
          {t.original !== null && t.currency !== 'MYR' && (
            <span className="block text-[11px] text-muted">{formatMoney(t.original, t.currency)} · 汇率 {t.rate}</span>
          )}
        </span>
      </button>
    </li>
  )
}

function Ledger({ txs, settings, month, today, onEdit }: { txs: Tx[]; settings: FinanceSettings; month: string; today: string; onEdit: (t: Tx) => void }) {
  const bills = useBills() ?? []
  const s = monthSummary(txs, month)
  const total = settings.budget.total
  const days = groupByDay(txs, month)
  const due = month === today.slice(0, 7) ? upcomingBills(bills, txs, today) : []
  const signed = (n: number) => (n > 0 ? '+' : '') + formatMoney(n)

  return (
    <>
      <div className={card + ' mt-5 px-5 py-4'}>
        <p className={label}>本月支出</p>
        <p className="mt-1 font-serif text-4xl tabular-nums">{formatMoney(s.spend)}</p>
        <p className="mt-1 text-sm text-muted">
          收入 <span className="text-[#3a9d6e]">{formatMoney(s.income)}</span> · 结余 {formatMoney(s.net)}
        </p>
        {total !== null && total > 0 && (
          <>
            <span className="mt-3 block h-1.5 overflow-hidden rounded-full bg-line">
              <span className={`block h-full rounded-full ${s.spend > total ? 'bg-[#b4474f]' : 'bg-lav'}`} style={{ width: `${Math.min(s.spend / total, 1) * 100}%` }} />
            </span>
            <p className="mt-1.5 text-xs text-muted">
              预算 {formatMoney(total)} · 已用 {Math.round((s.spend / total) * 100)}% ·{' '}
              {s.spend > total ? <span className="text-[#b4474f]">⚠ 超出 {formatMoney(s.spend - total)}</span> : `还可以花 ${formatMoney(total - s.spend)}`}
            </p>
          </>
        )}
      </div>

      <button className="mt-4 w-full rounded-full bg-lav-deep py-3 text-white active:opacity-80" onClick={() => onEdit(blankTx(settings, month === today.slice(0, 7) ? today : `${month}-01`))}>
        ＋ 记一笔
      </button>

      {due.length > 0 && (
        <section className="mt-6">
          <h2 className={label + ' mb-2 px-1'}>即将要付</h2>
          <ul className="divide-y divide-white rounded-3xl bg-lav-soft px-5">
            {due.map(({ bill, due: d, days: n }) => (
              <li key={bill.id} className="flex items-center gap-3 py-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white text-lg">{bill.emoji}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{bill.name}</span>
                  <span className={`block truncate text-xs ${n < 0 ? 'text-[#b4474f]' : 'text-muted'}`}>{md(d)} · {n > 0 ? `${n} 天后` : n === 0 ? '今天' : `已过 ${-n} 天`}</span>
                </span>
                <span className="shrink-0 tabular-nums">{formatMoney(bill.amount)}</span>
                <button
                  className="shrink-0 rounded-full bg-white px-3 py-1 text-xs text-lav-deep"
                  onClick={() => onEdit({ ...blankTx(settings, today), amount: bill.amount, category: bill.category, account: bill.account, billId: bill.id, note: bill.name })}
                >
                  记一笔
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {days.length ? (
        days.map((d) => {
          const l = dateLabel(d.date, today)
          const title = l === '今天' || l === '昨天' ? `${l} · ${md(d.date)} ${weekday(d.date)}` : `${md(d.date)} ${weekday(d.date)}`
          return (
            <Section key={d.date} title={title} right={<span className="tabular-nums">{signed(d.net)}</span>}>
              {d.txs.map((t) => <TxRow key={t.id} t={t} settings={settings} onOpen={() => onEdit(t)} />)}
            </Section>
          )
        })
      ) : (
        <p className="mt-10 text-center font-serif text-xl text-muted">这个月还没有记账</p>
      )}
    </>
  )
}

export default function Finance() {
  const txs = useTxs()
  const settings = useFinanceSettings()
  const today = useToday()
  const [tab, setTab] = useState<Tab>('ledger')
  const [month, setMonth] = useState(today.slice(0, 7))
  const [editing, setEditing] = useState<Tx | null>(null)

  if (!txs) return <p className="pt-24 text-center text-muted">载入中…</p>

  return (
    <>
      <header className="pt-10">
        <p className={label}>{`${month.slice(0, 4)}年${Number(month.slice(5))}月`}</p>
        <div className="mt-1 flex items-end justify-between">
          <h1 className="font-serif text-5xl">记账</h1>
          {(tab === 'ledger' || tab === 'report') && <MonthSwitch month={month} current={today.slice(0, 7)} onChange={setMonth} />}
        </div>
      </header>

      <nav className="-mx-4 mt-5 flex gap-2 overflow-x-auto px-4 py-2">
        {TABS.map(([t, name]) => (
          <button key={t} className={chip(tab === t)} onClick={() => setTab(t)}>{name}</button>
        ))}
      </nav>

      {tab === 'ledger' && <Ledger txs={txs} settings={settings} month={month} today={today} onEdit={setEditing} />}
      {tab === 'report' && <FinanceReport key={month} txs={txs} settings={settings} month={month} today={today} />}
      {tab === 'accounts' && <Accounts txs={txs} settings={settings} today={today} onEditTx={setEditing} />}

      {editing && <TxSheet key={editing.id || 'new'} tx={editing} settings={settings} today={today} onClose={() => setEditing(null)} />}
    </>
  )
}
