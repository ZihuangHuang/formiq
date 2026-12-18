export interface Vec2 { x: number; y: number }

const RAD_TO_DEG = 180 / Math.PI;

/**
 * Projected angle at joint B between segments B→A and B→C, in degrees (0–180).
 * u = A − B, v = C − B; angle = atan2(|cross(u, v)|, dot(u, v)).
 * Returns null for zero-length or non-finite segments.
 */
export function jointAngle(a: Vec2, b: Vec2, c: Vec2, minLength = 1e-6): number | null {
  const ux = a.x - b.x;
  const uy = a.y - b.y;
  const vx = c.x - b.x;
  const vy = c.y - b.y;
  const lu = Math.hypot(ux, uy);
  const lv = Math.hypot(vx, vy);
  if (!Number.isFinite(lu) || !Number.isFinite(lv) || lu <= minLength || lv <= minLength) return null;
  const cross = ux * vy - uy * vx;
  const dot = ux * vx + uy * vy;
  return Math.atan2(Math.abs(cross), dot) * RAD_TO_DEG;
}

export function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function mid(a: Vec2, b: Vec2): Vec2 {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function median(values: ArrayLike<number>): number {
  const arr: number[] = [];
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v !== undefined && Number.isFinite(v)) arr.push(v);
  }
  if (arr.length === 0) return NaN;
  arr.sort((p, q) => p - q);
  const m = arr.length >> 1;
  return arr.length % 2 ? (arr[m] as number) : ((arr[m - 1] as number) + (arr[m] as number)) / 2;
}

export function quantile(values: ArrayLike<number>, q: number): number {
  const arr: number[] = [];
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v !== undefined && Number.isFinite(v)) arr.push(v);
  }
  if (arr.length === 0) return NaN;
  arr.sort((p, r) => p - r);
  const pos = (arr.length - 1) * Math.min(1, Math.max(0, q));
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const a = arr[lo] as number;
  const b = arr[hi] as number;
  return a + (b - a) * (pos - lo);
}
