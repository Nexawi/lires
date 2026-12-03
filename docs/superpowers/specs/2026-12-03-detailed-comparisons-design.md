# Detailed comparisons on every level — design

**Date:** 2026-12-03 · **Requested by:** Ebrahim ("I need the comparison on all levels to be in more detail as it is now, it's not enough.")

## Problem

Every comparison today reduces each level to one number:

| Level | Shown now |
|---|---|
| This job (J) | job average, difference |
| Your company (C) | company average, percentile |
| The market (M) | market median, difference, salary vs market % |
| Person vs person | pool strip, J/C/M ticks per person, criteria side by side, value-for-money scatter |

The backend already computes more than the screens show (job median and top score, per-criterion job averages, market salary band, skills against the market with prevalence, other applications at the company). Nothing compares a candidate with the company per criterion or per skill, or with the people the company actually moved forward.

## What "more detail" means here

### This job (J)
- Rank of N, percentile, average, median, top score, middle half (p25–p75), pass mark.
- Gap to the top score and to the pass mark.
- Every criterion: candidate score, job average, job middle half, weight.
- Cost to ability: candidate vs job average and median.

### Your company (C)
- Percentile, average, median, middle half across all the company's scored applications.
- Against the people the company moved forward: average of shortlisted/interview/hired, and of hired only, with counts.
- Every criterion against applicants for any of the company's jobs that have a criterion with the same name.
- Every skill against the company's applicants: their average proficiency and how many list it.
- The candidate's other applications at the company (already returned, never shown).

### The market (M)
- Market median score and difference (already shown).
- Salary placed on the market band (p25 / median / p75), with the difference in %.
- Cost to ability against the market's cost per point.
- Every skill against the market: market proficiency, how common the skill is (prevalence), difference.
- Source and date of the market figures.

### Person vs person (Benchmarks page)
- **Head to head:** one table of key facts per candidate (score, rank, company percentile, criteria led, years of experience, education, expected salary, cost to ability, verdict, serious gaps), with the best value in each row marked.
- **Levels in detail:** the existing J/C/M chart, plus a table per level across the compared candidates.
- **Skills side by side:** a matrix of the compared candidates' skills (proficiency per cell), with the market average as the last column.

## A different chart for each comparison (added 16:15)

Ebrahim: "I want the graphs used to be different, not the same everywhere." Each comparison gets its own chart type. No chart type is used for two sections, and none repeats a chart that already exists (pool dot strip, J/C/M tracks, criteria small multiples, value scatter, Sankey, jobs comparison).

| Section | Chart |
|---|---|
| This job: score among applicants | **Histogram** of the job's scores, with the candidate's bin highlighted and a pass-mark line |
| This job: criteria | **Bullet charts**: candidate bar, job middle-half band, job median tick |
| Your company: spread and people moved forward | **Box plot** of company scores, with markers for the candidate, the moved-forward average and the hired average |
| Your company: criteria | **Radar**: candidate polygon against the company-average polygon (a list when there are fewer than 3 criteria) |
| Your company: skills | **Diverging bars**: candidate minus company average |
| The market: salary | **Gradient band**: p25–p75 shaded, median line, salary pin |
| The market: skills | **Quadrant scatter**: how common the skill is (x) against candidate minus market (y) |
| Benchmarks: levels in detail | **Grouped bars**: each person's difference from J, C and M |
| Benchmarks: skills side by side | **Heatmap** |
| Benchmarks: head to head | Table, with the best in each row marked |

## Where it appears
- **Candidate page:** a new **Comparison** tab holds the full breakdown. The Evaluation tab keeps its short "Compared with" summary and links to the tab.
- **Report page:** a "Comparison in detail" section after "Compared with". It prints.
- **Benchmarks page:** the new sections, for 2–4 compared candidates.

## Rules that stay
- Staff only. Candidates never see rank, pool ranges, percentiles, salary or cost to ability. The candidate API is unchanged.
- Company figures use only the viewer's own company (tenant isolation).
- The pool rule applies: no range or company average from fewer than 4 values; show "Too few to compare".
- No change to scoring, and no AI calls.
- Desktop/laptop only; light and dark mode; skeletons while loading.
- No recharts in the components used on the Candidate and Report pages (hand-drawn SVG), so those pages stay within the 40 KB page budget. The Benchmarks page may use recharts.
- Every chart has an accessible name and a table view with the same values.

## Not in scope
- The PDF report export and the CSV exports keep their current columns.
- Mobile layouts.
