# Detailed Comparisons on Every Level — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the one-number-per-level comparison with a full breakdown for this job, the company and the market, and give the Benchmarks page a head-to-head table and a skills matrix.

**Architecture:** The backend's `multi_level()` (`backend/app/services/benchmark.py`) gains the missing figures in its existing `local` / `organizational` / `market` blocks. A company-wide criteria and skills lookup is cached per request, so the compare endpoint stays flat in query count. Pure transforms in `frontend/src/charts/levelDetail.ts` turn a `Benchmark` into rows. Three recharts-free components draw those rows: `LevelBreakdown` (one person), `HeadToHead` and `SkillsMatrix` (2–4 people). The components are placed on the Candidate page (new Comparison tab), the Report page and the Benchmarks page.

**Tech Stack:** Flask/SQLAlchemy, pytest; React 18 + TypeScript + Tailwind, TanStack Query, vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-03-detailed-comparisons-design.md`

## Global Constraints

- Staff only. Candidates never see rank, pool ranges, percentiles, salary or cost to ability. `services/candidate_view.py` and the candidate API are unchanged.
- Company figures come from the viewer's own company only (`JobPosting.company_id == job.company_id`).
- Pool rule: no range and no company average from fewer than 4 values (`services/pool.py MIN_POOL = 4`). The UI then says "Too few to compare" plus the count.
- No change to scoring. No AI calls.
- Each section uses the chart type the spec's "A different chart for each comparison" table assigns it. No chart type is used for two sections.
- Components used on the Candidate and Report pages (`charts/mini/*`, `LevelBreakdown`) are hand-drawn SVG and import nothing from `recharts` or `pdfjs-dist`. The Benchmarks page may use recharts. Every chart has `role="img"`, an `aria-label` summary, and a table view with the same values. `npm run check:bundle` must pass: entry+vendor ≤170 KB gzipped, every page ≤40 KB.
- Copy is plain English. Ordinals use `ordinal()` from `lib/stats.ts`. Signed differences use `signed()` from `charts/Levels.tsx`. Numbers sit in `.num` spans.
- Light and dark mode: only tokens such as `bg-surface`, `text-ink-2`, `bg-accent` and `bg-median`; no raw colours.
- Commit messages end with:
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_017tFqPxkw7yXbWSybmgvSvc
  ```
- Never commit `.env`.

## Review Focus

1. **No salary** (`salary_used` null): the market salary row reads "No salary given"; cost-to-ability rows read "—". Pinned in Task 3 and Task 1.
2. **Small groups** (fewer than 4 people moved forward, hired, or holding a skill or criterion): the figure is `null` on the server and "Too few to compare (n)" on screen, never 0 or NaN. Pinned in Task 2 and Task 3.
3. **Candidates from different jobs** on Benchmarks (`same_job: false`): rank is within each person's own job, "Criteria led" counts only criteria that all compared people share, and the skills matrix still renders. Pinned in Task 3.
4. **A hired or shortlisted candidate is never compared with themselves**: their own application is left out of the "moved forward" and "hired" averages. Pinned in Task 2.
5. **Another company's data never leaks**: company criteria and skills averages ignore other companies' applications, and the candidate API carries none of the new fields. Pinned in Task 2.

---

### Task 1: Job and market detail in `multi_level`

**Files:**
- Modify: `backend/app/services/benchmark.py` (`multi_level`)
- Create: `backend/tests/test_level_detail.py`

**Interfaces:**
- Consumes: `pool_stats`, `pool_scores`, `job_pool` from `app/services/pool.py`.
- Produces (new keys; existing keys are unchanged):
  - `local.p25`, `local.p75`: `float | None` (`pool_stats(pool_scores(job.applications))`)
  - `local.threshold`: `float` (`job.threshold or 75`)
  - `local.gap_to_top`: `float` (`round(batch_top - score, 1)`, 0 for the top candidate)
  - `local.gap_to_threshold`: `float` (`round(score - threshold, 1)`; negative means below)
  - `local.car`: `float | None`; `local.batch_median_car`: `float | None`
  - `local.criteria[]` gains `weight: float`, `batch_median: float | None`, `p25: float | None`, `p75: float | None`. These come from `pool_stats(job_pool(job)["criteria"][name])`; `batch_median` uses the plain median when there are 1–3 values.
  - `market.car`: `float | None`; `market.salary_used`: `float | None`

- [ ] **Step 1: Write the failing tests** in `backend/tests/test_level_detail.py`. Use a module fixture `c` built like `tests/test_pool_stats.py`, plus `RECRUITER`, `_company_job` and `token`.

```python
def _detail(c, h, aid):
    return c.get(f"/api/applications/{aid}", headers=h).get_json()["application"]["benchmark"]

def test_job_level_detail(c):
    # first scored application of the recruiter's company job
    b = _detail(c, h, aid); loc = b["local"]
    st = pool_stats(job_scores)            # same job's pool, computed in the test
    assert (loc["p25"], loc["p75"]) == (st["p25"], st["p75"])
    assert loc["threshold"] == job.threshold
    assert loc["gap_to_top"] == round(max(job_scores) - score, 1)
    assert loc["gap_to_threshold"] == round(score - job.threshold, 1)
    row = loc["criteria"][0]
    assert {"weight", "batch_median", "p25", "p75"} <= set(row)
    assert b["market"]["salary_used"] == app.salary_used and b["market"]["car"] == app.cost_to_ability_ratio

def test_job_level_detail_without_salary(c):
    # set salary_used = None and cost_to_ability_ratio = None on one application, then fetch
    b = _detail(c, h, aid)
    assert b["market"]["salary_used"] is None and b["market"]["car"] is None
    assert b["market"]["salary_delta_pct"] is None and b["local"]["car"] is None
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd backend && /home/claude/venv/bin/python -m pytest -q tests/test_level_detail.py`
Expected: FAIL with `KeyError: 'p25'`.

- [ ] **Step 3: Add the keys listed under Interfaces to `multi_level`.** `weight` comes from the candidate's own criterion row.

- [ ] **Step 4: Run them to see them pass,** together with the existing benchmark tests

Run: `cd backend && /home/claude/venv/bin/python -m pytest -q tests/test_level_detail.py tests/test_pool_stats.py tests/test_api.py`
Expected: all pass.

- [ ] **Step 5: Commit**: `git commit -m "Benchmark: job-level and market detail"`

---

### Task 2: Company detail in `multi_level`

**Files:**
- Modify: `backend/app/services/benchmark.py` (the org cache in `multi_level`)
- Test: `backend/tests/test_level_detail.py`, `backend/tests/test_query_counts.py` (budget unchanged)

**Interfaces:**
- Produces, under `organizational` (existing keys unchanged):
  - `org_median`, `p25`, `p75`: `float | None` (`pool_stats` over the company's scored, non-withdrawn applications)
  - `advanced`: `{"count": int, "avg": float | None}`. Status is `shortlisted`, `interview` or `hired`; the candidate's own application is excluded; `avg` is None when count < 4.
  - `hired`: the same shape, with status `hired` only.
  - `criteria`: `[{"name": str, "score": float, "company_avg": float | None, "company_median": float | None, "count": int}]`, one row per criterion of this application, in its evaluation order. Values come from every scored, non-withdrawn application at the company (this one included) whose evaluation has a criterion of the same name. `company_avg` and `company_median` are None when count < 4.
  - `skills`: `[{"skill": str, "candidate": float, "company_avg": float | None, "holders": int, "population": int}]`, for the same 12 skills as `market.skills`, in the same order. `population` counts distinct candidates with a scored, non-withdrawn application at the company. `holders` counts those who list the skill. `company_avg` is their mean proficiency, or None when holders < 4.
- Caching: one extra query for company evaluations and one for company skills, both held in `cache[("org_detail", company_id)]`. `GET /api/compare` must stay within its existing budget of 10 queries in `test_compare_query_budget`, for any number of candidates.

- [ ] **Step 1: Write the failing tests**

```python
def test_company_level_detail(c):
    org = _detail(c, h, aid)["organizational"]
    assert {"org_median", "p25", "p75", "advanced", "hired", "criteria", "skills"} <= set(org)
    crit = org["criteria"][0]
    # recompute in the test from Application rows of the same company
    assert crit["count"] == expected_count and crit["company_avg"] == expected_avg_or_None
    sk = org["skills"][0]
    assert sk["population"] >= sk["holders"] >= 1

def test_moved_forward_excludes_self(c):
    # mark the application "hired", plus 4 other company applications "shortlisted" with known scores
    org = _detail(c, h, aid)["organizational"]
    assert org["advanced"]["count"] == 4 and org["advanced"]["avg"] == round(mean(the_four), 1)
    assert org["hired"] == {"count": 0, "avg": None}

def test_small_groups_are_null(c):
    # leave only 2 hired applications at the company
    assert _detail(c, h, aid)["organizational"]["hired"] == {"count": 2, "avg": None}

def test_company_detail_ignores_other_companies(c):
    # give a FinServe application a criterion of the same name scored 0, and the same skills at proficiency 0
    # assert the company_avg values are unchanged from before
```

Also add one assertion to the existing candidate-view test in `tests/test_pool_stats.py::test_candidate_view_carries_the_pass_mark`: the candidate's response JSON (serialized to a string) contains none of `"organizational"`, `"advanced"`, `"company_avg"` or `"percentile"`.

- [ ] **Step 2: Run them to see them fail**

Run: `cd backend && /home/claude/venv/bin/python -m pytest -q tests/test_level_detail.py`
Expected: FAIL with `KeyError: 'org_median'`.

- [ ] **Step 3: Implement.** Extend the org cache query with `Application.application_id`, `Application.status` and `Application.evaluation_json`. Keep the existing `org` and `org_hist` lists exactly as they are, so the existing figures don't change. For skills, use one query over `SkillProfile` joined to the company's scored, non-withdrawn applications, deduplicated per candidate.

- [ ] **Step 4: Run them to see them pass,** with the query budgets and isolation tests

Run: `cd backend && /home/claude/venv/bin/python -m pytest -q tests/test_level_detail.py tests/test_query_counts.py tests/test_platform_isolation.py tests/test_pool_stats.py`
Expected: all pass, with `test_compare_query_budget` still at its budget of 10.

- [ ] **Step 5: Commit**: `git commit -m "Benchmark: company-level detail (spread, moved forward, criteria, skills)"`

---

### Task 3: Frontend types and transforms

**Files:**
- Modify: `frontend/src/api/types.ts` (`Benchmark`)
- Create: `frontend/src/charts/levelDetail.ts`, `frontend/src/charts/levelDetail.test.ts`

**Interfaces:**
- Consumes: the keys from Tasks 1–2.
- Produces:
  ```ts
  export type FactRow = { label: string; value: string; reference: string; diff: number | null; lowerIsBetter?: boolean; note?: string };
  export function jobFacts(b: Benchmark, score: number): FactRow[];
  export function companyFacts(b: Benchmark, score: number): FactRow[];
  export function marketFacts(b: Benchmark, score: number): FactRow[];
  export type CriterionLevels = { name: string; weight: number; score: number; job: number | null; jobBand: [number, number] | null; company: number | null; companyCount: number };
  export function criteriaLevels(b: Benchmark): CriterionLevels[];              // heaviest first
  export type SkillLevels = { skill: string; candidate: number; company: number | null; holders: number; population: number; market: number | null; prevalence: number | null };
  export function skillLevels(b: Benchmark): SkillLevels[];                     // market.skills order
  export type H2HRow = { label: string; values: string[]; best: number | null }; // best = index of the best column
  export function headToHead(items: CompareResponse["items"]): H2HRow[];
  export function skillsMatrix(items: CompareResponse["items"], limit?: number): { name: string; market: number | null; values: (number | null)[] }[];
  export const tooFew = (n: number) => `Too few to compare (${n})`;
  ```
- Fixed row labels (exact copy):
  - **jobFacts:** "Rank", "Percentile", "Average", "Median", "Top score", "Middle half", "Pass mark", "Cost per point".
  - **companyFacts:** "Percentile", "Average", "Median", "Middle half", "People moved forward", "People hired".
  - **marketFacts:** "Market median score", "Salary", "Cost per point". The Salary row's `reference` is `"p25 / median / p75"` with BHD values. Its `note` is "Below the market range", "Within the market range" or "Above the market range". With no salary, `value` is "No salary given" and `diff` is null.
- `headToHead` rows, in order, with the best column rule:

  | Row | Best |
  |---|---|
  | Score | highest |
  | Rank in their job | lowest |
  | Company percentile | highest |
  | Criteria led | highest |
  | Years of experience | highest |
  | Education | none |
  | Expected salary | lowest |
  | Cost per point | lowest |
  | Verdict | none |
  | Serious gaps (count of `gaps` with `impact: "high"`) | lowest |

  `best` is null when the best value is tied or every value is missing. "Criteria led" counts only criteria that every compared person has, and only strict leads.
- `skillsMatrix`: the union of skills, ordered by how many compared people list each skill (most first), then by the highest proficiency. Default `limit` is 12. `market` comes from any item's `benchmark.market.skills`, otherwise null.

- [ ] **Step 1: Write the failing tests** in `levelDetail.test.ts`, with a fixture `Benchmark` (score 80; job p25 70, median 74, p75 82, top 91, threshold 75; company with `hired: {count: 2, avg: null}`; market salary band 800/1000/1300 with `salary_used` 1400):

```ts
it("job facts carry rank, spread, gaps and cost per point", () => {
  const r = jobFacts(B, 80);
  expect(r.map((x) => x.label)).toEqual(["Rank", "Percentile", "Average", "Median", "Top score", "Middle half", "Pass mark", "Cost per point"]);
  expect(r.find((x) => x.label === "Top score")!.diff).toBe(-11);
  expect(r.find((x) => x.label === "Pass mark")!.diff).toBe(5);
  expect(r.find((x) => x.label === "Middle half")!.reference).toBe("70–82");
});
it("small company groups say so instead of showing a number", () => {
  const hired = companyFacts(B, 80).find((x) => x.label === "People hired")!;
  expect(hired.reference).toBe("Too few to compare (2)"); expect(hired.diff).toBeNull();
});
it("places the salary on the market band, and copes with no salary", () => {
  expect(marketFacts(B, 80).find((x) => x.label === "Salary")!.note).toBe("Above the market range");
  const none = marketFacts({ ...B, market: { ...B.market, salary_used: null, car: null, salary_delta_pct: null } }, 80);
  expect(none.find((x) => x.label === "Salary")!.value).toBe("No salary given");
  expect(none.find((x) => x.label === "Cost per point")!.value).toBe("—");
});
it("head to head marks the best column, ignores ties and counts only shared criteria", () => {
  const rows = headToHead(ITEMS); // 3 items; item 3 has an extra criterion "Go" the others lack
  expect(rows.map((r) => r.label)).toEqual(["Score", "Rank in their job", "Company percentile", "Criteria led", "Years of experience",
    "Education", "Expected salary", "Cost per point", "Verdict", "Serious gaps"]);
  expect(rows.find((r) => r.label === "Score")!.best).toBe(0);
  expect(rows.find((r) => r.label === "Expected salary")!.best).toBe(/* index of lowest */ 2);
  expect(rows.find((r) => r.label === "Education")!.best).toBeNull();
  // "Go" does not count towards Criteria led
});
it("skills matrix puts shared skills first and caps at the limit", () => {
  const m = skillsMatrix(ITEMS, 3);
  expect(m).toHaveLength(3); expect(m[0].values.every((v) => v !== null)).toBe(true);
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd frontend && npx vitest run src/charts/levelDetail.test.ts`
Expected: FAIL, cannot resolve `./levelDetail`.

- [ ] **Step 3: Extend `Benchmark` in `types.ts`** with the Task 1–2 keys, all optional (`?`), so that old reports still type-check. **Implement `levelDetail.ts`.**

- [ ] **Step 4: Run them to see them pass,** then `npx tsc --noEmit -p .` with no output.

- [ ] **Step 5: Commit**: `git commit -m "Comparison transforms for every level"`

---

### Task 4: `LevelBreakdown`, the Candidate Comparison tab and the Report section

**Files:**
- Create: `frontend/src/charts/LevelBreakdown.tsx`
- Create: `frontend/src/charts/mini/` — `Histogram.tsx`, `BulletChart.tsx`, `BoxPlot.tsx`, `Radar.tsx`, `DivergingBars.tsx`, `SalaryBand.tsx`, `QuadrantScatter.tsx` (hand-drawn SVG, one chart each), with `mini.test.tsx`
- Modify: `frontend/src/charts/levelDetail.ts` (add `histogram(values: number[], score: number, bins = 10): { from: number; to: number; count: number; mine: boolean }[]`, bins of width 10 over 0–100, with 100 falling in the last bin)
- Modify: `frontend/src/pages/CandidatePage.tsx` and `ReportDetailPage.tsx` to pass `pool.score` (the job's scores) to `LevelBreakdown`
- Modify: `frontend/src/pages/CandidatePage.tsx`, `frontend/src/pages/ReportDetailPage.tsx`
- Create: `frontend/src/pages/staff/comparison.test.tsx`

**Interfaces:**
- Consumes: Task 3 functions.
- Produces: `export function LevelBreakdown({ benchmark, score, jobScores }: { benchmark: Benchmark; score: number | null; jobScores: number[] }): JSX.Element`.
- Layout: three `<section>`s headed "This job", "Your company" and "The market". Each opens with a facts table (columns: what, this candidate, reference, difference; differences that are worse are shown in `text-flag-low`). Then come the section's charts, each with a `<h4>` title and a "Show as table" toggle:
  - **This job:**
    - "Among this job's applicants": `Histogram` (the candidate's bin in `fill-accent`, the others `fill-track`, a dashed pass-mark line).
    - "Criteria": one `BulletChart` row per criterion (candidate bar, middle-half band, median tick).
  - **Your company:**
    - "Spread across the company": `BoxPlot` with markers for "This candidate", "Moved forward (avg)" and "Hired (avg)". A null marker is left out and its legend entry reads "Too few to compare (n)".
    - "Criteria against the company": `Radar`. It needs at least 3 criteria with a `company` value; otherwise show a plain list.
    - "Skills against the company": `DivergingBars`. Positive bars are `fill-accent`, negative are `fill-flag-low`; skills with a null company average are left out and counted in a note.
    - "Other applications here" list, only when there are any.
  - **The market:**
    - "Salary against the market": `SalaryBand`, or the text "No salary given".
    - "Skills against the market": `QuadrantScatter` (x = prevalence 0–100%, y = candidate − market, quadrants labelled "Common and strong", "Rare and strong", "Common, below market" and "Rare, below market").
    - The source line: "Market figures: <source>, <date>".
- **Candidate page:**
  - `Tab` gains `"comparison"`, labelled "Comparison", placed second after "Evaluation".
  - The tab shows `LevelBreakdown`, or `EmptyState` titled "Not scored yet" when there is no `benchmark`.
  - The Evaluation tab's "Compared with" section gets a ghost `Button` "Full comparison" that switches to the tab.
- **Report page:** a new `Section` "Comparison in detail" after "Compared with", with class `break-inside-avoid` on each level section for printing.

- [ ] **Step 1: Write the failing tests** in `comparison.test.tsx`. Reuse the `mockGet` and `renderAt` helpers and an application fixture carrying the Task 3 fixture benchmark.

```tsx
// mini.test.tsx: each chart renders role="img" with a summary aria-label; histogram([55,62,68,71,74,79,83,91,100], 74) has 10 bins,
// the 70–80 bin has count 3 and mine=true, and 100 is counted in the 90–100 bin; Radar with 2 criteria renders a list, not an svg.
it("each level uses its own chart type", async () => {
  renderAt("/candidates/10?app=1&tab=comparison", ...);
  for (const n of [/scores among this job's applicants/i, /criteria against the job/i, /spread across the company/i, /criteria against the company/i,
    /skills against the company/i, /salary against the market/i, /skills against the market/i]) expect(await screen.findByRole("img", { name: n })).toBeInTheDocument();
});
it("the Comparison tab shows all three levels in detail", async () => {
  renderAt("/candidates/10?app=1&tab=comparison", ...);
  for (const h of ["This job", "Your company", "The market"]) expect(await screen.findByRole("heading", { name: h })).toBeInTheDocument();
  expect(screen.getByText("Too few to compare (2)")).toBeInTheDocument();
  expect(screen.getByText("Above the market range")).toBeInTheDocument();
});
it("Full comparison on the Evaluation tab opens the Comparison tab", async () => { /* click, expect heading "This job" */ });
it("an unscored application says so on the Comparison tab", async () => { /* no benchmark → "Not scored yet" */ });
it("the report carries the comparison in detail", async () => { /* ReportDetailPage → heading "Comparison in detail" and "This job" */ });
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd frontend && npx vitest run src/pages/staff/comparison.test.tsx`
Expected: FAIL, no heading "This job".

- [ ] **Step 3: Implement** the component and the two page changes.

- [ ] **Step 4: Run them to see them pass,** then the full suite, then the bundle check.

Run: `cd frontend && npx vitest run && npx tsc --noEmit -p . && npm run build && npm run check:bundle`
Expected: all pass; "Bundle budget OK"; CandidatePage and ReportDetailPage each under 40 KB.

- [ ] **Step 5: Commit**: `git commit -m "Comparison tab and report section: every level in detail"`

---

### Task 5: Benchmarks page — head to head, levels in detail, skills side by side

**Files:**
- Create: `frontend/src/charts/HeadToHead.tsx`, `frontend/src/charts/SkillsMatrix.tsx`
- Modify: `frontend/src/pages/BenchmarkPage.tsx`
- Test: `frontend/src/pages/staff/benchmark.test.tsx`

**Interfaces:**
- Consumes: `headToHead`, `skillsMatrix`, `jobFacts`, `companyFacts`, `marketFacts` (Task 3).
- Produces:
  - `HeadToHead({ rows, names }: { rows: H2HRow[]; names: string[] })`: a table with one column per person, headed by `SeriesMark` and name. The best cell is `font-semibold`, with a visually hidden "(best)".
  - `SkillsMatrix({ rows, names })`: a table with one column per person plus "Market". Each cell holds the number on a background tinted by proficiency (`bg-accent` at opacity steps 10/20/35/50 for <40, <60, <80, ≥80). An empty cell reads "—" with the title "Not listed".
- Page order:
  1. Where they sit in the pool
  2. **Head to head** (new)
  3. Against the company and the market (keeps the existing J/C/M tracks)
  4. **Levels in detail** (new frame): a recharts grouped `BarChart` named "Difference from each level". There is one group per person, with bars for J, C and M (difference = score − reference, axis at 0), and the bar colours come from the `--chart-*` tokens. Under it are three compact tables ("This job", "Your company", "The market"), one column per person, with rows from the facts functions and `diff` shown signed.
  5. Criteria side by side
  6. **Skills side by side** (new): a heatmap
  7. Value for money

  The new frames follow the existing `ChartFrame` conventions: a `loading` skeleton, a `summary`, and a `table` view. Each also shows "Choose two to four candidates to compare." when fewer than 2 are chosen.

- [ ] **Step 1: Write the failing tests** in `benchmark.test.tsx`. Extend the existing fixture items with `candidate.years_experience`, `candidate.education`, `candidate.skills`, `evaluation.gaps`, `evaluation.recommendation`, and the new benchmark keys.

```tsx
it("head to head marks the best candidate in each row", async () => {
  renderAt("/benchmark?ids=1,2", ...);
  const t = await screen.findByRole("table", { name: "Head to head" });
  expect(within(t).getByRole("row", { name: /Score/ })).toHaveTextContent("91(best)");
});
it("levels in detail lists each level across the compared candidates", async () => {
  for (const h of ["This job", "Your company", "The market"]) expect(await screen.findByRole("table", { name: h })).toBeInTheDocument();
});
it("skills side by side shows shared skills with the market column", async () => {
  const t = await screen.findByRole("table", { name: "Skills side by side" });
  expect(within(t).getAllByRole("columnheader").at(-1)).toHaveTextContent("Market");
});
it("candidates from different jobs still get a head to head", async () => { /* same_job:false fixture → table renders, rank row present */ });
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd frontend && npx vitest run src/pages/staff/benchmark.test.tsx`
Expected: FAIL, no table named "Head to head".

- [ ] **Step 3: Implement** the two components and the page changes.

- [ ] **Step 4: Run them to see them pass,** then the full suite and the bundle check (same commands as Task 4, Step 4).

- [ ] **Step 5: Commit**: `git commit -m "Benchmarks: head to head, levels in detail, skills side by side"`

---

### Task 6: End-to-end walkthrough, visual check, delivery

**Files:**
- Modify: `e2e/walkthrough.py`

- [ ] **Step 1: Add checks.** For the recruiter and the manager, in both themes, add:
  - "Candidate comparison": open the first applicant with `?tab=comparison` and expect the heading "This job".
  - "Report comparison in detail": expect the heading "Comparison in detail".
  - "Benchmarks head to head": open `/benchmark?ids=<first two scored>` and expect the table "Head to head".

- [ ] **Step 2: Reseed and run.** Use the reseed and serve commands from the project notes (port 5050).

Run: `python e2e/walkthrough.py --base http://127.0.0.1:5050 --cv <seed CV pdf> --out /tmp/wt/e2e --theme both`
Expected: "N passed, 0 failed", where N is the previous 72 plus the new checks.

- [ ] **Step 3: Look at the screenshots** of the Comparison tab, the Report section and the Benchmarks page, in light and dark at 1280×800. Fix clipping, overlap or unreadable contrast before going on.

- [ ] **Step 4: Run the full backend suite**

Run: `cd backend && /home/claude/venv/bin/python -m pytest -q`
Expected: all pass (previously 159 passed, 1 skipped, plus the new tests).

- [ ] **Step 5: Commit, then package without `.env`**

```bash
git archive --format=zip --prefix=LIRES/ -o /tmp/outputs/LIRES_code.zip HEAD
unzip -l /tmp/outputs/LIRES_code.zip | grep -c "\.env$"   # expect 0
```
