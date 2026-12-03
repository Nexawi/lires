# LIRES Frontend Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every LIRES screen is rebuilt in the lab-report direction: sidebar navigation, light/dark mode, less per screen, charted benchmarks, skeleton loading, an in-app CV viewer, and fast tab switches. It must work for all four roles.

**Architecture:**
- **Backend:** N+1 queries are removed and CVs can be served inline.
- **Frontend foundations:** a cached data layer (TanStack Query), lazy page chunks, a token-based theme, primitives, the reference-range bar and one app shell. These replace the current UI layer.
- **Pages:** each page is then rebuilt on these foundations, role by role.
- **Finish:** the Impeccable finish (detector, finish review, DESIGN.md).

**Tech Stack:** React 18.3 + TypeScript 5.6 + Vite 5.4 + Tailwind 3.4, react-router-dom 6, TanStack Query 5, recharts 2, pdf.js 4, docx-preview; Vitest 2 + Testing Library; Flask/SQLAlchemy backend; Python Playwright for the walkthrough.

**Spec:** `docs/superpowers/specs/2026-12-03-frontend-redesign-design.md`. Also read `PRODUCT.md` and `.impeccable/surfaces/frontend.md` (the direction contract).

## Global Constraints

- **Dependencies:** add exactly these:
  - runtime: `@tanstack/react-query@5.108.4`, `@fontsource-variable/public-sans@5.3.0`, `pdfjs-dist@4.10.38`, `docx-preview@0.4.1`;
  - dev: `vitest@2.1.9`, `jsdom@25.0.1`, `@testing-library/react@16.3.3`, `@testing-library/jest-dom@6.10.0`.

  Keep `react-router-dom` 6, `recharts` 2 and `vite` 5 (no major upgrades). Remove `@fontsource-variable/inter` and `@fontsource-variable/jetbrains-mono` in Task 15.
- **Unchanged:** routes and URLs, the score system, company data isolation, the demo-accounts panel on the sign-in page, and what candidates may see. Candidates never see rank, pool ranges or percentiles, salary, or the Cost-to-Ability Ratio.
- **Theme tokens:** CSS variables on `:root` (light) and `.dark` (dark), consumed through Tailwind semantic names. No raw hex in components.

  | token | light | dark |
  |---|---|---|
  | `--bg` | `#F3F6F9` | `#0E1318` |
  | `--surface` | `#FFFFFF` | `#151B22` |
  | `--surface-2` | `#F7F9FB` | `#1B232C` |
  | `--ink` | `#0F1E2C` | `#E6EDF3` |
  | `--ink-2` | `#4A5B6C` | `#A9B6C3` |
  | `--ink-3` | `#637282` | `#8595A5` |
  | `--line` | `#D9E1E8` | `#26313C` |
  | `--line-strong` | `#B8C5D1` | `#364452` |
  | `--accent` | `#1D4F91` | `#7FB0E8` |
  | `--accent-ink` | `#FFFFFF` | `#0E1318` |
  | `--accent-soft` | `#E3ECF7` | `#1A2E45` |
  | `--track` | `#EDF2F7` | `#1F2933` |
  | `--band` | `#CFDDEC` | `#2A3D52` |
  | `--median` | `#5E7A99` | `#7F95AB` |
  | `--flag-low` | `#A15C07` | `#E3A64A` |
  | `--flag-low-soft` | `#FBEFD9` | `#3A2C14` |
  | `--critical` | `#B42318` | `#F07167` |
  | `--critical-soft` | `#FDECEA` | `#3B1A18` |
  | `--positive` | `#1E6B4E` | `#5CC59A` |
  | `--positive-soft` | `#E3F2EC` | `#15302A` |
  | `--sidebar` | `#12304F` | `#0B1C2E` |
  | `--sidebar-ink` | `#DCE6F0` | `#D5E1EC` |
  | `--sidebar-muted` | `#93A8BE` | `#8BA0B5` |
  | `--sidebar-active` | `#7FB0E8` | `#7FB0E8` |

- **Comparison series** (up to 4 candidates), each with a marker shape so colour is never the only cue:

  | series | light | dark | shape |
  |---|---|---|---|
  | 1 | `#1D4F91` | `#7FB0E8` | circle |
  | 2 | `#0F7B7B` | `#4FC1C1` | square |
  | 3 | `#A15C07` | `#E3A64A` | triangle |
  | 4 | `#6B3FA0` | `#B794E6` | diamond |

- **Type:** `Public Sans Variable` for everything, with `font-variant-numeric: tabular-nums` on every number (class `num`).
  - Scale: 12 / 13 / 14 (body) / 16 / 20 / 24 / 30 px.
  - Weights: 400 / 500 / 600.
- **Shape and spacing:** radius 6 px on controls and 10 px on panels; 4 px spacing grid; table rows 44 px. No decorative shadows: one elevation shadow, for overlays only.
- **Accessibility:** WCAG 2.1 AA contrast in both themes, a visible focus ring (2 px `--accent`), full keyboard navigation, and `prefers-reduced-motion` honoured (no shimmer, no slide-ins).
- **Loading:** no spinners for page or section loading; skeletons only. Buttons may show inline progress.
- **Copy:** plain, sentence case; numbers formatted with `src/lib/format.ts`.
- **Sidebar:** 248 px expanded, 64 px collapsed, auto-collapsed below 1180 px viewport width. The main content's max width is 1320 px.
- **Data cache:** `staleTime` 60 s, `gcTime` 10 min, retry once, `refetchOnWindowFocus` true. The cache is cleared on logout and on any 401.
- **Backend query budgets** (they must not grow with the row count):

  | endpoint | max queries |
  |---|---|
  | `/api/applications?job_id=` | 8 |
  | `/api/applications/recent` | 8 |
  | `/api/compare` | 10 |
  | `/api/reports` | 8 |
  | `/api/analytics` | 15 |

- **Impeccable process:** read `…/impeccable/skills/impeccable/reference/craft-floor.md` before the first UI edit of every task. Task 17 runs the detector, the finish reviewer and the documenter.
- **Test commands:**
  - frontend: `cd frontend && npx vitest run`
  - backend: `cd backend && pytest -q`
  - build: `cd frontend && npm run build`

## Review Focus

1. **A pool too small for a reference range, or a missing score.** 1–3 scored applicants, or `score: null` (still processing, AI failed). The bar shows no band ("Too few applicants for a range") or "Not scored yet" and never a misleading flag. (Task 6)
2. **A different person signs in on the same PC.** This covers the desktop app at a shared desk, and also expiry mid-session. No data from the previous account may appear for even one frame: logout and 401 clear the cache before navigation. (Task 3)
3. **Overlong content:** long names, company names, job titles and email addresses in tables, the sidebar, side panels and chart labels. Truncate with the full text in a tooltip; nothing overlaps or pushes the layout wider. (Tasks 5 and 7)
4. **The Windows theme changes while LIRES is open, and the first paint.** With "system" chosen, the app follows the change live. The desktop app never flashes the wrong theme at start. (Task 4)
5. **A CV that can't be shown:** a missing file, a corrupt PDF, a `.doc`, or a 404/403 for another company's candidate. The viewer shows a clear message with Download (when allowed), never a blank panel or an endless skeleton. (Task 8)

---

### Task 1: Backend — remove N+1 queries

**Files:**
- Modify: `backend/app/api/applications.py` (`leaderboard`, `recent`, the compare endpoint), `backend/app/api/reports.py` (`list_reports`), `backend/app/api/system.py` (`analytics`) and the service functions they call (`backend/app/services/analytics.py`, `backend/app/services/reports.py`).
- Test: `backend/tests/test_query_counts.py`

**Interfaces:**
- Produces: unchanged JSON responses (same keys and values) with bounded query counts.

- [ ] **Step 1: Write the failing tests.**
  - Add a fixture `count_queries(app)` that listens to `before_cursor_execute` and returns a counter.
  - Add a helper that seeds one company with one job and N scored applications (each with report, events and skills), using the factories in `tests/conftest.py`.
  - Each test calls the endpoint as that company's recruiter at N=5 and at N=20, and asserts:
    - the two counts are equal;
    - the count is within the budget from Global Constraints;
    - at N=20 the response's application ids, scores and stages match the seeded rows (the existing endpoint tests keep guarding the rest of each item's shape).
  - Tests: `test_leaderboard_query_budget`, `test_recent_query_budget`, `test_compare_query_budget` (ids = the first 4 applications), `test_reports_query_budget`, `test_analytics_query_budget`.
- [ ] **Step 2: Run the tests and watch them fail.** Run `cd backend && pytest tests/test_query_counts.py -q`. Expected: FAIL, with counts growing with N (e.g. 50 at N≈10).
- [ ] **Step 3: Implement.** Use `selectinload`/`joinedload` on `Application.candidate` (+ `Candidate.skills`), `Application.job` (+ `JobPosting.company`), `Application.report`, `Application.events` and `Application.interviews` as each serializer needs, and aggregate counts with grouped queries instead of per-row loops. Do not change serializers' output.
- [ ] **Step 4: Run these tests and the full suite.** Run `pytest tests/test_query_counts.py -q && pytest -q`. Expected: all pass (137 + 5 on SQLite, 1 skipped).
- [ ] **Step 5: Commit.** `git commit -m "Backend: bounded query counts for list endpoints (N+1 removed)"`

### Task 2: Backend — serve CVs inline for the viewer

**Files:**
- Modify: `backend/app/api/me.py` (`download_cv`), `backend/app/api/applications.py` (`/candidates/<cid>/resume`)
- Test: `backend/tests/test_cv_inline.py`

**Interfaces:**
- Produces: `GET /api/me/cv?inline=1` and `GET /api/candidates/<cid>/resume?inline=1` return the file with `Content-Disposition: inline; filename="…"` and the real MIME type (`application/pdf`, or `application/vnd.openxmlformats-officedocument.wordprocessingml.document`), plus `X-Content-Type-Options: nosniff` and `Cache-Control: no-store` (corrected in the final review: browser caches do not key on the Authorization header, so a cached CV could reach the next person on a shared PC). Without `inline=1` the behaviour is unchanged (attachment).

- [ ] **Step 1: Write the failing tests.**
  - `test_candidate_cv_inline_pdf`: the header starts with `inline` and the content type is `application/pdf`.
  - `test_staff_resume_inline_docx`: the DOCX MIME type.
  - `test_cv_default_still_attachment`.
  - `test_other_company_resume_inline_forbidden`: same status code as today's non-inline request (403 or 404).
  - `test_inline_missing_file_404`.
- [ ] **Step 2: Run them and watch them fail.** Run `pytest tests/test_cv_inline.py -q`. Expected: FAIL (the disposition is `attachment`).
- [ ] **Step 3: Implement.** Add a shared helper `send_cv(path: str, filename: str, inline: bool) -> Response` in `backend/app/api/common.py`. Use `send_file(..., as_attachment=not inline, mimetype=guessed)` and set the two headers.
- [ ] **Step 4: Run these tests and the full suite.** Run `pytest tests/test_cv_inline.py -q && pytest -q`. Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "Backend: inline CV responses for the in-app viewer"`

### Task 3: Frontend test harness, cached data layer and lazy pages

**Files:**
- Modify: `frontend/package.json` (dependencies from Global Constraints, plus a `"test": "vitest run"` script), `frontend/vite.config.ts` (a `test` block: `environment: "jsdom"`, `setupFiles: "src/test/setup.ts"`; keep the `charts` manual chunk and add `pdf`: `["pdfjs-dist"]`), `frontend/src/main.tsx` (QueryClientProvider; `React.lazy` for every page in a `<Suspense fallback={<PageSkeleton/>}>`), `frontend/src/lib/auth.tsx` (logout clears the cache), `frontend/src/api/client.ts` (the 401 path clears the cache before `location.assign`)
- Create: `frontend/src/test/setup.ts`, `frontend/src/api/query.ts`, `frontend/src/api/keys.ts`
- Test: `frontend/src/api/query.test.tsx`

**Interfaces:**
- Produces, in `query.ts`:
  - `queryClient: QueryClient` with the cache settings from Global Constraints;
  - `useApi<T>(key: readonly unknown[], path: string, opts?: { enabled?: boolean }) => UseQueryResult<T>`, which GETs `path` with the existing axios `api`;
  - `useApiMutation<TBody, TRes>(method: "post"|"put"|"patch"|"delete", path: string | ((b: TBody) => string), invalidate: readonly unknown[][]) => UseMutationResult<TRes, unknown, TBody>`;
  - `prefetch(key, path): Promise<void>`;
  - `clearCache(): void`.
- Produces, in `keys.ts`: `keys` with one factory per resource. Examples: `keys.jobs()` → `["jobs"]`, `keys.applicants(jobId)` → `["applicants", jobId]`, `keys.candidate(id)`, `keys.compare(ids)`, `keys.analytics(qs)`, `keys.reports(qs)`, `keys.report(id)`, `keys.interviews(when)`, `keys.me.profile()`, `keys.me.jobs()`, `keys.me.applications()`, `keys.me.application(id)`, `keys.notifications(limit)`, `keys.company()`, `keys.users()`, `keys.settings()`, `keys.admin.companies(filter)`, `keys.admin.outbox()`, `keys.benchmarks()`, `keys.rubrics(jobId)`.
- Produces, in `main.tsx`: `routePrefetch: Record<string, () => void>`, mapping a sidebar path to its page-chunk import plus its first data `prefetch` (used by Task 7).

- [ ] **Step 1: Write the failing tests.**
  - `useApi caches across remounts`: mount, unmount, then remount a component using `useApi(["jobs"], "/jobs")` within 60 s. Expect the axios mock to be called once.
  - `clearCache empties every query`: after `clearCache()`, `queryClient.getQueryCache().getAll()` has length 0.
  - `logout clears the cache before navigation`: after `logout()`, the cache is empty and `tokenStore.get()` is null.
  - `401 clears the cache` (Review Focus 2): the response interceptor on a 401 for `/jobs` calls `clearCache` before `location.assign("/login")`. Spy on `location.assign` and check the order.
  - `useApiMutation invalidates`: a successful mutation with `invalidate: [["jobs"]]` marks `["jobs"]` stale.
- [ ] **Step 2: Run them and watch them fail.** Run `cd frontend && npm install && npx vitest run src/api/query.test.tsx`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `query.ts`, `keys.ts`, the setup file, the provider and the lazy pages. `PageSkeleton` comes from Task 5. Until then, use a temporary `<div aria-busy="true" />` and record this in the ledger.
- [ ] **Step 4: Run the tests and a build.** Run `npx vitest run && npm run build`. Expected: tests pass, and the build shows one chunk per page in `dist/assets`.
- [ ] **Step 5: Commit.** `git commit -m "Frontend: test harness, cached data layer, lazy page chunks"`

### Task 4: Theme tokens, fonts and the light/dark switch

**Files:**
- Modify: `frontend/tailwind.config.js` (replace the "Executive Precision" colors, fonts, fontSize and spacing with semantic tokens), `frontend/src/index.css`, `frontend/index.html` (an inline pre-paint script)
- Create: `frontend/src/theme/tokens.css`, `frontend/src/theme/theme.tsx`
- Test: `frontend/src/theme/theme.test.tsx`

**Interfaces:**
- Produces:
  - Tailwind colour names, each mapping to a CSS variable from Global Constraints: `bg`, `surface`, `surface-2`, `ink`, `ink-2`, `ink-3`, `line`, `line-strong`, `accent`, `accent-ink`, `accent-soft`, `track`, `band`, `median`, `flag-low`, `flag-low-soft`, `critical`, `critical-soft`, `positive`, `positive-soft`, `sidebar`, `sidebar-ink`, `sidebar-muted`, `sidebar-active`, plus `series-1`…`series-4`;
  - `fontFamily.sans = ["Public Sans Variable", "system-ui", "sans-serif"]`;
  - the class `num`.
- Produces, in `theme.tsx`:
  - `type ThemeChoice = "light" | "dark" | "system"`;
  - `ThemeProvider`;
  - `useTheme(): { choice: ThemeChoice; resolved: "light" | "dark"; setChoice(c: ThemeChoice): void }`.

  The choice is stored in localStorage key `lires.theme`; the default is `"system"`; the provider puts the `dark` class on `<html>`.
- Pre-paint script: reads `lires.theme` and `matchMedia("(prefers-color-scheme: dark)")` and sets the `dark` class before React loads (Review Focus 4).

- [ ] **Step 1: Write the failing tests.**
  - `defaults to system and follows matchMedia`: with a mocked `matchMedia` that matches dark, `resolved === "dark"` and `<html>` has the class `dark`.
  - `follows a live system change` (Review Focus 4): fire the media query `change` event to light. `resolved` becomes `"light"` and the class is removed.
  - `explicit choice persists and ignores system`: `setChoice("light")` → localStorage `lires.theme === "light"`, and a later dark `change` event leaves it light.
  - `pre-paint script sets the class`: evaluate the script text exported from `theme.tsx` (`PREPAINT_SCRIPT`) against jsdom with `lires.theme = "dark"`. Expect the class `dark`.
- [ ] **Step 2: Run them and watch them fail.** Run `npx vitest run src/theme`. Expected: FAIL.
- [ ] **Step 3: Implement** tokens, fonts (import `@fontsource-variable/public-sans`), the provider and the script. Inline `PREPAINT_SCRIPT` into `index.html` through a small Vite `transformIndexHtml` plugin, so the two can't drift.
- [ ] **Step 4: Run the tests and a build.** Run `npx vitest run && npm run build`. Expected: pass. Old pages will look broken until their tasks; that is expected and noted in the ledger.
- [ ] **Step 5: Commit.** `git commit -m "Frontend: lab-report theme tokens, Public Sans, light/dark switch"`

### Task 5: UI primitives and skeletons

**Files:**
- Create: `frontend/src/ui/` with `Button.tsx`, `Field.tsx` (Input, Select, Textarea), `Table.tsx`, `Panel.tsx` (right-side panel), `Dialog.tsx`, `Tabs.tsx`, `Tooltip.tsx`, `Flag.tsx`, `StatusBadge.tsx`, `Skeleton.tsx`, `States.tsx` (Empty, ErrorState), `PageHeader.tsx`, `Truncate.tsx`, and `index.ts` re-exporting them
- Modify: `frontend/src/components/ui.tsx` (keep `ToastProvider`/`useToast`, moved to `src/ui/Toast.tsx`; the other exports are deleted in Task 15)
- Test: `frontend/src/ui/ui.test.tsx`

**Interfaces:**
- **Buttons:**
  - `Button({ variant: "primary"|"secondary"|"ghost"|"danger", size?: "sm"|"md", busy?: boolean, icon?: string, ...buttonProps })`;
  - `busy` shows inline progress and sets `aria-busy`.
- **Table:**
  - `Table<T>({ columns: Column<T>[], rows: T[], rowKey: (r: T) => string|number, sort?: SortState, onSort?, onRowClick?, empty: ReactNode, loading?: boolean, skeletonRows?: number })`;
  - `Column<T> = { id, header, cell: (r: T) => ReactNode, sortable?, align?: "left"|"right", width?, hideBelow?: number }`.
- **Panel:** `Panel({ open, onClose, title, width?: 480|640, children, footer? })`. It traps focus, closes on Esc and on a backdrop click, and returns focus to the opener.
- **Skeletons:**
  - `Skeleton({ w?, h?, radius? })`, `SkeletonText({ lines })`, `SkeletonTable({ rows, cols })`, `SkeletonChart({ height })`, `PageSkeleton({ variant: "table"|"detail"|"dashboard"|"form" })`;
  - all carry `aria-busy="true"` with a visually hidden "Loading";
  - the shimmer class is `animate-shimmer`, disabled under `motion-reduce`.
- **Labels:**
  - `Flag({ kind: "H"|"L"|"critical" })`;
  - `StatusBadge({ status })` (application statuses mapped to a tone);
  - `Truncate({ text, max?: string })` truncates with a title and tooltip (Review Focus 3);
  - `PageHeader({ title, summary?, actions? })`.

- [ ] **Step 1: Write the failing tests.**
  - `Skeleton is announced and respects reduced motion`: `aria-busy="true"`, the text "Loading", and the class `motion-reduce:animate-none`.
  - `Table sortable header`: clicking a sortable header calls `onSort` and sets `aria-sort`.
  - `Table loading renders skeleton rows`: with `loading`, there are `skeletonRows` rows of skeleton cells and no data rows.
  - `Panel closes on Esc and restores focus`.
  - `Truncate keeps full text available`: a 120-character name shows the ellipsis class, and `title` holds the full text (Review Focus 3).
  - `Button busy`: `aria-busy`, disabled, with the label kept.
- [ ] **Step 2: Run them and watch them fail.** Run `npx vitest run src/ui`. Expected: FAIL.
- [ ] **Step 3: Implement** the primitives in the tokens from Task 4, with Material Symbols for icons (already a dependency).
- [ ] **Step 4: Run the tests.** Run `npx vitest run`. Expected: pass.
- [ ] **Step 5: Commit.** `git commit -m "Frontend: UI primitives and skeletons"`

### Task 6: The reference-range bar (signature) and its statistics

**Files:**
- Create: `frontend/src/ui/RangeBar.tsx`, `frontend/src/lib/stats.ts`
- Test: `frontend/src/lib/stats.test.ts`, `frontend/src/ui/RangeBar.test.tsx`

**Interfaces:**
- Produces, in `stats.ts`:
  - `poolStats(values: number[]): { n: number; p25: number; median: number; p75: number } | null`. It ignores nulls, uses linear-interpolation quantiles, and returns null when n < 4.
  - `percentile(value: number, values: number[]): number`, the share of values ≤ value, rounded to an integer 0–100.
  - `rangeFlag(value: number | null, band: [number, number] | null): "H" | "L" | null`.
- Produces, in `RangeBar.tsx`:
  - `RangeBar({ value, band?, median?, mode: "pool" | "threshold", threshold?, label, size?: "sm" | "md", series?: { value: number; seriesIndex: 1|2|3|4; label: string }[] })`;
  - `"pool"`: band = the pool's p25–p75 with a median tick;
  - `"threshold"` (candidate views): the band is [threshold ?? 75, 100], with no median, flags or percentile;
  - `series` draws up to 4 extra markers in the series colours and shapes (comparison);
  - hover or focus shows a tooltip with the value, the range and (pool mode) the percentile;
  - the root element carries `data-mode` (`"pool"` or `"threshold"`), which Task 10's privacy test reads.

- [ ] **Step 1: Write the failing tests.**
  - `poolStats([50,60,70,80,90])` → `{ n: 5, p25: 60, median: 70, p75: 80 }`.
  - `poolStats([70, 80, 90])` → `null` (Review Focus 1).
  - `percentile(87, [50,60,70,80,90])` → `80`.
  - `rangeFlag(87, [60,80])` → `"H"`; `rangeFlag(55, [60,80])` → `"L"`; `rangeFlag(70, [60,80])` → `null`; `rangeFlag(null, [60,80])` → `null`.
  - The RangeBar accessible name, pool mode: `"Score 87, above range 60–80, 80th percentile"`.
  - With `value={null}`: the text "Not scored yet", no marker and no flag (Review Focus 1).
  - Pool mode with `band={null}`: the note "Too few applicants for a range", no flag.
  - Threshold mode never renders a flag or percentile text, and the band starts at 75 by default.
  - `series` renders 4 markers with distinct `data-shape` values: circle, square, triangle, diamond.
- [ ] **Step 2: Run them and watch them fail.** Run `npx vitest run src/lib/stats.test.ts src/ui/RangeBar.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** Draw the bar as inline SVG with `viewBox` 0–100 so it scales with its container, using the token colours: `track`, `band`, `median`, `ink` for the marker, and `accent`/`flag-low` for H/L.
- [ ] **Step 4: Run the tests.** Expected: pass.
- [ ] **Step 5: Commit.** `git commit -m "Frontend: reference-range bar and pool statistics"`

### Task 7: The app shell (sidebar) for every role

**Files:**
- Create: `frontend/src/shell/AppShell.tsx`, `frontend/src/shell/nav.ts`, `frontend/src/shell/Sidebar.tsx`, `frontend/src/shell/LiresMark.tsx` (a new logo mark: a monogram "L" set on a reference-range bar, as SVG, using the tokens)
- Modify: `frontend/src/main.tsx` (`AppLayout` renders `AppShell` for every role); delete `frontend/src/components/Shell.tsx` and `frontend/src/components/CandidateShell.tsx`
- Test: `frontend/src/shell/shell.test.tsx`

**Interfaces:**
- Produces, in `nav.ts`:
  - `type NavItem = { label: string; to: string; icon: string }`;
  - `type NavGroup = { title?: string; items: NavItem[] }`;
  - `navFor(role: Role): NavGroup[]`, with exactly these groups:

  | role | navigation |
  |---|---|
  | candidate | Overview `/me`, Find jobs `/me/jobs`, Applications `/me/applications`, Profile & CV `/me/profile` |
  | recruiter | **Work:** Overview `/analytics`, Jobs `/jobs`, Applicants `/leaderboard`, Interviews `/interviews`; **Insights:** Benchmarks `/benchmark`, Reports `/reports`; **Tools:** Add CVs `/upload`; **Company:** Company profile `/company`, Settings `/settings` |
  | manager | the recruiter's groups, with Rubrics `/rubrics` and Team `/users` added to **Company** after Company profile |
  | admin | **Platform:** Companies `/admin/companies`, Email outbox `/admin/outbox`, Users `/users`, Settings `/settings` |

- Produces: `AppShell({ children })`. It contains the sidebar (letterhead band with `LiresMark` and company name; nav groups; a footer with notifications, the theme switch with Light/Dark/System, and the account menu with sign-out) and a `<main>` with max width 1320 px.
  - Collapsing is stored in localStorage `lires.sidebar` (`"collapsed"|"expanded"`), with auto-collapse below 1180 px.
  - Hovering or focusing a nav item calls `routePrefetch[to]?.()` (Task 3).
  - The active item has `aria-current="page"`.

- [ ] **Step 1: Write the failing tests.**
  - `navFor returns exact items per role`: assert each role's labels and paths against the table above. The admin has no "Jobs"; the candidate has no "Benchmarks".
  - `collapse persists`: toggle → `lires.sidebar === "collapsed"`; remounting stays collapsed; the collapsed rail shows icons with tooltips carrying the labels.
  - `prefetch on hover`: hovering "Jobs" calls the `routePrefetch["/jobs"]` mock once.
  - `long company name truncates` (Review Focus 3): a 90-character company name in the letterhead has `title` set and doesn't widen the sidebar (style width stays 248 px).
- [ ] **Step 2: Run them and watch them fail.** Run `npx vitest run src/shell`. Expected: FAIL.
- [ ] **Step 3: Implement** the shell, and move the notification bell into the footer (keep `NotificationBell` logic, moved to `useApi`).
- [ ] **Step 4: Run the tests and look at it.** Run `npx vitest run && npm run build`. Then start the backend (seeded) with `npm run dev`. Capture `/analytics` (as the recruiter) and `/me` (as the candidate) in light and dark with `impeccable shot`. Expected: the sidebar matches the FIRST VIEWPORT of the direction contract.
- [ ] **Step 5: Commit.** `git commit -m "Frontend: app shell with role sidebar, new LIRES mark"`

### Task 8: In-app CV viewer

**Files:**
- Create: `frontend/src/cv/CvViewer.tsx`, `frontend/src/cv/pdf.ts` (loads pdfjs with its worker via `pdfjs-dist/build/pdf.worker.min.mjs?url`), `frontend/src/cv/docx.ts`
- Test: `frontend/src/cv/CvViewer.test.tsx`

**Interfaces:**
- Consumes: Task 2's `?inline=1` endpoints and Task 5's `Panel`.
- Produces:
  - `CvViewer({ source: { kind: "me" } | { kind: "candidate"; id: number }, filename: string })`. It fetches `/me/cv?inline=1` or `/candidates/{id}/resume?inline=1` as a blob through `api` (the auth header).
  - It picks a renderer by MIME type: PDF → pdf.js canvas pages (page x of n, zoom Fit width / 100 %), DOCX → `docx-preview`, anything else → the message "This file type can't be shown here." with Download.
  - The paper stays white in dark mode, framed by the `surface-2` ground.
  - `useCvViewer(): { open(source, filename: string): void }` opens the viewer in a 640 px `Panel`.

- [ ] **Step 1: Write the failing tests.** Mock `api` and the renderers.
  - `pdf renders pages`: an `application/pdf` blob calls the pdf renderer and shows "Page 1 of 2".
  - `docx renders`: a DOCX MIME calls `docx-preview`'s `renderAsync`.
  - `unsupported type` (Review Focus 5): `application/msword` shows the message and a Download button that calls `download()` with the non-inline URL.
  - `missing file` (Review Focus 5): a 404 shows "This CV is no longer on file." and no skeleton.
  - `forbidden` (Review Focus 5): a 403 shows "You don't have access to this CV." with no Download button.
  - `corrupt pdf` (Review Focus 5): the pdf renderer throwing shows "This PDF couldn't be opened." with Download.
  - `loading`: before the fetch resolves, a `PageSkeleton variant="detail"` is shown.
- [ ] **Step 2: Run them and watch them fail.** Run `npx vitest run src/cv`. Expected: FAIL.
- [ ] **Step 3: Implement** the viewer. pdf.js is imported dynamically inside `pdf.ts`, so it stays in the `pdf` chunk.
- [ ] **Step 4: Run the tests and a build.** Expected: pass; `pdfjs-dist` appears only in the `pdf` chunk.
- [ ] **Step 5: Commit.** `git commit -m "Frontend: in-app CV viewer (PDF and DOCX)"`

### Task 9: Sign-in, registration and the public careers page

**Files:**
- Modify: `frontend/src/pages/LoginPage.tsx`, `frontend/src/pages/auth/*.tsx` (AuthFrame, RegisterCandidate, RegisterCompany, VerifyEmail, Password pages), `frontend/src/pages/ApplyPage.tsx`
- Test: `frontend/src/pages/auth/auth.test.tsx`

**Interfaces:**
- Consumes: Tasks 4–5 primitives and `LiresMark`.
- Layout: `AuthFrame` is a two-column sheet. The left column carries the LiresMark, one sentence of what LIRES does, and a demo reference-range bar labelled "Example". The right column holds the form.
  - The demo-accounts panel stays and lists one account per role with a "Use" button.
  - The theme follows the system choice (there's no switch before sign-in).

- [ ] **Step 1: Write the failing tests.**
  - `demo accounts panel kept`: with `/public/demo-accounts` mocked, there is one row per returned account, and "Use" fills the email and password fields.
  - `login error is announced`: a 401 shows the error in a `role="alert"` region.
  - `register candidate requires a CV file`: submitting without a file shows the field error and makes no request.
- [ ] **Step 2: Run them and watch them fail.** Expected: FAIL (the old markup has no such roles/labels).
- [ ] **Step 3: Implement** the pages on the new primitives and `useApi`/`useApiMutation`.
- [ ] **Step 4: Run the tests and capture.** Run `npx vitest run`, then capture `/login` in light and dark. Expected: pass; captures valid.
- [ ] **Step 5: Commit.** `git commit -m "Frontend: sign-in, registration and careers pages redesigned"`

### Task 10: Candidate side

**Files:**
- Modify: `frontend/src/pages/me/DashboardPage.tsx`, `JobBoardPage.tsx`, `JobDetailPage.tsx`, `ApplicationsPage.tsx`, `ApplicationDetailPage.tsx`, `ProfilePage.tsx`, `frontend/src/components/StageTimeline.tsx`, `InterviewCard.tsx`, `AccountBanners.tsx`
- Test: `frontend/src/pages/me/me.test.tsx`

**Interfaces:**
- Consumes: `useApi` with `keys.me.*`, `RangeBar` (mode `"threshold"`), `useCvViewer().open({ kind: "me" }, filename)`, `StatusBadge`, `PageSkeleton`.
- Content rules (less per screen):
  - **Overview:** the next action (an interview to confirm, or an incomplete profile), the 3 most recent applications as rows with stage and score band, and nothing else. The profile completeness percentage moves to Profile.
  - **Applications:** a table with Job, Company, Stage, Score band (RangeBar threshold mode, `sm`) and Updated. A row opens the detail.
  - **Application detail:** the stage line (StageTimeline restyled as a route with the current step labelled), the score as a RangeBar `md`, criteria as RangeBars, "Gaps to work on", and interviews.
  - **Profile & CV:** profile fields (read-only, per PRODUCT.md), with "View CV" (opens the viewer) and "Replace CV".

- [ ] **Step 1: Write the failing tests.**
  - `candidate views never show pool data`: render Applications and Application detail with fixtures. The text contains no "percentile", "rank", "Cost-to-Ability" or "range 6"; every RangeBar has `data-mode="threshold"`.
  - `skeleton then content`: before the query resolves `PageSkeleton` is present; afterwards it isn't.
  - `View CV opens the viewer`: clicking "View CV" on Profile opens a Panel titled with the CV filename.
  - `cached revisit`: navigate Applications → Overview → Applications within 60 s. The applications request is made once.
- [ ] **Step 2: Run them and watch them fail.** Expected: FAIL.
- [ ] **Step 3: Implement** the pages.
- [ ] **Step 4: Run the tests and capture.** Run `npx vitest run`, then capture all four candidate pages in light and dark at 1440×900 and 1280×800. Expected: pass; one primary area per page.
- [ ] **Step 5: Commit.** `git commit -m "Frontend: candidate pages redesigned"`

### Task 11: Recruiter core — overview, jobs, applicants, candidate

**Files:**
- Modify: `frontend/src/pages/AnalyticsPage.tsx` (Overview), `JobsPage.tsx`, `LeaderboardPage.tsx` (Applicants), `CandidatePage.tsx`, `frontend/src/lib/batch.tsx`, `frontend/src/components/InterviewDialog.tsx`
- Test: `frontend/src/pages/staff/core.test.tsx`

**Interfaces:**
- Consumes: `useApi`/`useApiMutation` with `keys.*`, `Table`, `RangeBar` (pool mode, band from `poolStats` of the job's scores), `Panel`, `useCvViewer().open({ kind: "candidate", id }, filename)`.
- Content rules:
  - **Overview:** at most 3 figures: new applicants this week (with a 8-week sparkline and the onset marked when the count changed by more than 50 %), interviews in the next 7 days, and applicants above their job's range. Below them, one list: "Needs your attention" (applications awaiting review, oldest first, max 8). The other charts move to Benchmarks.
  - **Jobs:** a table with Title, Status, Applicants, In range/above (counts) and Updated, plus "New job".
  - **Applicants:** a job selector, then a table with Candidate (Truncate), Score (RangeBar pool `sm` with H/L), CAR, Stage and Applied. Selecting 2–4 rows enables "Compare" (goes to `/benchmark?ids=…`). A row click opens a 640 px Panel summary (score, top 3 criteria as RangeBars, actions: Open full profile, View CV, Schedule interview).
  - **Candidate page:** a header (name, job, stage, actions), then tabs (Evaluation | CV | Activity). Evaluation shows the score RangeBar `md`, criteria RangeBars with pool bands, strengths/gaps, and CAR with its range. The CV tab embeds `CvViewer`.

- [ ] **Step 1: Write the failing tests.**
  - `overview shows at most 3 figures`: the count of `[data-figure]` elements ≤ 3.
  - `applicants score column uses pool bands`: with fixture scores [50,60,70,80,90], the bar for 87 has the accessible name containing "above range 60–80"; with 3 applicants the note "Too few applicants for a range" appears (Review Focus 1).
  - `compare enabled for 2–4 selections`: with 1 selected the button is disabled, with 2 enabled, with 5 disabled with the hint "Compare up to 4".
  - `row opens summary panel`: a click opens the Panel with "View CV".
  - `mutations refresh the list`: a stage change through `useApiMutation` invalidates `keys.applicants(jobId)`.
- [ ] **Step 2: Run them and watch them fail.** Expected: FAIL.
- [ ] **Step 3: Implement** the pages. The existing polling of processing applications (`/applications/poll`) stays, moved to `useApi` with `refetchInterval: 3000` while any row is processing.
- [ ] **Step 4: Run the tests and capture.** Run `npx vitest run`, then capture the four pages in both themes. Expected: pass.
- [ ] **Step 5: Commit.** `git commit -m "Frontend: recruiter overview, jobs, applicants and candidate pages"`

### Task 12: Benchmarks and comparison charts

**Files:**
- Modify: `frontend/src/pages/BenchmarkPage.tsx`
- Create: `frontend/src/charts/transforms.ts`, `frontend/src/charts/PoolStrip.tsx`, `frontend/src/charts/CriteriaMultiples.tsx`, `frontend/src/charts/ValueScatter.tsx`, `frontend/src/charts/ChartFrame.tsx`
- Test: `frontend/src/charts/transforms.test.ts`, `frontend/src/pages/staff/benchmark.test.tsx`

**Interfaces:**
- Consumes: `/api/benchmarks`, `/api/compare?ids=`, `/api/applications?job_id=` through `useApi`; `poolStats`, `percentile`; series tokens.
- Produces, in `transforms.ts`:
  - `toStrip(rows: { id: number; score: number | null }[], highlight: number[]) => { points: { id; score; highlighted: boolean; seriesIndex?: 1|2|3|4 }[]; stats: ReturnType<typeof poolStats> }`;
  - `CompareResponse`, the `/api/compare` response type, added to `frontend/src/api/types.ts` from the endpoint's actual JSON if it isn't there;
  - `criteriaMatrix(compare: CompareResponse) => { criterion: string; weight: number; band: [number, number] | null; values: { id: number; value: number | null; seriesIndex: 1|2|3|4 }[] }[]`;
  - `carScatter(rows: { id; score: number | null; expected_salary: number | null; car: number | null }[]) => { points: { id; x: number; y: number; car: number }[]; skipped: number }`. Rows with a null score or salary are skipped and counted.
- Produces: `ChartFrame({ title, summary, table: ReactNode, children })`. It holds the chart plus a "Show as table" toggle and shows `SkeletonChart` while loading.
- Page layout: the job selector, and 2–4 selected candidates as chips (from `?ids=`), then three sections.
  1. **Where they sit in the pool:** PoolStrip, with every applicant as a dot on 0–100, the reference band, and the selected candidates as series markers.
  2. **Criteria side by side:** CriteriaMultiples, one RangeBar row per criterion with the pool band and the 2–4 series markers, sorted by weight.
  3. **Value for money:** ValueScatter, with score (x) against expected salary (y), CAR iso-lines at the pool's p25/median/p75 CAR, and the selected candidates highlighted.

  The market benchmark table (`/api/benchmarks`) moves into section 3 as reference lines for the market salary band.

- [ ] **Step 1: Write the failing tests.**
  - `toStrip`: for [50,60,70,80,90,null] with highlight [id of 80], there are 5 points, the highlighted one has `seriesIndex` 1, and the stats are `{n:5,p25:60,median:70,p75:80}`.
  - `criteriaMatrix`: a 3-candidate fixture with 2 criteria gives rows sorted by weight descending, each with 3 values with series indexes 1–3, and `band` null when fewer than 4 pool values.
  - `carScatter`: 4 rows with one null salary give 3 points and `skipped: 1`.
  - The page: `Show as table` toggles each section to a `<table>` with the same values; ≥5 selected ids in the URL keep the first 4 and show "Showing the first 4 candidates".
- [ ] **Step 2: Run them and watch them fail.** Expected: FAIL.
- [ ] **Step 3: Implement** the charts with recharts 2 (lazy-loaded with the page) or SVG for PoolStrip and CriteriaMultiples (reuse RangeBar). Colours come only from tokens; the axes use `ink-3`, the grid `line`.
- [ ] **Step 4: Run the tests and capture.** Run `npx vitest run`, then capture `/benchmark?ids=…` with 3 candidates in both themes. Expected: pass; all three sections readable at 1280 px.
- [ ] **Step 5: Commit.** `git commit -m "Frontend: charted benchmarks and comparison"`

### Task 13: Recruiter secondary — interviews, reports, upload, notifications

**Files:**
- Modify: `frontend/src/pages/InterviewsPage.tsx`, `ReportsPage.tsx`, `ReportDetailPage.tsx`, `UploadPage.tsx`, `NotificationsPage.tsx`, `frontend/src/components/NotificationBell.tsx`
- Test: `frontend/src/pages/staff/secondary.test.tsx`

**Interfaces:**
- Consumes: Tasks 3–8.
- Content rules:
  - **Interviews:** a segmented filter (Upcoming / Past / All) and a table with When, Candidate, Job, Status (confirmed / reschedule requested) and actions. Remove duplicated counts.
  - **Reports:** a table plus filter; the detail is a report sheet (header, score RangeBar, criteria RangeBars, narrative, the export buttons kept).
  - **Upload:** a drop zone, then per-file rows with progress and the resulting score once evaluated.
  - **Notifications:** a list grouped by day; unread marked with an accent dot.

- [ ] **Step 1: Write the failing tests.**
  - `interviews filter is cached per tab`: switching Upcoming → Past → Upcoming makes 2 requests, not 3.
  - `report export kept`: the PDF and CSV buttons call `download()` with the existing paths.
  - `upload shows per-file progress`: two files give two rows, each with `role="progressbar"`.
  - `notifications skeleton then grouped list`.
- [ ] **Step 2: Run them and watch them fail.** Expected: FAIL.
- [ ] **Step 3: Implement** the pages.
- [ ] **Step 4: Run the tests and capture.** Run `npx vitest run`, then capture each page in both themes. Expected: pass.
- [ ] **Step 5: Commit.** `git commit -m "Frontend: interviews, reports, upload and notifications redesigned"`

### Task 14: Manager and admin pages

**Files:**
- Modify: `frontend/src/pages/RubricsPage.tsx`, `UsersPage.tsx`, `CompanyProfilePage.tsx`, `SettingsPage.tsx`, `frontend/src/pages/admin/CompaniesPage.tsx`, `frontend/src/pages/admin/OutboxPage.tsx`
- Test: `frontend/src/pages/staff/admin.test.tsx`

**Interfaces:**
- Content rules:
  - **Rubrics:** the job selector, then criteria rows (name, weight slider + number, description). The weights' total is shown live; saving is disabled unless the total equals 100. The threshold is a RangeBar preview of where the pass mark sits.
  - **Team:** a members table and an invite form in a Panel.
  - **Company profile and Settings:** forms in sections.
  - **Admin companies:** a status filter, then a table with approve/suspend actions and a confirmation Dialog.
  - **Outbox:** a table (To, Subject, Status, Sent at) with a Panel showing the message.

- [ ] **Step 1: Write the failing tests.**
  - `rubric save requires total 100`: weights 40+40+10 → the save button is disabled and the text reads "Total 90 / 100".
  - `admin approve asks for confirmation`: clicking Approve opens a Dialog, and confirming calls the mutation once.
  - `outbox opens message panel`.
  - `admin sees no company-only pages`: navigating to `/jobs` as admin redirects home (the existing guard stays).
- [ ] **Step 2: Run them and watch them fail.** Expected: FAIL.
- [ ] **Step 3: Implement** the pages.
- [ ] **Step 4: Run the tests and capture.** Run `npx vitest run`, then capture each page in both themes. Expected: pass.
- [ ] **Step 5: Commit.** `git commit -m "Frontend: manager and admin pages redesigned"`

### Task 15: Remove the old system, bundle budget, desktop loading screen

**Files:**
- Delete: unused exports in `frontend/src/components/ui.tsx` (or the file itself), the old Tailwind tokens, and the `@fontsource-variable/inter` and `@fontsource-variable/jetbrains-mono` dependencies and imports.
- Create: `frontend/scripts/check-bundle.mjs` (reads `dist/assets`, gzips each JS file, and fails above budget), and the package script `"check:bundle": "node scripts/check-bundle.mjs"`
- Modify: `desktop/lires_desktop/splash.html` (the new palette and LiresMark; follows `prefers-color-scheme`), `desktop/tests/test_startup.py` (unchanged API checks still pass)
- Test: the bundle check itself, `desktop/tests`

**Interfaces:**
- Bundle budget (gzipped):
  - the entry chunk (`index-*.js`) plus vendor ≤ 170 KB;
  - each page chunk ≤ 40 KB;
  - `charts` and `pdf` are loaded only by Benchmarks, Overview (sparkline) and the CV viewer.

- [ ] **Step 1: Write the check and run it on the current build.** Expected: FAIL if any old code or fonts keep the entry above budget (record the numbers in the ledger).
- [ ] **Step 2: Remove the old system** until `npm run build && npm run check:bundle` passes, and grep shows no `surface-container`, `on-surface`, `Inter Variable` or `JetBrains` in `src/`.
- [ ] **Step 3: Restyle the loading screen.** Restyle `splash.html` (keep its JS API untouched). Run `/home/claude/venv/bin/python -m pytest desktop/tests -q`. Expected: all pass. Render the splash states with the Chrome screenshot script from the desktop plan, in light and dark.
- [ ] **Step 4: Run all frontend tests and the backend suite.** Run `npx vitest run` and `cd backend && pytest -q`. Expected: pass.
- [ ] **Step 5: Commit.** `git commit -m "Frontend: old design system removed, bundle budget, loading screen in the new look"`

### Task 16: Role walkthrough in the repository (both themes)

**Files:**
- Create: `e2e/walkthrough.py` (Python Playwright, from `/home/claude/smoke/smoke.py`), `e2e/README.md`
- Test: the walkthrough itself

**Interfaces:**
- Usage: `python e2e/walkthrough.py --base http://127.0.0.1:5000 --cv <pdf> --out <dir> [--theme light|dark|both]`, against a freshly seeded backend serving the built frontend.
- For each demo role (candidate, recruiter, manager, admin) and each theme:
  - sign in from the demo panel;
  - visit every sidebar item from `navFor(role)`;
  - on each page, record:
    - a skeleton seen before content (`[aria-busy=true]` then gone within 5 s);
    - no console errors and no failed API calls (status ≥ 500);
    - no horizontal overflow at 1280×800;
    - a screenshot;
  - revisit the first page and assert that no network request is made for its data within 60 s (cache);
  - the candidate applies with the CV and opens "View CV" (the PDF renders a canvas);
  - the recruiter opens Applicants → selects 3 → Compare (three chart sections render);
  - the recruiter opens a candidate's CV tab.
- The script prints a summary table and exits 1 on any failure.

- [ ] **Step 1: Write the script and run it.** Expected: it prints one PASS row per role, page and theme. Fix any failures in their owning page task's files and record them in the ledger.
- [ ] **Step 2: Commit.** `git commit -m "e2e: role walkthrough in light and dark"`

### Task 17: Impeccable finish — detector, finish review, DESIGN.md

**Files:**
- Create: `.impeccable/review/*.png` (captures), `DESIGN.md` and its sidecar (written by the documenter)
- Modify: whatever the review's fix batch names

- [ ] **Step 1: Capture first viewports.** Run `"<skill-base-dir>/scripts/impeccable" first-viewport` on `/analytics` (recruiter) and `/me` (candidate). Use `--thesis` set to the Applicants/Applications table selector and `--action` set to the primary button, with `--capture .impeccable/review`. Expected: `desktop.png` and `mobile.png` are valid. Open each one and confirm it shows the page.
- [ ] **Step 2: Run the detector.** Run `"<skill-base-dir>/scripts/impeccable" detect --json --changed` once and fix the mechanical findings in one batch.
- [ ] **Step 3: Run the finish review.** Spawn `impeccable:impeccable-finish-reviewer` with:
  - the original request (spec, verbatim) and the interview answers;
  - `PRODUCT.md` and the direction contract `.impeccable/surfaces/frontend.md`;
  - the captures from Steps 1 and 16;
  - the detector findings;
  - the craft-floor path;
  - "code-led build; no image generation".

  Act on its disposition (recapture / rebuild / fix / ship) as `new-work.md` §7 describes. A fix batch is applied once, then recaptured.
- [ ] **Step 4: Document the system.** Spawn `impeccable:impeccable-documenter` to write `DESIGN.md` from the built system. Note that this is a replacement world (the old "Executive Precision" system was retired).
- [ ] **Step 5: Final checks.** Run `npx vitest run`, `cd backend && pytest -q` and `python e2e/walkthrough.py --theme both`. Expected: all pass.
- [ ] **Step 6: Commit.** `git add PRODUCT.md DESIGN.md .impeccable/config.json .impeccable/surfaces .impeccable/design.json && git commit -m "Design: finish review applied; DESIGN.md for the lab-report system"`
