import { useState, type ReactNode } from 'react'
import { accountTotals, balances, formatMoney, parseMoney } from '../lib/finance'
import { firstEmoji } from '../lib/habits'
import { deleteBill, newId, saveBill, saveFinanceSettings, saveTx, useBills } from '../store'
import type { Account, Bill, FinanceSettings, Tx } from '../types'
import { btn, card, chip, input, label, Section, Sheet } from '../ui'
import { TxRow } from './Finance'
import { blankTx } from './TxSheet'

function Field({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="mt-4">
      <p className={label + ' mb-2'}>{name}</p>
      {children}
    </div>
  )
}

// 可以带负号的金额（信用卡欠款）
function parseSigned(s: string) {
  const t = s.trim()
  const v = parseMoney(t.replace(/^-/, ''))
  return v === null ? null : t.startsWith('-') ? -v : v
}

// 输入框里打一个 emoji 就换成它（取最后打的那个）
function EmojiInput({ value, onChange }: { value: string; onChange: (e: string) => void }) {
  return (
    <input
      aria-label="emoji"
      className="size-14 shrink-0 rounded-full bg-lav-soft text-center text-2xl outline-none"
      value={value}
      onChange={(e) => {
        const all = [...new Intl.Segmenter().segment(e.target.value)].map((g) => g.segment).filter((g) => firstEmoji(g))
        if (all.length) onChange(all[all.length - 1])
      }}
    />
  )
}

function AccountSheet({ account, balance, txs, settings, today, onClose, onEditTx }: {
  account: Account | null; balance: number; txs: Tx[]; settings: FinanceSettings; today: string; onClose: () => void; onEditTx: (t: Tx) => void
}) {
  const [f, setF] = useState<Account>(account ?? { id: '', name: '', emoji: '💳', kind: 'daily', opening: 0, archived: false })
  const [openingText, setOpeningText] = useState(account ? String(account.opening / 100) : '')
  const [actualText, setActualText] = useState('')
  const set = (p: Partial<Account>) => setF({ ...f, ...p })
  const opening = openingText.trim() === '' ? 0 : parseSigned(openingText)
  const actual = parseSigned(actualText)
  const ok = !!f.name.trim() && opening !== null
  const mine = txs.filter((t) => t.account === f.id || t.toAccount === f.id).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt).slice(0, 50)

  function save() {
    if (!ok) return
    const a = { ...f, name: f.name.trim(), opening: opening! }
    const accounts = account ? settings.accounts.map((x) => (x.id === a.id ? a : x)) : [...settings.accounts, { ...a, id: newId() }]
    saveFinanceSettings({ accounts })
    onClose()
  }

  // 调整余额：今天记一笔调整，金额 = 实际 − 现在算出来的
  function adjust() {
    if (actual === null || actual === balance) return
    saveTx({ ...blankTx(settings, today), type: 'adjust', amount: actual - balance, account: f.id, note: '调整余额', createdAt: Date.now() })
    setActualText('')
  }

  return (
    <Sheet title={account ? '账户' : '新账户'} onClose={onClose}>
      <div className="flex items-center gap-3">
        <EmojiInput value={f.emoji} onChange={(emoji) => set({ emoji })} />
        <input className={input} value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="名称，比如 Maybank 储蓄卡" />
      </div>
      <Field name="类型">
        <div className="flex gap-2">
          <button className={chip(f.kind === 'daily')} onClick={() => set({ kind: 'daily' })}>日常</button>
          <button className={chip(f.kind === 'saving')} onClick={() => set({ kind: 'saving' })}>储蓄</button>
        </div>
      </Field>
      <Field name="开始余额">
        <div className="flex items-center gap-2">
          <span className="text-muted">RM</span>
          <input className={input} inputMode="decimal" value={openingText} onChange={(e) => setOpeningText(e.target.value)} placeholder="0（信用卡欠款写负数，比如 -1200）" />
        </div>
      </Field>

      {account && (
        <>
          <Field name={`现在余额 ${formatMoney(balance)}`}>
            <div className="flex items-center gap-2">
              <span className="text-muted">RM</span>
              <input className={input} inputMode="decimal" value={actualText} onChange={(e) => setActualText(e.target.value)} placeholder="实际是多少" />
              <button className={chip(false) + ' shrink-0'} disabled={actual === null} onClick={adjust}>调整余额</button>
            </div>
            <p className="mt-1 text-xs text-muted">对不上时填实际金额；会记一笔「调整余额」，不算收入也不算支出。</p>
          </Field>
          {mine.length > 0 && (
            <Section title="最近的账">
              {mine.map((t) => <TxRow key={t.id} t={t} settings={settings} onOpen={() => onEditTx(t)} />)}
            </Section>
          )}
        </>
      )}

      <div className="mt-6 flex items-center gap-4">
        {account && (
          <button className="text-sm text-muted" onClick={() => { saveFinanceSettings({ accounts: settings.accounts.map((x) => (x.id === f.id ? { ...x, archived: !x.archived } : x)) }); onClose() }}>
            {account.archived ? '取消归档' : '归档'}
          </button>
        )}
        <button className={btn + ' flex-1'} disabled={!ok} onClick={save}>保存</button>
      </div>
    </Sheet>
  )
}

function repeatText(b: Bill) {
  return b.repeat.type === 'monthly' ? `每月 ${b.repeat.day} 号` : `每年 ${b.repeat.month}月${b.repeat.day}日`
}

function BillSheet({ bill, settings, onClose }: { bill: Bill | null; settings: FinanceSettings; onClose: () => void }) {
  const [f, setF] = useState<Bill>(bill ?? { id: '', name: '', emoji: '🧾', amount: 0, category: '', account: settings.accounts.find((a) => !a.archived)?.id ?? 'cash', repeat: { type: 'monthly', day: 1 }, createdAt: 0 })
  const [amountText, setAmountText] = useState(bill ? String(bill.amount / 100) : '')
  const set = (p: Partial<Bill>) => setF({ ...f, ...p })
  const amount = parseMoney(amountText)
  const r = f.repeat
  const dayOk = r.day >= 1 && r.day <= 31 && (r.type === 'monthly' || (r.month >= 1 && r.month <= 12))
  const ok = !!f.name.trim() && !!amount && !!f.category && dayOk

  function save() {
    if (!ok) return
    saveBill({ ...f, name: f.name.trim(), amount: amount!, createdAt: f.createdAt || Date.now() })
    onClose()
  }

  const num = (value: number, onChange: (n: number) => void, w = 'w-16') => (
    <span className={w + ' shrink-0'}>
      <input className={input + ' px-2 text-center'} inputMode="numeric" value={value || ''} onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, '')) || 0)} />
    </span>
  )

  return (
    <Sheet title={bill ? '固定支出' : '新固定支出'} onClose={onClose}>
      <div className="flex items-center gap-3">
        <EmojiInput value={f.emoji} onChange={(emoji) => set({ emoji })} />
        <input className={input} value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="名称，比如 房租" />
      </div>
      <Field name="金额">
        <div className="flex items-center gap-2">
          <span className="text-muted">RM</span>
          <input className={input} inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} />
        </div>
      </Field>
      <Field name="什么时候付">
        <div className="flex gap-2">
          <button className={chip(r.type === 'monthly')} onClick={() => set({ repeat: { type: 'monthly', day: r.day } })}>每月</button>
          <button className={chip(r.type === 'yearly')} onClick={() => set({ repeat: { type: 'yearly', month: 1, day: r.day } })}>每年</button>
        </div>
        <div className="mt-3 flex items-center gap-2 text-muted">
          {r.type === 'yearly' && <>{num(r.month, (month) => set({ repeat: { ...r, month } }))}月</>}
          {num(r.day, (day) => set({ repeat: { ...r, day } }))}
          {r.type === 'monthly' ? '号（这个月没有这天就算月底）' : '日'}
        </div>
      </Field>
      <Field name="分类">
        <div className="flex flex-wrap gap-2">
          {settings.expenseCats.map((c) => (
            <button key={c.name} className={chip(f.category === c.name)} onClick={() => set({ category: c.name })}>{c.emoji} {c.name}</button>
          ))}
        </div>
      </Field>
      <Field name="从哪个账户付">
        <div className="flex flex-wrap gap-2">
          {settings.accounts.filter((a) => !a.archived || a.id === f.account).map((a) => (
            <button key={a.id} className={chip(f.account === a.id)} onClick={() => set({ account: a.id })}>{a.emoji} {a.name}</button>
          ))}
        </div>
      </Field>
      <div className="mt-6 flex items-center gap-4">
        {bill && <button className="text-sm text-muted" onClick={() => { if (confirm('删除这个固定支出？以前记过的账不受影响。')) { deleteBill(bill.id); onClose() } }}>删除</button>}
        <button className={btn + ' flex-1'} disabled={!ok} onClick={save}>保存</button>
      </div>
    </Sheet>
  )
}

export default function Accounts({ txs, settings, today, onEditTx }: { txs: Tx[]; settings: FinanceSettings; today: string; onEditTx: (t: Tx) => void }) {
  const bills = useBills() ?? []
  const [open, setOpen] = useState<Account | 'new' | null>(null)
  const [bill, setBill] = useState<Bill | 'new' | null>(null)
  const bal = balances(settings.accounts, txs)
  const tot = accountTotals(settings.accounts, bal)
  const accName = (id: string) => settings.accounts.find((a) => a.id === id)?.name ?? ''

  const row = (a: Account) => (
    <li key={a.id}>
      <button className="flex w-full items-center gap-3 py-3 text-left" onClick={() => setOpen(a)}>
        <span className={`grid size-9 shrink-0 place-items-center rounded-full bg-lav-soft text-lg ${a.archived ? 'opacity-50' : ''}`}>{a.emoji}</span>
        <span className="min-w-0 flex-1 truncate">{a.name}</span>
        <span className={`shrink-0 tabular-nums ${bal[a.id] < 0 ? 'text-[#b4474f]' : ''}`}>{formatMoney(bal[a.id] ?? 0)}</span>
      </button>
    </li>
  )
  const group = (title: string, list: Account[]) => list.length > 0 && <Section title={title}>{list.map(row)}</Section>

  return (
    <>
      <div className={card + ' mt-5 grid grid-cols-3 gap-2 px-4 py-4 text-center'}>
        {([['日常可用', tot.daily], ['储蓄', tot.saving], ['总共', tot.total]] as const).map(([name, v]) => (
          <div key={name}>
            <p className={label}>{name}</p>
            <p className={`mt-1 whitespace-nowrap font-serif text-xl tabular-nums ${v < 0 ? 'text-[#b4474f]' : ''}`}>
              {v < 0 && '-'}RM {Math.round(Math.abs(v) / 100).toLocaleString('en-US')}
            </p>
          </div>
        ))}
      </div>

      {group('日常', settings.accounts.filter((a) => !a.archived && a.kind === 'daily'))}
      {group('储蓄', settings.accounts.filter((a) => !a.archived && a.kind === 'saving'))}
      {group('已归档', settings.accounts.filter((a) => a.archived))}
      <button className={card + ' mt-4 block w-full py-3 text-center text-lav-deep'} onClick={() => setOpen('new')}>＋ 新账户</button>

      <Section title="固定支出" right={<button className="text-lav-deep" onClick={() => setBill('new')}>＋</button>}>
        {bills.length ? (
          bills.map((b) => (
            <li key={b.id}>
              <button className="flex w-full items-center gap-3 py-3 text-left" onClick={() => setBill(b)}>
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-lav-soft text-lg">{b.emoji}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{b.name}</span>
                  <span className="mt-0.5 block truncate text-xs text-muted">{repeatText(b)} · {accName(b.account)}</span>
                </span>
                <span className="shrink-0 tabular-nums">{formatMoney(b.amount)}</span>
              </button>
            </li>
          ))
        ) : (
          <li className="py-4 text-center text-sm text-muted">房租、订阅这类每月 / 每年要付的，加在这里，快到期时明细里会提醒</li>
        )}
      </Section>

      {open && (
        <AccountSheet
          key={open === 'new' ? 'new' : open.id}
          account={open === 'new' ? null : open}
          balance={open === 'new' ? 0 : (bal[open.id] ?? 0)}
          txs={txs}
          settings={settings}
          today={today}
          onClose={() => setOpen(null)}
          onEditTx={onEditTx}
        />
      )}
      {bill && <BillSheet key={bill === 'new' ? 'new' : bill.id} bill={bill === 'new' ? null : bill} settings={settings} onClose={() => setBill(null)} />}
    </>
  )
}
