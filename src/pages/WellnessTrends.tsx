import { useState, type ReactNode } from 'react'
import { dow, fromISO, weekday } from '../lib/dates'
import { ruleOn } from '../lib/habits'
import { MOODS } from '../lib/journal'
import { average, ENERGY, formatDuration, lastDays, moodsByDate, sleepMinutes, sopStats, STRESS, symptomDays, waterHabit, weightChange } from '../lib/wellness'
import type { Entry, Habit, Logs, SopRun, WellDay, WellnessSettings } from '../types'
import { card, chip, label } from '../ui'

const COLOR = 'var(--color-lav-deep)' // 每张图只有一组数据，用同一种颜色（跟着主题）
const md = (s: string) => `${fromISO(s).getMonth() + 1}月${fromISO(s).getDate()}日`
const hm = formatDuration

function Panel({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className={card + ' mt-3 px-4 py-3.5'}>
      <h2 className="flex items-center gap-2 font-semibold">{title}<span className="ml-auto text-xs font-normal text-muted">{right}</span></h2>
      {children}
    </section>
  )
}

function Axis({ dates }: { dates: string[] }) {
  return dates.length <= 7 ? (
    <div className="mt-1 flex gap-1 text-center text-[10px] text-muted">{dates.map((d) => <span key={d} className="flex-1">{weekday(d).slice(1)}</span>)}</div>
  ) : (
    <div className="mt-1 flex justify-between text-[10px] text-muted"><span>{md(dates[0])}</span><span>{md(dates[dates.length - 1])}</span></div>
  )
}

// 柱状图：点一根柱子（或鼠标移上去）在下面显示那天的数字
function Bars({ dates, values, max, show, height = 'h-20', faded }: { dates: string[]; values: (number | null)[]; max: number; show: (v: number) => string; height?: string; faded?: (v: number, date: string) => boolean }) {
  const last = values.map((v, i) => (v !== null ? i : -1)).filter((i) => i >= 0).pop() ?? dates.length - 1
  const [picked, setSel] = useState(last)
  const sel = picked < values.length ? picked : last // 换了 7 / 30 天也不会指到不存在的那天
  const v = values[sel]
  return (
    <>
      <div className={`mt-3 flex items-end gap-1 border-b border-line ${height}`}>
        {values.map((x, i) => (
          <button key={dates[i]} aria-label={`${md(dates[i])} ${x === null ? '没有记' : show(x)}`} className={`flex h-full flex-1 items-end rounded-t ${i === sel ? 'bg-lav-soft/60' : ''}`} onMouseEnter={() => setSel(i)} onClick={() => setSel(i)}>
            {x !== null && x > 0 && <span className="w-full rounded-t" style={{ height: `${Math.min(x / max, 1) * 100}%`, background: COLOR, opacity: faded?.(x, dates[i]) ? 0.5 : 1 }} />}
          </button>
        ))}
      </div>
      <Axis dates={dates} />
      <p className="mt-1.5 text-xs">{md(dates[sel])}：{v === null ? '没有记' : show(v)}</p>
    </>
  )
}

// 1–5 档（1 最好）画成圆点，好的在上面
function Dots({ dates, values, names }: { dates: string[]; values: (number | null)[]; names: string[] }) {
  const last = values.map((v, i) => (v !== null ? i : -1)).filter((i) => i >= 0).pop() ?? dates.length - 1
  const [picked, setSel] = useState(last)
  const sel = picked < values.length ? picked : last
  const v = values[sel]
  return (
    <>
      <div className="mt-3 flex h-16 gap-1 border-b border-line">
        {values.map((x, i) => (
          <button key={dates[i]} aria-label={`${md(dates[i])} ${x === null ? '没有记' : names[x - 1]}`} className={`relative h-full flex-1 rounded-t ${i === sel ? 'bg-lav-soft/60' : ''}`} onMouseEnter={() => setSel(i)} onClick={() => setSel(i)}>
            {x !== null && <span className="absolute left-1/2 size-2.5 -translate-x-1/2 rounded-full" style={{ bottom: `${((5 - x) / 4) * 80 + 4}%`, background: COLOR }} />}
          </button>
        ))}
      </div>
      <Axis dates={dates} />
      <p className="mt-1.5 text-xs">{md(dates[sel])}：{v === null ? '没有记' : names[v - 1]}</p>
    </>
  )
}

export default function WellnessTrends({ days, settings, runs, habits, logs, entries, today }: {
  days: Record<string, WellDay>; settings: WellnessSettings; runs: Record<string, Record<string, SopRun>>; habits: Habit[]; logs: Record<string, Logs>; entries: Entry[]; today: string
}) {
  const [n, setN] = useState(7)
  const dates = lastDays(today, n)
  const sleep = dates.map((d) => (days[d] ? sleepMinutes(days[d].sleep) : null))
  const avgSleep = average(sleep)
  const byDate = moodsByDate(days, entries)
  const moods = dates.map((d) => byDate[d] ?? null)
  const moodCounts = MOODS.map((_, i) => moods.filter((m) => m === i + 1).length)
  const topMood = Math.max(...moodCounts) > 0 ? moodCounts.indexOf(Math.max(...moodCounts)) : -1
  const ex = dates.map((d) => days[d]?.exercise.reduce((s, e) => s + e.minutes, 0) ?? 0)
  const water = waterHabit(habits, settings.waterHabitId)
  const symptoms = symptomDays(days, dates)
  const weight = weightChange(days, dates)
  const lead = (dow(dates[0]) + 6) % 7

  return (
    <>
      <div className="mt-3 flex gap-2">
        {[7, 30].map((x) => <button key={x} aria-pressed={n === x} className={chip(n === x) + ' px-3! py-1! text-sm'} onClick={() => setN(x)}>{x} 天</button>)}
      </div>
      {/* 换 7 / 30 天时下面的图重新开始，选中的那天回到最近一天 */}
      <div key={n}>

      <Panel title="🌤️ 心情" right={topMood >= 0 && `${MOODS[topMood].emoji} ${MOODS[topMood].name}最多`}>
        {n === 7 ? (
          <div className="mt-2 flex gap-1 text-center">
            {dates.map((d, i) => (
              <span key={d} className="flex-1" aria-label={`${md(d)} ${moods[i] ? MOODS[moods[i]! - 1].name : '没有记'}`}>
                <span className="block h-7 text-xl">{moods[i] ? MOODS[moods[i]! - 1].emoji : <span className="text-xs text-muted">·</span>}</span>
                <span className="text-[10px] text-muted">{weekday(d).slice(1)}</span>
              </span>
            ))}
          </div>
        ) : (
          <div className="mt-2 grid grid-cols-7 gap-1 text-center">
            {['一', '二', '三', '四', '五', '六', '日'].map((x) => <span key={x} className="text-[10px] text-muted">{x}</span>)}
            {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
            {dates.map((d, i) => (
              <span key={d} aria-label={`${md(d)} ${moods[i] ? MOODS[moods[i]! - 1].name : '没有记'}`} className="grid aspect-square place-items-center rounded-lg bg-line/50">
                {moods[i] ? <span className="text-lg">{MOODS[moods[i]! - 1].emoji}</span> : <span className="text-[10px] text-muted">{fromISO(d).getDate()}</span>}
              </span>
            ))}
          </div>
        )}
        <div className="mt-3 space-y-1">
          {MOODS.map((m, i) => (
            <div key={m.name} className="grid grid-cols-[4.5rem_1fr_1.5rem] items-center gap-2 text-sm">
              <span>{m.emoji} {m.name}</span>
              <span className="h-2.5">{moodCounts[i] > 0 && <span className="block h-full rounded-r" style={{ width: `${(moodCounts[i] / Math.max(...moodCounts)) * 100}%`, background: COLOR }} />}</span>
              <span className="text-right text-muted tabular-nums">{moodCounts[i]}</span>
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="🌙 睡眠" right={avgSleep !== null && `平均 ${hm(avgSleep)}`}>
        <Bars dates={dates} values={sleep} max={Math.max(600, ...sleep.map((x) => x ?? 0))} show={hm} />
      </Panel>

      <Panel title="⚡ 精力"><Dots dates={dates} values={dates.map((d) => days[d]?.energy ?? null)} names={ENERGY} /></Panel>
      <Panel title="😮‍💨 压力"><Dots dates={dates} values={dates.map((d) => days[d]?.stress ?? null)} names={STRESS} /></Panel>

      <Panel title="🏃 运动" right={`共 ${ex.reduce((s, x) => s + x, 0)} 分钟`}>
        <Bars dates={dates} values={ex} max={Math.max(60, ...ex)} show={(v) => `${v} 分钟`} height="h-16" />
      </Panel>

      <Panel title="💧 喝水" right={water && `目标 ${water.target} ${water.unit}`}>
        {water ? (
          <Bars dates={dates} values={dates.map((d) => logs[water.id]?.[d]?.v ?? 0)} max={water.target} show={(v) => `${v} ${water.unit}`} height="h-14" faded={(v, d) => v < ruleOn(water, d, today).target} />
        ) : (
          <p className="mt-2 text-sm text-muted">在「习惯」里建一个「喝水」的数量习惯，这里就会显示</p>
        )}
      </Panel>

      <Panel title="🤒 身体不适">
        {symptoms.length ? (
          <ul className="mt-2 space-y-1 text-sm">
            {symptoms.map((s) => <li key={s.tag}>{s.tag} <span className="text-muted">{s.dates.length} 天（{s.dates.map(md).join('、')}）</span></li>)}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted">这段时间没有记</p>
        )}
      </Panel>

      <Panel title="⚖️ 体重">
        <p className="mt-2 text-sm">
          {weight.latest === null ? <span className="text-muted">这段时间没有记</span> : <>{weight.latest} kg{weight.change !== null && <span className="text-muted"> · 比 {n} 天里第一次记 {weight.change > 0 ? '+' : ''}{weight.change} kg</span>}</>}
        </p>
      </Panel>

      <Panel title="📋 SOP 清单">
        <ul className="mt-2 space-y-1 text-sm">
          {settings.sops.map((s) => {
            const r = sopStats(s, runs[s.id] ?? {}, dates, today)
            return (
              <li key={s.id} className="flex gap-2">
                <span>{s.emoji} {s.name}</span>
                <span className="ml-auto text-muted tabular-nums">{r.unit === '次' ? `完成 ${r.done} 次` : r.total ? `${r.done}/${r.total} ${r.unit}` : r.unit === '周' ? '本周还没做' : r.unit === '月' ? '本月还没做' : '—'}</span>
              </li>
            )
          })}
        </ul>
      </Panel>
      <p className={label + ' mt-4 text-center normal-case tracking-normal'}>不是医疗建议，只是给自己看的记录</p>
      </div>
    </>
  )
}
