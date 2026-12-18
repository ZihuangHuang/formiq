/**
 * Hard-cut detection from tiny grayscale thumbnails of consecutive analysed frames.
 * A cut is an abrupt picture change much larger than recent frame-to-frame changes.
 * Ordinary movement, handheld shake and lighting drift stay below the threshold.
 */
export const THUMB_W = 32;
export const THUMB_H = 18;
const ABS_THRESHOLD = 0.11;
const REL_FACTOR = 3.5;

export function toGray(rgba: Uint8ClampedArray): Float32Array {
  const n = rgba.length / 4;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = (0.299 * rgba[i * 4]! + 0.587 * rgba[i * 4 + 1]! + 0.114 * rgba[i * 4 + 2]!) / 255;
  return out;
}

/** Mean absolute difference after removing global brightness change. */
export function frameDiff(a: Float32Array, b: Float32Array): number {
  let ma = 0, mb = 0;
  for (let i = 0; i < a.length; i++) { ma += a[i]!; mb += b[i]!; }
  ma /= a.length; mb /= b.length;
  let d = 0;
  for (let i = 0; i < a.length; i++) d += Math.abs(a[i]! - ma - (b[i]! - mb));
  return d / a.length;
}

export function isCut(diff: number, recent: number[]): boolean {
  if (diff < ABS_THRESHOLD) return false;
  if (recent.length < 3) return diff > ABS_THRESHOLD * 1.6;
  const sorted = [...recent].sort((x, y) => x - y);
  const med = sorted[sorted.length >> 1]!;
  return diff > REL_FACTOR * med + 0.04;
}

/** Grabs a tiny grayscale thumbnail of whatever is currently drawn on `source`. */
export class Thumbnailer {
  private g: CanvasRenderingContext2D | null;
  constructor() {
    const c = document.createElement('canvas');
    c.width = THUMB_W;
    c.height = THUMB_H;
    this.g = c.getContext('2d', { willReadFrequently: true });
  }
  grab(source: CanvasImageSource): Float32Array | null {
    if (!this.g) return null;
    this.g.drawImage(source, 0, 0, THUMB_W, THUMB_H);
    return toGray(this.g.getImageData(0, 0, THUMB_W, THUMB_H).data);
  }
}

/**
 * Mark hard cuts over thumbnails in time order. Run after sampling, so frames filled in
 * later (after a skipped stretch) are compared with their true neighbours.
 */
export function markCuts(thumbs: Array<Float32Array | null>): Array<[boolean, number]> {
  const out: Array<[boolean, number]> = [];
  let prev: Float32Array | null = null;
  let recent: number[] = [];
  for (const cur of thumbs) {
    if (!cur || !prev) { out.push([false, 0]); if (cur) prev = cur; continue; }
    const d = frameDiff(prev, cur);
    const cut = isCut(d, recent);
    prev = cur;
    if (cut) recent = [];
    else { recent.push(d); if (recent.length > 12) recent.shift(); }
    out.push([cut, d]);
  }
  return out;
}
