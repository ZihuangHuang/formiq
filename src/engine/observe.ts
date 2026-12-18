import { median } from './geometry';
import type { Observation, Rep } from './types';

/**
 * One evidence-backed observation, or null.
 * Requires at least four comparable, unflagged reps from the same body side; a rep
 * stands out only when it differs from the typical value by a clear absolute margin
 * AND lies well outside the spread of the other reps (robust median/MAD test).
 */
export function findObservation(reps: Rep[], unit: 'deg' | 'frac'): Observation | null {
  const clean = reps.filter((r) => r.flags.length === 0);
  if (clean.length < 4) return null;
  // Compare within the most common source only.
  const bySource = new Map<string, Rep[]>();
  for (const r of clean) bySource.set(r.source, [...(bySource.get(r.source) ?? []), r]);
  const group = [...bySource.values()].sort((a, b) => b.length - a.length)[0]!;
  if (group.length < 4) return null;

  const candidates: Array<Observation & { score: number }> = [];
  const minRangeDiff = unit === 'deg' ? 10 : 0.06;

  const test = (kind: Observation['kind'], get: (r: Rep) => number, minAbs: number, minRel: number, smaller: boolean) => {
    for (const r of group) {
      const others = group.filter((o) => o !== r).map(get);
      const typical = median(others);
      const mad = median(others.map((v) => Math.abs(v - typical))) || 1e-9;
      const v = get(r);
      const diff = smaller ? typical - v : v - typical;
      if (diff < minAbs || diff < typical * minRel) continue;
      const z = diff / (1.4826 * mad);
      if (z < 3) continue;
      candidates.push({ kind, rep: r.n, value: v, typical, score: z * (diff / Math.max(typical, 1e-9)) });
    }
  };
  test('smaller-range', (r) => r.range, minRangeDiff, 0.12, true);
  test('slower-phase1', (r) => r.phase1, 0.4, 0.5, false);
  test('slower-phase2', (r) => r.phase2, 0.4, 0.5, false);
  if (candidates.length === 0) return null;
  // Prefer range observations; then the strongest deviation.
  candidates.sort((a, b) => (a.kind === 'smaller-range' ? 0 : 1) - (b.kind === 'smaller-range' ? 0 : 1) || b.score - a.score);
  const { score: _score, ...best } = candidates[0]!;
  return best;
}
