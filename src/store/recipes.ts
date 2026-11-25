import { arrayRemove, arrayUnion, doc } from 'firebase/firestore'
import type { Cooked, Recipe } from '../types'
import { col, docsSource, saveDoc, softDelete, useShared, writeFields } from './core'

// 每道食谱一份：users/{uid}/recipes/{id}；deletedAt 的不显示（回收站）
const recipesCol = () => col('recipes')

const recipesSrc = docsSource<Recipe>(recipesCol, 'recipe')
export const useRecipes = () => useShared(recipesSrc)

// 新的写整份；改的有 prev 就只写改过的栏位（食材、步骤改了就整个写）
export const saveRecipe = (r: Recipe, prev?: Recipe) => saveDoc(recipesCol, { ...r, updatedAt: Date.now() }, prev)
export const deleteRecipe = (id: string) => softDelete(doc(recipesCol(), id))

// 今天煮了：加一条纪录（两台设备各加一条都会留下）；还是「想试」的顺便改成「试过」
export function addCooked(r: Recipe, c: Cooked) {
  writeFields(doc(recipesCol(), r.id), [
    { path: ['cooked'], value: arrayUnion(c) },
    ...(r.status === 'try' ? [{ path: ['status'], value: 'tried' }] : []),
    { path: ['updatedAt'], value: Date.now() },
  ])
}

// 拿掉一条煮过的纪录（餐单「改回还没煮」）：要和存的那条一模一样才拿得掉，所以从读到的食谱里找
// 拿掉的是唯一的一条、状态是「试过」：改回「想试」（「煮了」时自动改成试过的，一起退回）
export function removeCooked(r: Recipe, cookedId: string) {
  const c = r.cooked.find((x) => x.id === cookedId)
  if (!c) return
  writeFields(doc(recipesCol(), r.id), [
    { path: ['cooked'], value: arrayRemove(c) },
    ...(r.cooked.length === 1 && r.status === 'tried' ? [{ path: ['status'], value: 'try' }] : []),
    { path: ['updatedAt'], value: Date.now() },
  ])
}
