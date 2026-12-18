// Score the real inference path on the manually annotated clips in test-footage/.
// Requires the dev server (npm run dev) and the clips (see test-footage/README.md).
// Usage: node scripts/eval-real.mjs [baseUrl] [outJson]
import { chromium } from '@playwright/test';
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const base = process.argv[2] ?? 'http://localhost:5173';
const outJson = process.argv[3];
const ann = JSON.parse(readFileSync(new URL('../test-footage/annotations.json', import.meta.url)));
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const results = [];
for (const clip of ann.clips) {
  const path = new URL(`../test-footage/${clip.file}`, import.meta.url);
  if (!existsSync(path)) { results.push({ id: clip.id, status: 'missing clip' }); continue; }
  const sha = createHash('sha256').update(readFileSync(path)).digest('hex');
  if (sha !== clip.sha256) { results.push({ id: clip.id, status: 'checksum mismatch' }); continue; }
  const page = await browser.newPage();
  const external = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.protocol.startsWith('http') && !['localhost', '127.0.0.1'].includes(u.hostname)) external.push(r.url()); });
  await page.goto(`${base}/harness.html?file=/test-footage/${clip.file}&exercise=${clip.exercise}&view=${clip.view}`);
  await page.waitForFunction(() => window.__result, null, { timeout: 900000 });
  const r = await page.evaluate(() => window.__result);
  await page.close();
  if (r.error) { results.push({ id: clip.id, status: 'error ' + r.error }); continue; }
  const inScope = (t) => !clip.scoredRanges || clip.scoredRanges.some(([a, b]) => t >= a && t <= b);
  const reps = r.reps.filter((x) => inScope(x.turn));
  const exp = clip.expected;
  const used = new Set();
  let tp = 0; const errs = [];
  for (const [a, b] of exp.turnarounds) {
    const m = reps.find((x) => !used.has(x.n) && x.turn >= a - 0.3 && x.turn <= b + 0.3);
    if (m) { used.add(m.n); tp++; errs.push(m.turn < a ? a - m.turn : m.turn > b ? m.turn - b : 0); }
  }
  const optional = reps.filter((x) => !used.has(x.n) && (exp.optional ?? []).some(([a, b]) => x.turn >= a - 0.3 && x.turn <= b + 0.3));
  optional.forEach((x) => used.add(x.n));
  const fp = reps.filter((x) => !used.has(x.n));
  const forbidden = r.reps.filter((x) => (exp.mustNotCount ?? []).some(([a, b]) => x.turn >= a && x.turn <= b));
  results.push({
    id: clip.id, exercise: clip.exercise, view: clip.view, frames: r.frames, msPerFrame: r.msPerFrame, strategy: r.strategy,
    expected: exp.count, counted: reps.length, truePositives: tp, missed: exp.count - tp, falsePositives: fp.map((x) => x.turn),
    optionalCounted: optional.length, forbiddenCounted: forbidden.map((x) => x.turn), maxTurnErrorOutsideWindow: Math.max(0, ...errs),
    bilateral: r.counts.bilateral, issues: r.issues.map((i) => i.code + (i.joint ? ':' + i.joint : '')), cuts: r.cuts?.length ?? 0,
    review: r.review.map((v) => `${v.kind}@${v.start}-${v.end}`), externalRequests: external.length,
  });
  console.log(JSON.stringify(results[results.length - 1]));
}
await browser.close();
if (outJson) writeFileSync(outJson, JSON.stringify({ date: new Date().toISOString(), results }, null, 2));
