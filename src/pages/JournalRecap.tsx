import { useState } from 'react'
import { shiftMonth } from '../lib/dates'
import { monthRecap, yearRecap } from '../lib/journal'
import type { Entry } from '../types'
import { card, chip, label } from '../ui'
import { Thumb } from './Photos'

// 回顾：没写的日子只显示日期数字，不标成「漏了」
export default function JournalRecap({ entries, today, onPhoto }: { entries: Entry[]; today: string; onPhoto: (ids: string[], start: number) => void }) {
  const [mode, setMode] = useState<'month' | 'year'>('month')
  // 往前几个月 / 几年，跟着今天走；按月、按年各记各的，切换时不会跳回今年
  const [monthBack, setMonthBack] = useState(0)
  const [yearBack, setYearBack] = useState(0)
  const back = mode === 'month' ? monthBack : yearBack
  const setBack = mode === 'month' ? setMonthBack : setYearBack
  const thisMonth = today.slice(0, 7)
  const month = shiftMonth(thisMonth, -monthBack)
  const year = Number(today.slice(0, 4)) - yearBack

  function openMonth(m: string) {
    setMode('month')
    setMonthBack((Number(thisMonth.slice(0, 4)) - Number(m.slice(0, 4))) * 12 + Number(thisMonth.slice(5)) - Number(m.slice(5)))
  }

  const switcher = (
    <span className="ml-auto flex items-center gap-1 text-sm text-muted">
      <button aria-label="往前" className="px-2" onClick={() => setBack(back + 1)}>‹</button>
      {mode === 'month' ? `${month.slice(0, 4)}年${Number(month.slice(5))}月` : `${year}年`}
      <button aria-label="往后" className="px-2 disabled:opacity-30" disabled={back === 0} onClick={() => setBack(back - 1)}>›</button>
    </span>
  )

  return (
    <>
      <div className="mt-3 flex items-center gap-2">
        <button className={chip(mode === 'month') + ' px-3! py-1! text-sm'} onClick={() => setMode('month')}>按月</button>
        <button className={chip(mode === 'year') + ' px-3! py-1! text-sm'} onClick={() => { setMode('year'); setYearBack(Number(today.slice(0, 4)) - Number(month.slice(0, 4))) }}>按年</button>
        {switcher}
      </div>
      {mode === 'month' ? <Month entries={entries} month={month} onPhoto={onPhoto} /> : <Year entries={entries} year={year} thisMonth={thisMonth} onOpen={openMonth} />}
    </>
  )
}

function Month({ entries, month, onPhoto }: { entries: Entry[]; month: string; onPhoto: (ids: string[], start: number) => void }) {
  const r = monthRecap(entries, month)
  const ids = r.photos.map((p) => p.id)

  return (
    <>
      <div className="mt-4 grid grid-cols-3 gap-2">
        {([['篇数', r.count], ['写了几天', r.days], ['照片', r.photos.length]] as const).map(([name, v]) => (
          <div key={name} className={card + ' px-3 py-3'}>
            <p className={label}>{name}</p>
            <p className="mt-0.5 font-title text-2xl">{v}</p>
          </div>
        ))}
      </div>

      {r.topTags.length > 0 && (
        <div className={card + ' mt-3 p-4'}>
          <p className={label}>最常用的标签</p>
          <p className="mt-1.5 flex flex-wrap gap-3 text-sm text-lav-deep">{r.topTags.map((t) => <span key={t.tag}>#{t.tag} {t.count}</span>)}</p>
        </div>
      )}
      <p className="mt-4 text-center text-xs text-muted">心情日历和心情分布在「健康 → 趋势」里</p>

      {ids.length > 0 && (
        <div className={card + ' mt-3 p-4'}>
          <p className={label}>这个月的照片</p>
          <div className="mt-3 grid grid-cols-4 gap-1.5">
            {ids.map((id, i) => <Thumb key={id} id={id} size="100%" onClick={() => onPhoto(ids, i)} />)}
          </div>
        </div>
      )}
      {r.count === 0 && <p className="mt-6 text-center text-sm text-muted">这个月还没有日记</p>}
    </>
  )
}

function Year({ entries, year, thisMonth, onOpen }: { entries: Entry[]; year: number; thisMonth: string; onOpen: (month: string) => void }) {
  const months = yearRecap(entries, year)
  return (
    <div className="mt-4 grid grid-cols-3 gap-2">
      {months.map((m) => (
        <button key={m.month} disabled={m.month > thisMonth} className={card + ' flex flex-col items-center gap-1 px-2 py-3 disabled:opacity-40'} onClick={() => onOpen(m.month)}>
          <span className="text-sm">{Number(m.month.slice(5))}月</span>
          {m.photo ? <Thumb id={m.photo.id} size={56} /> : <span className="size-14" />}
          <span className="text-xs text-muted">{m.count ? `${m.count} 篇` : '—'}</span>
        </button>
      ))}
    </div>
  )
}
