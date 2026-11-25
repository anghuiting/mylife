import { doc, onSnapshot } from 'firebase/firestore'
import { DELETE, liveEntries } from '../lib/sync'
import type { GroceryItem, GroceryList, Meal } from '../types'
import { col, deleteInMonth, docsSource, reportMonthTrash, reportRaw, saveDoc, saveInMonth, shared, softDelete, useShared, writeFields } from './core'

// 餐单每个月一份：users/{uid}/meals/{YYYY-MM}，meals 里一餐一项；deleted 里有记号的是删掉的
const mealsCol = () => col('meals')
const mealsSrc = shared<Meal[]>((set, err) =>
  onSnapshot(mealsCol(), (s) => {
    reportRaw('meals', s.docs)
    reportMonthTrash('meal', s.docs, 'meals')
    set(s.docs.flatMap((d) => liveEntries<Omit<Meal, 'id'>>(d.data(), 'meals')))
  }, err),
)
export const useMeals = () => useShared(mealsSrc)

// prev = 改之前的：同月份只写改过的栏位，改日期换月份两份一起写（和日记一样）
export const saveMeal = (m: Meal, prev?: Meal) => saveInMonth(mealsCol, 'meals', m, prev)
export const deleteMeal = (m: Meal) => deleteInMonth(mealsCol, m)

// 买菜清单一张一份：users/{uid}/grocery/{id}；每一样在 items.{id}，一样一样写，两台设备各打勾不同的都会留下
const groceryCol = () => col('grocery')
const grocerySrc = docsSource<GroceryList>(groceryCol, 'grocery')
export const useGroceryLists = () => useShared(grocerySrc)

export const addGroceryList = (name: string, emoji: string) => saveDoc(groceryCol, { id: '', name, emoji, items: {}, createdAt: Date.now(), updatedAt: Date.now() })

export const renameGroceryList = (id: string, name: string, emoji: string) =>
  writeFields(doc(groceryCol(), id), [{ path: ['name'], value: name }, { path: ['emoji'], value: emoji }, { path: ['updatedAt'], value: Date.now() }])
export const deleteGroceryList = (id: string) => softDelete(doc(groceryCol(), id))

// 写几样（item 是 null 就删掉那一样）
export function writeGroceryItems(listId: string, items: { id: string; item: GroceryItem | null }[]) {
  if (!items.length) return
  writeFields(doc(groceryCol(), listId), [...items.map(({ id, item }) => ({ path: ['items', id], value: item ?? DELETE })), { path: ['updatedAt'], value: Date.now() }])
}
