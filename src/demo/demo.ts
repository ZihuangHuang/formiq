/**
 * The labelled example ("示例 · 非本人数据"). A generated movement trace is measured by the
 * real engine so the example shows exactly what the result screen does — but it is never
 * stored, exported, shared or substituted for a failed analysis.
 */
import { analyze } from '../engine/analyze';
import type { ExerciseId, ViewMode } from '../engine/types';
import type { Session } from '../app/session';
import { generateTrace, type RepPlan } from './kinematics';

function plan(exercise: ExerciseId, view: ViewMode): { reps: RepPlan[]; duration: number } {
  const period = exercise === 'curl' ? 2.5 : 2.7;
  const first = 1.4;
  const reps: RepPlan[] = [];
  for (let i = 0; i < 6; i++) {
    const smaller = i === 3;
    const r: RepPlan = {
      start: first + i * period + (i === 3 ? 0.1 : 0),
      down: exercise === 'curl' ? 0.85 : 1.0 + (i % 2) * 0.08,
      hold: 0.15,
      up: exercise === 'curl' ? 0.95 : 0.85,
      depth: smaller ? (exercise === 'curl' ? 0.78 : 0.72) : 1 - (i % 3) * 0.03,
    };
    if (view === 'front') {
      if (exercise === 'curl') { r.arm = 'both'; r.leftDelay = i % 2 ? 0.12 : 0.04; }
      else r.leftExtra = 0.03 + (i >= 3 ? 0.03 : 0);
    } else if (exercise === 'curl') {
      r.arm = 'right';
    }
    reps.push(r);
  }
  return { reps, duration: first + 6 * period + 1.2 };
}

export function createDemoSession(exercise: ExerciseId, view: ViewMode): Session {
  const { reps, duration } = plan(exercise, view);
  const trace = generateTrace({ exercise, view, reps, duration, rate: 20, noise: 1.2, seed: 11 });
  const result = analyze({ exercise, view, width: trace.width, height: trace.height, samples: trace.samples, duration });
  return {
    id: `demo-${exercise}-${view}-${Date.now().toString(36)}`,
    createdAt: Date.now(),
    exercise,
    view,
    source: 'demo',
    result,
    samples: trace.samples,
    video: null,
    analysedSeconds: duration,
    duration,
  };
}
