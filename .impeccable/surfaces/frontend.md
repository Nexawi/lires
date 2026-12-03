---
version: 1
slug: "frontend"
primary_target: "frontend"
related_targets: []
---

# LIRES app (all signed-in screens and sign-in pages)

Scope: every screen of the LIRES web app, both sides: candidate (overview, jobs, applications, profile and CV) and company (today, jobs, applicants, compare, benchmarks, interviews, reports, upload, rubrics, team, company, settings) and platform admin (companies, outbox), plus sign-in and registration. Visitor mode: Operate.

Audience and job: candidates follow applications and answer interview invitations; recruiters and managers screen, rank, compare and schedule; admin approves companies. Desktop and laptop only for now (installed Windows app and laptop browsers); phones come with the later mobile app.

Constraints from the request: light and dark mode; navigation in a side panel; less information per screen; benchmarking and comparison as charts; skeleton loading everywhere; an in-app CV viewer; fast tab changes (cache). Must not feel generic, playful, hard to navigate or dense.

## Direction contract

THESIS: LIRES reads like a lab results sheet: every score is a measured value set against its reference range, and only outliers are flagged. It refuses the KPI-tile dashboard of grey cards with one indigo accent.

OWN-WORLD: Clean white sheet on a cool tinted ground in light mode, graphite in dark; a steel-blue letterhead sidebar; steel blue-grey text roles; one deep lab-blue accent; reference bands in pale steel tints; amber and red only as flags (L, H, critical). A precise neutral sans with tabular figures; thin rules, generous row height, no shadows-as-decoration.

STORY: A recruiter sees which applicants sit above the pool's range, opens one, reads why (criteria ranges, report, CV) and shortlists or schedules. A candidate sees each application's stage and score band and what to do next.

FIRST VIEWPORT: Left sidebar (letterhead band, LIRES mark, grouped navigation, theme switch, account). Main: page title and one-line summary; the work area leads with a results table whose score column is a reference-range bar (pool p25 to p75 band, median tick, value marker, H/L flag); details open in a right-side panel, not a new page.

FORM: Lab results sheet, position 1 of the re-rolled grounded list (user chose IMPECCABLE'S PICK over the assigned direction), seed:0aef70e00f81ea1b. Signature interaction: the reference-range bar, used for scores, criteria, benchmarks and comparisons; hovering a bar reveals value, range and percentile.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
