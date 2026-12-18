import { describe, expect, it } from 'vitest';
import { jointAngle, median, quantile } from '../../src/engine/geometry';
import { gatedAngle } from '../../src/engine/signals';
import { packLandmarks, LANDMARK_COUNT, STRIDE, swapLabels, get } from '../../src/engine/landmarks';

describe('jointAngle', () => {
  it('measures 180°, 90° and 0° exactly', () => {
    expect(jointAngle({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 })).toBeCloseTo(180, 9);
    expect(jointAngle({ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeCloseTo(90, 9);
    expect(jointAngle({ x: 2, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeCloseTo(0, 9);
  });
  it('is symmetric and orientation independent', () => {
    const a = { x: 3, y: 7 }, b = { x: 1, y: 2 }, c = { x: -4, y: 5 };
    expect(jointAngle(a, b, c)).toBeCloseTo(jointAngle(c, b, a)!, 9);
    expect(jointAngle({ x: -3, y: 7 }, { x: -1, y: 2 }, { x: 4, y: 5 })).toBeCloseTo(jointAngle(a, b, c)!, 9);
  });
  it('returns null for zero-length or non-finite segments', () => {
    expect(jointAngle({ x: 1, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 2 })).toBeNull();
    expect(jointAngle({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 1, y: 1 })).toBeNull();
    expect(jointAngle({ x: NaN, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 0 })).toBeNull();
  });
});

describe('landmarks and quality gates', () => {
  const frame = { width: 1280, height: 720 };
  const pose = (pts: Record<number, [number, number, number?]>) => {
    const arr = new Float32Array(LANDMARK_COUNT * STRIDE);
    for (const [k, [x, y, v]] of Object.entries(pts)) {
      const o = Number(k) * STRIDE;
      arr[o] = x; arr[o + 1] = y; arr[o + 2] = v ?? 0.95; arr[o + 3] = 0.99;
    }
    return arr;
  };
  it('uses pixel coordinates so non-square frames give true angles', () => {
    // In normalised coordinates these three points form 90°, but on a 1280×720 frame the
    // true (pixel) angle is 2·atan(128/72) ≈ 121.3°. The engine must report the pixel angle.
    const lms = Array.from({ length: LANDMARK_COUNT }, () => ({ x: 0, y: 0, visibility: 0 }));
    lms[23] = { x: 0.4, y: 0.4, visibility: 1 };
    lms[25] = { x: 0.5, y: 0.5, visibility: 1 };
    lms[27] = { x: 0.6, y: 0.4, visibility: 1 };
    const packed = packLandmarks(lms, 1280, 720);
    const expected = (2 * Math.atan(128 / 72) * 180) / Math.PI;
    expect(gatedAngle(packed, 23, 25, 27, frame)![0]).toBeCloseTo(expected, 3);
    expect(jointAngle({ x: 0.4, y: 0.4 }, { x: 0.5, y: 0.5 }, { x: 0.6, y: 0.4 })).toBeCloseTo(90, 6);
  });
  it('rejects low-confidence joints, out-of-frame joints and near-zero limbs', () => {
    expect(gatedAngle(pose({ 23: [100, 100], 25: [100, 300], 27: [100, 500] }), 23, 25, 27, frame)).not.toBeNull();
    expect(gatedAngle(pose({ 23: [100, 100], 25: [100, 300, 0.2], 27: [100, 500] }), 23, 25, 27, frame)).toBeNull();
    expect(gatedAngle(pose({ 23: [100, 100], 25: [100, 300], 27: [100, 900] }), 23, 25, 27, frame)).toBeNull();
    expect(gatedAngle(pose({ 23: [100, 100], 25: [100, 300], 27: [101, 302] }), 23, 25, 27, frame)).toBeNull();
  });
  it('swaps anatomical labels for mirrored footage without moving points', () => {
    const p = pose({ 11: [10, 20], 12: [30, 40] });
    const s = swapLabels(p);
    expect(get(s, 11).x).toBe(30);
    expect(get(s, 12).x).toBe(10);
  });
});

describe('statistics helpers', () => {
  it('median and quantile ignore NaN', () => {
    expect(median([3, NaN, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(quantile([0, 10, NaN], 0.5)).toBe(5);
    expect(median([])).toBeNaN();
  });
});
