import { describe, expect, it } from 'vitest';
import { createDemoSession } from '../../src/demo/demo';
import type { ExerciseId, ViewMode } from '../../src/engine/types';

describe('labelled demo', () => {
  for (const ex of ['squat', 'pushup', 'curl'] as ExerciseId[]) {
    for (const view of ['side', 'front'] as ViewMode[]) {
      it(`${ex} ${view}: measured by the real engine, 6 reps, marked as demo`, () => {
        const s = createDemoSession(ex, view);
        expect(s.source).toBe('demo');
        expect(s.video).toBeNull();
        expect(s.result.status).toBe('ok');
        expect(s.result.counts.total).toBe(6);
        if (view === 'side') {
          expect(s.result.observation?.kind).toBe('smaller-range');
          expect(s.result.observation?.rep).toBe(4);
          expect(s.result.symmetry.available).toBe(false);
        } else {
          expect(s.result.symmetry.available).toBe(true);
        }
      });
    }
  }
});
