import { useState } from 'react'
import { dateLabel, fromISO, weekday } from '../lib/dates'
import { MOODS, onThisDay, photoBytes, searchEntries, tagSuggestions, TYPES } from '../lib/journal'
import { moodsByDate } from '../lib/wellness'
import { deleteEntry, useEntries, useWellDays } from '../store'
import type { Entry, Mood } from '../types'
import { btn, card, chip, label, Sheet, useToday } from '../ui'
import EntrySheet, { blankEntry } from './EntrySheet'
import JournalRecap from './JournalRecap'
import { PhotoViewer, Thumb } from './Photos'

type Tab = 'list' | 'otd' | 'recap'

export const fullDate = (s: string) => `${s.slice(0, 4)}年${Number(s.slice(5, 7))}月${Number(s.slice(8))}日`
const typeName = (e: Entry) => TYPES.find(([t]) => t === e.type)?.[1]

function Body({ e, clamp }: { e: Entry; clamp?: boolean }) {
  if (e.type === 'gratitude') {
    const items = e.items.filter((s) => s.trim())
    return <ol className="mt-1 space-y-0.5 text-sm leading-relaxed">{items.map((s, i) => <li key={i}>{i + 1}. {s}</li>)}</ol>
  }
  if (!e.body.trim()) return null
  return <p className={`mt-1 text-sm leading-relaxed whitespace-pre-wrap ${clamp ? 'line-clamp-3' : ''}`}>{e.body}</p>
}

// mood 是那天的心情（来自身心健康，见 dayMood）
export function EntryCard({ e, mood, today, years, onOpen, onPhoto }: { e: Entry; mood: Mood | null; today: string; years?: number; onOpen: () => void; onPhoto: (i: number) => void }) {
  return (
    <div role="button" tabIndex={0} className={card + ' mt-3 block w-full cursor-pointer px-4 py-3.5 text-left'} onClick={onOpen} onKeyDown={(k) => k.key === 'Enter' && onOpen()}>
      <div className="flex items-center gap-2 text-xs text-muted">
        {years ? <span className="font-serif text-2xl text-ink">{years} 年前</span> : null}
        {mood && <span className="text-lg" title={MOODS[mood - 1].name}>{MOODS[mood - 1].emoji}</span>}
        <span>{years ? `${fullDate(e.date)} ${weekday(e.date)}` : `${dateLabel(e.date, today) === '今天' ? '今天 · ' : ''}${Number(e.date.slice(5, 7))}月${Number(e.date.slice(8))}日 ${weekday(e.date)}`}</span>
        {e.type !== 'diary' && <span className="rounded-full bg-lav-soft px-2 py-0.5 text-[11px] text-lav-deep">{typeName(e)}</span>}
        {e.place && <span className="ml-auto truncate">📍 {e.place}</span>}
      </div>
      {e.title && <h3 className="mt-1.5 font-serif text-xl">{e.title}</h3>}
      <Body e={e} clamp />
      {e.photos.length > 0 && (
        // 那年今天的照片大一点，用 4 格平分，4 张也不会超出手机屏幕
        <div className={years ? 'mt-2.5 grid grid-cols-4 gap-1.5' : 'mt-2.5 flex gap-1.5'}>
          {e.photos.map((p, i) => <Thumb key={p.id} id={p.id} size={years ? '100%' : 68} onClick={() => onPhoto(i)} />)}
        </div>
      )}
      {e.tags.length > 0 && <p className="mt-2 flex flex-wrap gap-2 text-xs text-lav-deep">{e.tags.map((t) => <span key={t}>#{t}</span>)}</p>}
    </div>
  )
}

function EntryView({ e, mood, onEdit, onClose, onPhoto }: { e: Entry; mood: Mood | null; onEdit: () => void; onClose: () => void; onPhoto: (i: number) => void }) {
  return (
    <Sheet onClose={onClose}>
      <div className="flex items-center gap-2 text-sm text-muted">
        {mood && <span className="text-2xl">{MOODS[mood - 1].emoji}</span>}
        <span>{fullDate(e.date)} {weekday(e.date)}</span>
        {e.type !== 'diary' && <span className="rounded-full bg-lav-soft px-2 py-0.5 text-xs text-lav-deep">{typeName(e)}</span>}
      </div>
      {e.title && <h2 className="mt-2 font-serif text-3xl">{e.title}</h2>}
      <div className="mt-2 text-base"><Body e={e} /></div>
      {e.photos.length > 0 && (
        <div className="mt-4 grid grid-cols-2 gap-2">
          {e.photos.map((p, i) => <Thumb key={p.id} id={p.id} size="100%" onClick={() => onPhoto(i)} />)}
        </div>
      )}
      {(e.tags.length > 0 || e.place) && (
        <p className="mt-3 flex flex-wrap gap-2 text-sm text-lav-deep">
          {e.tags.map((t) => <span key={t}>#{t}</span>)}
          {e.place && <span className="text-muted">📍 {e.place}</span>}
        </p>
      )}
      <div className="mt-4 flex items-center gap-4">
        <button className="text-sm text-muted" onClick={() => { if (confirm('删除这篇日记和它的照片？删除后找不回来。')) { deleteEntry(e); onClose() } }}>删除</button>
        <button className={btn + ' flex-1'} onClick={onEdit}>编辑</button>
      </div>
    </Sheet>
  )
}

// 「更多」里显示照片大概用了多少空间
export function PhotoUsage() {
  const entries = useEntries()
  if (!entries) return null
  const mb = photoBytes(entries) / 1024 / 1024
  return <p className="text-sm text-muted">日记照片约 {mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB（免费空间约 1 GB）</p>
}

export default function Journal() {
  const entries = useEntries()
  const days = useWellDays()
  const today = useToday()
  const [tab, setTab] = useState<Tab>('list')
  const [text, setText] = useState('')
  const [mood, setMood] = useState<Mood | null>(null)
  const [tag, setTag] = useState<string | null>(null)
  const [filters, setFilters] = useState(false)
  const [writing, setWriting] = useState<Entry | null>(null)
  const [viewing, setViewing] = useState<string | null>(null)
  const [viewer, setViewer] = useState<{ ids: string[]; start: number } | null>(null)
  const [shown, setShown] = useState(3) // 先显示最近 3 个月，照片小图不用一次全部下载

  if (!entries || !days) return <p className="pt-24 text-center text-muted">载入中…</p>
  const byDate = moodsByDate(days, entries) // 每天的心情一次算好，筛选时不用每篇都重算
  const moodOf = (d: string) => byDate[d] ?? null
  const otd = onThisDay(entries, today)
  const searching = !!text.trim() || mood !== null || tag !== null
  const list = searchEntries(entries, { text, mood, tag }, moodOf)
  const months = new Map<string, Entry[]>()
  for (const e of list) months.set(e.date.slice(0, 7), [...(months.get(e.date.slice(0, 7)) ?? []), e])
  const viewed = entries.find((e) => e.id === viewing)
  const photo = (e: Entry) => (i: number) => setViewer({ ids: e.photos.map((p) => p.id), start: i })
  const cardOf = (e: Entry, years?: number) => <EntryCard key={e.id} e={e} mood={moodOf(e.date)} today={today} years={years} onOpen={() => setViewing(e.id)} onPhoto={photo(e)} />
  const empty = (s: string) => <p className="mt-10 text-center font-serif text-xl text-muted">{s}</p>
  const d = fromISO(today)

  return (
    <>
      <header className="pt-10">
        <p className={label}>{tab === 'otd' ? `ON THIS DAY · ${d.getMonth() + 1}月${d.getDate()}日` : 'JOURNAL'}</p>
        <h1 className="mt-1 font-serif text-5xl">{tab === 'otd' ? '那年今天' : tab === 'recap' ? '回顾' : '日记'}</h1>
      </header>

      <nav className="mt-5 flex gap-2 py-2">
        <button className={chip(tab === 'list')} onClick={() => setTab('list')}>日记</button>
        <button className={chip(tab === 'otd')} onClick={() => setTab('otd')}>
          那年今天{otd.length > 0 && <span className="ml-1.5 opacity-70">{otd.length}</span>}
        </button>
        <button className={chip(tab === 'recap')} onClick={() => setTab('recap')}>回顾</button>
      </nav>

      {tab === 'list' && (
        <>
          <div className={card + ' mt-3 px-4 py-2.5'}>
            <div className="flex items-center gap-2">
              <span className="text-muted">🔍</span>
              <input className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted" value={text} onChange={(e) => setText(e.target.value)} placeholder="搜文字、标签、地点…" />
              <button className={`shrink-0 text-sm ${filters || mood || tag ? 'text-lav-deep' : 'text-muted'}`} onClick={() => setFilters(!filters)}>
                {mood ? MOODS[mood - 1].emoji : '心情'}{tag ? ` #${tag}` : ''} ▾
              </button>
            </div>
            {filters && (
              <div className="mt-2.5 border-t border-line pt-2.5">
                <div className="flex flex-wrap gap-1.5">
                  {MOODS.map((m, i) => (
                    <button key={m.name} aria-pressed={mood === i + 1} className={chip(mood === i + 1) + ' px-3! py-1! text-xs'} onClick={() => setMood(mood === i + 1 ? null : ((i + 1) as Mood))}>
                      {m.emoji} {m.name}
                    </button>
                  ))}
                </div>
                {(tagSuggestions(entries).length > 0 || tag) && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {/* 选中的标签一直显示，才能再点一下取消 */}
                    {[...new Set([...(tag ? [tag] : []), ...tagSuggestions(entries).slice(0, 12)])].map((t) => (
                      <button key={t} className={chip(tag === t) + ' px-3! py-1! text-xs'} onClick={() => setTag(tag === t ? null : t)}>#{t}</button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <button className="mt-3 w-full rounded-full bg-lav-deep py-3 text-white active:opacity-80" onClick={() => setWriting(blankEntry(today))}>✎ 写日记</button>

          {searching && <p className="mt-5 px-1 text-sm text-muted">找到 {list.length} 篇</p>}
          {list.length
            ? [...months].slice(0, shown).map(([m, es]) => (
                <section key={m}>
                  <h2 className={label + ' mt-6 px-1'}>{Number(m.slice(0, 4))}年{Number(m.slice(5))}月 · {es.length} 篇</h2>
                  {es.map((e) => cardOf(e))}
                </section>
              ))
            : empty(searching ? '没有找到' : '还没有日记，写下今天的一件小事吧')}
          {months.size > shown && (
            <button className="mt-5 block w-full text-center text-sm text-muted" onClick={() => setShown(shown + 6)}>显示更早的日记</button>
          )}
        </>
      )}

      {tab === 'otd' && (otd.length ? otd.map(({ entry, years }) => cardOf(entry, years)) : empty('往年的今天还没有日记'))}

      {tab === 'recap' && <JournalRecap entries={entries} today={today} onPhoto={(ids, start) => setViewer({ ids, start })} />}

      {viewed && (
        <EntryView e={viewed} mood={moodOf(viewed.date)} onClose={() => setViewing(null)} onPhoto={photo(viewed)} onEdit={() => { setWriting(viewed); setViewing(null) }} />
      )}
      {writing && <EntrySheet key={writing.id || 'new'} entry={writing} entries={entries} today={today} onClose={() => setWriting(null)} />}
      {viewer && <PhotoViewer ids={viewer.ids} start={viewer.start} onClose={() => setViewer(null)} />}
    </>
  )
}

