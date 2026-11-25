import { doc, onSnapshot, setDoc } from 'firebase/firestore'
import { budgetChange, DEFAULT_FINANCE, loadedSettings } from '../lib/finance'
import { liveEntries } from '../lib/sync'
import { shouldWriteDefaults } from '../lib/wellness'
import type { Bill, Budget, FinanceSettings, SavingGoal, Tx } from '../types'
import { col, deleteInMonth, docsSource, meta, reportMonthTrash, reportRaw, saveDoc, saveInMonth, shared, softDelete, track, useShared, writeFields } from './core'

const financeCol = () => col('finance')
const financeDoc = () => meta('finance')
const billsCol = () => col('bills')
const savingsCol = () => col('savings')

// null = 还没从服务器确认（见 loadedSettings）
const settingsSrc = shared<FinanceSettings>((set, err) =>
  onSnapshot(
    financeDoc(),
    { includeMetadataChanges: true },
    (d) => {
      reportRaw('meta/finance', [d])
      const snap = { exists: d.exists(), fromCache: d.metadata.fromCache }
      // 服务器确认还没建过：存一次默认值，以后没网打开也能从本机读到
      if (shouldWriteDefaults(snap)) track(() => setDoc(financeDoc(), DEFAULT_FINANCE))
      const loaded = loadedSettings({ ...snap, data: d.data() as Partial<FinanceSettings> | undefined })
      if (loaded) set(loaded)
    },
    err,
  ),
)
export const useFinanceSettings = () => useShared(settingsSrc)

// 只替换传进来的那几项（整项替换，不是合并，删掉的分类预算才不会留下来）
export const saveFinanceSettings = (p: Partial<FinanceSettings>) => track(() => setDoc(financeDoc(), p, { mergeFields: Object.keys(p) }))

// 这个月改预算：以前的月份照旧用原来的（见 lib/finance 的 budgetChange）
export const saveBudget = (s: FinanceSettings, next: Budget, month: string) => writeFields(financeDoc(), budgetChange(s, next, month))

// 每个月的账存成一份：users/{uid}/finance/{YYYY-MM}，txs 里一笔一项；deleted 里有记号的是删掉的
const txsSrc = shared<Tx[]>((set, err) =>
  onSnapshot(financeCol(), (s) => {
    reportRaw('finance', s.docs)
    reportMonthTrash('tx', s.docs, 'txs')
    set(s.docs.flatMap((d) => liveEntries<Omit<Tx, 'id'>>(d.data(), 'txs')))
  }, err),
)
export const useTxs = () => useShared(txsSrc)

// prev = 编辑前的版本：同月份只写改过的栏位，换月份两份一起写（见 lib/sync 的 monthSave）
export const saveTx = (tx: Tx, prev?: Tx) => saveInMonth(financeCol, 'txs', tx, prev)
export const deleteTx = (tx: Tx) => deleteInMonth(financeCol, tx)

const billsSrc = docsSource<Bill>(billsCol, 'bill')
export const useBills = () => useShared(billsSrc)
export const saveBill = (b: Bill, prev?: Bill) => saveDoc(billsCol, b, prev)
export const deleteBill = (id: string) => softDelete(doc(billsCol(), id))

const savingsSrc = docsSource<SavingGoal>(savingsCol, 'saving')
export const useSavingGoals = () => useShared(savingsSrc)
export const saveSavingGoal = (g: SavingGoal, prev?: SavingGoal) => saveDoc(savingsCol, g, prev)
export const deleteSavingGoal = (id: string) => softDelete(doc(savingsCol(), id))
