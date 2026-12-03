# LIRES Frontend Redesign — Design

**Date:** 2026-12-03 · **Status:** for review · **Branch:** `v2-platform`
**Product truth:** `PRODUCT.md` · **Direction contract:** `.impeccable/surfaces/frontend.md`

## Request (Ebrahim, verbatim)

> I would like to re-design the whole frontend as I am not satisfied with it. use /impeccable:impeccable to re-design it.
> 1- add a light mode and dark mode 2- move the tabs to a side panel instead 3- there is currently too much information,
> reduce it if possible 4- the presentation of benchmarking or comparsion is too basic, make use of graphs and other
> options if possible 5- use skeleton loading for everything 6- create an In app CV view 7- The tabs loads too slow,
> make use of cache if possible or make it faster to load somehow. Make sure the application is satisfactory for when
> someone else uses it whether its a user, recruiter, admin, or manager

Interview answers: candidates and companies get equal depth; desktop/laptop first (phones only need to work; mobile
apps are a later phase); nothing visual is fixed except the name LIRES. Must not feel: a generic template, playful,
hard to navigate, or dense.

## Visual direction (chosen by Ebrahim)

**Lab results sheet** (Impeccable's pick over the assigned "market pages"; the roll ran degraded, without catalog
challengers). Every score is a measured value drawn against its reference range; only outliers are flagged.

- **Palette:** clean white sheets on a cool tinted ground (light), graphite (dark); steel-blue "letterhead" sidebar;
  steel blue-grey text roles; one deep lab-blue accent; reference bands in pale steel tints; amber (L, below range)
  and red (critical) only as flags; green only for positive outcomes (advanced, hired).
- **Type:** Public Sans (a precise, neutral public-service sans) with tabular figures for every number.
- **Signature:** the **reference-range bar**: a 0–100 track, the applicant pool's middle half (25th–75th percentile)
  shaded as the reference range, a median tick, the value marker, and an H/L flag only when the value is outside the
  range. Used for scores, criteria, benchmarks and comparisons. Candidates never see pool data: their bars show the
  job's pass mark (threshold, default 75) as the reference instead.
- **Light or dark:** follows the Windows/system setting by default (offices in daylight → light is the common case);
  a switch in the sidebar overrides it and is remembered.

## Measured evidence (2026-12-03, seeded demo data, SQLite)

- Every API call is fast locally (2–7 ms), but several issue dozens of database queries (N+1):
  `GET /api/compare` 125, `/api/applications/recent` 82, `/api/analytics` 64, `/api/reports` 57,
  `/api/applications?job_id=` 50. Against Supabase each query is a network round trip (≈30–50 ms), so these tabs
  wait 2–6 s. This is the main cause of "tabs load too slow".
- The frontend fetches with `useEffect` + axios on every visit (no cache) and ships all 30 pages in one bundle
  (index 251 KB + vendor 224 KB + charts 426 KB, uncompressed).

## Decisions

| # | Decision | Why |
|---|----------|-----|
| D1 | Fix the N+1 queries with eager loading; each list endpoint's query count stays flat as rows grow. | The real cause of slow tabs (measured). |
| D2 | TanStack Query for all API reads: cached per key, stale after 60 s, refetched in the background; hovering a sidebar link prefetches that page's data; the cache is cleared on logout and on a 401. | Instant tab switches; no stale data from another account. |
| D3 | Each page is its own lazy-loaded chunk; charts and the PDF engine load only on the pages that use them. | Smaller first load. |
| D4 | One app shell for every role: a left sidebar (248 px, collapsible to a 64 px icon rail, auto-collapsed below 1180 px), grouped navigation per role, notifications, theme switch and account in its footer. URLs stay the same. | Request 2; links in emails keep working. |
| D5 | Less per screen: one primary table or chart per page, at most 3 summary figures, secondary details in a right-side panel or behind "More". | Request 3. |
| D6 | Benchmarks and comparison as charts: pool distribution (dot strip), criteria small multiples with up to 4 candidates, Cost-to-Ability scatter (score vs expected salary), each with a "Show as table" alternative. | Request 4; accessible. |
| D7 | Skeletons that match each layout replace every page/section spinner; shimmer is off with reduced motion. Buttons may show inline progress. | Request 5. |
| D8 | In-app CV viewer in a side panel: PDF rendered with pdf.js, DOCX with docx-preview, otherwise a clear message plus Download. The API serves CVs inline when asked (`?inline=1`). | Request 6. |
| D9 | Score system, routes, roles, company data isolation, demo accounts and what candidates may see stay unchanged. | PRODUCT.md constraints. |
| D10 | Frontend tests are introduced (Vitest + Testing Library); the role walkthrough becomes a repository script. | Nothing tests the frontend today. |
| D11 | The Impeccable finish applies: craft floor before UI edits, the mechanical detector, the finish review, then DESIGN.md written from the built system. | The requested process. |
| D12 | The desktop loading screen (`desktop/lires_desktop/splash.html`) adopts the new palette and follows the light/dark setting. | One identity across the app. |

## Non-goals

Arabic UI, mobile layouts beyond "works on a phone", new features, changes to scoring or to what each role may see.
