# 日历接入 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show dated things from every module on the calendar, filter by source, and jump to the source item with Back returning to the calendar.

**Architecture:** `lib/calendar.ts` maps each module's already-loaded data into `CalItem`s per day (no copies stored). `App.tsx` gains `jump(page, target, back)` with one extra history layer. Each page takes an optional `target` and opens it once when its data arrives.

**Tech Stack:** React 19, TypeScript, Tailwind 4, Firestore, Vitest.

**Spec:** `docs/2026-11-24-calendar-sources-design.md`

## Global Constraints

- No stored copies. Everything is derived from the store hooks at render time.
- Chinese UI; never red.
- The source order is fixed by the spec's 排序 list.
- Health and habit rows never appear for days after today, and never count toward month dots.
- `localStorage` is a convenience only. Wrap it in try/catch.
- Commit as anghuiting; never push.

## Review Focus

1. A task completed late at night: `closedAt` must become the local date via `toISO(new Date(closedAt))`, not a UTC slice. Pinned by test `task done goes on completion day`.
2. A monthly bill due on the 31st in a 30-day month (`nextDue` clamps), viewed across a month boundary. Pinned by test `bill dues in range`.
3. A target item that no longer exists (deleted meanwhile) only lands on the page; nothing crashes. Covered by `useOpenOnce` only firing when the item is found.
4. Back from a jumped page returns to the calendar on the same day; ⌂ or the switcher clears the extra layer. Manual check.
5. Filters hide a whole source, including from dots. Pinned by test `hidden sources`.

---

### Task 1: Source rules

**Files:**
- `src/types.ts`: move `Module` here from Home and add `Target`;
- `src/lib/finance.ts`: add `paidTx`, and make `upcomingBills` use it;
- `src/lib/calendar.ts`;
- `src/lib/calendar.test.ts`.

**Interfaces (Produces):**
```ts
// types.ts
export type Module = 'goals' | 'tasks' | 'calendar' | 'habits' | 'finance' | 'journal' | 'wellness' | 'collections'
export type Target = { id?: string; date?: string; folderId?: string; billId?: string; tab?: 'savings' }
// lib/finance.ts
export function paidTx(bill: Bill, due: string, txs: Tx[]): Tx | undefined
// lib/calendar.ts
export type Source = 'event' | 'task' | 'money' | 'goal' | 'journal' | 'health' | 'habit' | 'collection'
export const SOURCES: [Source, string, string][]  // [source, emoji, name] in filter order: 事件 任务 记账 目标 日记 健康 习惯 收藏
// CalItem gains: source: Source; sub: string; done: boolean; important: boolean; go: { page: Module; target: Target } | null
export type CalData = { today: string; events: CalEvent[]; tasks: Task[]; bills: Bill[]; txs: Tx[]; savings: SavingGoal[]; goals: Goal[];
  entries: Entry[]; days: Record<string, WellDay>; habits: Habit[]; logs: Record<string, Logs>; folders: Folder[]; items: Item[] }
export function calendarDays(d: CalData, from: string, to: string, hidden: Set<Source>): Map<string, CalItem[]> // events + sources, sorted
export const dotCount = (items: CalItem[]) => number  // excludes health and habit
```
- `itemsByDay` (events only) stays for `homeCalendarText`. Event items get `sub: ''`, `done: false`, `important: false`, `go: null`.

- [ ] **Step 1: Write the failing tests.** Use fixtures with today `'2026-11-24'`.
  - `task open on its date`: `{date:'2026-11-26', status:'open'}` lands on 11-26 with `go {page:'tasks', target:{id}}`.
    - An open task dated 11-20 gets sub '过期'.
    - `important: true` gets sub '重要'; when also overdue, sub is '重要 · 过期'.
  - `task done goes on completion day`: `status:'done', date:'2026-11-20', closedAt: new Date(2026,10,23,23,30).getTime()` lands on 11-23 with `done: true`. A cancelled task is absent.
  - `bill dues in range`: a monthly bill on day 31 in Nov 1 – Dec 31 gives items on 11-30 and 12-31.
    - The title is `电费 RM120.00` (formatMoney gives `RM120.00`).
    - With a tx `{billId, date:'2026-11-29'}`, the 11-30 item has `sub '已记'`, `done: true` and `go.target {id: tx.id}`. The 12-31 item has `sub '还没记'` and `go.target {billId, date:'2026-12-31'}`.
  - `saving deadline`: `deadline '2026-12-01'` gives sub '存钱截止' and `go {page:'finance', target:{tab:'savings'}}`.
  - `goal due`:
    - a doing goal with `due '2026-11-24'` gives sub '截止日';
    - a done goal is absent;
    - a year goal period '2026' with no due lands on 12-31.
  - `journal`: an entry with no title and body '今天很开心\n…' gets title '今天很开心'. With mood 1 the emoji is `MOODS[0].emoji`.
  - `health`: a day 11-23 with sleep 23:00→06:40 and mood 2 gives title containing '睡 7 小时 40 分' (`formatDuration` output). Nothing appears on 11-25.
  - `habit`: one daily habit started 11-01 with a log on 11-23 `{v:1}` gives 11-23 title '完成 1/1', 11-22 title '完成 0/1', and nothing on 11-25.
  - `collection`: folder `{fields:[{id:'d', name:'上映日期', type:'date'}]}` and item `values {d:'2026-11-26'}` give an item on 11-26 with sub '上映日期' and `go {page:'collections', target:{id, folderId}}`. A hidden folder is absent.
  - `order`: one day with a timed event 10:00, an all-day event, a journal entry, a task and a goal sorts as [all-day event, goal, task, timed event, journal].
  - `hidden sources`: `hidden = new Set(['task'])` gives no task items.
  - `dotCount`: a day with one task, one health and one habit item gives 1.
- [ ] **Step 2: Run** `npx vitest run src/lib/calendar.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Rank map: event-all-day 0, goal 1, task 2, money 3, collection 4, event-timed 5, journal 6, health 7, habit 8.
  - Within a rank:
    - tasks: important first, then title;
    - timed events: by `from`;
    - everything else: by title.
- [ ] **Step 4: Run** `npx vitest run`. Expected: all pass (the finance tests still pass after the `paidTx` refactor).
- [ ] **Step 5: Commit** `"Calendar sources: tasks, money, goals, journal, health, habits, collections"`.

### Task 2: Jump and return

**Files:**
- `src/App.tsx`;
- `src/ui.tsx` (`useOpenOnce`);
- `src/pages/Home.tsx` (import `Module` from types);
- `src/pages/Tasks.tsx`, `Goals.tsx`, `Journal.tsx`, `Collections.tsx`, `Wellness.tsx`, `Finance.tsx`, `Habits.tsx`, `Calendar.tsx`.

**Interfaces:**
- `export function useOpenOnce<T>(item: T | null | undefined, open: (it: T) => void): void` calls `open` the first time `item` is truthy.
- Every page component takes `{ target?: Target | null }`. `Calendar` also takes `onJump: (page: Module, target: Target, sel: string) => void`.
- In `App`:
  - `PAGES` becomes `(target, jump) => ReactNode`;
  - `jump` pushes a back layer whose handler sets the page to `'calendar'` with target `{ date: sel }`;
  - `go` releases the jump layer first.

- [ ] **Step 1:** Implement the App and page changes per the spec's 跳过去、跳回来 section.
- [ ] **Step 2: Verify** with `npx tsc -b && npx vitest run`.
- [ ] **Step 3: Commit** `"Calendar: jump to the source item; Back returns to the calendar"`.

### Task 3: Calendar UI

**Files:**
- `src/pages/Calendar.tsx`;
- `src/store` (hooks already exist).

- [ ] **Step 1: Build the UI.**
  - Load every hook listed in `CalData`, and show 载入中… until all have arrived.
  - Filter chips use `chipRow` with toggle styling. Store `hidden` in `localStorage['mylife.calendarHidden']`.
  - `ItemRow`:
    - The time column shows `itemTime` for events and the source name for the others.
    - Tasks get a tick button in place of the emoji, which calls `completeTask` or `reopenTask`.
    - `done` rows are struck through and muted.
    - Tapping the row opens the event editor or calls `onJump`.
  - Month dots use `dotCount`.
  - The day view lists `allDay` items in a `DayList` card above the timeline.
- [ ] **Step 2: Verify** with `npx tsc -b && npx vitest run && npm run build`.
- [ ] **Step 3: Commit** `"Calendar: source filters, mixed day lists, task ticks"`.

### Task 4: Docs

- [ ] Update the README module notes, and the design doc's 实际做法补充 if anything changed. Then commit.
