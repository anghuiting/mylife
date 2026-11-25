import { doc, onSnapshot } from 'firebase/firestore'
import { liveEntries } from '../lib/sync'
import type { FoodEntry, MyFood } from '../types'
import { col, deleteInMonth, docsSource, reportMonthTrash, reportRaw, saveDoc, saveInMonth, shared, softDelete, useShared } from './core'

// 饮食纪录每个月一份：users/{uid}/food/{YYYY-MM}，foods 里一笔一项；deleted 里有记号的是删掉的
const foodCol = () => col('food')
const foodSrc = shared<FoodEntry[]>((set, err) =>
  onSnapshot(foodCol(), (s) => {
    reportRaw('food', s.docs)
    reportMonthTrash('food', s.docs, 'foods')
    set(s.docs.flatMap((d) => liveEntries<Omit<FoodEntry, 'id'>>(d.data(), 'foods')))
  }, err),
)
export const useFoodLog = () => useShared(foodSrc)
export const saveFood = (f: FoodEntry, prev?: FoodEntry) => saveInMonth(foodCol, 'foods', f, prev)
export const deleteFood = (f: FoodEntry) => deleteInMonth(foodCol, f)

// 我的食物（内置表没有的）：users/{uid}/foods/{id}
const mineCol = () => col('foods')
const mineSrc = docsSource<MyFood>(mineCol, 'myFood')
export const useMyFoods = () => useShared(mineSrc)
export const saveMyFood = (f: MyFood, prev?: MyFood) => saveDoc(mineCol, f, prev)
export const deleteMyFood = (id: string) => softDelete(doc(mineCol(), id))
