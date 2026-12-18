import { QUALITY, type RecognitionRule } from './config';
import type { Rep, RepFlag, ReviewItem, Series } from './types';

/** A detected cycle before metrics: indices into the series. */
export interface Cycle {
  depart: number;
  turn: number;
  ret: number;
  confirm: number;
}

/**
 * Repetition state machine on one series.
 *
 *   seek ──(rest zone held ≥ minDwell)──▶ rest
 *   rest ──(leaves rest by > hysteresis)──▶ moving   (records the last rest sample)
 *   moving: tracks the turnaround extreme and whether it passed `deep`
 *   moving ──(back in rest zone, held ≥ minDwell / next descent / run end)──▶ rest
 *            accepted when `deep` was passed, excursion and duration are plausible;
 *            otherwise reported for review (partial) or ignored (small jitter).
 *   A run boundary (long gap, cut, new person) or exceeding maxRepDuration aborts
 *   the cycle; it is never counted.
 *
 * Values are oriented so the first phase always goes DOWN (rule.direction 'up'
 * signals are negated internally).
 */
export function detectCycles(ser: Series, rule: RecognitionRule): { cycles: Cycle[]; review: ReviewItem[] } {
  const sign = rule.direction === 'down' ? 1 : -1;
  const rest = sign * rule.rest;
  const deep = sign * rule.deep;
  const leave = rest - rule.hysteresis;
  const partialLevel = rest - rule.partialFraction * (rest - deep);
  const cycles: Cycle[] = [];
  const review: ReviewItem[] = [];
  const x = (i: number) => sign * ser.smooth[i]!;
  const T = (i: number) => ser.t[i]!;

  type State = 'seek' | 'rest' | 'moving';
  let state: State = 'seek';
  let run = -2;
  let restSince = -1; // first index of the current rest-zone stretch (seek)
  let lastRest = -1;
  let depart = -1;
  let extreme = -1;
  let reachedDeep = false;
  let returnAt = -1;
  let returnCount = 0;
  let prevValid = -1;

  const pushReview = (kind: ReviewItem['kind'], endIdx: number) => {
    review.push({ kind, source: ser.source, start: T(depart), end: T(endIdx), extreme: ser.smooth[extreme]! });
  };
  const finish = (endIdx: number, confirmIdx: number) => {
    const excursion = rest - x(extreme);
    if (reachedDeep) {
      cycles.push({ depart, turn: extreme, ret: endIdx, confirm: confirmIdx });
    } else if (excursion > 0 && x(extreme) <= partialLevel) {
      pushReview('partial', endIdx);
    }
    state = 'rest';
    lastRest = confirmIdx;
  };
  const abort = (kind: ReviewItem['kind'], at: number) => {
    if (reachedDeep) pushReview(kind, at);
    state = 'seek';
    restSince = -1;
  };

  for (let i = 0; i < ser.t.length; i++) {
    const r = ser.run[i]!;
    if (r < 0) continue;
    if (r !== run) {
      // Run boundary: anything in progress is not counted.
      if (state === 'moving') {
        if (returnAt >= 0 && returnCount >= 2) finish(returnAt, prevValid);
        else abort('interrupted', prevValid);
      }
      run = r;
      state = 'seek';
      restSince = -1;
    }
    const xi = x(i);
    switch (state) {
      case 'seek':
        if (xi >= rest) {
          if (restSince < 0) restSince = i;
          if (T(i) - T(restSince) >= rule.minDwell && i > restSince) { state = 'rest'; lastRest = i; }
        } else restSince = -1;
        break;
      case 'rest':
        if (xi >= rest) lastRest = i;
        else if (xi < leave) {
          state = 'moving';
          depart = lastRest;
          extreme = i;
          reachedDeep = xi <= deep;
          returnAt = -1;
          returnCount = 0;
        }
        break;
      case 'moving': {
        if (T(i) - T(depart) > rule.maxRepDuration) { abort('too-long', i); break; }
        if (returnAt < 0) {
          if (xi < x(extreme)) extreme = i;
          if (xi <= deep) reachedDeep = true;
        }
        if (xi >= rest) {
          if (returnAt < 0) { returnAt = i; returnCount = 0; }
          returnCount++;
          if (T(i) - T(returnAt) >= rule.minDwell && returnCount >= 2) finish(returnAt, i);
        } else if (returnAt >= 0 && xi < leave) {
          // Descending again before the dwell confirmed: the brief return still ends the cycle.
          finish(returnAt, prevValid);
          state = 'moving';
          depart = lastRest;
          extreme = i;
          reachedDeep = xi <= deep;
          returnAt = -1;
          returnCount = 0;
        } else if (returnAt >= 0 && xi < rest) {
          // Dipped just under the rest line (within hysteresis): keep waiting.
        }
        break;
      }
    }
    prevValid = i;
  }
  if (state === 'moving') {
    if (returnAt >= 0 && returnCount >= 2) finish(returnAt, prevValid);
    else abort('unfinished', prevValid);
  }
  return { cycles, review };
}

/** Refine onset/settle times near the rest plateaus and compute per-rep metrics. */
export function measureCycles(ser: Series, cycles: Cycle[], rule: RecognitionRule, sampleRate: number): { reps: Rep[]; review: ReviewItem[] } {
  const sign = rule.direction === 'down' ? 1 : -1;
  const x = (i: number) => sign * ser.smooth[i]!;
  const T = (i: number) => ser.t[i]!;
  const valid = (i: number) => ser.run[i]! >= 0;
  const reps: Rep[] = [];
  const review: ReviewItem[] = [];
  const window = 2; // seconds of plateau to search

  cycles.forEach((c, k) => {
    const run = ser.run[c.turn]!;
    // Onset: last sample before departure that is still near the preceding rest peak.
    const prevEnd = k > 0 ? cycles[k - 1]!.ret : -1;
    let peak = -Infinity;
    for (let j = c.depart; j > prevEnd && j >= 0 && T(c.depart) - T(j) <= window; j--) {
      if (valid(j) && ser.run[j] === run) peak = Math.max(peak, x(j));
    }
    let start = c.depart;
    for (let j = c.depart; j > prevEnd && j >= 0 && T(c.depart) - T(j) <= window; j--) {
      if (!valid(j) || ser.run[j] !== run) continue;
      if (x(j) >= peak - rule.onsetTolerance) { start = j; break; }
    }
    // Settle: first sample after return that is near the following rest peak.
    const nextDepart = k + 1 < cycles.length ? cycles[k + 1]!.depart : ser.t.length;
    let peak2 = -Infinity;
    for (let j = c.ret; j < nextDepart && j < ser.t.length && T(j) - T(c.ret) <= window; j++) {
      if (valid(j) && ser.run[j] === run) peak2 = Math.max(peak2, x(j));
    }
    let end = c.ret;
    for (let j = c.ret; j < nextDepart && j < ser.t.length && T(j) - T(c.ret) <= window; j++) {
      if (!valid(j) || ser.run[j] !== run) continue;
      if (x(j) >= peak2 - rule.onsetTolerance) { end = j; break; }
    }

    let min = Infinity, max = -Infinity, q = 0, n = 0, all = 0, maxGap = 0, prevT = T(start);
    for (let j = start; j <= end; j++) {
      all++;
      if (!valid(j)) continue;
      const v = ser.smooth[j]!;
      min = Math.min(min, v);
      max = Math.max(max, v);
      q += ser.quality[j]!;
      n++;
      maxGap = Math.max(maxGap, T(j) - prevT);
      prevT = T(j);
    }
    const range = max - min;
    const duration = T(end) - T(start);
    if (range < rule.minExcursion || duration < rule.minRepDuration) {
      review.push({ kind: 'partial', source: ser.source, start: T(start), end: T(end), extreme: ser.smooth[c.turn]! });
      return;
    }
    const flags: RepFlag[] = [];
    if (maxGap > QUALITY.repGapFlag) flags.push('gap');
    // Quality = mean landmark visibility × share of frames in the window that were usable.
    const coverage = all ? n / all : 0;
    const quality = n ? (q / n) * coverage : 0;
    if (q / Math.max(n, 1) < 0.65 || coverage < 0.75) flags.push('low-confidence');

    const phase1 = T(c.turn) - T(start);
    const phase2 = T(end) - T(c.turn);
    const countIn = (a: number, b: number) => { let m = 0; for (let j = a; j <= b; j++) if (valid(j)) m++; return m; };
    const speedOk = sampleRate >= QUALITY.minRateForSpeed && !flags.includes('gap');
    const minPhase = 2 / Math.max(sampleRate, 1e-6);
    const speed = (a: number, b: number, dur: number) =>
      speedOk && dur >= minPhase && countIn(a, b) >= QUALITY.minPhaseSamples
        ? Math.abs(ser.smooth[b]! - ser.smooth[a]!) / dur
        : null;

    reps.push({
      n: 0,
      source: ser.source,
      bilateral: false,
      startIdx: start,
      turnIdx: c.turn,
      endIdx: end,
      start: T(start),
      turn: T(c.turn),
      end: T(end),
      startValue: ser.smooth[start]!,
      turnValue: ser.smooth[c.turn]!,
      endValue: ser.smooth[end]!,
      min,
      max,
      range,
      phase1,
      phase2,
      speed1: speed(start, c.turn, phase1),
      speed2: speed(c.turn, end, phase2),
      quality,
      validSamples: n,
      flags,
      support: null,
    });
  });
  return { reps, review };
}

export function overlapRatio(a: { start: number; end: number }, b: { start: number; end: number }): number {
  const inter = Math.min(a.end, b.end) - Math.max(a.start, b.start);
  const shorter = Math.min(a.end - a.start, b.end - b.start);
  if (inter <= 0 || shorter <= 0) return 0;
  return inter / shorter;
}
