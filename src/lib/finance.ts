import type { Account, Bill, Budget, Currency, Goal, Tx } from '../types'
import { addDays, daysInMonth, fromISO, shiftMonth } from './dates'

// 规则见 docs/2026-11-23-finance-design.md；金额都是「分」的整数

// 输入的金额换成分：允许千分位逗号、最多两位小数；不合法返回 null
export function parseMoney(s: string): number | null {
  const t = s.replace(/[,\s]/g, '')
  if (!/^\d*(\.\d{0,2})?$/.test(t) || !/\d/.test(t)) return null
  return Math.round(Number(t) * 100)
}

const SYMBOL: Record<Currency, string> = { MYR: 'RM ', SGD: 'S$', CNY: '¥', THB: '฿' }

export function formatMoney(cents: number, currency: Currency = 'MYR') {
  const n = (Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return (cents < 0 ? '-' : '') + SYMBOL[currency] + n
}

export const convert = (original: number, rate: number) => Math.round(original * rate)

const inMonth = (t: Tx, month: string) => t.date.startsWith(month)

// 支出 = 支出 − 退款；转账、调整不算收入也不算支出
export function monthSummary(txs: Tx[], month: string) {
  let spend = 0
  let income = 0
  for (const t of txs) {
    if (!inMonth(t, month)) continue
    if (t.type === 'expense') spend += t.amount
    else if (t.type === 'refund') spend -= t.amount
    else if (t.type === 'income') income += t.amount
  }
  return { spend, income, net: income - spend }
}

function spentBy(txs: Tx[], month: string) {
  const m = new Map<string, number>()
  for (const t of txs) {
    if (!inMonth(t, month) || !t.category || (t.type !== 'expense' && t.type !== 'refund')) continue
    m.set(t.category, (m.get(t.category) ?? 0) + (t.type === 'expense' ? t.amount : -t.amount))
  }
  return m
}

// 分类花费，从多到少；退款多过花费时算 0
export function categorySpend(txs: Tx[], month: string) {
  return [...spentBy(txs, month)]
    .map(([category, v]) => ({ category, spent: Math.max(v, 0) }))
    .filter((r) => r.spent > 0)
    .sort((a, b) => b.spent - a.spent)
}

export function budgetRows(txs: Tx[], month: string, budget: Budget) {
  const spent = spentBy(txs, month)
  const names = new Set([...spent.keys(), ...Object.keys(budget.byCategory)])
  return [...names]
    .map((category) => {
      const s = Math.max(spent.get(category) ?? 0, 0)
      const b = budget.byCategory[category] ?? null
      return { category, spent: s, budget: b, over: b !== null && s > b ? s - b : 0 }
    })
    .filter((r) => r.spent > 0 || r.budget !== null)
    .sort((a, b) => b.spent - a.spent)
}

export function balances(accounts: Account[], txs: Tx[]) {
  const bal: Record<string, number> = Object.fromEntries(accounts.map((a) => [a.id, a.opening]))
  const add = (id: string | null, v: number) => {
    if (id !== null) bal[id] = (bal[id] ?? 0) + v
  }
  for (const t of txs) {
    if (t.type === 'expense') add(t.account, -t.amount)
    else if (t.type === 'transfer') {
      add(t.account, -t.amount)
      add(t.toAccount, t.amount)
    } else add(t.account, t.amount) // 收入、退款、调整（调整本身带正负）
  }
  return bal
}

export function accountTotals(accounts: Account[], bal: Record<string, number>) {
  let daily = 0
  let saving = 0
  for (const a of accounts) {
    if (a.kind === 'saving') saving += bal[a.id] ?? 0
    else daily += bal[a.id] ?? 0
  }
  return { daily, saving, total: daily + saving }
}

const pad = (n: number) => String(n).padStart(2, '0')

// 这个月没有那天（比如 31 号、非闰年的 2 月 29 日）就用月底
function onDay(month: string, day: number) {
  return `${month}-${pad(Math.min(day, daysInMonth(month)))}`
}

// 某天或之后的第一个到期日
export function nextDue(bill: Bill, onOrAfter: string) {
  const r = bill.repeat
  if (r.type === 'monthly') {
    const d = onDay(onOrAfter.slice(0, 7), r.day)
    return d >= onOrAfter ? d : onDay(shiftMonth(onOrAfter.slice(0, 7), 1), r.day)
  }
  const y = Number(onOrAfter.slice(0, 4))
  const d = onDay(`${y}-${pad(r.month)}`, r.day)
  return d >= onOrAfter ? d : onDay(`${y + 1}-${pad(r.month)}`, r.day)
}

const daysBetween = (from: string, to: string) => Math.round((fromISO(to).getTime() - fromISO(from).getTime()) / 864e5)

// 即将要付：到期日在 3 天前到 7 天后；到期日前后 10 天内记过这个固定支出就不再显示
export function upcomingBills(bills: Bill[], txs: Tx[], today: string) {
  return bills
    .map((bill) => ({ bill, due: nextDue(bill, addDays(today, -3)) }))
    .filter(({ bill, due }) => due <= addDays(today, 7) && !txs.some((t) => t.billId === bill.id && Math.abs(daysBetween(t.date, due)) <= 10))
    .map(({ bill, due }) => ({ bill, due, days: daysBetween(today, due) }))
    .sort((a, b) => a.due.localeCompare(b.due))
}

export const saved = (g: Goal) => g.moves.reduce((s, m) => s + m.amount, 0)

// 近 n 个月，从早到晚，最后一个是这个月
export function incomeVsSpend(txs: Tx[], today: string, n: number) {
  return Array.from({ length: n }, (_, i) => {
    const month = shiftMonth(today.slice(0, 7), i - n + 1)
    const { income, spend } = monthSummary(txs, month)
    return { month, income, spend }
  })
}

// 这个月每天花了多少（支出 − 退款，最低 0）
export function dailySpend(txs: Tx[], month: string) {
  const days = Array<number>(daysInMonth(month)).fill(0)
  for (const t of txs) {
    if (!inMonth(t, month)) continue
    const i = Number(t.date.slice(8)) - 1
    if (t.type === 'expense') days[i] += t.amount
    else if (t.type === 'refund') days[i] -= t.amount
  }
  return days.map((v) => Math.max(v, 0))
}

const sign = (t: Tx) => (t.type === 'income' || t.type === 'refund' ? 1 : t.type === 'expense' ? -1 : 0)

// 明细按天分组：新的日子在前，同一天里后记的在前；net = 收入 + 退款 − 支出
export function groupByDay(txs: Tx[], month: string) {
  const days = new Map<string, Tx[]>()
  for (const t of txs) if (inMonth(t, month)) days.set(t.date, [...(days.get(t.date) ?? []), t])
  return [...days]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, list]) => ({
      date,
      txs: list.sort((a, b) => b.createdAt - a.createdAt),
      net: list.reduce((s, t) => s + sign(t) * t.amount, 0),
    }))
}
