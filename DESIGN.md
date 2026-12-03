---
name: LIRES
description: Recruitment evaluation read like a lab results sheet. Every score is a measured value set against its reference range, and only outliers carry a flag.
colors:
  bg: "#F3F6F9"
  surface: "#FFFFFF"
  surface-2: "#F7F9FB"
  ink: "#0F1E2C"
  ink-2: "#4A5B6C"
  ink-3: "#637282"
  line: "#D9E1E8"
  line-strong: "#B8C5D1"
  accent: "#1D4F91"
  accent-ink: "#FFFFFF"
  accent-soft: "#E3ECF7"
  track: "#EDF2F7"
  band: "#CFDDEC"
  median: "#5E7A99"
  flag-low: "#A15C07"
  flag-low-soft: "#FBEFD9"
  critical: "#B42318"
  critical-soft: "#FDECEA"
  positive: "#1E6B4E"
  positive-soft: "#E3F2EC"
  sidebar: "#12304F"
  sidebar-ink: "#DCE6F0"
  sidebar-muted: "#93A8BE"
  sidebar-active: "#7FB0E8"
  series-1: "#1D4F91"
  series-2: "#0F7B7B"
  series-3: "#A15C07"
  series-4: "#6B3FA0"
typography:
  display:
    fontFamily: "Public Sans Variable, Public Sans, system-ui, sans-serif"
    fontSize: "30px"
    fontWeight: 600
    lineHeight: "38px"
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Public Sans Variable, Public Sans, system-ui, sans-serif"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: "32px"
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Public Sans Variable, Public Sans, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: "24px"
  value:
    fontFamily: "Public Sans Variable, Public Sans, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: "28px"
    letterSpacing: "-0.01em"
    fontFeature: "\"tnum\" 1, \"lnum\" 1"
  body:
    fontFamily: "Public Sans Variable, Public Sans, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: "22px"
  body-sm:
    fontFamily: "Public Sans Variable, Public Sans, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "18px"
  label:
    fontFamily: "Public Sans Variable, Public Sans, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: "16px"
  wordmark:
    fontFamily: "Public Sans Variable, Public Sans, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    letterSpacing: "0.14em"
rounded:
  tag: "4px"
  control: "6px"
  panel: "10px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  2xl: "24px"
  page-y: "28px"
  page-x: "32px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-ink}"
    rounded: "{rounded.control}"
    padding: "0 14px"
    height: "36px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 14px"
    height: "36px"
  button-secondary-hover:
    backgroundColor: "{colors.surface-2}"
  button-ghost:
    textColor: "{colors.ink-2}"
    rounded: "{rounded.control}"
    padding: "0 14px"
    height: "36px"
  button-danger:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.critical}"
    rounded: "{rounded.control}"
    padding: "0 14px"
    height: "36px"
  button-danger-hover:
    backgroundColor: "{colors.critical-soft}"
  button-sm:
    padding: "0 10px"
    height: "32px"
    typography: "{typography.body-sm}"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "36px"
  table-sheet:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.panel}"
  table-header:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink-3}"
    typography: "{typography.label}"
    padding: "0 16px"
    height: "36px"
  table-row:
    padding: "0 16px"
    height: "44px"
  table-row-selected:
    backgroundColor: "{colors.accent-soft}"
  status-badge:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.tag}"
    padding: "0 8px"
    height: "24px"
  flag-high:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent}"
    rounded: "{rounded.tag}"
    height: "18px"
  flag-low:
    backgroundColor: "{colors.flag-low-soft}"
    textColor: "{colors.flag-low}"
    rounded: "{rounded.tag}"
    height: "18px"
  flag-critical:
    backgroundColor: "{colors.critical-soft}"
    textColor: "{colors.critical}"
    rounded: "{rounded.tag}"
    height: "18px"
  range-bar-track:
    backgroundColor: "{colors.track}"
    rounded: "{rounded.full}"
    height: "6px"
  range-bar-band:
    backgroundColor: "{colors.band}"
    height: "6px"
  side-panel:
    backgroundColor: "{colors.surface}"
    width: "480px"
    padding: "20px"
  dialog:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.panel}"
    width: "480px"
    padding: "20px"
  tooltip:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.surface}"
    rounded: "{rounded.control}"
    padding: "6px 10px"
  sidebar:
    backgroundColor: "{colors.sidebar}"
    textColor: "{colors.sidebar-ink}"
    width: "248px"
  sidebar-item:
    textColor: "{colors.sidebar-ink}"
    rounded: "{rounded.control}"
    padding: "0 10px"
    height: "32px"
  tab:
    textColor: "{colors.ink-3}"
    typography: "{typography.body}"
    height: "40px"
  segmented-option-on:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent}"
    rounded: "{rounded.tag}"
    padding: "0 12px"
    height: "28px"
---

# Design System: LIRES

## Overview

**Creative North Star: "The Lab Results Sheet"**

LIRES reads like a clinical results report. Each applicant score is a measured value drawn on a 0 to 100 track against a reference range, the way a blood panel sets a reading against its normal range. Most values sit quietly in range and get no colour at all. Only an outlier gets a flag: H above the range, L below it, a critical mark when something needs attention. The work of the screen is to make the outlier obvious and keep everything else calm.

The page is a clean white sheet on a cool tinted ground in light mode and graphite sheets on a near-black ground in dark mode. A steel-blue letterhead runs down the left as the sidebar, carrying the LIRES mark and navigation like the header of a printed report. Text is set in steel blue-grey roles in Public Sans with tabular figures, so numbers line up down every column. Structure comes from thin rules and bordered sheets; there are no decorative shadows, gradients or tinted card stacks. Density is moderate: generous 44px rows, one primary table or chart per page, and details one step away in a right-side panel.

Light and dark are equal citizens. Both are defined in full in `frontend/src/theme/tokens.css` (light on `:root`, dark on `.dark`), the theme follows the system setting by default, and a three-way switch (Light, Dark, System) in the sidebar footer overrides it and is remembered. The app is built for desktop and laptop windows only for now.

**Key Characteristics:**
- Steel-blue letterhead sidebar; white or graphite sheets with 1px rules on a tinted ground.
- One deep lab-blue accent; amber and red appear only as flags.
- Public Sans throughout, tabular lining figures for every number.
- The reference-range bar is the signature and appears wherever a score appears.
- Flat surfaces; the only shadow belongs to things that float over the page.
- Every list loads as a skeleton of its own shape; details open in a right-side panel.

## Colors

A cool, nearly monochrome steel palette with one lab-blue voice and a small reserved set of flag colours.

All colours are stored as RGB channel triples in CSS variables (`--accent: 29 79 145`) so Tailwind opacity modifiers work (`bg-accent/10`, `ring-accent/25`). The frontmatter holds the light values; the dark value of every token is in the `.dark` block of `tokens.css` and in the sidecar's `colorMeta`. Use the token, never a literal.

### Primary
- **Lab Blue** (accent): the one voice. Primary buttons, focus rings and caret, the active tab underline, selected table rows (as Lab Blue Wash), the H flag, the active Segmented option, the sparkline onset ring. In dark mode it lifts to a pale steel blue (#7FB0E8) and its ink flips to the dark ground.
- **Lab Blue Wash** (accent-soft): the tinted fill behind selected rows, the H flag, in-progress status badges (Screening, Shortlisted, Interview) and the active Segmented option.

### Secondary
- **Reference Band** (band): the pale steel tint that marks the reference range on every range bar and the market salary range on the value scatter. It is a reading aid, not an accent.
- **Track** (track): the empty 0 to 100 rail under each range bar and the base colour of skeleton blocks.
- **Median Steel** (median): the median tick on pool-mode range bars and the dashed reference lines in charts.

### Tertiary (flags and outcomes)
- **Low Amber** (flag-low) with **Amber Wash** (flag-low-soft): the L flag (value below the reference range), the On hold status, the "AI engine offline" dot. Amber marks a reading, never decoration.
- **Critical Red** (critical) with **Red Wash** (critical-soft): the critical flag, Needs attention and Not selected statuses, error states, form errors, the danger button.
- **Outcome Green** (positive) with **Green Wash** (positive-soft): positive outcomes only (Hired, Open job, success toast, engine online).

### Neutral
- **Tinted Ground** (bg): the page ground behind the sheets.
- **Sheet** (surface): tables, panels, dialogs, inputs. Pure white in light mode, graphite (#151B22) in dark.
- **Sheet Header** (surface-2): table header rows, hover rows, disabled inputs, the CV viewer well, neutral status badges.
- **Ink** (ink): primary text, page titles, in-range value markers, the tooltip fill.
- **Steel Ink** (ink-2): summaries, secondary text, ghost buttons.
- **Steel Muted** (ink-3): column headers, hints, placeholders, axis labels, idle icons.
- **Rule** (line): every table rule, sheet border and divider.
- **Strong Rule** (line-strong): input and secondary button borders, chart axes, scrollbars.
- **Letterhead Steel** (sidebar) with **Letterhead Ink** (sidebar-ink), **Letterhead Muted** (sidebar-muted) and **Letterhead Active** (sidebar-active): the sidebar and the auth page's brand column. Hover and pressed states inside the letterhead are white overlays at 7 to 18 percent opacity.

### Chart series
- **Series 1 to 4** (series-1 Lab Blue, series-2 Teal, series-3 Amber, series-4 Violet): up to four compared candidates in the criteria small multiples and compare bars. Each series always pairs its colour with a shape (circle, square, triangle, diamond), so identity never rests on colour alone.

### Named Rules
**The One Voice Rule.** Lab Blue is the only accent. It marks the action, the focus, the selection and the high outlier. Nothing else in the work area takes Lab Blue, except series 1 in comparison charts.

**The Flags Only Rule.** Amber and red appear only as flags and states: L, critical, on hold, not selected, errors. A section heading, chart fill or illustration never uses them. Green is reserved for positive outcomes.

**The In-Range Is Quiet Rule.** A value inside its reference range is drawn in Ink with no flag and no tint. Colour is spent only on what is out of range.

## Typography

**Display Font:** Public Sans Variable (with Public Sans, system-ui, sans-serif)
**Body Font:** Public Sans Variable (same stack)
**Label/Mono Font:** ui-monospace stack, available but not part of the visual identity

**Character:** One precise, neutral public-service sans for everything, from page titles to table headers. Hierarchy comes from size and weight steps of the same family, never from a second display face.

The font ships with the app (`@fontsource-variable/public-sans`), so the desktop window renders the same type offline.

### Hierarchy
- **Display** (600, 30px / 38px, -0.02em): the one-sentence statement on the sign-in brand column. Not used inside the app.
- **Headline** (600, 24px / 32px, -0.015em): the page title in every page header, followed by a one-line summary in body Steel Ink.
- **Title** (600, 16px / 24px): section headings, side-panel and dialog titles, chart titles, empty-state titles.
- **Value** (600, 20px / 28px, tabular): the score beside a medium range bar. Small range bars show the value at 14px semibold.
- **Body** (400, 14px / 22px): table cells, form text, paragraphs. Chart reading notes are capped at 80ch.
- **Body Small** (400 or 500, 13px / 18px): field labels (500), hints, status badges (500), buttons in small size, tooltips.
- **Label** (500, 12px / 16px): table column headers, sidebar group titles, axis labels. Sentence case, Steel Muted.
- **Wordmark** (600, 15px, 0.14em tracking): the LIRES name beside the mark. The only tracked text in the system.

### Named Rules
**The Tabular Figures Rule.** Every number that can be compared (scores, counts, money, dates in columns, page counts) carries the `num` utility: `font-variant-numeric: tabular-nums lining-nums`. Right-aligned numeric table columns get it automatically.

**The Sentence Case Rule.** Column headers, group titles and labels are sentence case at 12 to 13px in Steel Muted. No uppercase tracked labels; the wordmark is the single tracked exception.

## Layout

One shell for every role: a sticky full-height sidebar on the left (248px, collapsing to a 64px icon rail on request or automatically below 1180px unless the user expanded it; the choice is remembered), and the page in a centred column of at most 1320px with 32px side and 28px top padding.

Every page opens the same way: a page header (Headline title, one-line summary, actions aligned to its baseline on the right) with 24px below it, then the work area, which leads with one primary table or chart. A page shows at most three summary figures; secondary details move into a right-side panel or behind "More".

Spacing follows a 4px base: 4 and 8px inside controls, 12px between a section heading and its content, 16px table cell padding, 20px inside panels and dialogs, 24px between page regions. Tables use 36px header rows and 44px body rows.

The app targets desktop and laptop windows (the installed Windows app and laptop browsers). Below that, columns drop progressively through each column's `hideBelow` setting at 768, 1024, 1280 and 1440px, and the sidebar becomes a rail; phone layouts are out of scope.

### Named Rules
**The One Sheet Per Page Rule.** Each page leads with one primary table or chart. A second dataset goes into a tab, a panel or a "Show as table" view, not a second competing sheet.

**The Desktop Window Rule.** Design for 1180px and wider first. Narrower windows lose columns, not structure.

## Elevation & Depth

The system is flat. Depth comes from tone and rules: a white or graphite sheet with a 1px Rule border on the tinted ground, and a Sheet Header tint on table headers. Resting surfaces never carry a shadow.

One shadow exists, and only things that float over the page use it: the right-side panel, dialogs, tooltips, toasts, and the rendered CV page sitting in the viewer well. Overlays dim the page behind them with an Ink scrim at 25 to 30 percent (black at 45 to 55 percent in dark mode).

### Shadow Vocabulary
- **Overlay** (`box-shadow: 0 12px 32px -8px rgb(15 30 44 / 0.28), 0 2px 6px rgb(15 30 44 / 0.12)`): side panel, dialog, tooltip, toast, CV page.

### Named Rules
**The Paper Lies Flat Rule.** Sheets sit on the ground with a rule, not a shadow. If it does not float above the page and close, it gets no shadow.

## Shapes

Gently rounded, never pill-shaped except where the form is literally a rail or a dot. Controls (buttons, inputs, selects, sidebar rows, tooltips, toasts) take 6px corners; sheets (tables, chart frames, dialogs, error banners) take 10px; small tags (status badges, flags, Segmented options, theme switch options) take 4px; the range-bar track, value markers, avatars and unread counts are fully round. The reference band inside a bar takes 3px corners so it reads as a measured segment laid on the rail.

Borders are 1px everywhere. The only 2px strokes are the active tab underline, the value marker's ring and the focus outline.

The LIRES mark is built from the signature itself: an L whose base is a range bar, with the reference band on it and the value marker sitting past the range.

## Components

### Reference-Range Bar (signature)
The measuring instrument of the system, used for scores, criteria, benchmarks and comparisons (`frontend/src/ui/RangeBar.tsx`).
- **Anatomy:** tabular value on the left (32px column, 40px at medium size), a 0 to 100 track (6px, or 8px at medium size) in Track, the reference range in Reference Band, a 2px Median Steel tick in pool mode, and a round value marker (12px, or 14px) with a 2px Sheet-coloured ring.
- **Pool mode (company views):** the band is the applicant pool's middle half (25th to 75th percentile) with a median tick. The marker is Ink when in range, Lab Blue with an H flag above, Low Amber with an L flag below. A fixed 22px flag column keeps every track the same width, so positions compare straight down a list. With too few applicants there is no band, and the accessible name says so.
- **Threshold mode (candidate views):** the band runs from the job's pass mark (default 75) to 100. No median, no flag, no pool data.
- **Series:** up to four candidates on one track, each drawn with its series colour and shape.
- **Not scored:** the track is covered with "Not scored yet" in Steel Muted.
- **Reading:** hover or keyboard focus opens a tooltip with value and range (and percentile in pool mode); the whole bar has a full spoken description as its accessible name.

### Buttons
- **Shape:** gently rounded (6px), 36px tall (32px small), 14px horizontal padding (10px small), 500 weight.
- **Primary:** Lab Blue fill, Accent Ink text; hover drops to 90 percent fill. One per view region.
- **Secondary (default):** Sheet fill, Strong Rule border, Ink text; hover fills Sheet Header.
- **Ghost:** no fill or border, Steel Ink text; hover fills Sheet Header and darkens to Ink. Used for low-priority actions such as "Show as table".
- **Danger:** Sheet fill, critical border at 40 percent, Critical Red text; hover fills Red Wash.
- **States:** focus shows the global 2px Lab Blue outline with 2px offset; disabled drops to 55 percent opacity; busy replaces the icon with a small spinner that stops under reduced motion.
- **Icon button:** 32px square, Steel Ink icon, Sheet Header fill on hover, always with an accessible label and a title.

### Status Badges and Flags
- **Status badge:** 24px tall, 4px corners, 13px medium text on a wash. In-progress stages use Lab Blue Wash, positive outcomes Green Wash, on hold Amber Wash, not selected and needs attention Red Wash, neutral stages Sheet Header.
- **Flag:** an 18px lab-style abbreviation (H, L or !) at 11px semibold on its wash, with a spelled-out title ("Above range", "Below range", "Needs attention"). Only outliers get one.

### Cards / Containers
There are no cards. A titled region is a Section: a Title heading with an optional aside, then its content directly on the ground. When content needs a sheet (tables, chart frames, detail columns), it gets Sheet fill, a 1px Rule border, 10px corners and 16 to 20px inner padding. Never a sheet inside a sheet.

### Tables
- **Sheet:** bordered, 10px corners, Sheet fill.
- **Header row:** 36px, Sheet Header fill, Label type in Steel Muted. Sortable headers carry a 14px sort icon and darken to Ink when active.
- **Rows:** 44px, 16px horizontal padding, 1px Rule between rows. Clickable rows are focusable, hover and focus to Sheet Header, and open their details on Enter or Space. The selected row takes Lab Blue Wash.
- **Numbers:** right-aligned numeric columns are tabular automatically.
- **Loading:** the table renders skeleton rows of its own shape, never a spinner.

### Inputs / Fields
- **Style:** 36px tall, 6px corners, Sheet fill, Strong Rule border, 12px horizontal padding, Steel Muted placeholder, Lab Blue caret.
- **Focus:** border turns Lab Blue with a 2px Lab Blue ring at 25 percent.
- **Error / Disabled:** invalid fields take a Critical Red border with a 13px red message under the field; disabled fields fill Sheet Header with Steel Muted text. Labels sit above at 13px medium Ink; hints below at 13px Steel Muted.

### Navigation
- **Sidebar (the letterhead):** Letterhead Steel fill. A 64px header holds the LIRES mark and wordmark with the organisation name in Letterhead Muted. Staff get a search field (Ctrl K). Groups have a 12px Letterhead Muted title; items are 32px rows with a 20px icon and 14px label.
- **States:** idle items are Letterhead Ink at 85 percent with Letterhead Muted icons; hover lays a 7 percent white overlay; the current page takes Letterhead Active at 18 percent, white medium text and a filled icon in Letterhead Active.
- **Footer:** notifications with an unread count, the Light, Dark and System theme switch, collapse toggle, and the account row.
- **Tabs (in-page):** 40px, 14px medium, 20px apart over a 1px Rule; the active tab is Ink with a 2px Lab Blue underline, others Steel Muted. Arrow keys move between tabs.
- **Segmented (filters):** a 28px option group in a bordered control; the active option takes Lab Blue Wash and Lab Blue text.

### Side Panel
Details open in a right-side panel, never a new page, so the list stays in view. It slides in from the right (24px travel, 220ms, `cubic-bezier(.16,1,.3,1)`, motion-safe only), is 480px wide (640px for wide content such as the CV viewer), has a 56px header with a Title and close button, a scrolling body with 20px padding and an optional ruled footer for actions. Focus moves in, Tab stays inside, Escape closes and focus returns to the opener. Dialogs (480px, 720px wide) are kept for confirmations and short forms only.

### Skeletons
Every list, table, chart and page loads as a skeleton that matches its final layout (table, detail, dashboard or form variants). Blocks are Track-coloured with a soft surface shimmer sweeping across every 1.4s; the shimmer stops under reduced motion. Each skeleton region is marked busy and announces "Loading" to screen readers.

### Charts
Each chart sits in a chart frame: Title and a one-line reading note above, a bordered sheet below, and a ghost "Show as table" toggle that swaps the chart for the same numbers in a plain table. Axes and labels are 12px Steel Muted, gridlines Rule, axes Strong Rule. Reference ranges use Reference Band, reference lines dashed Median Steel, and compared candidates use the four series colour and shape pairs.

### Sparkline
A 112 by 32px trend line in Steel Muted with the latest point as an Ink dot and the most recent sharp change ringed in Lab Blue.

### CV Viewer
The candidate's CV opens in the side panel. The document is rendered as a white page with the Overlay shadow in a Sheet Header well, in both themes, because it is paper. A small toolbar above shows the page count, a zoom select and a Download button.

### Toasts and Tooltips
Toasts appear bottom right on Sheet with a Rule border, 6px corners and the Overlay shadow, with a 20px status icon (Outcome Green, Lab Blue or Critical Red), and leave after about four seconds. Tooltips are Ink-filled with Sheet-coloured 13px text, 6px corners, at most 280px wide, and open on hover and keyboard focus.

## Do's and Don'ts

### Do:
- **Do** draw every score with the reference-range bar, in a column of fixed width so positions compare down the list.
- **Do** use threshold mode, with the job's pass mark as the reference, for every bar a candidate sees.
- **Do** load every list, table and chart as a skeleton of its own shape, with the shimmer off under reduced motion.
- **Do** open details in the right-side panel (480px, or 640px for documents) and keep the list behind it.
- **Do** give every comparable number tabular lining figures (`num`).
- **Do** use tokens (`bg-surface`, `text-ink-2`, `border-line`) so both themes follow; check every new screen in light and dark.
- **Do** pair every chart with a "Show as table" view, and every series colour with a shape.
- **Do** keep focus visible: the 2px Lab Blue outline with 2px offset.

### Don't:
- **Don't** show a candidate pool ranges, the median, their rank, percentiles, other applicants, salary comparisons or the Cost-to-Ability Ratio. Candidate bars are threshold mode only.
- **Don't** use amber, red or green for anything except flags, states and outcomes.
- **Don't** flag or tint a value that is inside its reference range.
- **Don't** add a second accent colour or a second typeface.
- **Don't** put shadows on resting sheets, or nest a sheet inside a sheet.
- **Don't** build KPI-tile dashboards of grey cards; a page gets at most three summary figures.
- **Don't** use uppercase tracked labels or small headings above titles; the wordmark is the only tracked text.
- **Don't** show a spinner where a skeleton can stand in for the content; inline button progress is the only spinner.
- **Don't** navigate away to a new page for details that fit in the side panel.
- **Don't** design phone layouts yet; LIRES is desktop and laptop only for now.
