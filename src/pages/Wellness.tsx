import { useState, type ReactNode } from 'react'
import { addDays, dateLabel, fromISO, weekday } from '../lib/dates'
import { MOODS } from '../lib/journal'
import { blankDay, ENERGY, latestRun, periodKey, runOf, SLEEP_QUALITY, sleepMinutes, STRESS, todaySops, toggleStep, waterHabit } from '../lib/wellness'
import { newId, saveDay, saveRun, saveWellnessSettings, useEntries, useHabitLogs, useHabits, useSopRuns, useWellDays, useWellnessSettings } from '../store'
import type { Exercise, Level, Sop, SopRun, WellDay, WellnessSettings } from '../types'
import { btn, card, chip, input, label, Sheet, useToday } from '../ui'
import { SopListSheet } from './SopSheet'
import WellnessTrends from './WellnessTrends'

const md = (s: string) => `${fromISO(s).getMonth() + 1}月${fromISO(s).getDate()}日`

function Card({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className={card + ' mt-3 px-4 py-3.5'}>
      <h2 className="flex items-center gap-2 font-semibold">{title}<span className="ml-auto text-xs font-normal text-muted">{right}</span></h2>
      {children}
    </section>
  )
}

// 5 档选择；再点一次已选的就取消
function LevelPicker({ value, names, render, onChange }: { value: Level | null; names: string[]; render?: (i: number) => ReactNode; onChange: (v: Level | null) => void }) {
  return (
    <div className="mt-2 grid grid-cols-5 gap-1">
      {names.map((n, i) => (
        <button
          key={n}
          aria-pressed={value === i + 1}
          className={`flex flex-col items-center gap-1 rounded-xl px-1 py-1.5 text-[11px] ${value === i + 1 ? 'bg-lav-soft text-lav-deep outline-2 outline-lav' : 'text-muted'}`}
          onClick={() => onChange(value === i + 1 ? null : ((i + 1) as Level))}
        >
          {render?.(i)}
          {n}
        </button>
      ))}
    </div>
  )
}

// 精力：电池格数（满格 5 格 … 没电 1 格）
const Battery = ({ fill }: { fill: number }) => (
  <span className="relative flex h-3.5 w-7 gap-px rounded-[3px] border-[1.5px] border-current p-px after:absolute after:top-[3px] after:-right-1 after:h-1.5 after:w-0.5 after:rounded-r-sm after:bg-current">
    {Array.from({ length: 5 }, (_, j) => <i key={j} className={`flex-1 rounded-[1px] ${j < fill ? 'bg-current' : ''}`} />)}
  </span>
)

function SopCard({ sop, run, period, onToggle, collapsed }: { sop: Sop; run: SopRun; period: string; onToggle: (stepId: string) => void; collapsed?: boolean }) {
  const [open, setOpen] = useState(!collapsed)
  const n = sop.steps.filter((s) => run.done.includes(s.id)).length
  return (
    <section className={card + ' mt-3 px-4 py-3'}>
      <button className="flex w-full items-center gap-2 text-left" onClick={() => setOpen(!open)}>
        <span className="text-lg">{sop.emoji}</span>
        <span className={`flex-1 font-semibold ${run.complete ? 'text-muted' : ''}`}>{run.complete && '✓ '}{sop.name}</span>
        <span className="text-xs text-muted">{[period, sop.time, `${n}/${sop.steps.length}`].filter(Boolean).join(' · ')}</span>
      </button>
      {open && (
        <ul className="mt-1 divide-y divide-line">
          {sop.steps.map((s) => {
            const done = run.done.includes(s.id)
            return (
              <li key={s.id}>
                <button className="flex w-full items-center gap-3 py-2 text-left text-sm" onClick={() => onToggle(s.id)}>
                  <span className={`grid size-5 shrink-0 place-items-center rounded-full border-2 border-lav text-[10px] text-white ${done ? 'bg-lav' : ''}`}>{done && '✓'}</span>
                  <span className={done ? 'text-muted line-through' : ''}>{s.text}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function ExerciseSheet({ item, settings, onSave, onDelete, onClose }: { item: Exercise | null; settings: WellnessSettings; onSave: (e: Exercise) => void; onDelete: () => void; onClose: () => void }) {
  const [f, setF] = useState<Exercise>(item ?? { id: newId(), kind: settings.exerciseKinds[0]?.name ?? '其他', minutes: 30, note: '' })
  const ok = f.minutes > 0
  return (
    <Sheet title={item ? '修改运动' : '加一次运动'} onClose={onClose}>
      <div className="grid grid-cols-5 gap-1">
        {settings.exerciseKinds.map((k) => (
          <button key={k.name} className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] ${f.kind === k.name ? 'bg-lav-soft text-lav-deep outline-2 outline-lav' : 'text-muted'}`} onClick={() => setF({ ...f, kind: k.name })}>
            <span className="text-xl">{k.emoji}</span>{k.name}
          </button>
        ))}
      </div>
      <div className="mt-4 flex items-center gap-2">
        <span className="w-24"><input className={input + ' text-center'} inputMode="numeric" value={f.minutes || ''} onChange={(e) => setF({ ...f, minutes: Number(e.target.value.replace(/\D/g, '')) || 0 })} /></span>
        <span className="text-muted">分钟</span>
      </div>
      <input className={input + ' mt-3'} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="备注（可以不写），比如 午饭后" />
      <div className="mt-5 flex items-center gap-4">
        {item && <button className="text-sm text-muted" onClick={onDelete}>删除</button>}
        <button className={btn + ' flex-1'} disabled={!ok} onClick={() => onSave({ ...f, note: f.note.trim() })}>保存</button>
      </div>
    </Sheet>
  )
}

function WaterPicker({ settings, habits, onClose }: { settings: WellnessSettings; habits: { id: string; name: string; emoji: string }[]; onClose: () => void }) {
  const pick = (waterHabitId: string | null) => {
    saveWellnessSettings({ waterHabitId })
    onClose()
  }
  return (
    <Sheet title="喝水用哪个习惯" onClose={onClose}>
      <div className="flex flex-wrap gap-2">
        <button className={chip(settings.waterHabitId === null)} onClick={() => pick(null)}>自动（名字带「水」的）</button>
        {habits.map((h) => <button key={h.id} className={chip(settings.waterHabitId === h.id)} onClick={() => pick(h.id)}>{h.emoji} {h.name}</button>)}
      </div>
    </Sheet>
  )
}

// 体重、备注这类要打字的：打完（离开输入框）才保存
function Typed({ value, onSave, children }: { value: string; onSave: (s: string) => void; children: (v: string, set: (s: string) => void, blur: () => void) => ReactNode }) {
  const [v, setV] = useState(value)
  return <>{children(v, setV, () => v !== value && onSave(v))}</>
}

export default function Wellness() {
  const today = useToday()
  const days = useWellDays()
  const settings = useWellnessSettings()
  const runs = useSopRuns()
  const habits = useHabits()
  const logs = useHabitLogs()
  const entries = useEntries()
  const [tab, setTab] = useState<'today' | 'trends'>('today')
  const [back, setBack] = useState(0) // 往前几天，跟着今天走
  const [exercise, setExercise] = useState<Exercise | 'new' | null>(null)
  const [managing, setManaging] = useState(false)
  const [pickingWater, setPickingWater] = useState(false)

  if (!days || !settings || !runs || !habits || !logs || !entries) return <p className="pt-24 text-center text-muted">载入中…</p>

  const date = addDays(today, -back)
  const day = days[date] ?? blankDay()
  const update = (p: Partial<WellDay>) => saveDay(date, { ...day, ...p })
  const sops = todaySops(settings.sops, runs, date)
  const toggle = (sop: Sop, run: SopRun, key: string) => (stepId: string) => saveRun(sop.id, key, toggleStep(sop, run, stepId))
  const periodLabel = (s: Sop) => (s.freq.type === 'weekly' ? '本周' : s.freq.type === 'monthly' ? '本月' : '')
  const sleep = sleepMinutes(day.sleep)
  const water = waterHabit(habits, settings.waterHabitId)
  const waterV = water ? (logs[water.id]?.[date]?.v ?? 0) : 0
  const knownSymptoms = [...settings.symptoms, ...day.symptoms.filter((s) => !settings.symptoms.includes(s))]
  const minutes = day.exercise.reduce((s, e) => s + e.minutes, 0)
  const kindEmoji = (k: string) => settings.exerciseKinds.find((x) => x.name === k)?.emoji ?? '🏃'
  const d = fromISO(date)

  function addSymptom() {
    const t = prompt('新的身体不适，比如 牙痛')?.trim()
    if (!t) return
    if (!settings!.symptoms.includes(t)) saveWellnessSettings({ symptoms: [...settings!.symptoms, t] })
    if (!day.symptoms.includes(t)) update({ symptoms: [...day.symptoms, t] })
  }

  function startRun(sop: Sop) {
    saveRun(sop.id, `${date}#${newId()}`, { done: [], complete: false, at: Date.now() })
  }

  return (
    <>
      <header className="pt-10">
        <p className={label}>{tab === 'trends' ? 'TRENDS' : `${back ? '' : 'TODAY · '}${d.getMonth() + 1}月${d.getDate()}日 ${weekday(date)}`}</p>
        <h1 className="mt-1 font-serif text-5xl">{tab === 'trends' ? '趋势' : '身心健康'}</h1>
      </header>

      <nav className="mt-5 flex items-center gap-2 py-2">
        <button className={chip(tab === 'today')} onClick={() => setTab('today')}>{back ? dateLabel(date, today) : '今天'}</button>
        <button className={chip(tab === 'trends')} onClick={() => setTab('trends')}>趋势</button>
        {tab === 'today' && (
          <span className="ml-auto flex items-center text-sm text-muted">
            <button aria-label="前一天" className="px-2" onClick={() => setBack(back + 1)}>‹</button>
            {dateLabel(date, today)}
            <button aria-label="后一天" className="px-2 disabled:opacity-30" disabled={back === 0} onClick={() => setBack(back - 1)}>›</button>
          </span>
        )}
      </nav>

      {tab === 'trends' && <WellnessTrends days={days} settings={settings} runs={runs} habits={habits} logs={logs} entries={entries} today={today} />}

      {tab === 'today' && (
        <div key={date}>
          <Card title={back ? `${md(date)}的状态` : '今天的状态'}>
            <p className={label + ' mt-3'}>心情</p>
            <LevelPicker value={day.mood} names={MOODS.map((m) => m.name)} render={(i) => <span className="text-2xl">{MOODS[i].emoji}</span>} onChange={(mood) => update({ mood })} />
            <p className={label + ' mt-3'}>精力</p>
            <LevelPicker value={day.energy} names={ENERGY} render={(i) => <Battery fill={5 - i} />} onChange={(energy) => update({ energy })} />
            <p className={label + ' mt-3'}>压力</p>
            <LevelPicker value={day.stress} names={STRESS} onChange={(stress) => update({ stress })} />
          </Card>

          <Card title={back ? '那晚的睡眠' : '🌙 昨晚睡眠'} right={sleep !== null && <span className="font-serif text-xl text-ink">{Math.floor(sleep / 60)}<small className="font-sans text-xs text-muted"> 小时 </small>{sleep % 60}<small className="font-sans text-xs text-muted"> 分</small></span>}>
            <div className="mt-2 flex gap-2">
              <label className="flex-1 text-xs text-muted">睡觉<input type="time" className={input + ' mt-1'} value={day.sleep.bed ?? ''} onChange={(e) => update({ sleep: { ...day.sleep, bed: e.target.value || null } })} /></label>
              <label className="flex-1 text-xs text-muted">起床<input type="time" className={input + ' mt-1'} value={day.sleep.wake ?? ''} onChange={(e) => update({ sleep: { ...day.sleep, wake: e.target.value || null } })} /></label>
            </div>
            <LevelPicker value={day.sleep.quality} names={SLEEP_QUALITY} onChange={(quality) => update({ sleep: { ...day.sleep, quality } })} />
          </Card>

          {sops.due.map((s) => {
            const key = periodKey(s, date)!
            const run = runOf(s, runs[s.id], date)
            return <SopCard key={s.id} sop={s} run={run} period={periodLabel(s)} onToggle={toggle(s, run, key)} />
          })}

          <Card title="🏃 运动" right={minutes > 0 && `${minutes} 分钟`}>
            {day.exercise.length > 0 && (
              <ul className="mt-1 divide-y divide-line">
                {day.exercise.map((e) => (
                  <li key={e.id}>
                    <button className="flex w-full items-center gap-2 py-2 text-left text-sm" onClick={() => setExercise(e)}>
                      <span>{kindEmoji(e.kind)}</span>{e.kind}
                      {e.note && <span className="truncate text-xs text-muted">· {e.note}</span>}
                      <span className="ml-auto shrink-0">{e.minutes} 分钟</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button className="mt-2 rounded-full bg-lav-soft px-3 py-1 text-sm text-lav-deep" onClick={() => setExercise('new')}>＋ 加一次运动</button>
          </Card>

          <Card title="🤒 身体不适" right="没有就不用点">
            <div className="mt-2 flex flex-wrap gap-1.5">
              {knownSymptoms.map((t) => (
                <button key={t} aria-pressed={day.symptoms.includes(t)} className={chip(day.symptoms.includes(t)) + ' px-3! py-1! text-xs'} onClick={() => update({ symptoms: day.symptoms.includes(t) ? day.symptoms.filter((x) => x !== t) : [...day.symptoms, t] })}>{t}</button>
              ))}
              <button className={chip(false) + ' px-3! py-1! text-xs'} onClick={addSymptom}>＋</button>
            </div>
          </Card>

          <div className="grid grid-cols-2 gap-3">
            <button className={card + ' mt-3 px-4 py-3.5 text-left'} onClick={() => setPickingWater(true)}>
              <span className="block font-semibold">💧 喝水</span>
              {water ? (
                <span className="mt-1 block font-serif text-3xl">{waterV}<small className="font-sans text-sm text-muted">/{water.target} {water.unit}</small></span>
              ) : (
                <span className="mt-1 block text-xs text-muted">在「习惯」里建一个「喝水」的数量习惯，这里就会显示</span>
              )}
              <span className="mt-1 block text-[11px] text-muted">来自「习惯」{water && ` · ${water.name}`}</span>
            </button>
            <section className={card + ' mt-3 px-4 py-3.5'}>
              <h2 className="font-semibold">⚖️ 体重</h2>
              <Typed value={day.weight === null ? '' : String(day.weight)} onSave={(s) => { const n = Math.round(Number(s) * 10) / 10; update({ weight: s.trim() && n > 0 ? n : null }) }}>
                {(v, set, blur) => (
                  <span className="mt-1 flex items-baseline gap-1">
                    <input aria-label="体重" className="w-20 min-w-0 bg-transparent font-serif text-3xl outline-none placeholder:text-line" inputMode="decimal" value={v} placeholder="—" onChange={(e) => set(e.target.value)} onBlur={blur} />
                    <small className="text-sm text-muted">kg</small>
                  </span>
                )}
              </Typed>
              <span className="text-[11px] text-muted">可以不填</span>
            </section>
          </div>

          <Card title="📝 备注">
            <Typed value={day.note} onSave={(note) => update({ note: note.trim() })}>
              {(v, set, blur) => <textarea className={input + ' mt-2'} rows={2} value={v} onChange={(e) => set(e.target.value)} onBlur={blur} placeholder="比如：下午有点头痛" />}
            </Typed>
          </Card>

          {sops.done.map((s) => {
            const key = periodKey(s, date)!
            const run = runOf(s, runs[s.id], date)
            return <SopCard key={s.id} sop={s} run={run} period={periodLabel(s)} onToggle={toggle(s, run, key)} collapsed />
          })}

          {sops.ondemand.length > 0 && <h2 className={label + ' mt-6 px-1'}>其他清单</h2>}
          {sops.ondemand.map((s) => {
            const last = latestRun(runs[s.id])
            const active = last && !last[1].complete && last[0].startsWith(date) ? last : null
            if (active) return <SopCard key={s.id} sop={s} run={active[1]} period="进行中" onToggle={toggle(s, active[1], active[0])} />
            return (
              <section key={s.id} className={card + ' mt-3 flex items-center gap-2 px-4 py-3'}>
                <span className="text-lg">{s.emoji}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{s.name}</span>
                  {last && <span className="block text-xs text-muted">上次：{md(last[0].slice(0, 10))}{last[1].complete ? ' 完成' : ''}</span>}
                </span>
                <button className="rounded-full bg-lav-soft px-3 py-1 text-sm text-lav-deep" onClick={() => startRun(s)}>开始</button>
              </section>
            )
          })}

          <button className="mt-6 block w-full text-center text-sm text-lav-deep" onClick={() => setManaging(true)}>管理 SOP 清单</button>
        </div>
      )}

      {exercise && (
        <ExerciseSheet
          key={exercise === 'new' ? 'new' : exercise.id}
          item={exercise === 'new' ? null : exercise}
          settings={settings}
          onClose={() => setExercise(null)}
          onSave={(e) => { update({ exercise: exercise === 'new' ? [...day.exercise, e] : day.exercise.map((x) => (x.id === e.id ? e : x)) }); setExercise(null) }}
          onDelete={() => { if (exercise !== 'new' && confirm('删除这次运动？')) { update({ exercise: day.exercise.filter((x) => x.id !== exercise.id) }); setExercise(null) } }}
        />
      )}
      {managing && <SopListSheet settings={settings} onClose={() => setManaging(false)} />}
      {pickingWater && <WaterPicker settings={settings} habits={habits.filter((h) => h.kind === 'count')} onClose={() => setPickingWater(false)} />}
    </>
  )
}
