# Review, Timeline, Data Health Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sprint 8 — weekly/monthly/yearly review with reflection, a life timeline, a data-health page, and settings changes (habit rules, budget) that never rewrite past numbers.

**Architecture:** Pure rules in `src/lib` (habits rule history, budget history, `review.ts`, `timeline.ts`, `health.ts`) with Vitest tests; stores add a raw-snapshot registry in `core` (like the trash registry) plus small write helpers; three new non-module pages (`review`, `timeline`, `health`) wired into `App` like modules, entered from Home.

**Tech Stack:** React 19 + TS + Vite + Tailwind, Firebase Firestore (persistent cache), Vitest.

**Spec:** `docs/2026-11-25-review-timeline-health-design.md`

## Global Constraints

- UI text in plain Chinese, same tone as the rest of the app; no red text, no scores, no comparison with the previous period.
- Every number reuses module functions (`rate`, `monthSummary`, `dayMood`, `sleepMinutes`, `entryTitle`, `closedOn`, `isDone`, `saved`…); no second copy of a rule.
- Writes go through `track()` / existing store helpers; field-path writes for maps (`past.{date}`, `pastBudgets.{month}`, `healthIgnore.{key}`).
- Data health never changes data on its own; every fix is a button with `confirm()`.
- `schemaVersion` 3 → 4; backup upgrade 3 → 4 is the identity.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; branch `sprint8`; never push.
- Test command: `npx vitest run` (whole suite) and `npx tsc -b` must be clean before each task's last commit.

## Review Focus

1. Habit `past` keys from another device with a different clock (key ≥ today, or two keys for the same day): `ruleOn` must stay deterministic and today must use the current rule.
2. Weeks that cross a month or year: review label, `periodOf`, Finance `month` target and the Home row text.
3. Deleted / archived records in duplicates, orphan checks and highlights: deleted never counts; a goal in the trash is not "gone".
4. Data health before listeners report and after logout: no false "都没问题" while loading; the raw registry is cleared on logout.
5. A reflection entry deleted then rewritten, or restored next to a newer one: the review shows the latest `updatedAt` live entry.

Each is pinned by a test in the owning task (marked **RF1–RF5**).

---

### Task 1: Habit rules keep the past (G4)

**Files:**
- Modify: `src/types.ts` (Habit), `src/lib/habits.ts`, `src/store/habits.ts`, `src/pages/HabitSheet.tsx`
- Test: `src/lib/habits.test.ts`, `src/store.test.ts`

**Interfaces:**
- Produces:
  - `type HabitRule = { schedule: Schedule; target: number }`; `Habit.past?: Record<string, HabitRule>` (key = last day the rule applied, inclusive).
  - `ruleOn(h: Habit, d: string): Habit` — `h` with the rule for day `d`.
  - `ruleChange(h: Habit, next: Pick<Habit, 'schedule' | 'target'>, today: string): FieldWrite | null`.
  - `tally(h, logs, from, to, today): { days: { done: number; due: number }; weeks: { achieved: number; counted: number; frac: number }; last: { count: number; times: number } | null }`.
  - `editHabit(h: Habit, p: Partial<Habit>, today: string): void` (store).

- [ ] **Step 1: Failing tests** in `habits.test.ts` (group `改安排不改写过去`), using the file's `H`, `check`, `done` helpers:
  - `ruleOn`: `past: { '2026-11-10': A, '2026-11-20': B }` → day 11-05 gets A, 11-10 gets A, 11-15 gets B, 11-21 gets current; keys in any insertion order give the same answer (**RF1**, corrected after final review: today always uses the current rule even when another device left a key ≥ today — `ruleOn(h, d, today)` returns `h` for `d >= today`; earlier days still use that key; `ruleChange` writes nothing when any key ≥ yesterday exists).
  - Target change: `H({ target: 6, past: { '2026-11-19': { schedule: { type: 'daily' }, target: 8 } } })`, logs `{ '2026-11-18': { v: 7 } }` → `dayState(...,'2026-11-18')` is `'partial'`; `'2026-11-20'` with v 7 is `'done'`; `heatmap` level for 11-18 is 3 (7/8).
  - Daily → weekly 3×: `check({ schedule: { type: 'weekly', times: 3 }, start: '2026-11-02', past: { '2026-11-15': { schedule: { type: 'daily' }, target: 1 } } })`, done every day 11-02…11-08 and 11-16, 11-17 → `rate(h, logs, '2026-11-02', '2026-11-08', T)` is 1 (days); `rate` for week 11-09…11-15 with nothing done is 0; `isDue(h,'2026-11-10')` true, `isDue(h,'2026-11-17')` false; `weekState(h, logs, '2026-11-16', T)` counts 2 with times 3.
  - Same habit with no `past` field gives exactly the old numbers (all existing tests stay green, unchanged).
  - Streaks: weekly-now habit above → `streaks` and `currentStreak` only count weeks from 2026-11-16; a target-only change keeps the day streak running across the change.
  - `tally` for the week 11-16…11-22 of the weekly habit: `last` = `{ count: 2, times: 3 }`, `days.due` 0.
  - `ruleChange`: no change → null; schedule change on T → `{ path: ['past', '2026-11-22'], value: { schedule: old, target: old } }`; `past['2026-11-22']` already there → null; habit started today → null.
- [ ] **Step 2:** `npx vitest run src/lib/habits.test.ts` → new tests FAIL (`ruleOn` not exported).
- [ ] **Step 3: Implement** in `lib/habits.ts`:
  - `ruleOn`: smallest key ≥ d in `h.past`, spread over `h`; no `past` → `h` itself.
  - `isDue`, `dayState`, `heatmap` level: use `ruleOn(h, d)` for schedule and target.
  - `weekState(h, logs, monday, today)`: rule = `ruleOn(h, sunday)` for `times`; each day's "done" uses `ruleOn(h, d).target`.
  - `streakStart(h)`: max(`h.start`, day after the latest `past` key whose rule is weekly-ness-different from the current rule). `streaks`/`currentStreak` start there.
  - `tally` (algorithm, the old `rate` split by week mode; a week's mode = `ruleOn(h, sunday).schedule.type === 'weekly'`):
    ```
    days: for d in [max(from,start) .. min(to,today)]: skip if week of d is weekly-mode or !isDue(h,d);
          s = dayState; skip 'skipped' and (today && s!=='done'); done += s==='done'; due++
    weeks: for monday m from (from if Monday else next Monday) while m <= to: skip unless weekly-mode;
          {count,state} = weekState; last = {count, times: timesOf(ruleOn(h, sunday))};
          if achieved|missed: frac += min(count/times,1); counted++; achieved += state==='achieved'
    ```
  - `rate` = `(days.done + weeks.frac) / (days.due + weeks.counted)`, null when 0.
  - `ruleChange`: null when schedule (`sameValue`) and target unchanged, when `addDays(today,-1) < h.start`, or when `past[yesterday]` exists; else the write above.
  - `todayList` uses `ruleOn(h, today)` for the weekly branch.
- [ ] **Step 4:** `editHabit` in `store/habits.ts`: `updateDoc(ref, { ...clean(p), [`past.${key}`]: value })` when `ruleChange` gives a write; else same as `updateHabit`. Store test in `store.test.ts`: editing schedule calls `updateDoc` with `'past.2026-11-24'` key (fake date via `vi.setSystemTime`), editing only the name does not.
- [ ] **Step 5:** `HabitSheet`: existing habit save uses `editHabit(habit, changes(...), today)`. Under the schedule/target fields, when the form's schedule or target differs from the saved habit and `addDays(today,-1) >= habit.start`, show `从今天起用新的安排。以前的日子照旧按「${describe(ruleOn(habit, yesterday))}」算，以前的完成率不会变。` (lav-soft box, `text-sm`).
- [ ] **Step 6:** `npx vitest run` and `npx tsc -b` → all pass. Commit `Habits: changing the schedule or target keeps past days on the old rule`.

### Task 2: Budget history and month ranges

**Files:**
- Modify: `src/types.ts` (FinanceSettings, Target), `src/lib/finance.ts`, `src/store/finance.ts`, `src/pages/Finance.tsx`, `src/pages/FinanceReport.tsx`
- Test: `src/lib/finance.test.ts`

**Interfaces:**
- Produces:
  - `FinanceSettings.pastBudgets?: Record<string, Budget>` (key = last month the budget applied).
  - `budgetFor(s: Pick<FinanceSettings, 'budget' | 'pastBudgets'>, month: string): Budget`
  - `budgetChange(s: FinanceSettings, next: Budget, month: string): FieldWrite[]`
  - `rangeSummary(txs: Tx[], from: string, to: string): { spend; income; net }`; `rangeCategorySpend(txs, from, to): { category; spent }[]` (monthSummary / categorySpend become wrappers).
  - `monthsBack(month: string, today: string): number`.
  - `Target.month?: string` (Finance ledger opens at that month), `Target.period?: 'week' | 'month' | 'year'`.
  - `saveBudget(s: FinanceSettings, next: Budget, month: string)` (store).

- [ ] **Step 1: Failing tests**:
  - `budgetFor`: `pastBudgets: { '2026-09': A, '2026-10': B }`, current C → 2026-08 → A, 09 → A, 10 → B, 11 → C.
  - `budgetChange(s, next, '2026-11')` → `[{path:['budget'],value:next},{path:['pastBudgets','2026-10'],value:old}]`; when `pastBudgets['2026-10']` exists → only the budget write; same budget → only the budget write; January → key `'2025-12'`.
  - `rangeSummary` over 11-16…11-22 counts refunds and ignores transfers; equals `monthSummary` for a whole month; `rangeCategorySpend` ordering.
  - `monthsBack('2026-09','2026-11-25')` = 2; `monthsBack('2025-12','2026-01-05')` = 1.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement; `saveBudget` = `writeFields(financeDoc(), budgetChange(...))`.
- [ ] **Step 4:** `Finance.tsx`: initial `back` from `target.month` (`monthsBack`, never negative); budget line uses `budgetFor(settings, month)`. `FinanceReport`: rows use `budgetFor(settings, month)`; 「设预算」 only when `month === today.slice(0,7)`; BudgetSheet text `从这个月起用这一套；以前的月份不变。空着就是不设预算。`; save via `saveBudget(settings, next, today.slice(0,7))`.
- [ ] **Step 5:** `npx vitest run`, `npx tsc -b` pass. Commit `Budget: a change applies from this month; past months keep theirs`.

### Task 3: Timeline rules

**Files:**
- Create: `src/lib/timeline.ts`, `src/lib/timeline.test.ts`

**Interfaces:**
- Produces:
  - `type TLKind = 'journal' | 'goal' | 'collection' | 'event' | 'recipe' | 'saving'`; `TL_KINDS: [TLKind, string][]` (日记 目标 收藏 事件 食谱 存钱).
  - `type TLItem = { key: string; kind: TLKind; date: string; emoji: string; title: string; sub: string; photo: string | null; go: { page: Module; target: Target } }`
  - `type TLData = { entries: Entry[]; goals: Goal[]; folders: Folder[]; items: Item[]; events: CalEvent[]; recipes: Recipe[]; savings: SavingGoal[] }`
  - `timeline(d: TLData, today: string): TLItem[]` — date desc, same date in `TL_KINDS` order.
  - `byMonth(list: TLItem[]): { month: string; title: string; items: TLItem[] }[]` — title `2026 · 11 月` for the first group of each year, then `10 月`.

- [ ] **Step 1: Failing tests** (one `it` per row of the design's table): journal (mood emoji / 📖, type name + place, first photo id, go `journal {id}`); goal done on `closedOn`, cancelled not included; milestone `doneAt` with goal title as sub; collection only when `doneAt` and status is the folder's last (sub `书单 · ★★★★`); event only `repeat: 'none'` and `start <= today`, multi-day sub `日历 · 8–10 日`, cross-month `日历 · 1月30日 – 2月2日`, go `calendar {date, id}`; recipe first cooked date `第一次煮 番茄牛腩`; saving first date cumulative ≥ target (`存够了「旅行基金」`, sub `RM 3,000.00` via `formatMoney`), withdrawals later don't remove it; nothing dated after today; ordering; `byMonth` titles across a year boundary.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** suite + tsc pass. Commit `Timeline: rules for what goes on the life timeline`.

### Task 4: Review rules

**Files:**
- Create: `src/lib/review.ts`, `src/lib/review.test.ts`

**Interfaces:**
- Consumes: `tally`, `rate`, `ruleOn` (Task 1); `rangeSummary`, `rangeCategorySpend`, `budgetFor`, `budgetUse` (Task 2); `TLItem` (Task 3).
- Produces:
  - `type Kind = 'week' | 'month' | 'year'`; `type Period = { kind: Kind; from: string; to: string; key: string }` (key `week:2026-11-16`, `month:2026-11`, `year:2026`).
  - `periodOf(kind, date): Period`; `startPeriod(kind, today): Period` (week: Mon–Wed → last week; month: day ≤ 7 → last month; year: Jan 1–7 → last year); `shiftPeriod(p, n)`; `hasNext(p, today)`.
  - `periodLabel(p, today)`: week `11月16日 – 22日`, `11月30日 – 12月6日`, other year `2025年12月29日 – 2026年1月4日`; month `2026年11月`; year `2026年`.
  - `reviewTitle(p, today)`: `11月16日 – 22日 一周回顾`, `2026年11月回顾`, `2026年回顾`; `reviewDate(p, today)` = min(p.to, today).
  - `QUESTIONS` (做得好的事 / 遇到的困难 / 接下来最想做好的一件事); `reviewBody()` = each question + `：` on its own line, blank line between.
  - `reviewEntry(entries: Entry[], p): Entry | null` — `e.review === p.key`, latest `updatedAt`.
  - `type HabitLine = { habit: Habit; text: string; done: boolean }`
  - `type ReviewData = { tasks: Task[]; habits: Habit[]; logs: Record<string, Logs>; txs: Tx[]; finance: FinanceSettings | null; entries: Entry[]; days: Record<string, WellDay>; highlights: TLItem[] }`
  - `type Review = { tasks: Task[]; spend: number; income: number; top: { category: string; spent: number }[]; budgetPct: number | null; habits: HabitLine[]; journal: { count: number; week: (Mood | null)[] | null; moods: { mood: Mood; days: number }[] }; body: { times: number; minutes: number; sleep: number | null; weight: { from: number; to: number } | null }; highlights: TLItem[] }`
  - `review(p, d, today): Review`; `isEmpty(r: Review): boolean`; `homeReviewText(r): string` (`完成 12 件 · 支出 RM 412.00`, zeros left out, fallback `看看这一段`).
  - `Entry.review?: string` added to `src/types.ts`.

- [ ] **Step 1: Failing tests**: periods (Mon/Wed/Thu/Sun defaults, month 7th vs 8th, Jan 7 vs 8, shift across year, `hasNext` false for the current period); labels including cross-year (**RF2**); tasks done in range by local `closedAt` date incl. `archived: true`, cancelled excluded; habit lines `6/7 天`, weekly week `2/3 次` (done false), month `3/4 周`, mixed-mode `%`, a habit with nothing due is left out; money with refunds and top 3, `budgetPct` only for month kind using that month's budget; journal week strip of 7 with `dayMood`, month mood counts; body sleep average skips days without both times, weight needs two days; highlights = given list filtered to the range in date order; `isEmpty`; `reviewEntry` picks latest `updatedAt` and ignores other keys (**RF5**); `homeReviewText`.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** suite + tsc pass. Commit `Review: rules for weekly, monthly and yearly reviews`.

### Task 5: Data health rules and the raw registry

**Files:**
- Create: `src/lib/health.ts`, `src/lib/health.test.ts`, `src/store/health.ts`
- Modify: `src/store/core.ts`, every store file with an `onSnapshot` (tasks, habits, finance, journal, wellness, collections, meals, diet, backup) and `docsSource`, `src/store/backup.ts`, `src/store/index.ts`, `src/lib/backup.ts` (`SCHEMA_VERSION = 4`, `UPGRADES[3]` identity)
- Test: `src/lib/backup.test.ts` (upgrade 3 → 4 keeps data)

**Interfaces:**
- Produces:
  - core: `type RawDoc = { id: string; data: () => Record<string, unknown> | undefined }`; `reportRaw(name: string, docs: RawDoc[])`; `useRawDocs(): Record<string, RawDoc[]>`; cleared in `authChanged(false)`. Names: collection ids (`tasks`, `taskArchive`, `habitLogs`, `finance`, …) and `meta/finance`, `meta/collections`, `meta/wellness`, `meta/settings`, `meta/system`.
  - lib: `DOC_LIMIT = 1048576`, `PHOTO_LIMIT = 1073741824`; `jsonBytes(v)`; `docSizes(raw): { name; id; bytes }[]` (cached per docs array in a `WeakMap`); `docLabel(name, id, data, habits: Habit[])`; `incomplete(raw): { name: string; id: string; field?: string }[]`; `goalOrphans({ tasks, habits, savings, goals, binnedGoals: Set<string> })`: `{ kind: 'task' | 'habit' | 'saving'; id; title }[]` (archived tasks skipped); `folderOrphans(items, folders, deletedFolders)`; `recipeOrphans(meals, recipes, binnedRecipes: Set<string>)`; `type Dup = { key; what; sub; go }`; `duplicates({ txs, tasks, entries, events, foods }, ignored: Set<string>): Dup[]`; `backupDue(last: number | null, now: number)`.
  - store: `useSystemInfo(): { lastBackup: number | null; ignored: Set<string> } | null`; `noteBackup()` called after a successful `exportData` and `downloadBackup`; `useHealth(): Health | null` (null until every source it needs has loaded — **RF4**); `clearGoalLinks(refs)`, `moveToFolder(items, folder)`, `cleanIncomplete(refs)` (one `writeBatch`: per-record `delete`, month entries `deleteField` on `field.id`), `ignoreDup(key)`.
  - `type Issue` union with `kind`: `'photos' | 'doc' | 'backup' | 'sync' | 'goals' | 'folder' | 'recipe' | 'dup' | 'incomplete'`; `Health = { photoBytes; largest: { label; bytes } | null; lastBackup; issues: Issue[]; checked: string[] }`; `healthIssues(input): Issue[]` in lib (each check wrapped in `orNull`).

- [ ] **Step 1: Failing tests** (`health.test.ts`): `jsonBytes` counts UTF-8 (`'喝水'` > 2); `docSizes` largest first; `docLabel` for `finance/2026-11` (`2026 年 11 月的账`), `habitLogs/h1_2026` (`习惯「喝水」2026 年的打卡`), `items/x` (`收藏「…」`), `meta/finance` (`记账设定`), unknown name falls back to `name/id`; `incomplete` finds a task doc without `createdAt`, a journal entry without date, an archived task without `createdAt`, and ignores mark-only entries; `goalOrphans` skips goals that are live or binned and archived tasks (**RF3**); `folderOrphans` treats `deletedFolders` as present; `recipeOrphans`; `duplicates`: two identical txs 3 s apart → one Dup `11月21日两笔一样的支出` with `相隔 3 秒`, 2 min apart → none, different note → none, ignored key → none, three in a row → `3 笔`; tasks/entries/events/foods each produce one; `backupDue` null → true, 31 days → true, 29 → false; `healthIssues` order and thresholds (photos 80%, doc 70%).
- [ ] **Step 2:** run → FAIL. **Step 3:** implement lib, registry, `reportRaw` calls (in `docsSource` use `c().id`), `useSystemInfo`/`noteBackup`, `useHealth`, fixes, schema bump. Add a `backup.test.ts` case: a version-3 backup upgrades to 4 unchanged.
- [ ] **Step 4:** suite + tsc pass. Commit `Data health: checks, raw snapshot registry, last backup date`.

### Task 6: Review and timeline pages

**Files:**
- Create: `src/pages/Review.tsx`, `src/pages/Timeline.tsx`
- Modify: `src/types.ts` (`Page`), `src/App.tsx`, `src/pages/QuickAdd.tsx` (page prop type), `src/pages/Overview.tsx` (`Go` type, new `Reviews` block), `src/pages/Home.tsx`, `src/pages/EntrySheet.tsx` (hide the reflection prompt line when `entry.review`)

**Interfaces:**
- Consumes: Tasks 3–4.
- Produces: `type Page = 'home' | Module | 'review' | 'timeline' | 'health'` in `types.ts`; `App` `jump(p: Module, t, from: Page, back)`; extra pages get a back-button label (`回顾`, `时间线`, `资料健康`).

- [ ] **Step 1:** `App`: `PAGES` covers the three extra pages (`health` placeholder renders `null` until Task 7); header label for `jumpedFrom` uses a names map; Switcher/QuickAdd accept `Page`.
- [ ] **Step 2:** `Review.tsx` per design §2: label = `periodLabel`, h1 `回顾`, chips 周/月/年, ‹ › with `hasNext`; one card with the blocks in the design table (blocks with no data left out; `isEmpty` → 「这段时间没有记录」); 完成任务 expands the list in place; taps call `onJump` (tasks `{id}`, habits `{id}`, finance `{month}`, journal, wellness, highlight `go`); reflection card with `QUESTIONS` / entry body, 「写下来」/「改一改」 opening `EntrySheet` with `{ ...blankEntry(date), type: 'reflection', title: reviewTitle, body: reviewBody(), review: p.key }` or the existing entry. Module-level `lastReview` keeps kind + period across jumps; `target.period` picks the kind on entry from Home.
- [ ] **Step 3:** `Timeline.tsx` per design §3: chips (全部 + `TL_KINDS`), `byMonth` groups, rows with `Thumb` for photos, 40 at a time + 「更早的」, module-level `lastTimeline` keeps chip and count.
- [ ] **Step 4:** Home: `Reviews` block after `ThisMonth` (rows: 一周回顾 / `N 月回顾` with `periodLabel` + `homeReviewText`, 「还在进行中」 when current; 生活时间线), then `LookBack`. Each block in `orNull`.
- [ ] **Step 5:** `npx vitest run`, `npx tsc -b`, `npm run build` pass. Commit `Review and timeline pages, reachable from Home`.

### Task 7: Data health page

**Files:**
- Create: `src/pages/Health.tsx`
- Modify: `src/App.tsx`, `src/pages/Home.tsx`, `src/pages/SyncSheet.tsx` (export `SyncSheet` and `summary`)

- [ ] **Step 1:** `Health.tsx` per design §4: status card (photos bar, largest doc bar, last backup, sync line opening `SyncSheet`); issue cards in `healthIssues` order with their buttons (`exportData`, `SyncSheet`, `clearGoalLinks`, folder picker sheet → `moveToFolder`, `onJump` for dup `go`, `ignoreDup`, `cleanIncomplete`), each fix behind `confirm()`; 「都没问题」 when no issues; 「也检查了：…」 line from `checked`; `useHealth() === null` → 「检查中…」.
- [ ] **Step 2:** Home: replace the photo MB line with `🩺 资料健康` + ` · N 项建议` (from `useHealth()`), `go('health')`.
- [ ] **Step 3:** suite + tsc + build pass. Commit `Data health page and Home link`.

### Task 8: Docs and screen check

**Files:**
- Modify: `README.md`, `docs/2026-11-25-review-timeline-health-design.md` (「实际做法补充」), `.preview/seed.ts` (local only)

- [ ] **Step 1:** README: review/timeline/health, `past`, `pastBudgets`, `review`, `meta/system.lastBackup` / `healthIgnore`, schema 4.
- [ ] **Step 2:** Preview harness: seed a habit with `past`, a duplicate tx pair, a task linked to a missing goal, a done collection item, a past trip event; screenshot Home bottom, review week/month, timeline, health at 390×844; fix anything visibly wrong.
- [ ] **Step 3:** design doc 「实际做法补充」 for anything decided while building. Suite + tsc + build pass. Commit `README and design: review, timeline, data health`.
