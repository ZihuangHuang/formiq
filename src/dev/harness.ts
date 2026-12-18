/** Dev-only harness: runs the real decode → MediaPipe → engine path on a local clip. Not part of the app build. */
import { getPoseEngine } from '../pose/client';
import { sampleVideo } from '../pose/sampler';
import { probeVideo } from '../media/probe';
import { analyze } from '../engine/analyze';
import type { ExerciseId, ViewMode } from '../engine/types';

const q = new URLSearchParams(location.search);
const out = document.getElementById('out')!;
const log = (s: string) => { out.textContent += '\n' + s; };

(async () => {
  const t0 = performance.now();
  const file = q.get('file')!;
  const exercise = (q.get('exercise') ?? 'squat') as ExerciseId;
  const view = (q.get('view') ?? 'side') as ViewMode;
  const rate = Number(q.get('rate') ?? 15);
  const start = Number(q.get('start') ?? 0);
  const blob = await (await fetch(file)).blob();
  const probe = await probeVideo(blob);
  log(`probe ${JSON.stringify({ ...probe, url: undefined })}`);
  const engine = await getPoseEngine({ base: new URL('./', location.href).href, forceMainThread: q.has('main'), preferGpu: !q.has('cpu') });
  log(`engine ${engine.mode} ${engine.delegate} ${(performance.now() - t0).toFixed(0)}ms`);
  const t1 = performance.now();
  const res = await sampleVideo({ url: probe.url, duration: probe.duration, limit: Number(q.get('limit') ?? 600), rate, engine, strategy: (q.get('strategy') as 'seek' | 'sequential' | null) ?? undefined });
  const elapsed = performance.now() - t1;
  const samples = res.samples.filter((s) => s.t >= start);
  const a = analyze({ exercise, view, width: res.width, height: res.height, samples, duration: probe.duration });
  const summary = {
    timing: res.timing, strategy: res.strategy, frames: res.samples.length, analyseMs: Math.round(elapsed), msPerFrame: +(elapsed / res.samples.length).toFixed(1),
    withPose: res.samples.filter((s) => s.poses.length).length, multi: res.samples.filter((s) => s.poses.length > 1).length,
    status: a.status, issues: a.issues, counts: a.counts, sampleRate: +a.sampleRate.toFixed(2),
    reps: a.reps.map((r) => ({ n: r.n, src: r.source, bi: r.bilateral, start: +r.start.toFixed(2), turn: +r.turn.toFixed(2), end: +r.end.toFixed(2), min: +r.min.toFixed(1), max: +r.max.toFixed(1), range: +r.range.toFixed(1), p1: +r.phase1.toFixed(2), p2: +r.phase2.toFixed(2), s1: r.speed1 && +r.speed1.toFixed(0), s2: r.speed2 && +r.speed2.toFixed(0), q: +r.quality.toFixed(2), flags: r.flags, support: r.support })),
    review: a.review.map((r) => ({ ...r, start: +r.start.toFixed(2), end: +r.end.toFixed(2), extreme: +r.extreme.toFixed(1) })),
    observation: a.observation,
    cuts: res.samples.filter((s) => s.cut).map((s) => +s.t.toFixed(2)),
    diffs: res.samples.map((s) => [+s.t.toFixed(2), +(s.sceneDiff ?? 0).toFixed(3)]),
    segments: (() => { const out: Array<[number, number, number]> = []; for (const s of a.tracked) { const last = out[out.length - 1]; if (last && last[2] === s.segment) last[1] = +s.t.toFixed(2); else out.push([+s.t.toFixed(2), +s.t.toFixed(2), s.segment]); } return out; })(), symmetry: { ...a.symmetry, left: undefined, right: undefined },
    series: a.series.map((s) => ({ src: s.source, valid: Array.from(s.raw).filter(Number.isFinite).length, trace: Array.from(s.t).map((t, i) => [+t.toFixed(2), Number.isFinite(s.smooth[i]!) ? +s.smooth[i]!.toFixed(1) : null]) })),
  };
  (window as unknown as { __result: unknown }).__result = summary;
  log(JSON.stringify({ ...summary, series: summary.series.map((s) => ({ src: s.src, valid: s.valid })) }, null, 1));
  log('DONE');
})().catch((e) => { log('ERROR ' + (e?.code ?? '') + ' ' + (e?.message ?? e)); (window as unknown as { __result: unknown }).__result = { error: String(e?.message ?? e) }; });
