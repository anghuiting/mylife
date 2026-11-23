# 首页导航 + 收藏 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the bottom nav with a home page + floating module switcher, and add the Collections module.

**Spec:** `docs/2026-11-23-collections-design.md`.

## Global Constraints
- No new dependencies; no `undefined` in Firestore writes; settings wait for the server and write defaults once (wellness pattern); writes build on the latest value (no read-modify-write from a stale render).
- Re-tapping a selected chip changes nothing. Day/month state follows `useToday`. Old browsers: use `graphemes()` not `Intl.Segmenter` at module load.
- Tests only for `src/lib/`. Local commits as `anghuiting`; merge into local `main` when done; never push.

## Review Focus
1. Moving an item to the last status sets `doneAt`; moving back clears it (test).
2. Folder stats and price total skip done items (test).
3. Search covers title, note, review, notes, tags and custom values; leading # ignored (test).
4. Deleting a folder deletes its items and their photos; deleting an item deletes its photos.
5. Wishlist → 买了 asks before opening 记一笔; cancelling records nothing.

### Task 1: Types + `src/lib/collections.ts` (+ tests): defaults, `setStatus`, `folderStats`, `sortItems`, `subtitle`, `searchItems`, `homeCollectionText`, `collectionsLoaded`; photo usage across journal + items
### Task 2: Store: `useCollections`, `saveCollections`, `useItems`, `saveItem`, `deleteItem`, `deleteFolder`; export; `PhotoUsage` includes items
### Task 3: Navigation: `Home.tsx` (tiles + footer), ⌂ button, floating switcher; remove bottom nav / 更多 sheet
### Task 4: Collections pages: folder grid, folder view, item detail (review, notes), item sheet, folder sheet; wishlist → 记一笔; 加到任务
### Task 5: README; final check
