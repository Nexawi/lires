// Bundle budget (frontend redesign, Task 15). Run after `npm run build`.
//  - entry (index-*.js) + vendor-*.js ≤ 170 KB gzipped: the first paint of every page pays for these
//  - each page chunk (*Page-*.js) ≤ 40 KB gzipped
//  - the heavy charts and pdf chunks are imported statically only by the pages that draw charts or CVs
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const dir = new URL("../dist/assets/", import.meta.url).pathname;
const html = readFileSync(new URL("../dist/index.html", import.meta.url), "utf8");
const files = readdirSync(dir).filter((f) => f.endsWith(".js"));
const kb = (f) => gzipSync(readFileSync(join(dir, f))).length / 1024;
const HEAVY = /(?:from\s*|import\s*)["']\.\/(charts|pdf)-[\w-]+\.js["']/g;
const MAY_IMPORT_HEAVY = /^(BenchmarkPage|InsightsPage|CvViewer|pdf|charts)-/;
const problems = [];

const entry = files.filter((f) => /^index-/.test(f));
const vendor = files.filter((f) => /^vendor-/.test(f));
const first = [...entry, ...vendor].reduce((s, f) => s + kb(f), 0);
console.log(`entry + vendor: ${first.toFixed(1)} KB gzipped (budget 170)`);
if (first > 170) problems.push(`entry + vendor is ${first.toFixed(1)} KB, over 170 KB`);

for (const f of files.filter((x) => /Page-/.test(x))) {
  const size = kb(f);
  if (size > 40) problems.push(`${f} is ${size.toFixed(1)} KB, over 40 KB`);
}
const pages = files.filter((x) => /Page-/.test(x)).map((f) => [f, kb(f)]).sort((a, b) => b[1] - a[1]);
console.log(`largest page chunks: ${pages.slice(0, 4).map(([f, s]) => `${f.split("-")[0]} ${s.toFixed(1)}`).join(", ")}`);

for (const f of files) {
  const src = readFileSync(join(dir, f), "utf8");
  for (const m of src.matchAll(HEAVY)) if (!MAY_IMPORT_HEAVY.test(f)) problems.push(`${f} statically imports the ${m[1]} chunk`);
}
for (const m of html.matchAll(/href="\/assets\/((charts|pdf)-[\w-]+\.js)"/g)) problems.push(`index.html preloads ${m[1]}`);

if (problems.length) { console.error("Bundle budget failed:\n  " + problems.join("\n  ")); process.exit(1); }
console.log("Bundle budget OK");
