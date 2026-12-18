import { QUALITY, type RecognitionRule } from './config';
import { jointAngle, dist, quantile, median } from './geometry';
import { CHAIN, get, type Point } from './landmarks';
import type { ExerciseId, JointKey, Series, Side, SignalSource, TrackedSample, ViewMode } from './types';

export interface FrameSize { width: number; height: number }

/** Is a landmark usable? Confident, present and inside the frame (with a small margin). */
export function usable(p: Point, frame: FrameSize): boolean {
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
  if (p.v < QUALITY.minVisibility || p.p < QUALITY.minPresence) return false;
  const mx = frame.width * QUALITY.frameMargin;
  const my = frame.height * QUALITY.frameMargin;
  return p.x >= -mx && p.x <= frame.width + mx && p.y >= -my && p.y <= frame.height + my;
}

export function outOfFrame(p: Point, frame: FrameSize): boolean {
  const mx = frame.width * QUALITY.frameMargin;
  const my = frame.height * QUALITY.frameMargin;
  return p.p < QUALITY.minPresence || p.x < -mx || p.x > frame.width + mx || p.y < -my || p.y > frame.height + my;
}

const minSegment = (f: FrameSize) => Math.hypot(f.width, f.height) * QUALITY.minSegmentFraction;

/** Angle A–B–C from three landmarks with quality gates. Returns [angle, meanVisibility] or null. */
export function gatedAngle(pose: Float32Array, a: number, b: number, c: number, frame: FrameSize): [number, number] | null {
  const pa = get(pose, a), pb = get(pose, b), pc = get(pose, c);
  if (!usable(pa, frame) || !usable(pb, frame) || !usable(pc, frame)) return null;
  const minLen = minSegment(frame);
  if (dist(pa, pb) < minLen || dist(pc, pb) < minLen) return null;
  const ang = jointAngle(pa, pb, pc);
  if (ang === null) return null;
  return [ang, (pa.v + pb.v + pc.v) / 3];
}

function emptySeries(source: SignalSource, t: Float64Array): Series {
  const n = t.length;
  return {
    source,
    t,
    raw: new Float64Array(n).fill(NaN),
    smooth: new Float64Array(n).fill(NaN),
    quality: new Float64Array(n).fill(NaN),
    run: new Int32Array(n).fill(-1),
  };
}

const ANGLE_JOINTS: Record<ExerciseId, (s: Side) => [number, number, number]> = {
  squat: (s) => [CHAIN[s].hip, CHAIN[s].knee, CHAIN[s].ankle],
  pushup: (s) => [CHAIN[s].shoulder, CHAIN[s].elbow, CHAIN[s].wrist],
  curl: (s) => [CHAIN[s].shoulder, CHAIN[s].elbow, CHAIN[s].wrist],
};

/** The joint whose angle is measured (for overlays). */
export function measuredJoint(exercise: ExerciseId, side: Side): [number, number, number] {
  return ANGLE_JOINTS[exercise](side);
}

/** Supporting side-view observations: body line for push-ups, upper arm vs torso for curls. */
const SUPPORT_JOINTS: Partial<Record<ExerciseId, (s: Side) => [number, number, number]>> = {
  pushup: (s) => [CHAIN[s].shoulder, CHAIN[s].hip, CHAIN[s].ankle],
  curl: (s) => [CHAIN[s].hip, CHAIN[s].shoulder, CHAIN[s].elbow],
};

export function buildAngleSeries(tracked: TrackedSample[], exercise: ExerciseId, side: Side, frame: FrameSize, support = false): Series | null {
  const joints = support ? SUPPORT_JOINTS[exercise]?.(side) : ANGLE_JOINTS[exercise](side);
  if (!joints) return null;
  const t = Float64Array.from(tracked, (s) => s.t);
  const ser = emptySeries(side, t);
  tracked.forEach((s, i) => {
    if (!s.pose) return;
    const r = gatedAngle(s.pose, joints[0], joints[1], joints[2], frame);
    if (!r) return;
    ser.raw[i] = r[0];
    ser.quality[i] = r[1];
  });
  return ser;
}

/**
 * Front-view displacement signals.
 *  squat:  mid-hip drop below its standing level ÷ standing hip–ankle length
 *  pushup: mid-shoulder drop below its top level ÷ baseline shoulder width
 *  curl:   (hipY − wristY) ÷ (hipY − shoulderY) per arm
 */
export function buildFrontSeries(tracked: TrackedSample[], exercise: ExerciseId, source: SignalSource, frame: FrameSize): Series {
  const t = Float64Array.from(tracked, (s) => s.t);
  const ser = emptySeries(source, t);
  const L = CHAIN.left, R = CHAIN.right;
  if (exercise === 'curl') {
    const side = source === 'right' ? 'right' : 'left';
    const c = CHAIN[side];
    tracked.forEach((s, i) => {
      if (!s.pose) return;
      const sh = get(s.pose, c.shoulder), hp = get(s.pose, c.hip), wr = get(s.pose, c.wrist), el = get(s.pose, c.elbow);
      if (!usable(sh, frame) || !usable(hp, frame) || !usable(wr, frame) || !usable(el, frame)) return;
      const torso = hp.y - sh.y;
      if (torso < minSegment(frame)) return;
      ser.raw[i] = (hp.y - wr.y) / torso;
      ser.quality[i] = (sh.v + hp.v + wr.v + el.v) / 4;
    });
    return ser;
  }
  // Midline point heights and normalisers, per frame.
  const y = new Float64Array(t.length).fill(NaN);
  const norm = new Float64Array(t.length).fill(NaN);
  const q = new Float64Array(t.length).fill(NaN);
  tracked.forEach((s, i) => {
    if (!s.pose) return;
    const ls = get(s.pose, L.shoulder), rs = get(s.pose, R.shoulder);
    if (exercise === 'squat') {
      const lh = get(s.pose, L.hip), rh = get(s.pose, R.hip), la = get(s.pose, L.ankle), ra = get(s.pose, R.ankle);
      if (![lh, rh, la, ra].every((p) => usable(p, frame))) return;
      y[i] = (lh.y + rh.y) / 2;
      norm[i] = (dist(lh, la) + dist(rh, ra)) / 2;
      q[i] = (lh.v + rh.v + la.v + ra.v) / 4;
    } else {
      if (!usable(ls, frame) || !usable(rs, frame)) return;
      y[i] = (ls.y + rs.y) / 2;
      norm[i] = dist(ls, rs);
      q[i] = (ls.v + rs.v) / 2;
    }
  });
  // Rest level: the highest (smallest y) sustained position; normaliser measured while near it.
  const top = quantile(y, 0.1);
  const nearTop: number[] = [];
  for (let i = 0; i < y.length; i++) {
    const yi = y[i]!;
    if (Number.isFinite(yi) && Math.abs(yi - top) <= Math.abs(top) * 0.02 + 4) nearTop.push(norm[i]!);
  }
  const n = median(nearTop.length >= 3 ? nearTop : norm);
  if (!(n > minSegment(frame))) return ser;
  for (let i = 0; i < y.length; i++) {
    const yi = y[i]!;
    if (!Number.isFinite(yi)) continue;
    ser.raw[i] = (yi - top) / n;
    ser.quality[i] = q[i]!;
  }
  return ser;
}

/** Split into continuous runs (no gap > maxGap, same tracking segment) and smooth. */
export function finaliseSeries(ser: Series, tracked: TrackedSample[]): Series {
  let run = -1;
  let lastT = -Infinity;
  let lastSeg = -1;
  for (let i = 0; i < ser.t.length; i++) {
    const v = ser.raw[i]!;
    if (!Number.isFinite(v)) continue;
    const seg = tracked[i]?.segment ?? 0;
    const ti = ser.t[i]!;
    if (run < 0 || ti - lastT > QUALITY.maxGap || seg !== lastSeg) run++;
    ser.run[i] = run;
    lastT = ti;
    lastSeg = seg;
  }
  medianSmooth(ser, QUALITY.smoothHalfWindow);
  return ser;
}

/**
 * Time-centred median filter within each run. A window of ±halfWindow seconds
 * removes single-frame jitter while keeping sustained peaks and turnarounds intact.
 * Uses source timestamps, so it behaves the same at any (variable) frame rate.
 */
export function medianSmooth(ser: Series, halfWindow: number): void {
  const n = ser.t.length;
  const buf: number[] = [];
  for (let i = 0; i < n; i++) {
    const r = ser.run[i]!;
    if (r < 0) { ser.smooth[i] = NaN; continue; }
    const ti = ser.t[i]!;
    buf.length = 0;
    for (let j = i; j >= 0 && ti - ser.t[j]! <= halfWindow + 1e-9; j--) if (ser.run[j] === r) buf.push(ser.raw[j]!);
    for (let j = i + 1; j < n && ser.t[j]! - ti <= halfWindow + 1e-9; j++) if (ser.run[j] === r) buf.push(ser.raw[j]!);
    buf.sort((a, b) => a - b);
    const m = buf.length >> 1;
    ser.smooth[i] = buf.length % 2 ? buf[m]! : (buf[m - 1]! + buf[m]!) / 2;
  }
}

export function primarySources(exercise: ExerciseId, view: ViewMode): SignalSource[] {
  if (view === 'front' && exercise !== 'curl') return ['mid'];
  return ['left', 'right'];
}

export function buildPrimary(tracked: TrackedSample[], exercise: ExerciseId, view: ViewMode, rule: RecognitionRule, frame: FrameSize): Series[] {
  const out: Series[] = [];
  for (const src of primarySources(exercise, view)) {
    const ser = rule.kind === 'angle'
      ? buildAngleSeries(tracked, exercise, src as Side, frame)
      : buildFrontSeries(tracked, exercise, src, frame);
    if (ser) out.push(finaliseSeries(ser, tracked));
  }
  return out;
}

/** Which required joint is most often unusable, and whether it is mostly outside the frame. */
export function weakestJoint(tracked: TrackedSample[], joints: JointKey[], frame: FrameSize): { joint: JointKey; outside: boolean } | null {
  let worst: { joint: JointKey; share: number; outside: boolean } | null = null;
  const withPose = tracked.filter((s) => s.pose);
  if (withPose.length === 0) return null;
  for (const j of joints) {
    let bestShare = 0;
    let outsideShare = 0;
    for (const side of ['left', 'right'] as const) {
      const idx = CHAIN[side][j];
      let ok = 0, out = 0;
      for (const s of withPose) {
        const p = get(s.pose!, idx);
        if (usable(p, frame)) ok++;
        else if (outOfFrame(p, frame)) out++;
      }
      if (ok / withPose.length > bestShare) { bestShare = ok / withPose.length; outsideShare = out / withPose.length; }
      if (bestShare === 0) outsideShare = Math.max(outsideShare, out / withPose.length);
    }
    if (!worst || bestShare < worst.share) worst = { joint: j, share: bestShare, outside: outsideShare > 0.5 * (1 - bestShare) };
  }
  return worst && worst.share < 0.6 ? { joint: worst.joint, outside: worst.outside } : null;
}

/** Shoulder width relative to torso length: high for front-facing footage, low for profile. */
export function frontness(tracked: TrackedSample[], frame: FrameSize): number {
  const ratios: number[] = [];
  for (const s of tracked) {
    if (!s.pose) continue;
    const ls = get(s.pose, CHAIN.left.shoulder), rs = get(s.pose, CHAIN.right.shoulder);
    const lh = get(s.pose, CHAIN.left.hip), rh = get(s.pose, CHAIN.right.hip);
    if (![ls, rs, lh, rh].every((p) => usable(p, frame))) continue;
    const torso = Math.hypot((ls.x + rs.x - lh.x - rh.x) / 2, (ls.y + rs.y - lh.y - rh.y) / 2);
    if (torso < minSegment(frame)) continue;
    ratios.push(dist(ls, rs) / torso);
  }
  return median(ratios);
}
