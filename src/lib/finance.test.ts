import { describe, expect, it } from 'vitest'
import type { Account, Bill, Budget, SavingGoal, Tx } from '../types'
import { daysInMonth, shiftMonth } from './dates'
import {
  accountTotals, adjustBy, balances, budgetRows, budgetUse, canRemoveMove, categorySpend, convert, savingProgress, dailySpend, formatMoney, groupByDay,
  incomeVsSpend, loadedSettings, monthSummary, nextDue, nextLastRates, parseMoney, parseSigned, rateFor, saved, setRepeatType, shownMonth, upcomingBills,
  budgetChange, budgetFor, DEFAULT_FINANCE, monthsBack, rangeCategorySpend, rangeSummary,
} from './finance'

const T = '2026-11-23'
let n = 0
const tx = (p: Partial<Tx>): Tx => ({
  id: `t${++n}`, type: 'expense', amount: 0, currency: 'MYR', original: null, rate: null, category: '餐饮',
  account: 'cash', toAccount: null, date: T, note: '', billId: null, createdAt: 0, ...p,
})
const acc = (id: string, p: Partial<Account> = {}): Account => ({ id, name: id, emoji: '💳', kind: 'daily', opening: 0, archived: false, ...p })
const bill = (id: string, repeat: Bill['repeat']): Bill => ({ id, name: id, emoji: '🏠', amount: 1000, category: '居住', account: 'bank', repeat, createdAt: 0 })

describe('月份', () => {
  it('天数和前后月份', () => {
    expect(daysInMonth('2026-02')).toBe(28)
    expect(daysInMonth('2028-02')).toBe(29)
    expect(shiftMonth('2026-11', 2)).toBe('2027-01')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
  })
})

describe('金额', () => {
  it('输入的金额换成分', () => {
    expect(parseMoney('12.5')).toBe(1250)
    expect(parseMoney('1,200.5')).toBe(120050)
    expect(parseMoney('12.')).toBe(1200)
    expect(parseMoney('.5')).toBe(50)
    expect(parseMoney('0.29')).toBe(29)
    expect(parseMoney('0')).toBe(0)
    for (const bad of ['abc', '-3', '1.234', '', '.']) expect(parseMoney(bad)).toBe(null)
  })
  it('显示金额', () => {
    expect(formatMoney(184650)).toBe('RM 1,846.50')
    expect(formatMoney(-1250)).toBe('-RM 12.50')
    expect(formatMoney(35000, 'THB')).toBe('฿350.00')
    expect(formatMoney(1200, 'SGD')).toBe('S$12.00')
    expect(formatMoney(3000, 'CNY')).toBe('¥30.00')
  })
  it('外币按汇率换成马币，四舍五入到分', () => {
    expect(convert(35000, 0.13)).toBe(4550)
    expect(convert(1999, 3.1)).toBe(6197)
  })
})

describe('月度汇总', () => {
  const txs = [
    tx({ amount: 1000 }), tx({ amount: 500 }), tx({ type: 'refund', amount: 300 }),
    tx({ type: 'income', amount: 450000, category: '工资' }),
    tx({ type: 'transfer', amount: 10000, category: null, toAccount: 'tng' }),
    tx({ type: 'adjust', amount: 5000, category: null }),
    tx({ amount: 9999, date: '2026-10-31' }),
  ]
  it('退款抵扣支出，转账和调整不算', () => {
    expect(monthSummary(txs, '2026-11')).toEqual({ spend: 1200, income: 450000, net: 448800 })
  })
})

describe('分类和预算', () => {
  const txs = [
    tx({ amount: 500 }), tx({ amount: 300 }), tx({ amount: 200, category: '交通' }),
    tx({ amount: 1000, category: '购物' }), tx({ type: 'refund', amount: 1500, category: '购物' }),
  ]
  it('分类花费从多到少，退款多过花费时不会变负数', () => {
    expect(categorySpend(txs, '2026-11')).toEqual([{ category: '餐饮', spent: 800 }, { category: '交通', spent: 200 }])
  })
  it('对比预算', () => {
    expect(budgetRows(txs, '2026-11', { total: 2000, byCategory: { 餐饮: 600, 娱乐: 1000 } })).toEqual([
      { category: '餐饮', spent: 800, budget: 600, over: 200 },
      { category: '交通', spent: 200, budget: null, over: 0 },
      { category: '娱乐', spent: 0, budget: 1000, over: 0 },
    ])
  })
})

describe('账户余额', () => {
  const accounts = [acc('cash', { opening: 10000 }), acc('bank', { kind: 'saving' }), acc('tng')]
  const txs = [
    tx({ amount: 1250 }),
    tx({ type: 'income', amount: 450000, account: 'bank', category: '工资' }),
    tx({ type: 'transfer', amount: 10000, account: 'bank', toAccount: 'tng', category: null }),
    tx({ type: 'refund', amount: 3990, account: 'bank', category: '购物' }),
    tx({ type: 'adjust', amount: -500, category: null }),
  ]
  it('开始余额加上每一笔', () => {
    const bal = balances(accounts, txs)
    expect(bal).toEqual({ cash: 8250, bank: 443990, tng: 10000 })
    expect(accountTotals(accounts, bal)).toEqual({ daily: 18250, saving: 443990, total: 462240 })
  })
})

describe('固定支出', () => {
  it('到期日：月底和 2 月 29 日', () => {
    expect(nextDue(bill('a', { type: 'monthly', day: 31 }), '2026-02-01')).toBe('2026-02-28')
    expect(nextDue(bill('a', { type: 'monthly', day: 31 }), T)).toBe('2026-11-30')
    expect(nextDue(bill('a', { type: 'monthly', day: 1 }), T)).toBe('2026-12-01')
    expect(nextDue(bill('a', { type: 'yearly', month: 2, day: 29 }), '2027-01-10')).toBe('2027-02-28')
    expect(nextDue(bill('a', { type: 'yearly', month: 2, day: 29 }), '2028-01-10')).toBe('2028-02-29')
    expect(nextDue(bill('a', { type: 'yearly', month: 3, day: 15 }), T)).toBe('2027-03-15')
  })
  it('即将要付：3 天前到 7 天后，记过的不再显示', () => {
    const bills = [
      bill('rent', { type: 'monthly', day: 30 }),
      bill('netflix', { type: 'monthly', day: 26 }),
      bill('gym', { type: 'monthly', day: 21 }),
      bill('far', { type: 'monthly', day: 1 }),
      bill('insurance', { type: 'yearly', month: 3, day: 15 }),
    ]
    const r = upcomingBills(bills, [], T)
    expect(r.map((x) => [x.bill.id, x.due, x.days])).toEqual([
      ['gym', '2026-11-21', -2],
      ['netflix', '2026-11-26', 3],
      ['rent', '2026-11-30', 7],
    ])
    const paid = upcomingBills(bills, [tx({ billId: 'netflix', date: '2026-11-24' }), tx({ billId: 'gym', date: '2026-11-18' })], T)
    expect(paid.map((x) => x.bill.id)).toEqual(['rent'])
  })
})

describe('存钱和报表', () => {
  it('已存金额', () => {
    const g: SavingGoal = { id: 'g', name: '日本', emoji: '✈️', target: 600000, deadline: null, createdAt: 0, moves: [
      { date: T, amount: 50000, note: '' }, { date: T, amount: 20000, note: '' }, { date: T, amount: -10000, note: '' },
    ] }
    expect(saved(g)).toBe(60000)
  })
  it('近几个月的收入和支出', () => {
    const txs = [
      tx({ type: 'income', amount: 400000, date: '2026-09-25' }), tx({ amount: 100000, date: '2026-09-02' }),
      tx({ amount: 50000, date: '2026-10-10' }), tx({ type: 'refund', amount: 10000, date: '2026-10-12' }),
      tx({ type: 'income', amount: 450000, date: '2026-11-20' }), tx({ amount: 20000, date: '2026-11-21' }),
      tx({ amount: 77700, date: '2026-08-31' }),
    ]
    expect(incomeVsSpend(txs, T, 3)).toEqual([
      { month: '2026-09', income: 400000, spend: 100000 },
      { month: '2026-10', income: 0, spend: 40000 },
      { month: '2026-11', income: 450000, spend: 20000 },
    ])
  })
  it('每天花了多少', () => {
    const d = dailySpend([
      tx({ amount: 1000, date: '2026-02-03' }), tx({ type: 'refund', amount: 1500, date: '2026-02-03' }),
      tx({ amount: 700, date: '2026-02-28' }), tx({ type: 'transfer', amount: 5000, date: '2026-02-10', category: null }),
    ], '2026-02')
    expect(d).toHaveLength(28)
    expect([d[2], d[9], d[27]]).toEqual([0, 0, 700])
  })
  it('按天分组，新的在前', () => {
    const a = tx({ amount: 1250, createdAt: 2 })
    const b = tx({ amount: 1830, createdAt: 3 })
    const c = tx({ type: 'income', amount: 450000, date: '2026-11-20', createdAt: 1 })
    const d = tx({ amount: 4550, date: '2026-11-20', createdAt: 4 })
    const e = tx({ type: 'transfer', amount: 10000, date: '2026-11-20', category: null, createdAt: 5 })
    const g = groupByDay([c, a, d, b, e, tx({ amount: 1, date: '2026-10-01' })], '2026-11')
    expect(g.map((x) => [x.date, x.net, x.txs.map((t) => t.id)])).toEqual([
      ['2026-11-23', -3080, [b.id, a.id]],
      ['2026-11-20', 445450, [e.id, d.id, c.id]],
    ])
  })
})

describe('审查发现的问题', () => {
  it('看的月份跟着今天走，过了午夜自动到新的月份', () => {
    expect(shownMonth('2026-11-30', 0)).toBe('2026-11')
    expect(shownMonth('2026-12-01', 0)).toBe('2026-12')
    expect(shownMonth('2026-12-01', 2)).toBe('2026-10')
  })
  it('切换币种：回到这一笔原来的币种时用它原来的汇率，否则用上次的', () => {
    const old = tx({ currency: 'THB', original: 35000, rate: 0.13, amount: 4550 })
    expect(rateFor('THB', old, { THB: 0.12 })).toBe('0.13')
    expect(rateFor('SGD', old, { SGD: 3.4 })).toBe('3.4')
    expect(rateFor('CNY', old, {})).toBe('')
    expect(rateFor('THB', tx({}), { THB: 0.12 })).toBe('0.12')
  })
  it('只有新记的外币账或改了汇率才更新「上次用的汇率」', () => {
    const old = tx({ currency: 'THB', original: 35000, rate: 0.13, amount: 4550 })
    expect(nextLastRates(old, { ...old, note: '改备注' }, { THB: 0.12 })).toBe(null)
    expect(nextLastRates(old, { ...old, rate: 0.125 }, { THB: 0.12 })).toEqual({ THB: 0.125 })
    expect(nextLastRates(tx({ id: '' }), { ...old, id: '' }, { SGD: 3.4 })).toEqual({ SGD: 3.4, THB: 0.13 })
    expect(nextLastRates(tx({ id: '' }), tx({ id: '' }), {})).toBe(null)
  })
  it('再点一下已经选中的「每年」不会把月份改成 1 月', () => {
    const yearly = { type: 'yearly' as const, month: 3, day: 15 }
    expect(setRepeatType(yearly, 'yearly')).toBe(yearly)
    expect(setRepeatType(yearly, 'monthly')).toEqual({ type: 'monthly', day: 15 })
    expect(setRepeatType({ type: 'monthly', day: 26 }, 'yearly')).toEqual({ type: 'yearly', month: 1, day: 26 })
  })
  it('退款比支出多时预算条是空的，不是满的', () => {
    expect(budgetUse(-20000, 150000)).toEqual({ pct: 0, fill: 0, left: 150000, over: 0 })
    expect(budgetUse(75000, 150000)).toEqual({ pct: 50, fill: 0.5, left: 75000, over: 0 })
    expect(budgetUse(180000, 150000)).toEqual({ pct: 120, fill: 1, left: 0, over: 30000 })
  })
  it('负数可以用开关输入（iPhone 数字键盘没有负号）', () => {
    expect(parseSigned('1200', true)).toBe(-120000)
    expect(parseSigned('1200', false)).toBe(120000)
    expect(parseSigned('-1200', false)).toBe(-120000)
    expect(parseSigned('abc', true)).toBe(null)
  })
  it('设置还没从服务器确认前不当成默认值，免得覆盖原来的账户', () => {
    expect(loadedSettings({ exists: false, fromCache: true })).toBe(null)
    expect(loadedSettings({ exists: false, fromCache: false })?.accounts.map((a) => a.id)).toEqual(['cash', 'bank', 'tng'])
    const mine = loadedSettings({ exists: true, fromCache: true, data: { accounts: [acc('asb', { kind: 'saving' })] } })
    expect(mine?.accounts.map((a) => a.id)).toEqual(['asb'])
    expect(mine?.expenseCats[0]).toEqual({ emoji: '🍜', name: '餐饮' })
  })
  it('调整余额按正在改的开始余额算', () => {
    expect(adjustBy(0, 0, 50000, 80000)).toBe(30000)
    expect(adjustBy(12000, 10000, 10000, 8000)).toBe(-4000)
  })
})

describe('小问题', () => {
  it('外币换算四舍五入不会因为小数误差少 1 分', () => {
    expect(convert(100, 0.145)).toBe(15)
    expect(convert(35000, 0.13)).toBe(4550)
  })
  it('逗号只能用在千分位', () => {
    expect(parseMoney('1,5')).toBe(null)
    expect(parseMoney('12,34')).toBe(null)
    expect(parseMoney('1,234,567')).toBe(123456700)
    expect(parseMoney('1,200.5')).toBe(120050)
  })
  it('删掉存钱记录不能让已存变成负数；进度条不会小于 0 或大于 1', () => {
    const g: SavingGoal = { id: 'g', name: '', emoji: '', target: 10000, deadline: null, createdAt: 0, moves: [
      { date: T, amount: 10000, note: '' }, { date: T, amount: -8000, note: '' },
    ] }
    expect(canRemoveMove(g, 0)).toBe(false)
    expect(canRemoveMove(g, 1)).toBe(true)
    expect(savingProgress({ ...g, moves: [{ date: T, amount: -500, note: '' }] })).toBe(0)
    expect(savingProgress({ ...g, moves: [{ date: T, amount: 25000, note: '' }] })).toBe(1)
    expect(savingProgress({ ...g, target: 0 })).toBe(0)
  })
})

describe('预算改了不改写以前的月份', () => {
  const b = (total: number): Budget => ({ total, byCategory: {} })
  const s = { ...DEFAULT_FINANCE, budget: b(300), pastBudgets: { '2026-10': b(200), '2026-09': b(100) } }

  it('budgetFor：用第一个不早于那个月的旧预算，没有就用现在的', () => {
    expect(budgetFor(s, '2026-08').total).toBe(100)
    expect(budgetFor(s, '2026-09').total).toBe(100)
    expect(budgetFor(s, '2026-10').total).toBe(200)
    expect(budgetFor(s, '2026-11').total).toBe(300)
    expect(budgetFor(DEFAULT_FINANCE, '2020-01')).toEqual(DEFAULT_FINANCE.budget)
  })

  it('budgetChange：原来的记成用到上个月；这个月已经改过、没改什么就只写预算', () => {
    const now = { ...DEFAULT_FINANCE, budget: b(300) }
    expect(budgetChange(now, b(400), '2026-11')).toEqual([{ path: ['budget'], value: b(400) }, { path: ['pastBudgets', '2026-10'], value: b(300) }])
    expect(budgetChange(now, b(400), '2027-01')[1]).toEqual({ path: ['pastBudgets', '2026-12'], value: b(300) })
    expect(budgetChange(s, b(400), '2026-11')).toEqual([{ path: ['budget'], value: b(400) }])
    expect(budgetChange(now, b(300), '2026-11')).toEqual([{ path: ['budget'], value: b(300) }])
  })

  it('一段日子的收支和分类：算退款、不算转账；整个月和 monthSummary 一样', () => {
    const list = [
      tx({ amount: 1000, date: '2026-11-16', category: '餐饮' }),
      tx({ type: 'refund', amount: 300, date: '2026-11-20', category: '餐饮' }),
      tx({ type: 'transfer', amount: 5000, date: '2026-11-18', toAccount: 'bank' }),
      tx({ amount: 2000, date: '2026-11-22', category: '交通' }),
      tx({ amount: 9000, date: '2026-11-23', category: '交通' }),
      tx({ type: 'income', amount: 4000, date: '2026-11-17' }),
    ]
    expect(rangeSummary(list, '2026-11-16', '2026-11-22')).toEqual({ spend: 2700, income: 4000, net: 1300 })
    expect(rangeSummary(list, '2026-11-01', '2026-11-30')).toEqual(monthSummary(list, '2026-11'))
    expect(rangeCategorySpend(list, '2026-11-16', '2026-11-22')).toEqual([{ category: '交通', spent: 2000 }, { category: '餐饮', spent: 700 }])
    expect(rangeCategorySpend(list, '2026-11-01', '2026-11-30')).toEqual(categorySpend(list, '2026-11'))
  })

  it('monthsBack：往前几个月，跨年也对', () => {
    expect(monthsBack('2026-09', '2026-11-25')).toBe(2)
    expect(monthsBack('2025-12', '2026-01-05')).toBe(1)
    expect(monthsBack('2026-11', '2026-11-25')).toBe(0)
  })
})
