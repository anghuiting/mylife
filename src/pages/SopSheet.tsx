import { useState, type ReactNode } from 'react'
import { deleteSopRuns, newId, saveWellnessSettings } from '../store'
import type { Sop, SopFreq, WellnessSettings } from '../types'
import { btn, chip, EmojiInput, input, label, Sheet } from '../ui'

const FREQS: [SopFreq['type'], string][] = [['daily', '每天'], ['days', '每周固定几天'], ['weekly', '每周一次'], ['monthly', '每月一次'], ['ondemand', '需要时']]
const WEEKDAYS: [number, string][] = [[1, '一'], [2, '二'], [3, '三'], [4, '四'], [5, '五'], [6, '六'], [0, '日']]

export const freqText = (s: Sop) => {
  const f = s.freq
  if (f.type === 'days') return '每周' + WEEKDAYS.filter(([d]) => f.days.includes(d)).map(([, n]) => n).join('、')
  return FREQS.find(([t]) => t === f.type)![1]
}

function Field({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="mt-4">
      <p className={label + ' mb-2'}>{name}</p>
      {children}
    </div>
  )
}

// 新建 / 修改一个 SOP 清单
export function SopSheet({ sop, settings, onClose }: { sop: Sop | null; settings: WellnessSettings; onClose: () => void }) {
  const [f, setF] = useState<Sop>(sop ?? { id: '', name: '', emoji: '📋', freq: { type: 'daily' }, time: null, steps: [{ id: newId(), text: '' }], createdAt: 0 })
  const [days, setDays] = useState(sop?.freq.type === 'days' ? sop.freq.days : [1, 3, 5])
  const set = (p: Partial<Sop>) => setF({ ...f, ...p })
  const steps = f.steps.filter((s) => s.text.trim())
  const ok = !!f.name.trim() && steps.length > 0 && (f.freq.type !== 'days' || days.length > 0)

  function setStep(i: number, text: string) {
    set({ steps: f.steps.map((s, j) => (j === i ? { ...s, text } : s)) })
  }

  function move(i: number, d: -1 | 1) {
    const s = [...f.steps]
    ;[s[i], s[i + d]] = [s[i + d], s[i]]
    set({ steps: s })
  }

  function save() {
    if (!ok) return
    const freq: SopFreq = f.freq.type === 'days' ? { type: 'days', days } : f.freq
    const next = { ...f, name: f.name.trim(), freq, steps: steps.map((s) => ({ ...s, text: s.text.trim() })), id: f.id || newId(), createdAt: f.createdAt || Date.now() }
    saveWellnessSettings({ sops: sop ? settings.sops.map((s) => (s.id === sop.id ? next : s)) : [...settings.sops, next] })
    onClose()
  }

  function remove() {
    if (!sop || !confirm(`删除「${sop.name}」和它的打勾记录？`)) return
    saveWellnessSettings({ sops: settings.sops.filter((s) => s.id !== sop.id) })
    deleteSopRuns(sop.id)
    onClose()
  }

  const small = 'grid size-8 shrink-0 place-items-center rounded-full text-muted disabled:opacity-20'

  return (
    <Sheet title={sop ? '修改清单' : '新清单'} onClose={onClose}>
      <div className="flex items-center gap-3">
        <EmojiInput value={f.emoji} onChange={(emoji) => set({ emoji })} />
        <input className={input} value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="名称，比如 早晨流程、出门检查" />
      </div>
      <Field name="什么时候出现">
        <div className="flex flex-wrap gap-2">
          {FREQS.map(([t, name]) => (
            <button key={t} aria-pressed={f.freq.type === t} className={chip(f.freq.type === t)} onClick={() => f.freq.type !== t && set({ freq: t === 'days' ? { type: 'days', days } : ({ type: t } as SopFreq) })}>{name}</button>
          ))}
        </div>
        {f.freq.type === 'days' && (
          <div className="mt-3 flex gap-1.5">
            {WEEKDAYS.map(([d, n]) => (
              <button key={d} aria-pressed={days.includes(d)} className={`grid size-9 place-items-center rounded-full text-sm ${days.includes(d) ? 'bg-lav text-white' : 'bg-paper text-muted shadow-soft'}`} onClick={() => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])}>{n}</button>
            ))}
          </div>
        )}
        <p className="mt-2 text-xs text-muted">
          {f.freq.type === 'weekly' ? '这周做完就算完成，下周一重新开始' : f.freq.type === 'monthly' ? '这个月做完就算完成，下个月重新开始' : f.freq.type === 'ondemand' ? '平时不出现，想用时在「其他清单」里点开始' : '每天重新开始打勾'}
        </p>
      </Field>
      <Field name="时间（用来排顺序，可以不设）">
        <div className="flex items-center gap-2">
          <span className="w-32"><input type="time" className={input} value={f.time ?? ''} onChange={(e) => set({ time: e.target.value || null })} /></span>
          {f.time && <button className={chip(false)} onClick={() => set({ time: null })}>不设</button>}
        </div>
      </Field>
      <Field name="步骤">
        <div className="space-y-2">
          {f.steps.map((s, i) => (
            <div key={s.id} className="flex items-center gap-1">
              <input className={input} value={s.text} onChange={(e) => setStep(i, e.target.value)} placeholder={`第 ${i + 1} 步`} />
              <button aria-label="上移" className={small} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
              <button aria-label="下移" className={small} disabled={i === f.steps.length - 1} onClick={() => move(i, 1)}>↓</button>
              <button aria-label="删除这一步" className={small} onClick={() => set({ steps: f.steps.filter((_, j) => j !== i) })}>×</button>
            </div>
          ))}
        </div>
        <button className="mt-2 rounded-full bg-lav-soft px-3 py-1 text-sm text-lav-deep" onClick={() => set({ steps: [...f.steps, { id: newId(), text: '' }] })}>＋ 加一步</button>
      </Field>
      <div className="mt-6 flex items-center gap-4">
        {sop && <button className="text-sm text-muted" onClick={remove}>删除</button>}
        <button className={btn + ' flex-1'} disabled={!ok} onClick={save}>保存</button>
      </div>
    </Sheet>
  )
}

// 管理全部清单
export function SopListSheet({ settings, onClose }: { settings: WellnessSettings; onClose: () => void }) {
  const [editing, setEditing] = useState<Sop | 'new' | null>(null)
  if (editing) return <SopSheet sop={editing === 'new' ? null : editing} settings={settings} onClose={() => setEditing(null)} />
  return (
    <Sheet title="SOP 清单" onClose={onClose}>
      <ul className="divide-y divide-line">
        {settings.sops.map((s) => (
          <li key={s.id}>
            <button className="flex w-full items-center gap-3 py-3 text-left" onClick={() => setEditing(s)}>
              <span className="text-xl">{s.emoji}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{s.name}</span>
                <span className="block text-xs text-muted">{freqText(s)}{s.time && ` · ${s.time}`} · {s.steps.length} 步</span>
              </span>
              <span className="text-muted">›</span>
            </button>
          </li>
        ))}
      </ul>
      <button className={btn + ' mt-4 w-full'} onClick={() => setEditing('new')}>＋ 新清单</button>
    </Sheet>
  )
}
