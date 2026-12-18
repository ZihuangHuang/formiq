/**
 * Draws measured pose marks over the video. All coordinates are source pixels mapped into
 * the displayed (letterboxed) video rectangle. Labels are placed where they cover no joint.
 */
import { CHAIN, EDGES, STRIDE } from '../engine/landmarks';
import { measuredJoint } from '../engine/signals';
import type { AnalysisResult, Side, TrackedSample } from '../engine/types';
import { floorIndex } from './playback';

export interface Rect { x: number; y: number; w: number; h: number }
export interface OverlayToggles { joints: boolean; angles: boolean }

const MINT = '#86F5C2';
const LIGHT = '#E9F0EC';
const AMBER = '#F2B544';
const STAGE = '#0D1715';
const VIS = 0.5;

/** Content rectangle of an object-fit: contain element. */
export function containRect(boxW: number, boxH: number, mediaW: number, mediaH: number): Rect {
  if (!mediaW || !mediaH || !boxW || !boxH) return { x: 0, y: 0, w: boxW, h: boxH };
  const s = Math.min(boxW / mediaW, boxH / mediaH);
  const w = mediaW * s, h = mediaH * s;
  return { x: (boxW - w) / 2, y: (boxH - h) / 2, w, h };
}

/** Pose at time t, linearly interpolated between neighbouring measured frames of one segment. */
export function poseAt(tracked: TrackedSample[], times: Float64Array, t: number, maxGap: number): { pose: Float32Array; exact: boolean } | null {
  const i = floorIndex(times, t + 1e-4);
  const a = tracked[i], b = tracked[i + 1];
  if (a?.pose && b?.pose && a.segment === b.segment && b.t - a.t <= maxGap * 2.2 && t > a.t + 1e-4) {
    const u = (t - a.t) / (b.t - a.t);
    const out = new Float32Array(a.pose.length);
    for (let k = 0; k < out.length; k++) {
      const pa = a.pose[k] as number, pb = b.pose[k] as number;
      out[k] = k % STRIDE < 2 ? pa + (pb - pa) * u : Math.min(pa, pb);
    }
    return { pose: out, exact: false };
  }
  if (a?.pose && t - a.t <= maxGap) return { pose: a.pose, exact: Math.abs(t - a.t) < 1e-3 };
  if (b?.pose && b.t - t <= maxGap) return { pose: b.pose, exact: false };
  return null;
}

/** Index of the series sample nearest to t, or -1 if none within maxGap. */
export function nearestIndex(times: Float64Array, t: number, maxGap: number): number {
  const i = floorIndex(times, t);
  let best = -1, bd = Infinity;
  for (const k of [i, i + 1]) {
    if (k < 0 || k >= times.length) continue;
    const d = Math.abs((times[k] as number) - t);
    if (d < bd) { bd = d; best = k; }
  }
  return bd <= maxGap ? best : -1;
}

interface P { x: number; y: number; v: number }

function pt(pose: Float32Array, i: number, r: Rect, sx: number, sy: number): P {
  const o = i * STRIDE;
  return { x: r.x + (pose[o] as number) * sx, y: r.y + (pose[o + 1] as number) * sy, v: Math.min(pose[o + 2] as number, pose[o + 3] as number) };
}

export interface DrawInput {
  ctx: CanvasRenderingContext2D;
  rect: Rect;
  dpr: number;
  result: AnalysisResult;
  pose: Float32Array;
  /** Value of the primary series at this time (deg or fraction), or NaN. */
  value: number;
  /** Quality of the primary series sample (0–1), NaN when unknown. */
  quality: number;
  toggles: OverlayToggles;
  labels: { left: string; right: string; uncertain: string };
  emphasis: boolean;
}

export function drawOverlay(d: DrawInput): void {
  const { ctx, rect, result, pose, toggles } = d;
  const sx = rect.w / result.width, sy = rect.h / result.height;
  const scale = Math.max(0.75, Math.min(1.6, Math.min(rect.w, rect.h) / 420));
  const front = result.view === 'front';
  const P = (i: number) => pt(pose, i, rect, sx, sy);
  const mainSource = result.series[result.main]?.source ?? 'left';
  const sides: Side[] = front ? ['left', 'right'] : [mainSource === 'right' ? 'right' : 'left'];
  const sideOf = (i: number): Side | null => (i >= 11 && i <= 32 ? (i % 2 === 1 ? 'left' : 'right') : null);

  if (toggles.joints) {
    // Skeleton. Front view: left solid mint, right dashed light, so sides differ without colour.
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [a, b] of EDGES) {
      const pa = P(a), pb = P(b);
      if (pa.v < VIS || pb.v < VIS) continue;
      const sa = sideOf(a), sb = sideOf(b);
      const isRight = front && sa === 'right' && sb === 'right';
      const farSide = !front && sa === sb && sa !== sides[0];
      ctx.strokeStyle = 'rgba(13,23,21,0.55)';
      ctx.lineWidth = 6 * scale;
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
      ctx.strokeStyle = isRight ? LIGHT : MINT;
      ctx.globalAlpha = farSide ? 0.45 : 0.95;
      ctx.lineWidth = 3 * scale;
      ctx.setLineDash(isRight ? [7 * scale, 5 * scale] : []);
      ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.setLineDash([]);
    for (let i = 11; i <= 28; i++) {
      if (i >= 17 && i <= 22) continue; // hand detail points
      const p = P(i);
      if (p.v < VIS) continue;
      const isRight = front && sideOf(i) === 'right';
      const farSide = !front && sideOf(i) !== sides[0];
      ctx.globalAlpha = farSide ? 0.45 : 1;
      ctx.fillStyle = STAGE;
      ctx.beginPath(); ctx.arc(p.x, p.y, 5.5 * scale, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = isRight ? LIGHT : MINT;
      ctx.beginPath(); ctx.arc(p.x, p.y, 3.6 * scale, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (front) {
      // Side labels near each shoulder, outside the body.
      for (const side of ['left', 'right'] as Side[]) {
        const s = P(CHAIN[side].shoulder), o = P(CHAIN[side === 'left' ? 'right' : 'left'].shoulder);
        if (s.v < VIS || o.v < VIS) continue;
        const dir = Math.sign(s.x - o.x) || 1;
        pill(ctx, s.x + dir * 26 * scale, s.y - 22 * scale, side === 'left' ? d.labels.left : d.labels.right, scale, side === 'left' ? MINT : LIGHT, false);
      }
      // Shoulder line, extended, to make tilt visible.
      const l = P(CHAIN.left.shoulder), r = P(CHAIN.right.shoulder);
      if (l.v >= VIS && r.v >= VIS) {
        const ex = (r.x - l.x) * 0.25, ey = (r.y - l.y) * 0.25;
        ctx.strokeStyle = 'rgba(233,240,236,0.6)';
        ctx.lineWidth = 1.5 * scale;
        ctx.setLineDash([3 * scale, 4 * scale]);
        ctx.beginPath(); ctx.moveTo(l.x - ex, l.y - ey); ctx.lineTo(r.x + ex, r.y + ey); ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  if (toggles.angles && !front && result.unit === 'deg') {
    const side = sides[0] as Side;
    const [ia, ib, ic] = measuredJoint(result.exercise, side);
    const A = P(ia), B = P(ib), C = P(ic);
    if (A.v >= VIS && B.v >= VIS && C.v >= VIS) {
      const a0 = Math.atan2(A.y - B.y, A.x - B.x), a1 = Math.atan2(C.y - B.y, C.x - B.x);
      let da = a1 - a0;
      while (da > Math.PI) da -= 2 * Math.PI;
      while (da < -Math.PI) da += 2 * Math.PI;
      const r = 26 * scale;
      const uncertain = !Number.isFinite(d.value) || (Number.isFinite(d.quality) && d.quality < 0.65);
      ctx.fillStyle = uncertain ? 'rgba(242,181,68,0.22)' : 'rgba(134,245,194,0.22)';
      ctx.beginPath(); ctx.moveTo(B.x, B.y); ctx.arc(B.x, B.y, r, a0, a0 + da, da < 0); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = uncertain ? AMBER : MINT;
      ctx.lineWidth = 3 * scale;
      ctx.beginPath(); ctx.arc(B.x, B.y, r, a0, a0 + da, da < 0); ctx.stroke();
      ctx.fillStyle = STAGE;
      ctx.beginPath(); ctx.arc(B.x, B.y, 8 * scale, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = uncertain ? AMBER : MINT;
      ctx.beginPath(); ctx.arc(B.x, B.y, 5.5 * scale, 0, Math.PI * 2); ctx.fill();
      if (Number.isFinite(d.value)) {
        const text = `${Math.round(d.value)}°`;
        const joints: P[] = [];
        for (let i = 11; i <= 32; i++) { const p = P(i); if (p.v >= VIS) joints.push(p); }
        const bis = a0 + da / 2 + Math.PI; // outside the angle
        const cands = [bis, bis + 0.7, bis - 0.7, a0 + da / 2, bis + 1.4, bis - 1.4];
        const dist = 58 * scale;
        let best = { x: B.x, y: B.y - dist, score: -Infinity };
        const w = (text.length * 11 + 22) * scale, h = 30 * scale;
        for (const c of cands) {
          let x = B.x + Math.cos(c) * dist, y = B.y + Math.sin(c) * dist;
          x = Math.max(rect.x + w / 2 + 4, Math.min(rect.x + rect.w - w / 2 - 4, x));
          y = Math.max(rect.y + h / 2 + 4, Math.min(rect.y + rect.h - h / 2 - 4, y));
          // distance from the label box to the nearest joint and limb midpoint
          let near = Infinity;
          for (const p of joints) near = Math.min(near, boxDistance(x, y, w, h, p.x, p.y));
          for (const [p, q] of [[A, B], [B, C]] as const) near = Math.min(near, boxDistance(x, y, w, h, (p.x + q.x) / 2, (p.y + q.y) / 2));
          if (near > best.score) best = { x, y, score: near };
        }
        pill(ctx, best.x, best.y, uncertain ? `${text} ?` : text, scale * 1.15, uncertain ? AMBER : MINT, true);
      }
    }
  }
}

function boxDistance(cx: number, cy: number, w: number, h: number, px: number, py: number): number {
  const dx = Math.max(Math.abs(px - cx) - w / 2, 0), dy = Math.max(Math.abs(py - cy) - h / 2, 0);
  return Math.hypot(dx, dy);
}

function pill(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, scale: number, color: string, strong: boolean) {
  ctx.font = `${strong ? 700 : 600} ${Math.round((strong ? 17 : 14) * scale)}px -apple-system, "PingFang SC", "Noto Sans SC", system-ui, sans-serif`;
  const w = ctx.measureText(text).width + 18 * scale, h = (strong ? 28 : 24) * scale;
  ctx.fillStyle = 'rgba(13,23,21,0.86)';
  roundRect(ctx, x - w / 2, y - h / 2, w, h, h / 2);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Demo "footage": a softly lit figure drawn from generated landmarks (clearly labelled as an example). */
export function drawDemoFigure(ctx: CanvasRenderingContext2D, rect: Rect, pose: Float32Array, width: number, height: number) {
  const sx = rect.w / width, sy = rect.h / height;
  const P = (i: number) => ({ x: rect.x + (pose[i * STRIDE] as number) * sx, y: rect.y + (pose[i * STRIDE + 1] as number) * sy });
  const g = ctx.createLinearGradient(0, rect.y, 0, rect.y + rect.h);
  g.addColorStop(0, '#1b2a26');
  g.addColorStop(1, '#101c19');
  ctx.fillStyle = g;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  // floor
  const floorY = Math.max(P(29).y, P(30).y, P(31).y, P(32).y, P(15).y, P(16).y) + 6 * sy;
  ctx.fillStyle = '#16231f';
  ctx.fillRect(rect.x, floorY, rect.w, rect.y + rect.h - floorY);
  ctx.strokeStyle = '#2d3f39';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(rect.x, floorY); ctx.lineTo(rect.x + rect.w, floorY); ctx.stroke();
  const limb = (a: number, b: number, w: number, color: string) => {
    const pa = P(a), pb = P(b);
    ctx.strokeStyle = color;
    ctx.lineWidth = w * Math.min(sx, sy) * (width / 720);
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
  };
  const far = '#3a5a52', near = '#5a7e74';
  // far side first
  for (const [a, b, w] of [[12, 24, 54], [24, 26, 46], [26, 28, 38], [28, 32, 22], [12, 14, 30], [14, 16, 24]] as const) limb(a, b, w, far);
  limb(11, 12, 50, near);
  limb(23, 24, 50, near);
  for (const [a, b, w] of [[11, 23, 56], [23, 25, 48], [25, 27, 40], [27, 31, 24], [11, 13, 32], [13, 15, 26]] as const) limb(a, b, w, near);
  const head = P(0);
  const sh = P(11);
  ctx.fillStyle = near;
  ctx.beginPath();
  ctx.arc(head.x, head.y, Math.max(10, Math.hypot(head.x - sh.x, head.y - sh.y) * 0.42), 0, Math.PI * 2);
  ctx.fill();
}
