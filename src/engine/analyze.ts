import { CONFIDENT_BILATERAL_OVERLAP, ENGINE_VERSION, QUALITY, RECOGNITION, SAME_CYCLE_OVERLAP } from './config';
import { median } from './geometry';
import { findObservation } from './observe';
import { detectCycles, measureCycles, overlapRatio } from './reps';
import { buildAngleSeries, buildPrimary, finaliseSeries, frontness, weakestJoint } from './signals';
import { computeSymmetry } from './symmetry';
import { trackSubject } from './track';
import { plausible } from './plausibility';
import type { AnalysisInput, AnalysisResult, Counts, Issue, Rep, ReviewItem, Series, Side } from './types';

export function medianSampleRate(times: ArrayLike<number>): number {
  const dts: number[] = [];
  for (let i = 1; i < times.length; i++) {
    const dt = (times[i] as number) - (times[i - 1] as number);
    if (dt > 0) dts.push(dt);
  }
  const m = median(dts);
  return m > 0 ? 1 / m : 0;
}

/**
 * Deterministic analysis of one recorded set from per-frame pose samples.
 * Pure function: the same samples always give the same result, independent of
 * playback speed, device speed or wall-clock time.
 */
export function analyze(input: AnalysisInput): AnalysisResult {
  const { exercise, view } = input;
  const frame = { width: input.width, height: input.height };
  const rule = RECOGNITION[exercise][view];
  const mirrored = !!input.mirrored;
  const { tracked, subjectChanges } = trackSubject(input.samples, mirrored);
  const times = tracked.map((s) => s.t);
  const sampleRate = medianSampleRate(times);
  const duration = input.duration ?? (times.length ? times[times.length - 1]! : 0);
  const issues: Issue[] = [];

  const series = buildPrimary(tracked, exercise, view, rule, frame);
  let reps: Rep[] = [];
  let review: ReviewItem[] = [];
  for (const ser of series) {
    const det = detectCycles(ser, rule);
    const m = measureCycles(ser, det.cycles, rule, sampleRate);
    reps.push(...m.reps);
    review.push(...det.review, ...m.review);
  }

  // Movement plausibility: the body must move the way this exercise moves (e.g. a push-up's
  // hands stay planted while the shoulders go down). Others are listed for review, not counted.
  reps = reps.filter((r) => {
    if (plausible(exercise, view, r, tracked, frame)) return true;
    review.push({ kind: 'unlike-exercise', source: r.source, start: r.start, end: r.end, extreme: r.turnValue });
    return false;
  });

  // Merge the same cycle seen on several sides.
  reps.sort((a, b) => a.start - b.start || b.quality - a.quality);
  const merged: Rep[] = [];
  for (const r of reps) {
    const same = merged.find((m) => overlapRatio(m, r) >= SAME_CYCLE_OVERLAP);
    if (!same) { merged.push(r); continue; }
    if (exercise === 'curl' && same.source !== r.source) {
      // Simultaneous bilateral curl: one cycle, never two.
      same.bilateral = true;
      if (overlapRatio(same, r) < CONFIDENT_BILATERAL_OVERLAP && !same.flags.includes('review-bilateral')) same.flags.push('review-bilateral');
      if (r.quality > same.quality) {
        const keep = { ...r, bilateral: true, flags: [...new Set([...r.flags, ...same.flags])] };
        merged[merged.indexOf(same)] = keep;
      }
    } else if (r.quality > same.quality) {
      merged[merged.indexOf(same)] = r;
    }
  }
  reps = merged.sort((a, b) => a.start - b.start);
  reps.forEach((r, i) => { r.n = i + 1; });

  // Review items already explained by a counted rep (seen on another side) are dropped.
  review = review
    .filter((it) => !reps.some((r) => overlapRatio(r, it) > 0.3))
    .sort((a, b) => a.start - b.start)
    .filter((it, i, arr) => i === 0 || overlapRatio(arr[i - 1]!, it) < 0.3);

  // Competing people during a rep.
  for (const r of reps) {
    let c = 0, n = 0;
    for (let i = r.startIdx; i <= r.endIdx; i++) { n++; if (tracked[i]?.competing) c++; }
    if (n && c / n > 0.3) r.flags.push('competing');
  }

  // Supporting observations (side view): body line (push-up), upper arm vs torso (curl).
  const support: Series[] = [];
  if (view === 'side' && (exercise === 'pushup' || exercise === 'curl')) {
    for (const side of ['left', 'right'] as Side[]) {
      const s = buildAngleSeries(tracked, exercise, side, frame, true);
      if (s) support.push(finaliseSeries(s, tracked));
    }
    for (const r of reps) {
      const s = support.find((x) => x.source === r.source);
      if (!s) continue;
      let min = Infinity, max = -Infinity, ok = 0, tot = 0;
      for (let i = r.startIdx; i <= r.endIdx; i++) {
        tot++;
        const v = s.smooth[i]!;
        if (!Number.isFinite(v)) continue;
        ok++;
        min = Math.min(min, v);
        max = Math.max(max, v);
      }
      if (tot && ok / tot >= 0.6) r.support = { id: exercise === 'pushup' ? 'bodyLine' : 'upperArm', min, max, change: max - min };
    }
  }

  // Counts.
  const counts: Counts = { total: reps.length, left: 0, right: 0, bilateral: 0, alternating: false };
  for (const r of reps) {
    if (r.bilateral) counts.bilateral++;
    else if (r.source === 'left') counts.left++;
    else if (r.source === 'right') counts.right++;
  }
  counts.alternating = exercise === 'curl' && counts.bilateral === 0 && counts.left > 0 && counts.right > 0;

  // Data quality and status.
  const total = tracked.length;
  const withPose = tracked.filter((s) => s.pose).length;
  const validShare = total
    ? tracked.reduce((acc, _s, i) => acc + (series.some((ser) => Number.isFinite(ser.raw[i]!)) ? 1 : 0), 0) / total
    : 0;
  const competingShare = withPose ? tracked.filter((s) => s.competing).length / withPose : 0;
  const fr = frontness(tracked, frame);
  let status: AnalysisResult['status'] = 'ok';

  if (total < 10) {
    status = 'unclear';
    issues.push({ code: 'few-samples', severity: 'block' });
  } else if (withPose / total < QUALITY.minPersonShare) {
    status = 'unclear';
    issues.push({ code: 'no-person', severity: 'block' });
  } else if (validShare < QUALITY.minValidShare) {
    const weak = weakestJoint(tracked, rule.joints, frame);
    const issue: Issue = { code: weak?.outside ? 'joint-out-of-frame' : 'joint-hidden', severity: reps.length ? 'warn' : 'block' };
    if (weak) issue.joint = weak.joint;
    issues.push(issue);
    if (!reps.length) status = 'unclear';
  }
  if (competingShare > QUALITY.competingShare) issues.push({ code: 'competing', severity: 'warn' });
  if (subjectChanges > 0) issues.push({ code: 'subject-change', severity: 'warn' });
  if (view === 'side' && fr > 0.8) issues.push({ code: 'view-mismatch-front', severity: 'warn' });
  if (view === 'front' && fr < 0.4) issues.push({ code: 'view-mismatch-side', severity: 'warn' });
  if (total >= 10 && sampleRate < QUALITY.minRateForSpeed) issues.push({ code: 'low-sample-rate', severity: 'warn' });
  if (status === 'ok' && reps.length === 0) status = 'no-reps';

  const unit = rule.kind === 'angle' ? 'deg' : 'frac';
  const observation = status === 'ok' ? findObservation(reps, unit) : null;
  const symmetry = computeSymmetry({ exercise, view, tracked, frame, reps, series, frontness: fr, sampleRate, alternating: counts.alternating });

  // Default series to display: the side with most reps, then most valid samples.
  let main = 0, best = -1;
  series.forEach((s, i) => {
    const repsHere = reps.filter((r) => r.source === s.source).length;
    let valid = 0;
    for (let k = 0; k < s.raw.length; k++) if (Number.isFinite(s.raw[k]!)) valid++;
    const score = repsHere * 1e6 + valid;
    if (score > best) { best = score; main = i; }
  });

  return {
    engineVersion: ENGINE_VERSION,
    exercise,
    view,
    mirrored,
    width: input.width,
    height: input.height,
    duration,
    sampleCount: total,
    sampleRate,
    status,
    issues,
    series,
    main,
    support,
    unit,
    reps,
    review,
    counts,
    observation,
    symmetry,
    tracked,
  };
}
