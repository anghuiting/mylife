import { useState, type ReactNode } from 'react'
import { addDays } from '../lib/dates'
import { convert, formatMoney, nextLastRates, parseMoney, rateFor } from '../lib/finance'
import { firstEmoji } from '../lib/habits'
import { deleteTx, saveFinanceSettings, saveTx } from '../store'
import type { Account, Currency, FinanceSettings, Tx, TxType } from '../types'
import { btn, chip, input, label, Sheet } from '../ui'
import { DatePick } from './TaskSheet'

const TYPES: [TxType, string][] = [['expense', '支出'], ['income', '收入'], ['transfer', '转账'], ['refund', '退款']]
const CURRENCIES: [Currency, string][] = [['MYR', 'RM 马币'], ['SGD', 'SGD 新币'], ['CNY', 'CNY 人民币'], ['THB', 'THB 泰铢']]
const SYMBOL: Record<Currency, string> = { MYR: 'RM', SGD: 'S$', CNY: '¥', THB: '฿' }

function Field({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="mt-4">
      <p className={label + ' mb-2'}>{name}</p>
      {children}
    </div>
  )
}

// 日常账户排前面；归档的不显示（除非这一笔本来就用它）
export function pickableAccounts(accounts: Account[], keep: (string | null)[] = []) {
  return accounts.filter((a) => !a.archived || keep.includes(a.id)).sort((a, b) => Number(a.kind === 'saving') - Number(b.kind === 'saving'))
}

export function blankTx(settings: FinanceSettings, today: string): Tx {
  const account = pickableAccounts(settings.accounts)[0]?.id ?? 'cash'
  return { id: '', type: 'expense', amount: 0, currency: 'MYR', original: null, rate: null, category: null, account, toAccount: null, date: today, note: '', billId: null, createdAt: 0 }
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

// 记一笔 / 改一笔；tx.id 为空表示新的
export default function TxSheet({ tx, settings, today, onClose }: { tx: Tx; settings: FinanceSettings; today: string; onClose: () => void }) {
  const [f, setF] = useState(tx)
  const [amountText, setAmountText] = useState(tx.amount ? String((tx.original ?? tx.amount) / 100) : '')
  const [rateText, setRateText] = useState(String(tx.rate ?? settings.lastRates[tx.currency] ?? ''))
  const set = (p: Partial<Tx>) => setF({ ...f, ...p })

  const foreign = f.currency !== 'MYR'
  const typed = parseMoney(amountText)
  const rate = Number(rateText)
  const rateOk = !foreign || (rate > 0 && Number.isFinite(rate))
  const myr = typed === null || !rateOk ? null : foreign ? convert(typed, rate) : typed
  const cats = f.type === 'income' ? settings.incomeCats : settings.expenseCats
  const needsCat = f.type !== 'transfer' && f.type !== 'adjust'
  const accounts = pickableAccounts(settings.accounts, [tx.account, tx.toAccount])
  const ok = myr !== null && myr > 0 && (!needsCat || !!f.category) && (f.type !== 'transfer' || (!!f.toAccount && f.toAccount !== f.account))

  function setType(type: TxType) {
    const nextCats = type === 'income' ? settings.incomeCats : settings.expenseCats
    set({
      type,
      category: type === 'transfer' || !nextCats.some((c) => c.name === f.category) ? null : f.category,
      currency: type === 'transfer' ? 'MYR' : f.currency,
      toAccount: type === 'transfer' ? f.toAccount : null,
    })
  }

  function setCurrency(currency: Currency) {
    if (currency === f.currency) return
    set({ currency })
    setRateText(rateFor(currency, tx, settings.lastRates))
  }

  function newCategory() {
    const text = prompt('新分类：先输入一个 emoji 再输入名称，比如 🐶宠物')?.trim()
    if (!text) return
    const emoji = firstEmoji(text)
    const name = (emoji && text.startsWith(emoji) ? text.slice(emoji.length) : text).trim()
    if (!name || cats.some((c) => c.name === name)) return
    saveFinanceSettings({ [f.type === 'income' ? 'incomeCats' : 'expenseCats']: [...cats, { name, emoji: emoji ?? '📦' }] })
    set({ category: name })
  }

  function save() {
    if (!ok) return
    const saved: Tx = { ...f, amount: myr!, original: foreign ? typed : null, rate: foreign ? rate : null, note: f.note.trim(), createdAt: f.createdAt || Date.now() }
    saveTx(saved, tx.id ? tx : undefined)
    const lastRates = nextLastRates(tx, saved, settings.lastRates)
    if (lastRates) saveFinanceSettings({ lastRates })
    onClose()
  }

  function remove() {
    if (!confirm('删除这一笔？删除后找不回来。')) return
    deleteTx(tx)
    onClose()
  }

  const accountChips = (value: string | null, onPick: (id: string) => void) => (
    <div className="flex flex-wrap gap-2">
      {accounts.map((a) => (
        <button key={a.id} className={chip(value === a.id)} onClick={() => onPick(a.id)}>{a.emoji} {a.name}</button>
      ))}
    </div>
  )

  // 调整余额是在账户里算出来的，只能看、写备注或删除
  if (tx.type === 'adjust') {
    return (
      <Sheet title="调整余额" onClose={onClose}>
        <p className="font-serif text-4xl">{formatMoney(tx.amount)}</p>
        <Field name="备注">
          <input className={input} value={f.note} onChange={(e) => set({ note: e.target.value })} />
        </Field>
        <div className="mt-6 flex items-center justify-between">
          <button className="text-sm text-muted" onClick={remove}>删除</button>
          <button className={btn} onClick={() => { saveTx({ ...f, note: f.note.trim() }, tx); onClose() }}>保存</button>
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet onClose={onClose}>
      <div className="flex flex-wrap gap-2">
        {TYPES.map(([t, name]) => (
          <button key={t} className={chip(f.type === t)} onClick={() => setType(t)}>{name}</button>
        ))}
      </div>

      {f.type !== 'transfer' && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {CURRENCIES.map(([c, name]) => (
            <button key={c} className={chip(f.currency === c) + ' px-2.5! py-1! text-xs'} onClick={() => setCurrency(c)}>{name}</button>
          ))}
        </div>
      )}

      <div className="mt-3 flex items-baseline gap-2 border-b-2 border-lav px-1 pb-1">
        <span className="text-lg text-muted">{SYMBOL[f.currency]}</span>
        <input
          autoFocus={!tx.id}
          className="min-w-0 flex-1 bg-transparent font-serif text-5xl outline-none"
          inputMode="decimal"
          placeholder="0.00"
          value={amountText}
          onChange={(e) => setAmountText(e.target.value)}
        />
        {foreign && myr !== null && <span className="shrink-0 tabular-nums">≈ {formatMoney(myr)}</span>}
      </div>
      {amountText && typed === null && <p className="mt-1 text-xs text-[#b4474f]">金额格式不对，最多两位小数</p>}
      {foreign && (
        <p className="mt-2 flex items-center gap-1.5 text-sm text-muted">
          汇率 1 {f.currency} =
          <input className="w-20 rounded-lg border border-line bg-white/70 px-2 py-1 text-ink" inputMode="decimal" value={rateText} onChange={(e) => setRateText(e.target.value)} />
          RM{settings.lastRates[f.currency] && '（自动带出上次用的）'}
        </p>
      )}

      {needsCat && (
        <Field name="分类">
          <div className="grid grid-cols-5 gap-1.5">
            {cats.map((c) => (
              <button
                key={c.name}
                className={`flex flex-col items-center gap-0.5 rounded-2xl py-1.5 text-[11px] ${f.category === c.name ? 'bg-lav-soft text-lav-deep outline-2 outline-lav' : 'text-muted'}`}
                onClick={() => set({ category: c.name })}
              >
                <span className="text-xl">{c.emoji}</span>
                {c.name}
              </button>
            ))}
            <button className="flex flex-col items-center gap-0.5 rounded-2xl py-1.5 text-[11px] text-muted" onClick={newCategory}>
              <span className="text-xl">＋</span>新分类
            </button>
          </div>
        </Field>
      )}

      {f.type === 'transfer' ? (
        <>
          <Field name="从">{accountChips(f.account, (account) => set({ account }))}</Field>
          <Field name="到">{accountChips(f.toAccount, (toAccount) => set({ toAccount }))}</Field>
        </>
      ) : (
        <Field name="账户">{accountChips(f.account, (account) => set({ account }))}</Field>
      )}

      <Field name="日期">
        <div className="flex flex-wrap gap-2">
          <button className={chip(f.date === today)} onClick={() => set({ date: today })}>今天</button>
          <button className={chip(f.date === addDays(today, -1))} onClick={() => set({ date: addDays(today, -1) })}>昨天</button>
          <DatePick value={f.date} on={f.date !== today && f.date !== addDays(today, -1)} today={today} onPick={(date) => set({ date })} />
        </div>
      </Field>

      <Field name="备注">
        <input className={input} value={f.note} onChange={(e) => set({ note: e.target.value })} placeholder="比如：午餐 菜饭" />
      </Field>

      <div className="mt-6 flex items-center gap-4">
        {tx.id && <button className="text-sm text-muted" onClick={remove}>删除</button>}
        <button className={btn + ' flex-1'} disabled={!ok} onClick={save}>保存</button>
      </div>
    </Sheet>
  )
}
