import { QUALITY } from './config';
import { LM, get, swapLabels, LANDMARK_COUNT } from './landmarks';
import type { RawSample, TrackedSample } from './types';

interface Body { cx: number; cy: number; scale: number; score: number }

/** Torso centre and length from shoulders and hips (falls back to all confident landmarks). */
export function bodyOf(pose: Float32Array): Body | null {
  const ls = get(pose, LM.leftShoulder);
  const rs = get(pose, LM.rightShoulder);
  const lh = get(pose, LM.leftHip);
  const rh = get(pose, LM.rightHip);
  const torso = [ls, rs, lh, rh].filter((p) => p.v >= 0.3 && Number.isFinite(p.x));
  let score = 0;
  for (let i = 11; i < LANDMARK_COUNT; i++) score += get(pose, i).v;
  score /= LANDMARK_COUNT - 11;
  if (torso.length >= 3) {
    const sh = [ls, rs].filter((p) => p.v >= 0.3);
    const hp = [lh, rh].filter((p) => p.v >= 0.3);
    const cx = torso.reduce((s, p) => s + p.x, 0) / torso.length;
    const cy = torso.reduce((s, p) => s + p.y, 0) / torso.length;
    if (sh.length && hp.length) {
      const sx = sh.reduce((s, p) => s + p.x, 0) / sh.length;
      const sy = sh.reduce((s, p) => s + p.y, 0) / sh.length;
      const hx = hp.reduce((s, p) => s + p.x, 0) / hp.length;
      const hy = hp.reduce((s, p) => s + p.y, 0) / hp.length;
      // View-stable body scale: torso length foreshortens when the body points at the
      // camera (head-on push-ups), shoulder/hip width shrinks in profile; take the larger.
      const torsoLen = Math.hypot(sx - hx, sy - hy);
      const shW = sh.length === 2 ? Math.hypot(ls.x - rs.x, ls.y - rs.y) : 0;
      const hpW = hp.length === 2 ? Math.hypot(lh.x - rh.x, lh.y - rh.y) : 0;
      const scale = Math.max(torsoLen, shW * 1.2, hpW * 1.5);
      if (scale > 1) return { cx, cy, scale, score };
    }
  }
  // Fallback: bounding box of confident landmarks.
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, n = 0;
  for (let i = 0; i < LANDMARK_COUNT; i++) {
    const p = get(pose, i);
    if (p.v < 0.5 || !Number.isFinite(p.x)) continue;
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    n++;
  }
  if (n < 6) return null;
  const scale = Math.hypot(maxX - minX, maxY - minY) / 3;
  if (!(scale > 1)) return null;
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, scale, score };
}

/**
 * Pick one subject per frame and split the recording into continuous segments.
 * A new segment starts after a long gap, an abrupt jump (cut / different person)
 * or a sudden change in body scale. Repetitions are never counted across segments.
 */
export function trackSubject(samples: RawSample[], mirrored = false): { tracked: TrackedSample[]; subjectChanges: number } {
  const tracked: TrackedSample[] = [];
  let segment = 0;
  let prev: { body: Body; t: number } | null = null;
  let subjectChanges = 0;
  let lastT = -Infinity;

  for (const s of samples) {
    if (!(s.t > lastT)) continue; // enforce strictly increasing media time
    lastT = s.t;
    if (s.cut && tracked.length > 0) {
      // A hard picture change: whatever follows is a new continuous segment.
      segment++;
      subjectChanges++;
      prev = null;
    }
    const cands: Array<{ pose: Float32Array; body: Body }> = [];
    for (const p of s.poses) {
      const body = bodyOf(p);
      if (body) cands.push({ pose: p, body });
    }
    if (cands.length === 0) {
      tracked.push({ t: s.t, pose: null, segment, competing: false });
      if (prev && s.t - prev.t > QUALITY.maxGap) { segment++; prev = null; }
      continue;
    }
    let chosen = cands[0]!;
    if (prev) {
      let best = Infinity;
      for (const c of cands) {
        const d = Math.hypot(c.body.cx - prev.body.cx, c.body.cy - prev.body.cy) / prev.body.scale;
        const sc = Math.abs(Math.log(c.body.scale / prev.body.scale));
        const cost = d + sc;
        if (cost < best) { best = cost; chosen = c; }
      }
    } else {
      let best = -Infinity;
      for (const c of cands) {
        const size = c.body.scale * (0.5 + c.body.score);
        if (size > best) { best = size; chosen = c; }
      }
    }
    const competing = cands.some((c) => c !== chosen && c.body.scale >= chosen.body.scale * QUALITY.competingScale && c.body.score > 0.4);

    if (prev) {
      const dt = s.t - prev.t;
      const jump = Math.hypot(chosen.body.cx - prev.body.cx, chosen.body.cy - prev.body.cy) / prev.body.scale;
      const scaleJump = Math.abs(chosen.body.scale / prev.body.scale - 1);
      const tooFast = dt > 0 && jump / Math.max(dt, 1 / 30) > QUALITY.maxCentreSpeed && jump > 0.5;
      if (dt > QUALITY.maxGap) {
        segment++;
      } else if (tooFast || (scaleJump > QUALITY.maxScaleJump && dt < 0.3)) {
        segment++;
        subjectChanges++;
      }
    }
    prev = { body: chosen.body, t: s.t };
    tracked.push({ t: s.t, pose: mirrored ? swapLabels(chosen.pose) : chosen.pose, segment, competing });
  }
  return { tracked, subjectChanges };
}
