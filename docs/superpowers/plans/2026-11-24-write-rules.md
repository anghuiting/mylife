# Sprint 1B 写入规则 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Split the data layer, share listeners, soft-delete with markers, partial-field writes, habit +1 increments, safe category adds, a sync status panel and Android back handling.

**Spec:** `docs/2026-11-24-write-rules-design.md`.

## Global Constraints
- No new dependencies; no `undefined` in Firestore writes; existing data stays readable without migration (new fields optional).
- Edits never overwrite `deletedAt` / `deleted`; deletes never remove user content (except the auto-created next task on undo).
- Pages keep importing from `'../store'`. Tests only for `src/lib/`. Local commits as `anghuiting`; merge into local `main` when done; never push.

## Review Focus
1. A record deleted on one device and edited offline on another stays deleted (per-item `deletedAt`; month `deleted.{id}`), and every reader hides deleted records (including Home, wellness water habit, collections, finance reports).
2. Moving a tx/entry across months leaves a marker in the old month and clears one in the new month; no duplicates.
3. Partial writes: only changed top-level fields are sent; month entries write per field; nothing writes `undefined`.
4. Shared listeners: one Firestore listener per source, reset on logout; settings default-writes still happen once.
5. Back stack: back closes the top sheet, then returns home, then leaves; closing by button doesn't leave a stray history entry.
6. Restore handles `deleted` maps per key and clears markers for backup records; schema version 2 with a v1→v2 backup upgrade.

### Task 1: `lib/shared.ts`, `lib/sync.ts` (`changes`, `live`, `liveEntries`, `monthSave`), `lib/back.ts`; backup schema v2 + `deleted` maps (+ tests)
### Task 2: Store rewrite into `src/store/` (split, shared sources, `track`, soft deletes, partial writes, `addToDayLog`, `arrayUnion` categories); update store tests
### Task 3: Pages: callers pass prev / changed fields, +1 increments, `SyncBadge` + `SyncSheet`, `useBack` in Sheet / PhotoViewer / Switcher, module pages return home
### Task 4: README; final check
