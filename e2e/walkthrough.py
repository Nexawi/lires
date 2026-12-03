"""LIRES role walkthrough: every page for every role, in light and dark.

Usage:
    python e2e/walkthrough.py --base http://127.0.0.1:5000 --cv path/to/cv.pdf --out e2e-out [--theme light|dark|both]

Run it against a freshly seeded backend that serves the built frontend (see e2e/README.md). For each demo role and
theme it signs in from the demo panel, opens every sidebar item and checks that the page shows a loading skeleton
while its data is on the way, logs no console errors, gets no server errors (5xx), has no horizontal scroll at
1280x800, and is served from the cache when revisited. It also walks the main flows: a candidate replaces their CV,
views it in the app and applies; a recruiter compares three applicants and opens a candidate's CV.
Prints a summary table and exits 1 if anything failed."""
from __future__ import annotations

import argparse
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path

from playwright.sync_api import Page, sync_playwright

# sidebar items per role, as in frontend/src/shell/nav.ts (navFor)
STAFF = ["Overview", "Jobs", "Applicants", "Interviews", "Insights", "Benchmarks", "Reports", "Add CVs", "Company profile"]
ROLES = {
    "candidate": ("Candidate", ["Overview", "Find jobs", "Applications", "Profile & CV"]),
    "recruiter": ("Recruiter", STAFF + ["Settings"]),
    "manager": ("HR Manager", STAFF + ["Rubrics", "Team", "Settings"]),
    "admin": ("Platform admin", ["Companies", "Email outbox", "Users", "Settings"]),
}
API_DELAY_MS = 350          # every API response is held back this long, so a skeleton must show while data loads
BACKGROUND = ("/notifications", "/settings/engine", "/engine")  # polled by the shell, not page data
APPLIED: list[str] = []    # themes in which the candidate applied during this run
INIT = """
window.__busy = false;
new MutationObserver(() => { if (document.querySelector('[aria-busy="true"]')) window.__busy = true; })
  .observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-busy"] });
"""


@dataclass
class Row:
    role: str
    theme: str
    page: str
    problems: list[str] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return not self.problems


class Watch:
    """Console errors, 5xx responses and API requests seen by one page."""

    def __init__(self, page: Page):
        self.errors: list[str] = []
        self.requests: list[tuple[float, str]] = []
        page.on("console", lambda m: m.type == "error" and self.errors.append(m.text[:200]))
        page.on("pageerror", lambda e: self.errors.append(f"page error: {str(e)[:200]}"))
        page.on("request", lambda r: "/api/" in r.url and self.requests.append((time.monotonic(), r.url.split("/api", 1)[1])))
        page.on("response", lambda r: "/api/" in r.url and r.status >= 500 and self.errors.append(f"{r.status} {r.url.split('/api', 1)[1]}"))

    def mark(self):
        return len(self.errors), time.monotonic()

    def data_requests_since(self, t: float) -> list[str]:
        return [u for (at, u) in self.requests if at >= t and not u.startswith(BACKGROUND)]


def settle(page: Page, timeout_s: float = 5.0) -> bool:
    """Wait until no element is busy; False if something is still loading after the timeout."""
    end = time.monotonic() + timeout_s
    page.wait_for_timeout(150)
    while time.monotonic() < end:
        if page.locator('[aria-busy="true"]').count() == 0:
            page.wait_for_timeout(200)
            if page.locator('[aria-busy="true"]').count() == 0:
                return True
        page.wait_for_timeout(100)
    return False


def check_page(page: Page, w: Watch, row: Row, out: Path, started: float, err_before: int, label: str):
    if not settle(page):
        row.problems.append("still loading after 5 s")
    fetched = w.data_requests_since(started)
    if fetched and not page.evaluate("window.__busy"):
        row.problems.append(f"no skeleton while loading {fetched[0]}")
    if page.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1"):
        row.problems.append("horizontal scroll")
    row.problems += w.errors[err_before:]
    page.screenshot(path=str(out / f"{row.role}_{row.theme}_{label.lower().replace(' ', '-').replace('&', 'and')}.png"))


def nav_click(page: Page, label: str):
    page.evaluate("window.__busy = false")
    page.get_by_role("navigation").get_by_role("link", name=label, exact=True).click()


def sign_in(page: Page, base: str, demo_label: str):
    page.goto(base + "/login", wait_until="networkidle")
    page.get_by_role("button", name=f"Use {demo_label} account").click()
    page.get_by_role("button", name="Sign in", exact=True).click()
    page.wait_for_url(lambda u: "/login" not in u, timeout=15000)
    settle(page)


def candidate_flow(page: Page, w: Watch, base: str, cv: Path, rows: list[Row], role: str, theme: str, out: Path):
    row = Row(role, theme, "flow: replace CV, view it, apply")
    rows.append(row)
    e0, _ = w.mark()
    try:
        nav_click(page, "Profile & CV")
        settle(page)
        page.locator('input[type=file]').set_input_files(str(cv))
        page.get_by_text("CV updated").wait_for(timeout=15000)
        page.get_by_role("button", name="View CV").click()
        page.get_by_role("dialog").locator("canvas").first.wait_for(timeout=15000)
        page.screenshot(path=str(out / f"{role}_{theme}_flow-cv-viewer.png"))
        page.keyboard.press("Escape")
        nav_click(page, "Find jobs")
        settle(page)
        links = page.locator('a[href^="/me/jobs/"]')
        applied = False
        for i in range(links.count()):
            links.nth(i).click()
            settle(page)
            btn = page.get_by_role("button", name="Apply now")
            if btn.count() and btn.is_enabled():
                btn.click()
                page.wait_for_url("**/me/applications/*", timeout=15000)
                settle(page, 8)
                applied = True
                break
            page.go_back()
            settle(page)
        if applied:
            APPLIED.append(theme)
        elif not APPLIED:  # one application per job: a later theme may find every job already applied to
            row.problems.append("no open job left to apply to")
        page.screenshot(path=str(out / f"{role}_{theme}_flow-applied.png"))
    except Exception as e:  # noqa: BLE001 - report every failure in the table
        row.problems.append(f"{type(e).__name__}: {str(e).splitlines()[0][:160]}")
    row.problems += w.errors[e0:]


def recruiter_flow(page: Page, w: Watch, rows: list[Row], role: str, theme: str, out: Path):
    row = Row(role, theme, "flow: compare 3, open a CV")
    rows.append(row)
    e0, _ = w.mark()
    try:
        nav_click(page, "Applicants")
        settle(page)
        boxes = page.get_by_role("checkbox", name="Select ", exact=False)
        for i in range(3):
            boxes.nth(i).check()
        page.get_by_role("button", name="Compare", exact=True).click()
        page.wait_for_url("**/benchmark?ids=*", timeout=10000)
        settle(page, 8)
        for name in ("Where they sit in the pool", "Criteria side by side", "Value for money", "Against the company and the market"):
            region = page.get_by_role("region", name=name)
            if not region.count() or region.locator("[role=img], svg").count() == 0:
                row.problems.append(f"'{name}' did not draw")
        page.screenshot(path=str(out / f"{role}_{theme}_flow-compare.png"), full_page=True)
        nav_click(page, "Applicants")
        settle(page)
        page.locator("tbody tr").first.click()
        page.get_by_role("button", name="Open full profile").click()
        page.wait_for_url("**/candidates/*", timeout=10000)
        settle(page)
        page.get_by_role("tab", name="CV and profile").click()
        page.locator("canvas, .docx-wrapper, section.docx, [class*=docx]").first.wait_for(timeout=15000)
        page.wait_for_timeout(500)
        page.screenshot(path=str(out / f"{role}_{theme}_flow-candidate-cv.png"))
    except Exception as e:  # noqa: BLE001
        row.problems.append(f"{type(e).__name__}: {str(e).splitlines()[0][:160]}")
    row.problems += w.errors[e0:]


CHARTS = ("Scores among this job's applicants", "Criteria against the job", "Spread across the company", "Criteria against the company",
          "Skills against the company", "Salary against the market", "Skills against the market")


def comparison_flow(page: Page, w: Watch, rows: list[Row], role: str, theme: str, out: Path):
    """Every level in detail: the Benchmarks head to head, the candidate's Comparison tab and the report section."""
    def step(label: str, fn):
        row = Row(role, theme, label)
        rows.append(row)
        e0, _ = w.mark()
        try:
            fn(row)
        except Exception as e:  # noqa: BLE001
            row.problems.append(f"{type(e).__name__}: {str(e).splitlines()[0][:160]}")
        row.problems += w.errors[e0:]

    def bench(row: Row):
        nav_click(page, "Applicants")
        settle(page)
        boxes = page.get_by_role("checkbox", name="Select ", exact=False)
        for i in range(2):
            boxes.nth(i).check()
        page.get_by_role("button", name="Compare", exact=True).click()
        page.wait_for_url("**/benchmark?ids=*", timeout=10000)
        settle(page, 8)
        page.get_by_role("table", name="Head to head").wait_for(timeout=10000)
        page.get_by_role("table", name="Skills side by side").wait_for(timeout=10000)
        levels = page.get_by_role("region", name="Levels in detail")
        if levels.locator("svg").count() == 0:
            row.problems.append("'Levels in detail' did not draw")
        page.screenshot(path=str(out / f"{role}_{theme}_benchmarks-detail.png"), full_page=True)

    def candidate(row: Row):
        nav_click(page, "Applicants")
        settle(page)
        page.locator("tbody tr").first.click()
        page.get_by_role("button", name="Open full profile").click()
        page.wait_for_url("**/candidates/*", timeout=10000)
        settle(page)
        page.get_by_role("tab", name="Comparison").click()
        page.get_by_role("heading", name="This job", exact=True).wait_for(timeout=10000)
        for name in CHARTS:
            if page.get_by_role("img", name=name, exact=False).count() == 0 and page.get_by_role("list", name=name).count() == 0:
                row.problems.append(f"'{name}' did not draw")
        page.screenshot(path=str(out / f"{role}_{theme}_candidate-comparison.png"), full_page=True)

    def report(row: Row):
        nav_click(page, "Reports")
        settle(page)
        page.locator("tbody tr").first.click()
        page.wait_for_url("**/reports/*", timeout=10000)
        page.get_by_role("heading", name="Comparison in detail", exact=True).wait_for(timeout=10000)
        page.get_by_role("heading", name="The market", exact=True).wait_for(timeout=10000)

    step("Benchmarks head to head", bench)
    step("Candidate comparison", candidate)
    step("Report comparison in detail", report)


def walk(base: str, cv: Path, out: Path, themes: list[str]) -> list[Row]:
    rows: list[Row] = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        for theme in themes:
            for role, (demo, items) in ROLES.items():
                ctx = browser.new_context(viewport={"width": 1280, "height": 800}, color_scheme=theme)
                ctx.add_init_script(f"localStorage.setItem('lires.theme', '{theme}');" + INIT)
                ctx.route("**/api/**", lambda route: (time.sleep(API_DELAY_MS / 1000), route.continue_()))
                page = ctx.new_page()
                w = Watch(page)
                try:
                    sign_in(page, base, demo)
                except Exception as e:  # noqa: BLE001
                    rows.append(Row(role, theme, "sign in", [f"{type(e).__name__}: {str(e).splitlines()[0][:160]}"]))
                    ctx.close()
                    continue
                first_at = None
                for label in items:
                    row = Row(role, theme, label)
                    rows.append(row)
                    e0, t0 = w.mark()
                    try:
                        nav_click(page, label)
                        check_page(page, w, row, out, t0, e0, label)
                    except Exception as e:  # noqa: BLE001
                        row.problems.append(f"{type(e).__name__}: {str(e).splitlines()[0][:160]}")
                    first_at = first_at or t0
                # revisit the first page: within a minute its data must come from the cache
                row = Row(role, theme, f"{items[0]} again (cache)")
                rows.append(row)
                e0, t0 = w.mark()
                nav_click(page, items[0])
                settle(page)
                page.wait_for_timeout(1000)
                if time.monotonic() - first_at < 60:
                    again = w.data_requests_since(t0)
                    if again:
                        row.problems.append(f"fetched again: {', '.join(sorted(set(again)))[:160]}")
                row.problems += w.errors[e0:]
                if role == "candidate":
                    candidate_flow(page, w, base, cv, rows, role, theme, out)
                if role == "recruiter":
                    recruiter_flow(page, w, rows, role, theme, out)
                if role in ("recruiter", "manager"):
                    comparison_flow(page, w, rows, role, theme, out)
                ctx.close()
        browser.close()
    return rows


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--base", default="http://127.0.0.1:5000")
    ap.add_argument("--cv", required=True, type=Path, help="a text-based PDF CV for the candidate flow")
    ap.add_argument("--out", required=True, type=Path, help="folder for the screenshots")
    ap.add_argument("--theme", choices=["light", "dark", "both"], default="both")
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    rows = walk(a.base.rstrip("/"), a.cv, a.out, ["light", "dark"] if a.theme == "both" else [a.theme])
    width = max(len(r.page) for r in rows)
    print(f"\n{'role':<10} {'theme':<6} {'page':<{width}}  result")
    for r in rows:
        print(f"{r.role:<10} {r.theme:<6} {r.page:<{width}}  {'PASS' if r.ok else 'FAIL: ' + '; '.join(r.problems)}")
    failed = sum(not r.ok for r in rows)
    print(f"\n{len(rows) - failed} passed, {failed} failed. Screenshots in {a.out}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
