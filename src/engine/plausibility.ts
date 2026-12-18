import { median } from './geometry';
import { CHAIN, get } from './landmarks';
import { usable, type FrameSize } from './signals';
import type { ExerciseId, Rep, Side, TrackedSample, ViewMode } from './types';

/**
 * Coarse body-mechanics check that a detected cycle is the selected exercise, not some other
 * arm or leg movement with a similar joint angle. Thresholds are deliberately lenient and are
 * measured in limb lengths from the same video, so they do not depend on distance to camera.
 * Returns true when the evidence is insufficient (missing landmarks never reject a rep).
 */
export function plausible(exercise: ExerciseId, view: ViewMode, rep: Rep, tracked: TrackedSample[], frame: FrameSize): boolean {
  const sides: Side[] = rep.source === 'mid' ? ['left', 'right'] : [rep.source];
  for (const side of sides) {
    const c = CHAIN[side];
    const pt = (i: number, j: number) => {
      const pose = tracked[i]?.pose;
      if (!pose) return null;
      const p = get(pose, j);
      return usable(p, frame) ? p : null;
    };
    const lengths: number[] = [];
    const first = (j: number) => {
      for (let i = rep.startIdx; i <= rep.turnIdx; i++) { const p = pt(i, j); if (p) return p; }
      return null;
    };
    if (exercise === 'pushup') {
      for (let i = rep.startIdx; i <= rep.endIdx; i++) {
        const e = pt(i, c.elbow), w = pt(i, c.wrist);
        if (e && w) lengths.push(Math.hypot(e.x - w.x, e.y - w.y));
      }
      const fore = median(lengths);
      const w0 = first(c.wrist), s0 = first(c.shoulder);
      if (!(fore > 0) || !w0 || !s0) continue;
      let wristMove = 0, shoulderDrop = 0;
      for (let i = rep.startIdx; i <= rep.endIdx; i++) {
        const w = pt(i, c.wrist), s = pt(i, c.shoulder);
        if (w) wristMove = Math.max(wristMove, Math.hypot(w.x - w0.x, w.y - w0.y));
        if (s) shoulderDrop = Math.max(shoulderDrop, s.y - s0.y);
      }
      if (wristMove / fore > 0.75) return false;
      if (view === 'side' && shoulderDrop / fore < 0.2) return false;
      return true;
    }
    if (exercise === 'squat') {
      for (let i = rep.startIdx; i <= rep.endIdx; i++) {
        const h = pt(i, c.hip), k = pt(i, c.knee);
        if (h && k) lengths.push(Math.hypot(h.x - k.x, h.y - k.y));
      }
      const thigh = median(lengths);
      const h0 = first(c.hip);
      if (!(thigh > 0) || !h0) continue;
      let hipDrop = 0;
      for (let i = rep.startIdx; i <= rep.endIdx; i++) {
        const h = pt(i, c.hip);
        if (h) hipDrop = Math.max(hipDrop, h.y - h0.y);
      }
      return hipDrop / thigh >= 0.15;
    }
    // Curl: the wrist rises relative to the elbow while the shoulder stays roughly in place.
    for (let i = rep.startIdx; i <= rep.endIdx; i++) {
      const e = pt(i, c.elbow), w = pt(i, c.wrist);
      if (e && w) lengths.push(Math.hypot(e.x - w.x, e.y - w.y));
    }
    const fore = median(lengths);
    const s0 = first(c.shoulder);
    if (!(fore > 0) || !s0) continue;
    let rise = 0, shoulderMove = 0;
    for (let i = rep.startIdx; i <= rep.endIdx; i++) {
      const e = pt(i, c.elbow), w = pt(i, c.wrist), s = pt(i, c.shoulder);
      if (e && w) rise = Math.max(rise, e.y - w.y);
      if (s) shoulderMove = Math.max(shoulderMove, Math.hypot(s.x - s0.x, s.y - s0.y));
    }
    if (view === 'side' && rise / fore < 0.2) return false;
    if (shoulderMove / fore > 1.2) return false;
    return true;
  }
  return true;
}
