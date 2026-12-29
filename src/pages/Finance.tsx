import { useState } from 'react'
import { dateLabel, fromISO, weekday } from '../lib/dates'
import { budgetFor, budgetUse, formatMoney, groupByDay, monthsBack, monthSummary, shownMonth, upcomingBills } from '../lib/finance'
import { useBills, useFinanceSettings, useTxs } from '../store'
import type { Bill, FinanceSettings, Target, Tx } from '../types'
import { card, heading, label, Section, tabBtn, tabs, useOpenOnce, useToday } from '../ui'
import Accounts from './Accounts'
import FinanceReport from './FinanceReport'
import Savings from './Savings'
import TxSheet, { blankTx, TxRow } from './TxSheet'

type Tab = 'ledger' | 'report' | 'accounts' | 'savings'
const TABS: [Tab, string][] = [['ledger', '明细'], ['report', '报表'], ['accounts', '账户'], ['savings', '存钱']]

const md = (s: string) => `${fromISO(s).getMonth() + 1}月${fromISO(s).getDate()}日`

// back = 往前几个月；不存具体月份，App 开着过了午夜也会跟着到新的月份
function MonthSwitch({ month, back, onChange }: { month: string; back: number; onChange: (back: number) => void }) {
  return (
    <span className="flex items-center gap-1 text-sm text-muted">
      <button aria-label="上个月" className="px-2" onClick={() => onChange(back + 1)}>‹</button>
      {Number(month.slice(5))}月
      <button aria-label="下个月" className="px-2 disabled:opacity-30" disabled={back === 0} onClick={() => onChange(back - 1)}>›</button>
    </span>
  )
}

// 记一笔固定支出：金额、分类、账户、备注都先填好
const billTx = (bill: Bill, settings: FinanceSettings, today: string): Tx => ({ ...blankTx(settings, today), amount: bill.amount, category: bill.category, account: bill.account, billId: bill.id, note: bill.name })

function Ledger({ txs, settings, month, today, onEdit }: { txs: Tx[]; settings: FinanceSettings; month: string; today: string; onEdit: (t: Tx) => void }) {
  const bills = useBills() ?? []
  const s = monthSummary(txs, month)
  const total = budgetFor(settings, month).total // 以前的月份用那个月的预算
  const use = total ? budgetUse(s.spend, total) : null
  const days = groupByDay(txs, month)
  const due = month === today.slice(0, 7) ? upcomingBills(bills, txs, today) : []
  const signed = (n: number) => (n > 0 ? '+' : '') + formatMoney(n)

  return (
    <>
      <div className={card + ' bg-grad-soft mt-5 px-5 py-4'}>
        <p className={label}>本月支出</p>
        <p className="mt-1 font-title text-4xl tabular-nums">{formatMoney(s.spend)}</p>
        <p className="mt-1 text-sm text-muted">
          收入 <span className="text-good">{formatMoney(s.income)}</span> · 结余 {formatMoney(s.net)}
        </p>
        {total && use && (
          <>
            <span className="mt-3 block h-1.5 overflow-hidden rounded-full bg-line">
              <span className={`block h-full rounded-full ${use.over ? 'bg-bad' : 'bg-lav-edge'}`} style={{ width: `${use.fill * 100}%` }} />
            </span>
            <p className="mt-1.5 text-xs text-muted">
              预算 {formatMoney(total)} · 已用 {use.pct}% ·{' '}
              {use.over ? <span className="text-bad">⚠ 超出 {formatMoney(use.over)}</span> : `还可以花 ${formatMoney(use.left)}`}
            </p>
          </>
        )}
      </div>

      <button className="mt-4 w-full rounded-full bg-btn py-3 text-on-btn active:opacity-80" onClick={() => onEdit(blankTx(settings, month === today.slice(0, 7) ? today : `${month}-01`))}>
        ＋ 记一笔
      </button>

      {due.length > 0 && (
        <section className="mt-6">
          <h2 className={heading + ' mb-2 px-1'}>即将要付</h2>
          <ul className="divide-y divide-paper rounded-3xl bg-lav-soft px-5">
            {due.map(({ bill, due: d, days: n }) => (
              <li key={bill.id} className="flex items-center gap-3 py-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-paper text-lg">{bill.emoji}</span>
                <span className="min-w-0 flex-1">
                  <span className="block break-words">{bill.name}</span>
                  <span className={`line-clamp-2 break-words text-xs ${n < 0 ? 'text-bad' : 'text-muted'}`}>{md(d)} · {n > 0 ? `${n} 天后` : n === 0 ? '今天' : `已过 ${-n} 天`}</span>
                </span>
                <span className="shrink-0 tabular-nums">{formatMoney(bill.amount)}</span>
                <button
                  className="shrink-0 rounded-full bg-paper px-3 py-1 text-xs text-lav-deep"
                  onClick={() => onEdit(billTx(bill, settings, today))}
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
        <p className="mt-10 text-center font-title text-xl text-muted">这个月还没有记账</p>
      )}
    </>
  )
}

export default function Finance({ target }: { target?: Target | null }) {
  const txs = useTxs()
  const settings = useFinanceSettings()
  const bills = useBills()
  const today = useToday()
  const [tab, setTab] = useState<Tab>(target?.tab === 'savings' ? 'savings' : target?.editBill ? 'accounts' : 'ledger')
  // 从搜索点进来要打开的存钱目标、固定支出：只在第一次停在那个标签时打开，换过标签就不再打开
  const [arrive, setArrive] = useState({ saving: target?.tab === 'savings' ? target.id : undefined, bill: target?.editBill })
  const [back, setBack] = useState(() => (target?.month ? Math.max(0, monthsBack(target.month, today)) : 0)) // 从回顾点进来停在那个月
  const [editing, setEditing] = useState<Tx | null>(null)
  // 从日历跳过来：已记的打开那一笔；还没记的打开「记一笔」，日期是那次的到期日（还没到就用今天），记了才对得上那一次
  useOpenOnce(target?.id && !target.tab ? txs?.find((t) => t.id === target.id) : null, setEditing)
  const bill = target?.billId ? bills?.find((b) => b.id === target.billId) : null
  const billDate = target?.date && target.date < today ? target.date : today
  useOpenOnce(bill && settings ? billTx(bill, settings, billDate) : null, setEditing)
  // 买菜清单的「记到记账」：金额、备注先填好，分类有「买菜」就选它；按保存才记
  const shopping = target?.amount !== undefined && settings
    ? { ...blankTx(settings, today), amount: target.amount, note: target.note ?? '', category: settings.expenseCats.some((c) => c.name === '买菜') ? '买菜' : null }
    : null
  useOpenOnce(shopping, setEditing)
  const month = shownMonth(today, back)

  if (!txs || !settings) return <p className="pt-24 text-center text-muted">载入中…</p>

  return (
    <>
      <header className="pt-10">
        <p className={label}>{`${month.slice(0, 4)}年${Number(month.slice(5))}月`}</p>
        <div className="mt-1 flex items-end justify-between">
          <h1 className="font-title text-5xl">记账</h1>
          {(tab === 'ledger' || tab === 'report') && <MonthSwitch month={month} back={back} onChange={setBack} />}
        </div>
      </header>

      <nav className={tabs + ' mt-6 mb-2'}>
        {TABS.map(([t, name]) => (
          <button key={t} className={tabBtn(tab === t)} onClick={() => { setTab(t); setArrive({ saving: undefined, bill: undefined }) }}>{name}</button>
        ))}
      </nav>

      {tab === 'ledger' && <Ledger txs={txs} settings={settings} month={month} today={today} onEdit={setEditing} />}
      {tab === 'report' && <FinanceReport key={month} txs={txs} settings={settings} month={month} today={today} />}
      {tab === 'accounts' && <Accounts txs={txs} settings={settings} today={today} onEditTx={setEditing} editBill={arrive.bill} />}
      {tab === 'savings' && <Savings today={today} start={arrive.saving} />}

      {editing && <TxSheet key={editing.id || 'new'} tx={editing} settings={settings} today={today} onClose={() => setEditing(null)} />}
    </>
  )
}
