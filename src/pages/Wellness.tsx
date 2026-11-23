import { useEffect, useRef, useState, type ReactNode } from 'react'
import { addDays, dateLabel, fromISO, weekday } from '../lib/dates'
import { MOODS } from '../lib/journal'
import { activeRun, blankDay, ENERGY, formatDuration, latestRun, parseWeight, periodKey, reconcile, runOf, SLEEP_QUALITY, sleepMinutes, STRESS, todaySops, toggleStep, waterHabit } from '../lib/wellness'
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

function SopCard({ sop, run, period, onToggle, onComplete, onCancel, collapsed }: {
  sop: Sop; run: SopRun; period: string; onToggle: (stepId: string) => void; onComplete: () => void; onCancel?: () => void; collapsed?: boolean
}) {
  const [open, setOpen] = useState(!collapsed)
  const n = sop.steps.filter((s) => run.done.includes(s.id)).length
  // 删掉了唯一没打勾的步骤时，现在的步骤其实都做完了，给一个按钮把这一轮标成完成
  const allDone = !run.complete && sop.steps.length > 0 && n === sop.steps.length
  return (
    <section className={card + ' mt-3 px-4 py-3'}>
      <button aria-expanded={open} className="flex w-full items-center gap-2 text-left" onClick={() => setOpen(!open)}>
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
                <button aria-pressed={done} className="flex w-full items-center gap-3 py-2 text-left text-sm" onClick={() => onToggle(s.id)}>
                  <span className={`grid size-5 shrink-0 place-items-center rounded-full border-2 border-lav text-[10px] text-white ${done ? 'bg-lav' : ''}`}>{done && '✓'}</span>
                  <span className={done ? 'text-muted line-through' : ''}>{s.text}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {open && (allDone || onCancel) && (
        <div className="mt-2 flex gap-3 text-sm">
          {allDone && <button className="rounded-full bg-lav-soft px-3 py-1 text-lav-deep" onClick={onComplete}>标记完成</button>}
          {onCancel && <button className="text-muted" onClick={onCancel}>取消这一次</button>}
        </div>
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
          <button key={k.name} aria-pressed={f.kind === k.name} className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] ${f.kind === k.name ? 'bg-lav-soft text-lav-deep outline-2 outline-lav' : 'text-muted'}`} onClick={() => setF({ ...f, kind: k.name })}>
            <span className="text-xl">{k.emoji}</span>{k.name}
          </button>
        ))}
      </div>
      <div className="mt-4 flex items-center gap-2">
        <span className="w-24"><input aria-label="分钟" className={input + ' text-center'} inputMode="numeric" value={f.minutes || ''} onChange={(e) => setF({ ...f, minutes: Number(e.target.value.replace(/\D/g, '')) || 0 })} /></span>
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
        <button aria-pressed={settings.waterHabitId === null} className={chip(settings.waterHabitId === null)} onClick={() => pick(null)}>自动（名字带「水」的）</button>
        {habits.map((h) => <button key={h.id} aria-pressed={settings.waterHabitId === h.id} className={chip(settings.waterHabitId === h.id)} onClick={() => pick(h.id)}>{h.emoji} {h.name}</button>)}
      </div>
    </Sheet>
  )
}

// 体重、备注这类要打字的：离开输入框时保存；换页面、换日子（组件卸载）时没保存的也存上；
// 没在打字时，存的内容变了（别的设备、刚读回来）就跟着更新
function Typed({ value, onSave, children }: { value: string; onSave: (s: string) => void; children: (v: string, set: (s: string) => void, blur: () => void, focus: () => void) => ReactNode }) {
  const [v, setV] = useState(value)
  const focused = useRef(false)
  const latest = useRef({ v, value, onSave })
  latest.current = { v, value, onSave }
  useEffect(() => {
    if (!focused.current) setV(value)
  }, [value])
  useEffect(() => () => {
    const l = latest.current
    if (l.v !== l.value) l.onSave(l.v)
  }, [])
  const blur = () => {
    focused.current = false
    if (v !== value) onSave(v)
  }
  return <>{children(v, setV, blur, () => (focused.current = true))}</>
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
  // 刚写的内容先显示出来（Firestore 读回来要一点时间），连续点几下不会互相覆盖；读回来一样了就拿掉
  const pendingDays = useRef<Record<string, WellDay>>({})
  const pendingRuns = useRef<Record<string, SopRun>>({})
  const [, rerender] = useState(0)
  const [exerciseDate, setExerciseDate] = useState(today)

  if (!days || !settings || !runs || !habits || !logs || !entries) return <p className="pt-24 text-center text-muted">载入中…</p>

  pendingDays.current = reconcile(pendingDays.current, days)
  const storedRuns = Object.fromEntries(Object.entries(runs).flatMap(([id, r]) => Object.entries(r).map(([k, x]) => [`${id}|${k}`, x])))
  pendingRuns.current = reconcile(pendingRuns.current, storedRuns)
  const allRuns: Record<string, Record<string, SopRun>> = { ...runs }
  for (const [ik, r] of Object.entries(pendingRuns.current)) {
    const [id, k] = [ik.slice(0, ik.indexOf('|')), ik.slice(ik.indexOf('|') + 1)]
    allRuns[id] = { ...allRuns[id], [k]: r }
  }

  const date = addDays(today, -back)
  const dayOf = (d: string) => pendingDays.current[d] ?? days[d] ?? blankDay()
  const day = dayOf(date)
  // 每次都从最新的内容改（不是从上一次画面的内容），所以刚打的备注不会被接着点的按钮盖掉
  const updateDay = (d: string, p: Partial<WellDay>) => {
    const next = { ...dayOf(d), ...p }
    pendingDays.current[d] = next
    rerender((x) => x + 1)
    saveDay(d, next)
  }
  const update = (p: Partial<WellDay>) => updateDay(date, p)
  const writeRun = (sop: Sop, key: string, run: SopRun | null) => {
    if (run) pendingRuns.current[`${sop.id}|${key}`] = run
    else delete pendingRuns.current[`${sop.id}|${key}`]
    rerender((x) => x + 1)
    saveRun(sop.id, key, run)
  }
  const latestRunOf = (sop: Sop, key: string) => pendingRuns.current[`${sop.id}|${key}`] ?? allRuns[sop.id]?.[key] ?? { done: [], complete: false, at: 0 }
  const sops = todaySops(settings.sops, allRuns, date)
  const toggle = (sop: Sop, key: string) => (stepId: string) => writeRun(sop, key, toggleStep(sop, latestRunOf(sop, key), stepId))
  const complete = (sop: Sop, key: string) => () => writeRun(sop, key, { ...latestRunOf(sop, key), complete: true })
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
    const now = dayOf(date) // prompt 期间可能改过，从最新的改
    if (!now.symptoms.includes(t)) update({ symptoms: [...now.symptoms, t] })
  }

  function toggleSymptom(t: string) {
    const now = dayOf(date)
    update({ symptoms: now.symptoms.includes(t) ? now.symptoms.filter((x) => x !== t) : [...now.symptoms, t] })
  }

  function startRun(sop: Sop) {
    writeRun(sop, `${date}#${newId()}`, { done: [], complete: false, at: Date.now() })
  }

  // 记下打开时是哪一天，过了午夜才保存也存回那一天
  const openExercise = (e: Exercise | 'new') => {
    setExerciseDate(date)
    setExercise(e)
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

      {tab === 'trends' && <WellnessTrends days={{ ...days, ...pendingDays.current }} settings={settings} runs={allRuns} habits={habits} logs={logs} entries={entries} today={today} />}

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

          <Card title={back ? '那晚的睡眠' : '🌙 昨晚睡眠'} right={sleep !== null && <span className="text-sm text-ink">{formatDuration(sleep)}</span>}>
            <div className="mt-2 flex gap-2">
              <label className="flex-1 text-xs text-muted">睡觉<input type="time" className={input + ' mt-1'} value={day.sleep.bed ?? ''} onChange={(e) => update({ sleep: { ...day.sleep, bed: e.target.value || null } })} /></label>
              <label className="flex-1 text-xs text-muted">起床<input type="time" className={input + ' mt-1'} value={day.sleep.wake ?? ''} onChange={(e) => update({ sleep: { ...day.sleep, wake: e.target.value || null } })} /></label>
            </div>
            <LevelPicker value={day.sleep.quality} names={SLEEP_QUALITY} onChange={(quality) => update({ sleep: { ...day.sleep, quality } })} />
          </Card>

          {sops.due.map((s) => {
            const key = periodKey(s, date)!
            return <SopCard key={s.id} sop={s} run={runOf(s, allRuns[s.id], date)} period={periodLabel(s)} onToggle={toggle(s, key)} onComplete={complete(s, key)} />
          })}

          <Card title="🏃 运动" right={minutes > 0 && `${minutes} 分钟`}>
            {day.exercise.length > 0 && (
              <ul className="mt-1 divide-y divide-line">
                {day.exercise.map((e) => (
                  <li key={e.id}>
                    <button className="flex w-full items-center gap-2 py-2 text-left text-sm" onClick={() => openExercise(e)}>
                      <span>{kindEmoji(e.kind)}</span>{e.kind}
                      {e.note && <span className="truncate text-xs text-muted">· {e.note}</span>}
                      <span className="ml-auto shrink-0">{e.minutes} 分钟</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button className="mt-2 rounded-full bg-lav-soft px-3 py-1 text-sm text-lav-deep" onClick={() => openExercise('new')}>＋ 加一次运动</button>
          </Card>

          <Card title="🤒 身体不适" right="没有就不用点">
            <div className="mt-2 flex flex-wrap gap-1.5">
              {knownSymptoms.map((t) => (
                <button key={t} aria-pressed={day.symptoms.includes(t)} className={chip(day.symptoms.includes(t)) + ' px-3! py-1! text-xs'} onClick={() => toggleSymptom(t)}>{t}</button>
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
              <Typed value={day.weight === null ? '' : String(day.weight)} onSave={(s) => { const w = parseWeight(s); if (w === 'invalid') return alert('体重看不懂，比如写 52.4'); update({ weight: w }) }}>
                {(v, set, blur, focus) => (
                  <span className="mt-1 flex items-baseline gap-1">
                    <input aria-label="体重" className="w-20 min-w-0 bg-transparent font-serif text-3xl outline-none placeholder:text-line" inputMode="decimal" value={v} placeholder="—" onChange={(e) => set(e.target.value)} onFocus={focus} onBlur={blur} />
                    <small className="text-sm text-muted">kg</small>
                  </span>
                )}
              </Typed>
              <span className="text-[11px] text-muted">可以不填</span>
            </section>
          </div>

          <Card title="📝 备注">
            <Typed value={day.note} onSave={(note) => update({ note: note.trim() })}>
              {(v, set, blur, focus) => <textarea aria-label="备注" className={input + ' mt-2'} rows={2} value={v} onChange={(e) => set(e.target.value)} onFocus={focus} onBlur={blur} placeholder="比如：下午有点头痛" />}
            </Typed>
          </Card>

          {sops.done.map((s) => {
            const key = periodKey(s, date)!
            return <SopCard key={s.id} sop={s} run={runOf(s, allRuns[s.id], date)} period={periodLabel(s)} onToggle={toggle(s, key)} onComplete={complete(s, key)} collapsed />
          })}

          {sops.ondemand.length > 0 && <h2 className={label + ' mt-6 px-1'}>其他清单</h2>}
          {sops.ondemand.map((s) => {
            const last = latestRun(allRuns[s.id])
            const active = activeRun(allRuns[s.id], date)
            if (active) {
              const cancel = () => confirm(`取消这一次「${s.name}」？`) && writeRun(s, active[0], null)
              return <SopCard key={s.id} sop={s} run={active[1]} period="进行中" onToggle={toggle(s, active[0])} onComplete={complete(s, active[0])} onCancel={cancel} />
            }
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
          onSave={(e) => { const ex = dayOf(exerciseDate).exercise; updateDay(exerciseDate, { exercise: exercise === 'new' ? [...ex, e] : ex.map((x) => (x.id === e.id ? e : x)) }); setExercise(null) }}
          onDelete={() => { if (exercise !== 'new' && confirm('删除这次运动？')) { updateDay(exerciseDate, { exercise: dayOf(exerciseDate).exercise.filter((x) => x.id !== exercise.id) }); setExercise(null) } }}
        />
      )}
      {managing && <SopListSheet settings={settings} onClose={() => setManaging(false)} />}
      {pickingWater && <WaterPicker settings={settings} habits={habits.filter((h) => h.kind === 'count')} onClose={() => setPickingWater(false)} />}
    </>
  )
}
