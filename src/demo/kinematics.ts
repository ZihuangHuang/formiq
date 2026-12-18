/**
 * Explicit 2D kinematic traces for the labelled demonstration and for unit tests.
 * These are generated movements, NOT recordings and never used as validation of
 * real-video accuracy.
 */
import { LANDMARK_COUNT, STRIDE, swapLabels } from '../engine/landmarks';
import type { ExerciseId, RawSample, ViewMode } from '../engine/types';

export interface RepPlan {
  start: number;
  /** Seconds to reach the turnaround. */
  down: number;
  /** Seconds held at the turnaround. */
  hold?: number;
  /** Seconds to return. */
  up: number;
  /** 0–1: fraction of the full movement depth reached. */
  depth?: number;
  /** Which arm (curls). Default: both for simultaneous curls, or 'right'. */
  arm?: 'left' | 'right' | 'both';
  /** Front view: extra drop of the anatomical left shoulder, as a fraction of shoulder width. */
  leftExtra?: number;
  /** Simultaneous curl: left arm delay in seconds. */
  leftDelay?: number;
}

export interface TraceOptions {
  exercise: ExerciseId;
  view: ViewMode;
  reps: RepPlan[];
  duration: number;
  /** Samples per second (nominal). */
  rate?: number;
  /** Random timestamp jitter as a fraction of the nominal interval (0–0.45). */
  timingJitter?: number;
  /** Gaussian landmark noise in pixels. */
  noise?: number;
  seed?: number;
  /** Time windows with no detected pose. */
  dropouts?: Array<[number, number]>;
  /** Time windows where given landmarks have low visibility. */
  occlusions?: Array<{ from: number; to: number; landmarks: number[] }>;
  /** Horizontally mirrored footage (as a selfie export): x flipped, model labels swapped. */
  mirrored?: boolean;
  /** Add a second, smaller person standing still. */
  bystander?: boolean;
  width?: number;
  height?: number;
}

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ease = (u: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, u)));

/** Movement progress 0 (rest) → 1 (deepest) for a rep plan at time t. */
export function progress(t: number, r: RepPlan): number {
  const hold = r.hold ?? 0;
  const depth = r.depth ?? 1;
  const a = t - r.start;
  if (a <= 0) return 0;
  if (a < r.down) return depth * ease(a / r.down);
  if (a < r.down + hold) return depth;
  if (a < r.down + hold + r.up) return depth * (1 - ease((a - r.down - hold) / r.up));
  return 0;
}

type P = [number, number];
const rot = (v: P, deg: number): P => {
  const r = (deg * Math.PI) / 180;
  return [v[0] * Math.cos(r) - v[1] * Math.sin(r), v[0] * Math.sin(r) + v[1] * Math.cos(r)];
};
const add = (a: P, b: P, k = 1): P => [a[0] + b[0] * k, a[1] + b[1] * k];
const lerp = (a: P, b: P, u: number): P => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];

/** Elbow position from two-circle intersection (shoulder radius a, wrist radius b). */
function elbowFrom(sh: P, wr: P, a: number, b: number, prefer: 1 | -1): P {
  const dx = wr[0] - sh[0], dy = wr[1] - sh[1];
  const d = Math.min(Math.hypot(dx, dy), a + b - 1e-3);
  const x = (a * a - b * b + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, a * a - x * x));
  const ux = dx / d, uy = dy / d;
  return [sh[0] + ux * x - prefer * uy * h, sh[1] + uy * x + prefer * ux * h];
}

type Pose = Map<number, P>;

/** Side-view squat, person facing +x. Knee angle ≈ 175° standing → ≈ 70° at depth 1. */
function squatSide(p: number, w: number, h: number): Pose {
  const knee = 175 - 105 * p;
  const shin = h * 0.2, thigh = h * 0.2, torso = h * 0.24, upper = h * 0.13, fore = h * 0.12;
  const ankle: P = [w * 0.52, h * 0.86];
  const alpha = (180 - knee) * 0.3; // shin tilts forward
  const kneeP = add(ankle, rot([0, -shin], alpha));
  const toAnkle: P = [(ankle[0] - kneeP[0]) / shin, (ankle[1] - kneeP[1]) / shin];
  const c1 = rot(toAnkle, knee), c2 = rot(toAnkle, -knee);
  const dir = c1[0] < c2[0] ? c1 : c2; // hip goes backward (−x)
  const hip = add(kneeP, dir, thigh);
  const lean = (180 - knee) * 0.42;
  const shoulder = add(hip, rot([0, -torso], lean));
  const armUp = 90 * Math.min(1, p * 1.3); // arms raise forward for balance
  const elbow = add(shoulder, rot([0, upper], -armUp));
  const wrist = add(elbow, rot([0, fore], -armUp - 10 * p));
  const head = add(shoulder, rot([0, -h * 0.07], lean * 0.8));
  const heel = add(ankle, [-h * 0.03, h * 0.02]);
  const foot = add(ankle, [h * 0.08, h * 0.025]);
  return sidePose(shoulder, elbow, wrist, hip, kneeP, ankle, heel, foot, head, w * 0.008);
}

/** Side-view push-up, head toward −x. Elbow ≈ 172° top → ≈ 75° at depth 1. */
function pushupSide(p: number, w: number, h: number): Pose {
  const upper = h * 0.2, fore = h * 0.19;
  const elbowAngle = 172 - 97 * p;
  const reach = Math.sqrt(upper * upper + fore * fore - 2 * upper * fore * Math.cos((elbowAngle * Math.PI) / 180));
  const floor = h * 0.84;
  const wrist: P = [w * 0.33, floor];
  const shoulder: P = [w * 0.33 + reach * 0.12, floor - reach * 0.99];
  const ankle: P = [w * 0.84, floor - h * 0.04];
  const hip = lerp(shoulder, ankle, 0.47);
  const knee = lerp(shoulder, ankle, 0.74);
  const elbow = elbowFrom(shoulder, wrist, upper, fore, -1);
  const dir: P = [(shoulder[0] - ankle[0]), (shoulder[1] - ankle[1])];
  const len = Math.hypot(dir[0], dir[1]);
  const head = add(shoulder, [dir[0] / len, dir[1] / len], h * 0.1);
  const heel = add(ankle, [h * 0.02, -h * 0.03]);
  const foot = add(ankle, [-h * 0.01, h * 0.04]);
  return sidePose(shoulder, elbow, wrist, hip, knee, ankle, heel, foot, head, w * 0.006);
}

/** Side-view curl, facing +x. Elbow ≈ 170° extended → ≈ 40° at depth 1. Upper arm sways slightly. */
function curlSide(p: number, w: number, h: number): Pose {
  const upper = h * 0.15, fore = h * 0.14;
  const hip: P = [w * 0.48, h * 0.55];
  const shoulder: P = [w * 0.5, h * 0.3];
  const knee: P = [w * 0.5, h * 0.72];
  const ankle: P = [w * 0.49, h * 0.88];
  const swing = 6 * p;
  const elbow = add(shoulder, rot([0, upper], -swing));
  const elbowAngle = 170 - 130 * p;
  const toShoulder: P = [(shoulder[0] - elbow[0]) / upper, (shoulder[1] - elbow[1]) / upper];
  const c1 = rot(toShoulder, elbowAngle), c2 = rot(toShoulder, -elbowAngle);
  const dir = c1[0] > c2[0] ? c1 : c2; // forearm swings forward (+x)
  const wrist = add(elbow, dir, fore);
  const head: P = [w * 0.51, h * 0.22];
  const heel: P = [w * 0.46, h * 0.9];
  const foot: P = [w * 0.56, h * 0.905];
  return sidePose(shoulder, elbow, wrist, hip, knee, ankle, heel, foot, head, w * 0.01);
}

/** Near side (anatomical right when facing +x) plus a slightly offset far side. */
function sidePose(sh: P, el: P, wr: P, hp: P, kn: P, an: P, he: P, ft: P, head: P, off: number): Pose {
  const m: Pose = new Map();
  const near = { sh: 12, el: 14, wr: 16, hp: 24, kn: 26, an: 28, he: 30, ft: 32 };
  const far = { sh: 11, el: 13, wr: 15, hp: 23, kn: 25, an: 27, he: 29, ft: 31 };
  const pts: Record<keyof typeof near, P> = { sh, el, wr, hp, kn, an, he, ft };
  for (const k of Object.keys(near) as Array<keyof typeof near>) {
    m.set(near[k], pts[k]);
    m.set(far[k], add(pts[k], [-off, -off * 0.5]));
  }
  m.set(0, head);
  return m;
}

/** Front-view pose: person faces the camera, anatomical left appears on image right. */
function frontPose(opts: TraceOptions, t: number, w: number, h: number): Pose {
  const m: Pose = new Map();
  const cx = w * 0.5;
  const shW = h * 0.17, hipW = h * 0.12;
  if (opts.exercise === 'curl') {
    const shY = h * 0.3, hipY = h * 0.55;
    const arms = { left: 0, right: 0 };
    for (const r of opts.reps) {
      const arm = r.arm ?? 'both';
      if (arm === 'left' || arm === 'both') arms.left = Math.max(arms.left, progress(t - (r.leftDelay ?? 0), r));
      if (arm === 'right' || arm === 'both') arms.right = Math.max(arms.right, progress(t, r));
    }
    for (const side of ['left', 'right'] as const) {
      const s = side === 'left' ? 1 : -1;
      const sh: P = [cx + (s * shW) / 2, shY];
      const hp: P = [cx + (s * hipW) / 2, hipY];
      const p = arms[side];
      const el: P = [sh[0] + s * h * 0.01, shY + h * 0.15];
      const lift = -0.12 + 1.05 * p; // wrist height between hip (0) and shoulder (1)
      const wr: P = [el[0] + s * h * 0.015, hipY - lift * (hipY - shY)];
      const idx = side === 'left' ? { sh: 11, el: 13, wr: 15, hp: 23, kn: 25, an: 27 } : { sh: 12, el: 14, wr: 16, hp: 24, kn: 26, an: 28 };
      m.set(idx.sh, sh); m.set(idx.el, el); m.set(idx.wr, wr); m.set(idx.hp, hp);
      m.set(idx.kn, [hp[0], h * 0.72]); m.set(idx.an, [hp[0], h * 0.88]);
    }
    m.set(0, [cx, h * 0.22]);
    return m;
  }
  let p = 0, extra = 0;
  for (const r of opts.reps) {
    const v = progress(t, r);
    if (v > p) { p = v; extra = (r.leftExtra ?? 0) * (v / (r.depth ?? 1)); }
  }
  const legLen = h * 0.38;
  const ankleY = h * 0.88;
  const isSquat = opts.exercise === 'squat';
  const drop = isSquat ? p * 0.42 * legLen : p * 0.45 * shW; // hips (squat) or shoulders (push-up) go down
  const hipY = isSquat ? ankleY - legLen + drop : h * 0.5 + drop * 0.6;
  const shY = isSquat ? hipY - h * 0.24 * (1 - 0.15 * p) : h * 0.4 + drop;
  for (const side of ['left', 'right'] as const) {
    const s = side === 'left' ? 1 : -1;
    const sy = shY + (side === 'left' ? extra * shW : 0);
    const sh: P = [cx + (s * shW) / 2, sy];
    const hp: P = [cx + (s * hipW) / 2, hipY];
    const an: P = [cx + s * hipW * 0.7, ankleY];
    const kn: P = [cx + s * hipW * (0.6 + 0.4 * p), (hipY + ankleY) / 2];
    // Squat: arms hang by the sides. Push-up: hands stay planted on the floor.
    const wr: P = isSquat ? [sh[0] + s * h * 0.06, sy + h * 0.2] : [cx + s * shW * 0.75, h * 0.62];
    const el: P = isSquat ? [sh[0] + s * h * 0.05, sy + h * 0.1] : [(sh[0] + wr[0]) / 2 + s * h * 0.04 * (0.5 + p), (sy + wr[1]) / 2];
    const idx = side === 'left' ? { sh: 11, el: 13, wr: 15, hp: 23, kn: 25, an: 27 } : { sh: 12, el: 14, wr: 16, hp: 24, kn: 26, an: 28 };
    m.set(idx.sh, sh); m.set(idx.el, el); m.set(idx.wr, wr); m.set(idx.hp, hp); m.set(idx.kn, kn); m.set(idx.an, an);
  }
  m.set(0, [cx, shY - h * 0.08]);
  return m;
}

function sidePoseAt(opts: TraceOptions, t: number, w: number, h: number): Pose {
  let p = 0;
  for (const r of opts.reps) p = Math.max(p, progress(t, r));
  if (opts.exercise === 'squat') return squatSide(p, w, h);
  if (opts.exercise === 'pushup') return pushupSide(p, w, h);
  return curlSide(p, w, h);
}

export function defaultFrame(exercise: ExerciseId, view: ViewMode): { width: number; height: number } {
  if (exercise === 'pushup' && view === 'side') return { width: 1280, height: 720 };
  return { width: 720, height: 1280 };
}

/** Generate per-frame pose samples with explicit, controllable imperfections. */
export function generateTrace(opts: TraceOptions): { samples: RawSample[]; width: number; height: number } {
  const def = defaultFrame(opts.exercise, opts.view);
  const w = opts.width ?? def.width, h = opts.height ?? def.height;
  const rate = opts.rate ?? 15;
  const rnd = mulberry32(opts.seed ?? 7);
  const gauss = () => {
    const u = Math.max(rnd(), 1e-9), v = rnd();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const samples: RawSample[] = [];
  const dt = 1 / rate;
  for (let k = 0; ; k++) {
    let t = k * dt;
    if (opts.timingJitter && k > 0) t += (rnd() * 2 - 1) * opts.timingJitter * dt;
    if (t > opts.duration) break;
    t = Math.round(t * 1e6) / 1e6;
    if (opts.dropouts?.some(([a, b]) => t >= a && t <= b)) { samples.push({ t, poses: [] }); continue; }
    const pose = opts.view === 'front' ? frontPose(opts, t, w, h) : sidePoseAt(opts, t, w, h);
    const arr = new Float32Array(LANDMARK_COUNT * STRIDE);
    const head = pose.get(0) ?? [w / 2, h * 0.2];
    for (let i = 0; i < LANDMARK_COUNT; i++) {
      const pt = pose.get(i) ?? head; // face/hand points collapse near the head / joints
      const o = i * STRIDE;
      arr[o] = pt[0] + (opts.noise ? gauss() * opts.noise : 0);
      arr[o + 1] = pt[1] + (opts.noise ? gauss() * opts.noise : 0);
      const farSide = opts.view === 'side' && i % 2 === 1 && i >= 11;
      arr[o + 2] = pose.has(i) ? (farSide ? 0.78 : 0.95) : 0.9;
      arr[o + 3] = 0.98;
    }
    for (const occ of opts.occlusions ?? []) {
      if (t >= occ.from && t <= occ.to) for (const li of occ.landmarks) arr[li * STRIDE + 2] = 0.1;
    }
    let out: Float32Array = arr;
    if (opts.mirrored) {
      out = swapLabels(arr);
      for (let i = 0; i < LANDMARK_COUNT; i++) out[i * STRIDE] = w - (out[i * STRIDE] ?? 0);
    }
    const poses = [out];
    if (opts.bystander) {
      const b = new Float32Array(out.length);
      for (let i = 0; i < LANDMARK_COUNT; i++) {
        const o = i * STRIDE;
        b[o] = (out[o] ?? 0) * 0.85 + w * 0.6;
        b[o + 1] = (out[o + 1] ?? 0) * 0.85;
        b[o + 2] = 0.9;
        b[o + 3] = 0.95;
      }
      poses.push(b);
    }
    samples.push({ t, poses });
  }
  return { samples, width: w, height: h };
}

/** Convenience: n evenly spaced reps. */
export function evenReps(n: number, opts: { first?: number; period?: number; down?: number; up?: number; hold?: number; depth?: number | ((i: number) => number) } = {}): RepPlan[] {
  const first = opts.first ?? 1.2, period = opts.period ?? 2.6;
  return Array.from({ length: n }, (_, i) => ({
    start: first + i * period,
    down: opts.down ?? 0.9,
    up: opts.up ?? 0.8,
    hold: opts.hold ?? 0.15,
    depth: typeof opts.depth === 'function' ? opts.depth(i) : (opts.depth ?? 1),
  }));
}
