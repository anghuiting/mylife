import { doc, onSnapshot, setDoc } from 'firebase/firestore'
import { collectionsLoaded, DEFAULT_COLLECTIONS } from '../lib/collections'
import { live } from '../lib/sync'
import { shouldWriteDefaults } from '../lib/wellness'
import type { CollectionsSettings, Item } from '../types'
import { col, meta, saveDoc, shared, softDelete, track, useShared } from './core'

const itemsCol = () => col('items')
const collectionsDoc = () => meta('collections')

// null = 还没从服务器确认；确认还没建过就存一次默认值（同身心健康）
const settingsSrc = shared<CollectionsSettings>((set, err) =>
  onSnapshot(
    collectionsDoc(),
    { includeMetadataChanges: true },
    (d) => {
      const snap = { exists: d.exists(), fromCache: d.metadata.fromCache }
      if (shouldWriteDefaults(snap)) track(() => setDoc(collectionsDoc(), DEFAULT_COLLECTIONS))
      const loaded = collectionsLoaded({ ...snap, data: d.data() as Partial<CollectionsSettings> | undefined })
      if (loaded) set(loaded)
    },
    err,
  ),
)
export const useCollections = () => useShared(settingsSrc)

export const saveCollections = (p: Partial<CollectionsSettings>) => track(() => setDoc(collectionsDoc(), p, { mergeFields: Object.keys(p) }))

// 每一项一份（感想可以很长）：users/{uid}/items/{id}；deletedAt 的不显示
const itemsSrc = shared<Item[]>((set, err) => onSnapshot(itemsCol(), (s) => set(live(s.docs.map((d) => ({ ...(d.data() as Item), id: d.id })))), err))
export const useItems = () => useShared(itemsSrc)

// prev = 编辑前的版本：只写改过的栏位（见 core 的 saveDoc）
export const saveItem = (item: Item, prev?: Item) => saveDoc(itemsCol, item, prev)

// 删一项：留记号（回收站），照片先留着，清回收站时才删
export const deleteItem = (item: Item) => softDelete(doc(itemsCol(), item.id))

// 删收藏夹：里面的东西一起放进回收站
export function deleteFolderItems(items: Item[], folderId: string) {
  for (const i of items.filter((x) => x.folderId === folderId)) deleteItem(i)
}
