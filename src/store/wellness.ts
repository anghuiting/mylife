import { deleteDoc, deleteField, doc, FieldPath, getDocs, onSnapshot, query, setDoc, where } from 'firebase/firestore'
import { DEFAULT_WELLNESS, shouldWriteDefaults, wellnessLoaded } from '../lib/wellness'
import type { SopRun, WellDay, WellnessSettings } from '../types'
import { col, fail, meta, reportRaw, shared, track, useShared } from './core'

const wellnessCol = () => col('wellness')
const wellnessDoc = () => meta('wellness')
const sopRunsCol = () => col('sopRuns')

// 每个月一份：users/{uid}/wellness/{YYYY-MM}，days 里一天一项
const daysSrc = shared<Record<string, WellDay>>((set, err) =>
  onSnapshot(wellnessCol(), (s) => {
    reportRaw('wellness', s.docs)
    set(Object.assign({}, ...s.docs.map((d) => d.data().days ?? {})))
  }, err),
)
export const useWellDays = () => useShared(daysSrc)

// 写某一天：整天替换
export function saveDay(date: string, day: WellDay) {
  const month = date.slice(0, 7)
  track(() => setDoc(doc(wellnessCol(), month), { month, days: { [date]: day } }, { mergeFields: ['month', new FieldPath('days', date)] }))
}

// null = 还没从服务器确认（见 wellnessLoaded）
const settingsSrc = shared<WellnessSettings>((set, err) =>
  onSnapshot(
    wellnessDoc(),
    { includeMetadataChanges: true },
    (d) => {
      reportRaw('meta/wellness', [d])
      const snap = { exists: d.exists(), fromCache: d.metadata.fromCache }
      if (shouldWriteDefaults(snap)) track(() => setDoc(wellnessDoc(), DEFAULT_WELLNESS))
      const loaded = wellnessLoaded({ ...snap, data: d.data() as Partial<WellnessSettings> | undefined })
      if (loaded) set(loaded)
    },
    err,
  ),
)
export const useWellnessSettings = () => useShared(settingsSrc)

export const saveWellnessSettings = (p: Partial<WellnessSettings>) => track(() => setDoc(wellnessDoc(), p, { mergeFields: Object.keys(p) }))

// SOP 打勾记录：每个清单每年一份 users/{uid}/sopRuns/{sopId}_{YYYY}；读进来合并成「清单 id → 周期 → 记录」
const runsSrc = shared<Record<string, Record<string, SopRun>>>((set, err) =>
  onSnapshot(
    sopRunsCol(),
    (s) => {
      reportRaw('sopRuns', s.docs)
      const out: Record<string, Record<string, SopRun>> = {}
      for (const d of s.docs) {
        const { sopId, runs: r } = d.data() as { sopId: string; runs?: Record<string, SopRun> }
        out[sopId] = { ...out[sopId], ...r }
      }
      set(out)
    },
    err,
  ),
)
export const useSopRuns = () => useShared(runsSrc)

// 周期 → 年份：'W2026-11-23' / 'M2026-11' / '2026-11-23' / '2026-11-23#id'
const yearOf = (key: string) => (key[0] === 'W' || key[0] === 'M' ? key.slice(1, 5) : key.slice(0, 4))

export function saveRun(sopId: string, key: string, run: SopRun | null) {
  const year = yearOf(key)
  track(() =>
    setDoc(
      doc(sopRunsCol(), `${sopId}_${year}`),
      { sopId, year: Number(year), runs: { [key]: run ?? deleteField() } },
      { mergeFields: ['sopId', 'year', new FieldPath('runs', key)] },
    ),
  )
}

// 删清单时一并删掉它的打勾记录（清单是设置里的一项，不进回收站）
export async function deleteSopRuns(sopId: string) {
  try {
    const s = await getDocs(query(sopRunsCol(), where('sopId', '==', sopId)))
    for (const d of s.docs) track(() => deleteDoc(d.ref))
  } catch (e) {
    fail(e as Error)
  }
}
