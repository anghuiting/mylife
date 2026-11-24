import type { Account, Bill, Budget, Currency, FinanceSettings, SavingGoal, Tx } from '../types'
import { addDays, daysInMonth, fromISO, shiftMonth } from './dates'
import { graphemes } from './text'

// 规则见 docs/2026-11-23-finance-design.md；金额都是「分」的整数

// 输入的金额换成分：逗号只能用在千分位（1,200.50）、最多两位小数；不合法返回 null
export function parseMoney(s: string): number | null {
  const t = s.replace(/\s/g, '')
  if (!/^(\d*|\d{1,3}(,\d{3})+)(\.\d{0,2})?$/.test(t) || !/\d/.test(t)) return null
  return Math.round(Number(t.replace(/,/g, '')) * 100)
}

const SYMBOL: Record<Currency, string> = { MYR: 'RM ', SGD: 'S$', CNY: '¥', THB: '฿' }

export function formatMoney(cents: number, currency: Currency = 'MYR') {
  const n = (Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return (cents < 0 ? '-' : '') + SYMBOL[currency] + n
}

// 先抹掉浮点误差再四舍五入（100 × 0.145 算出来是 14.4999…，应该是 15）
export const convert = (original: number, rate: number) => Math.round(Math.round(original * rate * 1e6) / 1e6)

// 带正负的金额：negative 是界面上的「欠款」开关（iPhone 数字键盘没有负号），也接受直接打 -
export function parseSigned(s: string, negative: boolean) {
  const t = s.trim()
  const v = parseMoney(t.replace(/^-/, ''))
  if (v === null) return null
  return v && (negative || t.startsWith('-')) ? -v : v
}

// 调整余额：按正在改的开始余额算，金额 = 实际 − 改完开始余额后的余额
export const adjustBy = (balance: number, savedOpening: number, editedOpening: number, actual: number) => actual - (balance - savedOpening + editedOpening)

// 看的月份：back = 往前几个月（0 是这个月），跟着今天走，过了午夜自动到新的月份
export const shownMonth = (today: string, back: number) => shiftMonth(today.slice(0, 7), -back)

// 切换币种时的汇率：回到这一笔原来的币种用它原来的汇率，否则用上次用的
export function rateFor(currency: Currency, tx: Tx, lastRates: FinanceSettings['lastRates']) {
  if (currency === tx.currency && tx.rate) return String(tx.rate)
  return String(lastRates[currency] ?? '')
}

// 保存后要不要更新「上次用的汇率」：只有新记的外币账或改了汇率才更新；不用更新返回 null
export function nextLastRates(before: Tx, after: Tx, lastRates: FinanceSettings['lastRates']) {
  if (after.currency === 'MYR' || after.rate === null || lastRates[after.currency] === after.rate) return null
  if (before.id && before.currency === after.currency && before.rate === after.rate) return null
  return { ...lastRates, [after.currency]: after.rate }
}

// 换「每月 / 每年」；点已经选中的不动
export function setRepeatType(r: Bill['repeat'], type: Bill['repeat']['type']): Bill['repeat'] {
  if (r.type === type) return r
  return type === 'monthly' ? { type, day: r.day } : { type, month: 1, day: r.day }
}

// 预算用了多少；退款多过支出时按 0 算
export function budgetUse(spend: number, total: number) {
  const s = Math.max(spend, 0)
  return { pct: Math.round((s / total) * 100), fill: Math.min(s / total, 1), left: Math.max(total - s, 0), over: Math.max(s - total, 0) }
}

const DAILY = (id: string, name: string, emoji: string): Account => ({ id, name, emoji, kind: 'daily', opening: 0, archived: false })

// '🍜餐饮 🛒买菜' → [{ emoji: '🍜', name: '餐饮' }, …]：每项第一个字是 emoji
const cats = (list: string) =>
  list.split(' ').map((x) => {
    const [emoji, ...rest] = graphemes(x)
    return { emoji, name: rest.join('') }
  })

export const DEFAULT_FINANCE: FinanceSettings = {
  accounts: [DAILY('cash', '现金', '💵'), DAILY('bank', '银行卡', '💳'), DAILY('tng', "Touch 'n Go", '📱')],
  expenseCats: cats('🍜餐饮 🛒买菜 🚗交通 🛍️购物 🏠居住 💡水电网 🎬娱乐 💊医疗 📚学习 📦其他'),
  incomeCats: cats('💼工资 🎁奖金 💻副业 🏦利息 📦其他'),
  budget: { total: null, byCategory: {} },
  lastRates: {},
}

// 设置文档还没从服务器确认之前（新设备、没网）不要当成默认值，否则新增账户时会把原来的账户覆盖掉
export function loadedSettings(snap: { exists: boolean; fromCache: boolean; data?: Partial<FinanceSettings> }): FinanceSettings | null {
  if (!snap.exists && snap.fromCache) return null
  return { ...DEFAULT_FINANCE, ...snap.data }
}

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

export const saved = (g: SavingGoal) => g.moves.reduce((s, m) => s + m.amount, 0)

// 删掉第 i 条记录后已存不能变成负数
export const canRemoveMove = (g: SavingGoal, i: number) => saved(g) - g.moves[i].amount >= 0

// 进度条 0–1
export const savingProgress = (g: SavingGoal) => (g.target > 0 ? Math.min(Math.max(saved(g) / g.target, 0), 1) : 0)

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
