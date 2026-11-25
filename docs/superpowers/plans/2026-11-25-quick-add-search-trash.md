# 快速添加、搜索、回收站、任务归档 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build Sprint 7 as `docs/2026-11-25-quick-add-search-trash-design.md` specifies: the ＋ quick-add menu, search on Home, the trash with restore and 30-day purge, and archiving of tasks closed more than 30 days ago.

**Architecture:**
- Pure rules go in three new tested files: `lib/archive.ts`, `lib/trash.ts` and `lib/search.ts`.
- The stores keep the deleted records they already receive and report them to a trash registry in `store/core.ts`, so the trash opens no extra listener.
- The task source listens to `tasks` and `taskArchive` and publishes one merged list.
- Purge and archive run as Firestore transactions. Restore is a plain tracked write, so it also works offline.
- The UI is three new components, `QuickAdd`, `SearchSheet` and `TrashSheet`, wired into `App` and `Home`.

**Tech Stack:** React 19, TypeScript, Vite, Tailwind, Firebase Firestore (persistent cache) and Vitest. No new dependencies.

**Spec:** `docs/2026-11-25-quick-add-search-trash-design.md`

## Global Constraints

- Copy text comes from the spec, verbatim. The spec is in plain Chinese.
- Every write goes through `track()`. Restore writes only the fields it changes.
- Purging (by hand, 清空, or the 30-day purge) and archiving run only inside `runTransaction`, which re-reads from the server first. When offline they don't run. A manual purge then says 「要连网才能永久删除」.
- The trash opens no new listener.
- `archived` is never written to Firestore. Strip it in every task write.
- `SCHEMA_VERSION = 3`, and `UPGRADES[2]` is the identity.
- Archive month = the local month of `closedAt`. The threshold is `closedAt < now − 30 × 86 400 000`.
- The trash lists a month-doc record only when `deleted.{id}` is set, its content still exists, and the content has a string `date`.
- Layouts must fit at 320px. Commit as anghuiting and never push.

## Review Focus

1. **Editing an archived task from every entry point:** the task-row tick, TaskSheet, a calendar tick, a goal's task list, and reopening a done repeat task. No path may still call `updateDoc` on a `tasks/{id}` that doesn't exist. Test: `taskWrite` on an archived task returns an unarchive plan (Task 1).
2. **Two devices.** Device A restores an item while device B's purge is running: the transaction re-check must skip it. Test: `stillPurgeable` returns false once the mark is gone or newer than 30 days (Task 2).
3. **Collision rules.** A folder present in both `folders` and `deletedFolders`, or a task present in both `tasks` and `taskArchive`. In both cases the live copy wins and nothing appears twice. Test: in Task 1 and Task 2.
4. **Queries with nothing to match.** An empty query, spaces only, or only symbols must return no groups and not crash. A query longer than any field must also not crash. Test: in Task 3.
5. **Moved month entries.** A move leaves `deleted.{id}` without content, and must never show in the trash or be searchable. Test: in Task 2.

---

### Task 0: Branch

- [ ] `git checkout -b sprint7`. Commit the design and this plan with the message "Quick add, search, trash: design and plan".

### Task 1: Archive rules (`lib/archive.ts`)

**Files:** Create `src/lib/archive.ts` and `src/lib/archive.test.ts`. Modify `src/types.ts`, adding `archived?: boolean` to `Task` with the comment 「只在记忆里，不存」.

**Produces:**
- `ARCHIVE_DAYS = 30`
- `toArchive(tasks: StoredTask[], now: number): Task[]`. `StoredTask = Task & { deletedAt?: number }`.
- `archiveMonth(t: Task): string`, giving `'YYYY-MM'` local.
- `mergeTasks(docs: StoredTask[], archive: { month: string; data: Record<string, unknown> }[]): Task[]`. This is the live list.
  - Complete collection docs win, and that includes deleted ones.
  - Archive copies are used only for ids with no complete collection doc, and come back with `archived: true`.
  - When an id appears in several archive months, keep the one in the latest month.
- `archivePlan(t: Task, months: Map<string, string>): DocWrite[]`. `months` is the id → archive month it currently sits in.
  - It writes `tasks.{id}` (without `id`/`archived`) and clears `deleted.{id}` in the target month.
  - If the id also sits in another month, it removes it there and leaves `deleted.{id}: now`.
  - It reuses `DocWrite`/`FieldWrite`/`DELETE` from `lib/sync`.
- `unarchivePlan(t: Task, patch: Partial<Task> & { deletedAt?: number }, now: number): { task: Record<string, unknown>; archive: DocWrite }`. The task is the full doc to `setDoc`, without `id`/`archived`. The archive write removes `tasks.{id}` and sets `deleted.{id}: now`.

- [ ] **Tests** (`archive.test.ts`):
  - `toArchive`:
    - done 31 days ago → included;
    - exactly 30 days → excluded;
    - cancelled → included;
    - `closedAt: null` → excluded;
    - `deletedAt` set → excluded;
    - no `createdAt` → excluded;
    - already `archived` → excluded.
  - `archiveMonth` uses the local month: `closedAt` = local 2026-10-31 23:30 → `'2026-10'`.
  - `mergeTasks`:
    - a collection doc beats the archive copy;
    - a deleted collection doc hides the archive copy;
    - a collection doc without `createdAt` does not hide it;
    - an archive entry with a `deleted.{id}` mark is skipped;
    - an id in two months → one result, from the later month.
  - `archivePlan`: writes the target month and clears its mark; also writes the old month's removal and mark.
  - `unarchivePlan`: applies the patch, drops `archived`, writes the archive removal and mark.
- [ ] Run `npx vitest run src/lib/archive.test.ts`. Expect FAIL first, then PASS after implementing.
- [ ] Commit "Archive: rules for moving old tasks".

### Task 2: Trash rules (`lib/trash.ts`)

**Files:** Create `src/lib/trash.ts` and `src/lib/trash.test.ts`. Modify `src/lib/sync.ts`.

**Produces:**
- In `lib/sync.ts`: `deletedEntries<T>(data, field): (T & { id: string; deletedAt: number })[]`. It returns entries that have a mark, existing content and a string `date`.
- `type TrashKind = 'task' | 'habit' | 'tx' | 'bill' | 'saving' | 'goal' | 'event' | 'entry' | 'item' | 'folder' | 'recipe' | 'meal' | 'grocery' | 'food' | 'myFood'`
- `type TrashRaw = Record<string, unknown> & { id: string; deletedAt: number; month?: string }`
- `type TrashRow = { key: string; kind: TrashKind; id: string; month?: string; module: Module; emoji: string; title: string; note: string; deletedAt: number; photos: string[]; folderId?: string; itemIds?: string[] }`
  - `note` holds what the row's small text adds after the age, for example 「日记（2 张照片）」 or 「连里面 12 项」.
- `trashRows(raw: Partial<Record<TrashKind, TrashRaw[]>>, liveFolderIds: Set<string>): TrashRow[]`. Newest first. It applies the grouping rules below.
- `PURGE_DAYS = 30`
- `ageText(deletedAt: number, now: number): string`. It gives 「今天删的」, 「N 天前删的」, or 「还剩 N 天」 when 7 or fewer days are left. Count calendar days locally.
- `expired(rows: TrashRow[], now: number): TrashRow[]`
- `stillPurgeable(deletedAt: number | undefined, now: number, manual: boolean): boolean`. This is the transaction re-check. The mark must exist, and for an automatic purge it must be older than 30 days.
- `photosToDelete(rows: TrashRow[], others: { photos?: { id: string }[] }[]): string[]`. `others` = every live record plus every trash row not being purged.

Grouping:
- A folder row carries `itemIds`: the items in that folder whose `deletedAt` equals the folder's. Those items get no row of their own.
- A folder whose id is in `liveFolderIds` is not listed.
- Items whose `folderId` is neither live nor in the trash are not listed.

- [ ] **Tests** (`trash.test.ts`):
  - Every kind yields a row with the right module, emoji and title. A tx's title is the category plus the amount, e.g. 「午餐 RM 15.00」.
  - A moved entry (a mark with no content) and a broken entry (no `date`) are not listed.
  - A folder and the 12 items deleted with it give one row with 12 `itemIds`.
  - An item deleted earlier on its own stays its own row.
  - Orphan items are hidden.
  - A folder that also appears in `liveFolderIds` is hidden.
  - `ageText`: same day → 「今天删的」; 3 days → 「3 天前删的」; 27 days → 「还剩 3 天」.
  - `expired`: 30 days + 1 ms → in; 29 days → out.
  - `stillPurgeable`: no mark → false; manual with a fresh mark → true; automatic with a fresh mark → false.
  - `photosToDelete` keeps a photo id that another record still uses.
- [ ] Run `npx vitest run src/lib/trash.test.ts src/lib/sync.test.ts`. Expect PASS.
- [ ] Commit "Trash: rules for listing, ageing and purging".

### Task 3: Search rules (`lib/search.ts`)

**Files:** Create `src/lib/search.ts` and `src/lib/search.test.ts`.

**Produces:**
- `terms(q: string): string[]`. Apply NFKC, lower-case, and split on whitespace. Drop empty pieces.
- `type Hit = { key: string; emoji: string; title: string; sub: string; date: string | null; go: { page: Module; target: Target } }`
- `type Group = { module: Module; emoji: string; name: string; hits: Hit[] }`
- `type SearchData = { goals, tasks, events, habits, txs, bills, savings, financeSettings, entries, days, folders, items, recipes, grocery }`. Each field is the store type or `null` while it's still loading.
- `search(q: string, d: SearchData): { groups: Group[]; loading: string[] }`
  - Groups come in `MODULES` order and only non-empty groups appear. Each group's hits are complete; the 5-item limit is applied by the UI.
  - `loading` holds the names of modules whose data is still null.
- `snippet(text: string, term: string, radius = 12): string`. It wraps the match with 「…」 when cut.

Searched fields, sub-lines and targets follow the table in the spec. For the new targets:
- an event → `{ date: start, id }`;
- a habit → `{ id }`;
- a bill → `{ editBill: id }`;
- a saving → `{ tab: 'savings', id }`;
- a grocery list → `{ tab: 'grocery', id }`;
- a wellness day → `{ date }`.

Add `editBill?: string` to `Target`.

Ordering within a group:
- open tasks first;
- then records with a date, newest first;
- then everything else by title with `localeCompare(…, 'zh')`.

Amounts are searchable as `(amount / 100).toFixed(2)`.

- [ ] **Tests** (`search.test.ts`):
  - 「鸡 汤」 matches 「一锅煮鸡汤」 and not 「鸡饭」.
  - 「ROTI」 matches 「roti canai」. A full-width 「ＡＢＣ」 matches 「abc」.
  - An empty query, 「   」 or 「！？」 with nothing to match → `groups: []`.
  - Each module's searched fields:
    - a task's notes;
    - a journal entry's gratitude `items`, tags and place;
    - a collection item's field value;
    - a recipe's ingredient name;
    - a grocery list's item name;
    - a wellness day note;
    - a tx's amount: 「12.5」 matches 1250 cents.
  - Deleted records are excluded. A task with `archived: true` is included.
  - A match that isn't in the title gives `sub` = the snippet.
  - Order: an open task comes before done ones, and newer journal entries come first.
  - `loading` lists 「记账」 when `txs` is null.
- [ ] Run `npx vitest run src/lib/search.test.ts`. Expect PASS.
- [ ] Commit "Search: rules for matching across modules".

### Task 4: Backup and version 3

**Files:** Modify `src/lib/backup.ts`, `src/lib/backup.test.ts` and `src/store/backup.ts`.

The changes:
- `SCHEMA_VERSION = 3`, with `UPGRADES[2] = (b) => b`.
- `MAPS` gains `taskArchive: 'tasks'` and `MOVABLE` gains `taskArchive`. `fetchAll` reads `taskArchive`.
- In `restoreWrites`, when a backup archive entry's id is currently a `tasks` doc (complete, deleted or not), write it to `['tasks', id]` instead of the archive.
- In `restorePreview`, the 任务 row counts `tasks` plus archive entries together, and `existing` matches ids across both.

- [ ] **Tests:**
  - A version-2 backup parses and upgrades to 3.
  - A backup archive entry whose id is in current `tasks` → a write to `tasks/{id}`.
  - A backup task whose id is currently archived → a write to `tasks/{id}`. The archive is untouched.
  - The preview 任务 total = 3 tasks + 2 archived = 5.
- [ ] Run `npx vitest run src/lib/backup.test.ts`. Expect PASS.
- [ ] Commit "Backup: task archive and data version 3".

### Task 5: Stores

**Files:**
- Modify `src/store/core.ts`, `tasks.ts`, `collections.ts`, `habits.ts`, `finance.ts`, `journal.ts`, `goals.ts`, `events.ts`, `recipes.ts`, `meals.ts`, `diet.ts` and `backup.ts`.
- Create `src/store/trash.ts`.
- Update the callers in `src/pages/Tasks.tsx`, `TaskSheet.tsx`, `Calendar.tsx` and `Goals.tsx`, plus the folder delete in `CollectionSheets.tsx`.

**Produces:**
- In `core.ts`:
  - `reportTrash(kind: TrashKind, raw: TrashRaw[])` and `useTrash(): TrashRow[] | null`. It returns null until the task, collection and per-doc sources have all reported.
  - `docsSource(c, kind?)` reports the docs that have `deletedAt`.
  - `softDelete(ref, at = Date.now())`.
  - Every month-doc source reports `deletedEntries` with `month` = the doc id.
- In `tasks.ts`, `tasksSrc` opens two listeners (`tasks`, `taskArchive`) and publishes `mergeTasks(...)` once both have loaded. It reports trash from the raw docs. The functions:
  - `updateTask(t: Task, p: Partial<Task>)`, `deleteTask(t: Task)`, `completeTask(t)` and `reopenTask(t, next?)`. When `t.archived`, each one runs `unarchivePlan` in one batch.
  - `archiveOld(tasks: StoredTask[], months: Map<string, string>): Promise<number>`. It runs transactions of at most 100 tasks, re-checks each from the server with `toArchive`, and applies `archivePlan`.
- In `collections.ts`:
  - `CollectionsSettings` gains `deletedFolders?: (Folder & { deletedAt: number })[]`.
  - `deleteFolder(settings, folder, items)` moves the folder in one `setDoc` with mergeFields `['folders', 'deletedFolders']`. Its items get the same `deletedAt`.
- In `trash.ts`:
  - `restore(row: TrashRow, ctx)`. It follows the spec's 还原 column. Restoring an item whose folder is in the trash moves only the folder back.
  - `purge(rows: TrashRow[], manual: boolean): Promise<void>`. It groups rows into transactions of at most 100 and re-checks each with `stillPurgeable`.
    - Habit logs: `habitLogs/{id}_{y}` for every y from the year of `min(start, createdAt)` to this year.
    - A folder rewrites `deletedFolders` read inside the transaction. It also deletes every trashed item with that `folderId`.
    - Photos are deleted after the commit, using `photosToDelete`.
    - When offline it throws `Error('要连网才能永久删除')`.
- In `backup.ts` (store):
  - `useArchiveStarted(): boolean | null` reads `meta/system.archiveStarted`.
  - `startArchive(withBackup: boolean)` first runs `exportData` when asked, then writes `archiveStarted: true`.
  - `useNewerData` shares the same system listener.
- `useMaintenance()`, in a new `src/store/maintenance.ts`. It runs once per device per day, keyed `mylife-maintenance` in `localStorage` (inside try/catch). It runs when online, the tasks are loaded and the trash is loaded.
  - It runs `archiveOld` if `archiveStarted`, then `purge(expired(rows), false)`.
  - Errors go to the sync status errors and never reach Home.

- [ ] Update every caller to pass the task object. `grep -rn "updateTask(\|deleteTask(\|completeTask(\|reopenTask(" src/pages` should then show no id-only call.
- [ ] Run `npx tsc -b && npm test`. Expect it to be clean and all tests to pass.
- [ ] Commit "Trash and archive: stores, restore, purge and daily upkeep".

### Task 6: Quick add

**Files:**
- Create `src/pages/QuickAdd.tsx`.
- Modify `src/App.tsx` (render `<QuickAdd page go jump />` on every page and shift the Switcher's position) and `src/pages/TaskSheet.tsx` (create mode when `task.id === ''` → `addTask`).
- Add `onSaved?: (id: string, title: string) => void` to `TxSheet`, `EntrySheet`, `EventSheet`, `GoalSheet` and `ItemSheet`.
- In `src/pages/Diet.tsx`, export `AddFoodSheet` with `onSaved`.

The button positions:
- In modules, ＋ sits at `right-[88px]` beside ⋯.
- On Home it sits at `right-4`.
- Both are `z-10`, like `Switcher`.

The menu:
- It uses `useBack` and arrow keys like `Switcher`.
- The data hooks live in an inner component mounted only while the menu is open.
- A button whose data is still null shows 「…」 and is disabled.

The toast:
- It sits at `bottom-[calc(env(safe-area-inset-bottom)+88px)]` and lasts 4 s.
- It shows no 「去看看」 when the item's module is the current page.
- 「去看看」 calls `go` from Home and `jump(page, {id}, current, {})` from a module.

Water:
- `addToDayLog(h, today, 1)` → the toast 「💧 喝水 v/target 单位 · 撤销」. 撤销 is `addToDayLog(h, today, -1)`.
- The water cell is hidden when `waterHabit(...)` is null.

Collections: a folder picker sheet that is skipped when only one folder is visible. With no folders, it shows 「先在收藏里建一个收藏夹」 with a button that calls `go('collections')`.

- [ ] Run `npm run dev`. Screenshot at 375px: Home with ＋, a module with ＋ and ⋯, the open menu, and the toast after saving a task. Check that tsc is clean.
- [ ] Commit "Quick add: ＋ on every page opens the module's own add sheet".

### Task 7: Search UI and targets

**Files:**
- Create `src/pages/SearchSheet.tsx`.
- Modify `src/pages/Home.tsx` (🔍 to the left of `SyncBadge`).
- Modify the module targets:
  - `Habits.tsx`: `target.id` opens HabitDetail.
  - `Calendar.tsx`: `target.id` opens the EventSheet on `target.date`.
  - `Finance.tsx`/`Accounts.tsx`: `editBill`.
  - `Savings`: open by id.
  - `Recipes.tsx`: `tab: 'grocery'` plus an id opens the list.

The SearchSheet:
- It uses the full-height `Sheet` and an autofocus input.
- Each group shows 5 hits. 「还有 N 条 ›」 expands it.
- `<Mark>` highlights every term.
- When nothing matches it shows 「没有找到「q」」. The loading line is 「还在载入：…」.
- A module-level `lastSearch = { q, expanded, reopen }` lives in `SearchSheet.tsx`. Tapping a hit sets `reopen = true` and calls `go(page, target)`. When Home mounts with `reopen` set, it reopens the sheet. Closing the sheet clears it.

- [ ] Screenshot: the search for 鸡 with sample data, and the results after pressing back.
- [ ] Commit "Search: find anything from Home".

### Task 8: Trash UI, delete copy, archive prompt

**Files:**
- Create `src/pages/TrashSheet.tsx`.
- Modify `src/pages/Home.tsx`: the 「🗑️ 回收站 · N 项」 link below 从备份恢复, the archive prompt card, and `useMaintenance()`.
- Update the delete confirms listed in the spec: TaskSheet, HabitDetail, TxSheet, Accounts (bill), Savings, Journal, Collections, CollectionSheets (folder), Goals, EventSheet, RecipeSheet, Meals, Grocery and Diet ×2.
- Add 「（不会进回收站）」 to the confirms for milestones, savings moves, exercise, collection notes, grocery items and SOPs.

The TrashSheet:
- Rows show `emoji · title`, with the small text `note · ageText`.
- A row's 还原 button calls `restore`.
- Tapping the row opens a small sheet with 还原 and 永久删除. 永久删除 asks `confirm` first.
- 清空回收站 asks 「永久删除回收站里的 N 项（包括照片）？删了就找不回来。」
- When it's empty it shows 「回收站是空的」.
- An offline purge shows the thrown message.

The archive card shows only when `useArchiveStarted() === false`. Its copy and its two buttons come from the spec.

- [ ] Screenshot: the trash with sample rows, the confirm text, and the archive card.
- [ ] Commit "Trash: restore or delete for good; delete prompts mention the trash".

### Task 9: Finish

- [ ] Run `npx tsc -b && npm test && npm run build`. Expect all of them to pass.
- [ ] Update the README: the features paragraph; the data section (`taskArchive`, `deletedFolders`, `archiveStarted`, schemaVersion 3); the 备份 list; and the test list.
- [ ] Add a 「实际做法补充」 section to the design doc.
- [ ] Commit "README and design: quick add, search, trash, archive".
- [ ] Get a whole-branch review from a fresh reviewer and fix every finding, minors included. Then fast-forward merge into `main` and delete the branch. Don't push.
