import { useState } from 'react'
import { daysInMonth, dow, shiftMonth } from '../lib/dates'
import { monthRecap, MOODS, yearRecap } from '../lib/journal'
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
      {mode === 'month' ? <Month entries={entries} month={month} today={today} onPhoto={onPhoto} /> : <Year entries={entries} year={year} thisMonth={thisMonth} onOpen={openMonth} />}
    </>
  )
}

function Month({ entries, month, today, onPhoto }: { entries: Entry[]; month: string; today: string; onPhoto: (ids: string[], start: number) => void }) {
  const r = monthRecap(entries, month)
  const lead = (dow(`${month}-01`) + 6) % 7 // 周一开头
  const n = daysInMonth(month)
  const most = Math.max(1, ...r.moodCounts)
  const ids = r.photos.map((p) => p.id)

  return (
    <>
      <div className="mt-4 grid grid-cols-3 gap-2">
        {([['篇数', r.count], ['写了几天', r.days], ['照片', r.photos.length]] as const).map(([name, v]) => (
          <div key={name} className={card + ' px-3 py-3'}>
            <p className={label}>{name}</p>
            <p className="mt-0.5 font-serif text-2xl">{v}</p>
          </div>
        ))}
      </div>

      <div className={card + ' mt-3 p-4'}>
        <p className={label}>每天的心情</p>
        <div className="mt-3 grid grid-cols-7 gap-1 text-center">
          {['一', '二', '三', '四', '五', '六', '日'].map((d) => <span key={d} className="text-[10px] text-muted">{d}</span>)}
          {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
          {Array.from({ length: n }, (_, i) => {
            const date = `${month}-${String(i + 1).padStart(2, '0')}`
            const m = r.moodByDay[date]
            return (
              <span key={date} title={m ? `${i + 1}日 ${MOODS[m - 1].name}` : undefined} aria-label={m ? `${i + 1}日 ${MOODS[m - 1].name}` : `${i + 1}日`} className={`grid aspect-square place-items-center rounded-lg ${date > today ? '' : 'bg-line/50'}`}>
                {m ? <span className="text-lg">{MOODS[m - 1].emoji}</span> : <span className="text-[10px] text-muted">{i + 1}</span>}
              </span>
            )
          })}
        </div>
      </div>

      <div className={card + ' mt-3 p-4'}>
        <p className={label}>心情分布</p>
        <div className="mt-3 space-y-1.5">
          {MOODS.map((m, i) => (
            <div key={m.name} className="grid grid-cols-[4.5rem_1fr_1.5rem] items-center gap-2 text-sm">
              <span>{m.emoji} {m.name}</span>
              <span className="h-2.5">
                {r.moodCounts[i] > 0 && <span className="block h-full rounded-r bg-lav-deep" style={{ width: `${(r.moodCounts[i] / most) * 100}%` }} />}
              </span>
              <span className="text-right tabular-nums text-muted">{r.moodCounts[i]}</span>
            </div>
          ))}
        </div>
        {r.topTags.length > 0 && (
          <>
            <p className={label + ' mt-4'}>最常用的标签</p>
            <p className="mt-1.5 flex flex-wrap gap-3 text-sm text-lav-deep">{r.topTags.map((t) => <span key={t.tag}>#{t.tag} {t.count}</span>)}</p>
          </>
        )}
      </div>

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
          {m.photo ? <Thumb id={m.photo.id} size={56} /> : <span className="grid size-14 place-items-center text-2xl">{m.mood ? MOODS[m.mood - 1].emoji : ''}</span>}
          <span className="text-xs text-muted">{m.count ? `${m.count} 篇` : '—'}{m.photo && m.mood ? ` ${MOODS[m.mood - 1].emoji}` : ''}</span>
        </button>
      ))}
    </div>
  )
}
