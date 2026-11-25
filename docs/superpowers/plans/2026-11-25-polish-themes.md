# Polish, Settings, Themes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sprint 9. Add seven color themes with dark mode and a settings page (theme, dark mode, home module order, data links). Then check every page at 320 px, give every page loading/empty/error/offline wording, and fix accessibility gaps.

**Architecture:**
- Theme colors live in `src/lib/themes.ts` as plain token maps, with contrast tests. At runtime they are applied as CSS variables on `<html>`; Tailwind v4 utilities already read `var(--color-*)`.
- Theme settings are stored in `meta/settings` and cached in localStorage so the first paint uses the right theme.
- Module order lives in `lib/modules.ts`.
- `settings` becomes a new non-module page, wired like `review`.

**Tech Stack:** React 19 + TS + Vite + Tailwind v4, Firestore, Vitest.

**Spec:** `docs/2026-11-25-polish-themes-design.md`

## Global Constraints

- Palettes use the swatch colors as-is for `lav`. There is no saturation boost.
- Contrast thresholds:
  - `ink` and `paper` ≥ 7
  - `muted` and `paper` ≥ 4.5
  - `lav-deep` and `paper` ≥ 4.5
  - `on-btn` and `btn` ≥ 4.5
  - `on-lav` and `lav` ≥ 4.5
  - `ink` and `cream` ≥ 7
- No hard-coded `text-white`, `bg-white`, or `#rrggbb` colors in `src/**/*.tsx`. The only exceptions are listed in the guard test, for photo overlays.
- System font only. No schema change, so `schemaVersion` stays 4.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` on branch `sprint9`. Never push.
- Each task's last commit needs `npx vitest run`, `npx tsc -b` and `npm run build` to pass.

## Review Focus

1. **First paint before settings load** (no cached theme, offline first open): default purple light, no crash. A stored but unknown theme id falls back to purple.
2. **System dark mode switching while the app is open** with `dark: 'auto'`: colors follow immediately. `light`/`dark` ignore the system.
3. **Home order with a saved list missing new modules or containing unknown ids**: every module still shows exactly once.
4. **Inputs, sheets, overlays, toasts and charts in dark mode**: no white boxes, no invisible text, no black-on-black.
5. **320 px**: long titles and amounts (`RM 12,345.67`), many tags, the review's two big numbers, and the settings order list stay inside the screen.

---

### Task 1: Theme palettes

**Files:** Create `src/lib/themes.ts`, `src/lib/themes.test.ts`.

**Interfaces (produces):**
- `type ThemeId = 'lav' | 'pink' | 'blue' | 'green' | 'yellow' | 'apricot' | 'mix'`
- `type DarkPref = 'auto' | 'light' | 'dark'`
- `TOKENS`: the names `cream, paper, line, ink, muted, lav, lav-soft, lav-edge, lav-deep, btn, on-btn, on-lav, good, bad, star, note, field, scrim, shadow-d, shadow-l`
- `THEMES: Record<ThemeId, { name: string; light: Palette; dark: Palette; tiles?: { light: string[]; dark: string[] } }>`, where `Palette = Record<Token, string>`
- `themeOf(id: unknown): ThemeId`: unknown values fall back to `'lav'`
- `resolveDark(pref: DarkPref, systemDark: boolean): boolean`
- `contrast(a: string, b: string): number`

- [ ] Step 1: Write failing tests:
  - every theme × mode meets the Global Constraints thresholds;
  - `lav` light keeps today's `cream #f5f0ea`, `paper #faf7f3`, `lav #a99bd0` and `lav-deep #6f5fa3`, with `muted` now `#736b7d`;
  - each pastel theme's light `lav` equals its swatch;
  - `themeOf('nope') === 'lav'`;
  - `resolveDark` returns the right value in all 6 cases;
  - `mix` has 5 tiles in each mode.
- [ ] Step 2: Run the tests and see them fail.
- [ ] Step 3: Implement, porting the approved preview's palette3 rules. Values are written out literally and stay readable.
- [ ] Step 4: Run the suite and tsc. Commit `Themes: seven palettes with light and dark, contrast-tested`.

### Task 2: Use tokens everywhere and apply the theme

**Files:** Modify:
- `src/index.css`: tokens in `@theme`, `shadow-soft` from the shadow vars, a global `focus-visible` ring.
- `src/ui.tsx`: `btn`, `chip`, `input`, `Sheet` scrim.
- Every page listed by `grep -rn "text-white\|bg-white\|bg-ink/\|#[0-9a-f]\{6\}" src/pages src/App.tsx`.
- `src/main.tsx`: apply cached theme before render.

Create `src/store/appearance.ts`.

Test file: `src/ui.test.ts`, adding the guard.

**Interfaces (produces):**
- `applyTheme(id: ThemeId, dark: boolean)` in `lib/themes`, the DOM side. It sets `--color-*` on `document.documentElement.style` and the `theme-color` meta.
- `useAppearance(): { theme: ThemeId; dark: DarkPref }`: settings first, then the localStorage cache, then the default. It also applies the theme and listens to `matchMedia('(prefers-color-scheme: dark)')` when `auto`.
- `saveAppearance(p: Partial<{ theme: ThemeId; dark: DarkPref }>)`: a mergeFields write to `meta/settings`, plus updating the cache right away.

- [ ] Step 1: Add the guard test. It scans `src/**/*.tsx`, excluding tests, for `text-white`, `bg-white` and `#[0-9a-fA-F]{6}`. The allow-list is the photo viewer and photo remove buttons. Watch it fail on today's code.
- [ ] Step 2: Replace colors by meaning:

  | Find | Replace with |
  | --- | --- |
  | button `bg-lav-deep text-white` | `bg-btn text-on-btn` |
  | selected / checked `bg-lav … text-white` | `text-on-lav` |
  | ring `border-lav` | `border-lav-edge` |
  | `bg-white/70` inputs | `bg-field` |
  | `bg-ink/20` overlays | `bg-scrim` |
  | `bg-ink text-white` toasts | `bg-ink text-paper` |
  | `#b4474f` | `bad` |
  | `#3a9d6e` | `good` |
  | `#c9a227` | `star` |
  | `#a0688a` / `#a3445a` | `note` |
  | chart and heatmap hexes | theme vars via `style={{ background: 'var(--color-…)' }}` |
  | Timeline dots | `lav`, `lav-deep`, `good`, `note`, `star`, `lav-edge` |

  Recipe placeholder colors become `lav-soft`.
- [ ] Step 3: Add `useAppearance` to `App` so it is applied app-wide, and add the early apply in `main.tsx`.
- [ ] Step 4: Run the suite, tsc and build, and screenshot Home, Tasks and a sheet in pink-dark through the preview. Commit `Theme colors come from tokens; dark mode and themes apply app-wide`.

### Task 3: Home module order

**Files:** Modify `src/lib/modules.ts` and add tests in `src/lib/modules.test.ts`. Also modify `src/pages/Home.tsx`, `src/App.tsx` (the Switcher) and `src/store/appearance.ts`.

**Interfaces (produces):**
- `orderedModules(saved: unknown): typeof MODULES`: follows the saved order, then appends missing modules in default order, ignoring unknown ids and duplicates.
- `moveModule(order: Module[], id: Module, by: -1 | 1): Module[]`
- `useHomeOrder()` / `saveHomeOrder(order: Module[] | null)` (null = reset)

- [ ] Step 1: Write failing tests for the cases in Review Focus 3, plus moving the first module up or the last module down (no change).
- [ ] Step 2: Implement it. In the Home grid, the first module spans both columns, and so does the last one when the count is odd. The Switcher follows the order.
- [ ] Step 3: Run the suite and tsc. Commit `Home: module order can be changed`.

### Task 4: Settings page

**Files:** Create `src/pages/Settings.tsx`. Modify `src/types.ts` (add `settings` to `Page`), `src/App.tsx`, and `src/pages/Home.tsx`, whose bottom becomes `⚙️ 设置` plus the health line only when there are suggestions.

- [ ] Step 1: Build the page from design §2: swatches showing each theme's `lav` (mix = conic gradient), labelled; the 3-way dark choice; the order list with ↑ ↓ (`aria-label`s like 「上移 目标」) and 「恢复原本的顺序」; data links (export, export photos with a busy state, restore, trash · N, health); account.
- [ ] Step 2: Run the suite, tsc and build, and screenshot. Commit `Settings page; Home bottom moves into it`.

### Task 5: 320 px, states, accessibility pass

**Files:** Pages as found. Add a `Note` component to `src/ui.tsx`. Add a `WIDTH` env to `.preview/shot.mjs` (local).

- [ ] Step 1: Screenshot every page and tab at 320 in lav light and pink dark. Fix overflows: `min-w-0` and `truncate`, wrapping, smaller big numbers (`text-2xl` under 360px where needed).
- [ ] Step 2: For each page, confirm the loading/empty wording and the ErrorBoundary. Use `Note` where text is missing. Add 「要连网」 hints by the online-only actions.
- [ ] Step 3: Accessibility:
  - grep for buttons whose only content is an emoji or symbol, and add `aria-label`;
  - enlarge tap areas under 40px with padding or negative-margin wrappers.
- [ ] Step 4: Record the checked-pages list in the design doc notes. Run the suite, tsc and build. Commit `Polish: 320px, empty and offline states, accessibility`.

### Task 6: Docs

- [ ] Update the README (themes, settings, `meta/settings` fields `theme`, `dark`, `homeOrder`) and the design doc's 「实际做法补充」, including the speed numbers. Commit.
