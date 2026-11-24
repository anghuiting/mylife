# Sprint 1A 备份恢复 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Versioned export, restore from backup files (data + photos) with preview and auto-backup first, and a `meta/system` schema version with a "newer data" warning.

**Spec:** `docs/2026-11-24-backup-restore-design.md`.

## Global Constraints
- No new dependencies; no `undefined` in Firestore writes; restore never deletes; same id → backup wins; entries in month/year map docs written per entry via `mergeFields`.
- Restore reads current data from the server first; offline → stop before any write.
- Tests only for `src/lib/`. Local commits as `anghuiting`; merge into local `main` when done; never push.

## Review Focus
1. Restoring into an empty store reproduces the backup; restoring twice changes nothing; newer entries in the same month survive (test with an in-memory store).
2. Settings merge keeps current-only accounts/folders/SOPs/categories so references never dangle (test).
3. Backups without `schemaVersion` load as v1; newer versions are refused (test).
4. Batches respect op and byte limits; an oversize item goes alone (test).
5. Auto-backup of current data is downloaded before the first write; failures report progress and are safe to retry.

### Task 1: `src/lib/backup.ts` (+ tests): `SCHEMA_VERSION`, `parseBackupFile`, `upgradeBackup`, `mergeSettings`, `restoreWrites`, `restorePreview`, `chunk`
### Task 2: Store: `fetchAll(fromServer)`, `exportData` adds version, `restore(writes, onProgress)`, `restorePhotos`, `useSystemCheck`; `photo.ts` `thumbOf`
### Task 3: UI: `RestoreSheet` (pick files → check → preview → confirm → progress → result) from Home; newer-version banner in App
### Task 4: README (meta/system, backup format, restore rules); final check
