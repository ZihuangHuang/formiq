import type { Side } from './types';

/** BlazePose 33-landmark topology indices used by the engine. */
export const LM = {
  nose: 0,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
  leftHeel: 29,
  rightHeel: 30,
  leftFoot: 31,
  rightFoot: 32,
} as const;

export const LANDMARK_COUNT = 33;
export const STRIDE = 4;

export const CHAIN: Record<Side, { shoulder: number; elbow: number; wrist: number; hip: number; knee: number; ankle: number }> = {
  left: { shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27 },
  right: { shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28 },
};

/** Skeleton edges drawn in overlays (body only; face points are not drawn). */
export const EDGES: ReadonlyArray<readonly [number, number]> = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [27, 29], [29, 31], [27, 31],
  [24, 26], [26, 28], [28, 30], [30, 32], [28, 32],
];

/** Landmark index pairs swapped when footage is mirrored. */
const MIRROR_PAIRS: Array<[number, number]> = [
  [1, 4], [2, 5], [3, 6], [7, 8], [9, 10], [11, 12], [13, 14], [15, 16], [17, 18], [19, 20], [21, 22],
  [23, 24], [25, 26], [27, 28], [29, 30], [31, 32],
];

export interface Point { x: number; y: number; v: number; p: number }

export function get(pose: Float32Array, i: number): Point {
  const o = i * STRIDE;
  return { x: pose[o] ?? NaN, y: pose[o + 1] ?? NaN, v: pose[o + 2] ?? 0, p: pose[o + 3] ?? 0 };
}

/** Swap anatomical left/right labels (positions stay where they are in the image). */
export function swapLabels(pose: Float32Array): Float32Array {
  const out = new Float32Array(pose);
  for (const [a, b] of MIRROR_PAIRS) {
    for (let k = 0; k < STRIDE; k++) {
      out[a * STRIDE + k] = pose[b * STRIDE + k] ?? 0;
      out[b * STRIDE + k] = pose[a * STRIDE + k] ?? 0;
    }
  }
  return out;
}

/** Convert MediaPipe normalized landmarks to a packed pixel-space pose array. */
export function packLandmarks(
  lms: ReadonlyArray<{ x: number; y: number; visibility?: number; presence?: number }>,
  width: number,
  height: number,
): Float32Array {
  const out = new Float32Array(LANDMARK_COUNT * STRIDE);
  for (let i = 0; i < LANDMARK_COUNT; i++) {
    const l = lms[i];
    const o = i * STRIDE;
    if (!l) { out[o + 2] = 0; out[o + 3] = 0; continue; }
    out[o] = l.x * width;
    out[o + 1] = l.y * height;
    out[o + 2] = l.visibility ?? 0;
    out[o + 3] = l.presence ?? l.visibility ?? 0;
  }
  return out;
}
