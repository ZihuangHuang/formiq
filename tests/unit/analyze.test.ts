/**
 * Engine tests on explicit generated kinematic traces (see src/demo/kinematics.ts).
 * These verify the measurement logic; they are NOT real-video validation.
 */
import { describe, expect, it } from 'vitest';
import { analyze } from '../../src/engine/analyze';
import { generateTrace, evenReps, type TraceOptions } from '../../src/demo/kinematics';
import type { ExerciseId, ViewMode } from '../../src/engine/types';

const run = (o: TraceOptions) => {
  const tr = generateTrace(o);
  return analyze({ exercise: o.exercise, view: o.view, width: tr.width, height: tr.height, samples: tr.samples, mirrored: o.mirrored && false });
};

describe.each<[ExerciseId]>([['squat'], ['pushup'], ['curl']])('%s side view', (exercise) => {
  it('counts three complete repetitions with ordered timestamps', () => {
    const r = run({ exercise, view: 'side', reps: evenReps(3), duration: 10, noise: 1.5 });
    expect(r.status).toBe('ok');
    expect(r.counts.total).toBe(3);
    r.reps.forEach((rep, i) => {
      const plan = evenReps(3)[i]!;
      expect(rep.n).toBe(i + 1);
      expect(rep.start).toBeLessThan(rep.turn);
      expect(rep.turn).toBeLessThan(rep.end);
      // Onset within ~0.35 s of the planned start, turnaround inside the planned hold.
      expect(Math.abs(rep.start - plan.start)).toBeLessThan(0.35);
      expect(rep.turn).toBeGreaterThan(plan.start + plan.down - 0.25);
      expect(rep.turn).toBeLessThan(plan.start + plan.down + (plan.hold ?? 0) + 0.25);
      expect(rep.range).toBeGreaterThan(60);
      expect(rep.range).toBe(rep.max - rep.min);
      expect(rep.phase1).toBeCloseTo(rep.turn - rep.start, 9);
      expect(rep.phase2).toBeCloseTo(rep.end - rep.turn, 9);
      expect(rep.speed1).not.toBeNull();
      expect(rep.speed1!).toBeCloseTo(Math.abs(rep.turnValue - rep.startValue) / rep.phase1, 6);
    });
  });

  it('ignores a partial start and an unfinished end', () => {
    const reps = [
      { start: -0.5, down: 0.9, up: 0.8, hold: 0.1 }, // already moving when the clip begins
      ...evenReps(2, { first: 2.5 }),
      { start: 8.6, down: 0.9, up: 1.2, hold: 0.1 }, // clip ends at the bottom
    ];
    const r = run({ exercise, view: 'side', reps, duration: 9.6, noise: 1 });
    expect(r.counts.total).toBe(2);
    expect(r.review.some((x) => x.kind === 'unfinished')).toBe(true);
  });

  it('does not count shallow cycles and marks them for review', () => {
    const reps = evenReps(4, { depth: (i) => (i === 2 ? 0.45 : 1) });
    const r = run({ exercise, view: 'side', reps, duration: 12, noise: 1 });
    expect(r.counts.total).toBe(3);
    expect(r.review.filter((x) => x.kind === 'partial')).toHaveLength(1);
  });
});

describe('robustness', () => {
  it('rejects jitter around a threshold (hysteresis + dwell)', () => {
    // Hold near-standing with heavy landmark noise; one real rep.
    const r = run({ exercise: 'squat', view: 'side', reps: evenReps(1, { first: 4 }), duration: 8, noise: 6, seed: 3 });
    expect(r.counts.total).toBe(1);
  });

  it('a long pause at the bottom beyond the duration limit is not a rep', () => {
    const r = run({ exercise: 'squat', view: 'side', reps: [{ start: 1, down: 1, hold: 14, up: 1 }], duration: 19 });
    expect(r.counts.total).toBe(0);
    expect(r.review.some((x) => x.kind === 'too-long')).toBe(true);
  });

  it('long pauses at the top between reps are fine', () => {
    const r = run({ exercise: 'squat', view: 'side', reps: evenReps(3, { period: 7 }), duration: 22 });
    expect(r.counts.total).toBe(3);
  });

  it('short dropped frames are tolerated, a long gap at the bottom breaks the rep', () => {
    const plan = evenReps(3);
    const short = run({ exercise: 'squat', view: 'side', reps: plan, duration: 10, dropouts: [[1.5, 1.7], [4.4, 4.55]] });
    expect(short.counts.total).toBe(3);
    // Rep 2 runs 3.8 → 5.65 s with its turnaround at 4.7–4.85 s: remove 1 s around the bottom.
    const long = run({ exercise: 'squat', view: 'side', reps: plan, duration: 10, dropouts: [[4.2, 5.2]] });
    expect(long.counts.total).toBe(2);
  });

  it('occlusion of the measured joints withholds the rep instead of inventing values', () => {
    const plan = evenReps(3);
    const r = run({
      exercise: 'squat', view: 'side', reps: plan, duration: 10,
      occlusions: [{ from: 3.3, to: 4.8, landmarks: [25, 26] }],
    });
    expect(r.counts.total).toBe(2);
    const s = r.series[r.main]!;
    const i = s.t.findIndex((t) => t > 3.8);
    expect(Number.isNaN(s.raw[i]!)).toBe(true); // a gap, not a zero
  });

  it('variable frame timing gives the same count and similar ranges', () => {
    const base = run({ exercise: 'pushup', view: 'side', reps: evenReps(4), duration: 12 });
    const jit = run({ exercise: 'pushup', view: 'side', reps: evenReps(4), duration: 12, timingJitter: 0.4, seed: 11 });
    expect(jit.counts.total).toBe(base.counts.total);
    base.reps.forEach((r, i) => expect(Math.abs(jit.reps[i]!.range - r.range)).toBeLessThan(4));
  });

  it('sampling rate (12 vs 30 Hz) does not change counts or ranges materially', () => {
    const a = run({ exercise: 'curl', view: 'side', reps: evenReps(4), duration: 12, rate: 12 });
    const b = run({ exercise: 'curl', view: 'side', reps: evenReps(4), duration: 12, rate: 30 });
    expect(a.counts.total).toBe(4);
    expect(b.counts.total).toBe(4);
    a.reps.forEach((r, i) => expect(Math.abs(b.reps[i]!.range - r.range)).toBeLessThan(5));
  });

  it('is deterministic', () => {
    const o: TraceOptions = { exercise: 'squat', view: 'side', reps: evenReps(5), duration: 15, noise: 2, timingJitter: 0.3 };
    const a = run(o), b = run(o);
    expect(a.reps.map((r) => [r.start, r.turn, r.end, r.range])).toEqual(b.reps.map((r) => [r.start, r.turn, r.end, r.range]));
  });

  it('never counts across a cut or change of person', () => {
    const tr = generateTrace({ exercise: 'squat', view: 'side', reps: evenReps(3), duration: 10 });
    // Teleport the subject at the bottom of rep 2 (turnaround 4.7–4.85 s): a hard cut.
    for (const s of tr.samples) {
      if (s.t >= 4.75) for (const p of s.poses) for (let i = 0; i < 33; i++) p[i * 4] = (p[i * 4] ?? 0) - 200;
    }
    const r = analyze({ exercise: 'squat', view: 'side', width: tr.width, height: tr.height, samples: tr.samples });
    expect(r.counts.total).toBe(2);
    expect(r.issues.some((i) => i.code === 'subject-change')).toBe(true);
  });

  it('flags a competing person', () => {
    const r = run({ exercise: 'squat', view: 'side', reps: evenReps(3), duration: 10, bystander: true });
    expect(r.issues.some((i) => i.code === 'competing')).toBe(true);
    expect(r.counts.total).toBe(3);
  });

  it('speed estimates are suppressed at very low sampling rates', () => {
    const r = run({ exercise: 'squat', view: 'side', reps: evenReps(3, { period: 4, down: 1.6, up: 1.6 }), duration: 14, rate: 4 });
    expect(r.issues.some((i) => i.code === 'low-sample-rate')).toBe(true);
    r.reps.forEach((rep) => { expect(rep.speed1).toBeNull(); expect(rep.speed2).toBeNull(); });
  });
});

describe('status messages', () => {
  it('distinguishes "unclear" from "no reps"', () => {
    const empty = analyze({ exercise: 'squat', view: 'side', width: 720, height: 1280, samples: Array.from({ length: 60 }, (_, i) => ({ t: i / 15, poses: [] })) });
    expect(empty.status).toBe('unclear');
    expect(empty.issues[0]!.code).toBe('no-person');
    const still = run({ exercise: 'squat', view: 'side', reps: [], duration: 6 });
    expect(still.status).toBe('no-reps');
  });

  it('names the hidden joint', () => {
    const r = run({ exercise: 'curl', view: 'side', reps: evenReps(3), duration: 10, occlusions: [{ from: 0, to: 10, landmarks: [13, 14] }] });
    expect(r.status).toBe('unclear');
    expect(r.issues[0]!.joint).toBe('elbow');
  });
});

describe('curls: arms', () => {
  it('counts alternating arms separately', () => {
    const reps = [0, 1, 2, 3, 4, 5].map((i) => ({ start: 1 + i * 2, down: 0.8, up: 0.8, hold: 0.1, arm: (i % 2 ? 'right' : 'left') as 'left' | 'right' }));
    const r = run({ exercise: 'curl', view: 'front', reps, duration: 14 });
    expect(r.counts.total).toBe(6);
    expect(r.counts.left).toBe(3);
    expect(r.counts.right).toBe(3);
    expect(r.counts.alternating).toBe(true);
    expect(r.symmetry.available).toBe(false);
    expect(r.symmetry.reason).toBe('alternating');
  });

  it('never double-counts a simultaneous bilateral curl', () => {
    const reps = evenReps(4).map((r) => ({ ...r, arm: 'both' as const, leftDelay: 0.1 }));
    const r = run({ exercise: 'curl', view: 'front', reps, duration: 12 });
    expect(r.counts.total).toBe(4);
    expect(r.counts.bilateral).toBe(4);
    expect(r.symmetry.available).toBe(true);
    expect(r.symmetry.metric).toBe('wrist-peak-timing');
    for (const s of r.symmetry.reps) expect(s.peakDelta!).toBeGreaterThan(0.02); // left lags right by ~0.1 s
  });
});

describe('left / right (front view)', () => {
  it('measures shoulder-drop differences from a neutral start', () => {
    const reps = evenReps(3).map((r) => ({ ...r, leftExtra: 0.08 }));
    const r = run({ exercise: 'squat', view: 'front', reps, duration: 10 });
    expect(r.counts.total).toBe(3);
    expect(r.symmetry.available).toBe(true);
    expect(r.symmetry.metric).toBe('shoulder-drop');
    for (const s of r.symmetry.reps) expect(s.diff!).toBeCloseTo(0.08, 1);
  });

  it('mirrored footage with the mirror setting gives the same anatomical result', () => {
    const reps = evenReps(3).map((r) => ({ ...r, leftExtra: 0.08 }));
    const tr = generateTrace({ exercise: 'squat', view: 'front', reps, duration: 10, mirrored: true });
    const wrong = analyze({ exercise: 'squat', view: 'front', width: tr.width, height: tr.height, samples: tr.samples });
    const right = analyze({ exercise: 'squat', view: 'front', width: tr.width, height: tr.height, samples: tr.samples, mirrored: true });
    for (const s of right.symmetry.reps) expect(s.diff!).toBeCloseTo(0.08, 1);
    for (const s of wrong.symmetry.reps) expect(s.diff!).toBeCloseTo(-0.08, 1);
  });

  it('push-ups from the front count reps', () => {
    const r = run({ exercise: 'pushup', view: 'front', reps: evenReps(3), duration: 10 });
    expect(r.counts.total).toBe(3);
  });

  it('withholds symmetry for side-view footage (invalid request)', () => {
    const side = run({ exercise: 'squat', view: 'side', reps: evenReps(3), duration: 10 });
    expect(side.symmetry.available).toBe(false);
    expect(side.symmetry.reason).toBe('side-view');
    // Profile footage analysed in front mode: not front-facing → withheld.
    const tr = generateTrace({ exercise: 'squat', view: 'side', reps: evenReps(3), duration: 10 });
    const asFront = analyze({ exercise: 'squat', view: 'front' as ViewMode, width: tr.width, height: tr.height, samples: tr.samples });
    expect(asFront.symmetry.available).toBe(false);
    expect(asFront.issues.some((i) => i.code === 'view-mismatch-side')).toBe(true);
  });
});

describe('observation', () => {
  it('points to a clearly smaller rep only with enough comparable reps', () => {
    const reps = evenReps(6, { depth: (i) => (i === 3 ? 0.7 : 1) });
    const r = run({ exercise: 'squat', view: 'side', reps, duration: 18, noise: 1 });
    expect(r.counts.total).toBe(6);
    expect(r.observation?.kind).toBe('smaller-range');
    expect(r.observation?.rep).toBe(4);
  });
  it('stays silent for consistent reps or too few reps', () => {
    const r = run({ exercise: 'squat', view: 'side', reps: evenReps(6), duration: 18, noise: 1 });
    expect(r.observation).toBeNull();
    const few = run({ exercise: 'squat', view: 'side', reps: evenReps(3, { depth: (i) => (i === 1 ? 0.7 : 1) }), duration: 10 });
    expect(few.observation).toBeNull();
  });
});
