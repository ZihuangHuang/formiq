import { QUALITY } from './config';
import { median } from './geometry';
import { CHAIN, get } from './landmarks';
import { usable, type FrameSize } from './signals';
import type { ExerciseId, Rep, Series, Symmetry, SymmetryRep, TrackedSample, ViewMode } from './types';

const RAD = 180 / Math.PI;

/**
 * Left/right observations for FRONT-view footage only.
 *  squat / push-up: shoulder height change from the neutral start, as a fraction of baseline shoulder width.
 *  simultaneous curls: wrist peak timing difference (left − right), in seconds.
 * Withheld when the footage is profile, the shoulders are unreliable, or curls alternate.
 */
export function computeSymmetry(args: {
  exercise: ExerciseId;
  view: ViewMode;
  tracked: TrackedSample[];
  frame: FrameSize;
  reps: Rep[];
  series: Series[];
  frontness: number;
  sampleRate: number;
  alternating: boolean;
}): Symmetry {
  const { exercise, view, tracked, frame, reps, series, frontness } = args;
  if (view === 'side') return { available: false, reason: 'side-view', reps: [] };
  if (!(frontness >= QUALITY.frontRatio)) return { available: false, reason: 'not-front-footage', reps: [] };
  if (reps.length === 0) return { available: false, reason: 'no-reps', reps: [] };

  if (exercise === 'curl') {
    if (args.alternating || !reps.some((r) => r.bilateral)) return { available: false, reason: 'alternating', reps: [] };
    const left = series.find((s) => s.source === 'left');
    const right = series.find((s) => s.source === 'right');
    if (!left || !right) return { available: false, reason: 'arms-unreliable', reps: [] };
    const out: SymmetryRep[] = [];
    for (const r of reps) {
      if (!r.bilateral) continue;
      const pl = peakIn(left, r.start, r.end);
      const pr = peakIn(right, r.start, r.end);
      if (!pl || !pr) continue;
      out.push({ n: r.n, peakDelta: pl.t - pr.t, leftPeak: pl.v, rightPeak: pr.v });
    }
    if (out.length === 0) return { available: false, reason: 'arms-unreliable', reps: [] };
    return { available: true, metric: 'wrist-peak-timing', reps: out, left: left.smooth, right: right.smooth };
  }

  // Squat / push-up: shoulder heights relative to the neutral start.
  const n = tracked.length;
  const yl = new Float64Array(n).fill(NaN), yr = new Float64Array(n).fill(NaN);
  const xl = new Float64Array(n).fill(NaN), xr = new Float64Array(n).fill(NaN);
  let good = 0, withPose = 0;
  tracked.forEach((s, i) => {
    if (!s.pose) return;
    withPose++;
    const ls = get(s.pose, CHAIN.left.shoulder), rs = get(s.pose, CHAIN.right.shoulder);
    if (!usable(ls, frame) || !usable(rs, frame) || ls.v < 0.6 || rs.v < 0.6) return;
    yl[i] = ls.y; yr[i] = rs.y; xl[i] = ls.x; xr[i] = rs.x;
    good++;
  });
  if (withPose === 0 || good / withPose < 0.7) return { available: false, reason: 'shoulders-unreliable', reps: [] };

  // Neutral frame window: samples before the first rep starts (fallback: near each rep start).
  const first = reps[0]!;
  const baseIdx: number[] = [];
  for (let i = 0; i < n && tracked[i]!.t <= first.start; i++) if (Number.isFinite(yl[i]!) && first.start - tracked[i]!.t <= 1.5) baseIdx.push(i);
  if (baseIdx.length < 3) for (const r of reps) if (Number.isFinite(yl[r.startIdx]!)) baseIdx.push(r.startIdx);
  if (baseIdx.length < 2) return { available: false, reason: 'shoulders-unreliable', reps: [] };
  const yl0 = median(baseIdx.map((i) => yl[i]!));
  const yr0 = median(baseIdx.map((i) => yr[i]!));
  const xl0 = median(baseIdx.map((i) => xl[i]!));
  const xr0 = median(baseIdx.map((i) => xr[i]!));
  const width = Math.hypot(xl0 - xr0, yl0 - yr0);
  if (!(width > Math.hypot(frame.width, frame.height) * 0.03)) return { available: false, reason: 'shoulders-unreliable', reps: [] };

  // Shoulder width must stay stable (turning the body breaks the comparison).
  const widths: number[] = [];
  for (let i = 0; i < n; i++) if (Number.isFinite(yl[i]!)) widths.push(Math.hypot(xl[i]! - xr[i]!, yl[i]! - yr[i]!));
  const wMed = median(widths);
  const spread = median(widths.map((w) => Math.abs(w - wMed)));
  if (spread / wMed > 0.15) return { available: false, reason: 'shoulders-unreliable', reps: [] };

  // Image y grows downward: a positive drop means the shoulder moved down.
  const dl = Float64Array.from(yl, (y) => (y - yl0) / width);
  const dr = Float64Array.from(yr, (y) => (y - yr0) / width);
  // Tilt of the shoulder line at baseline: positive when the anatomical-left shoulder is lower.
  const tilt = Math.atan2(yl0 - yr0, Math.abs(xl0 - xr0)) * RAD;

  const out: SymmetryRep[] = [];
  for (const r of reps) {
    let maxAbs = 0, cnt = 0, tot = 0;
    for (let i = r.startIdx; i <= r.endIdx; i++) {
      tot++;
      if (!Number.isFinite(dl[i]!)) continue;
      cnt++;
      maxAbs = Math.max(maxAbs, Math.abs(dl[i]! - dr[i]!));
    }
    const ti = nearestValid(dl, r.turnIdx);
    if (ti < 0 || cnt / Math.max(tot, 1) < 0.7) continue;
    out.push({ n: r.n, leftDrop: dl[ti]!, rightDrop: dr[ti]!, diff: dl[ti]! - dr[ti]!, maxAbsDiff: maxAbs });
  }
  if (out.length === 0) return { available: false, reason: 'shoulders-unreliable', reps: [] };
  return {
    available: true,
    metric: 'shoulder-drop',
    baselineTilt: tilt,
    tiltWarning: Math.abs(tilt) > QUALITY.tiltWarning,
    reps: out,
    left: dl,
    right: dr,
  };
}

function nearestValid(a: Float64Array, i: number): number {
  for (let d = 0; d < 4; d++) {
    if (Number.isFinite(a[i - d] ?? NaN)) return i - d;
    if (Number.isFinite(a[i + d] ?? NaN)) return i + d;
  }
  return -1;
}

function peakIn(s: Series, start: number, end: number): { t: number; v: number } | null {
  let best: { t: number; v: number } | null = null;
  for (let i = 0; i < s.t.length; i++) {
    const t = s.t[i]!;
    if (t < start || t > end) continue;
    const v = s.smooth[i]!;
    if (!Number.isFinite(v)) continue;
    if (!best || v > best.v) best = { t, v };
  }
  return best;
}
