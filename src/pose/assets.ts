/** Self-hosted model and runtime files (see scripts/setup-assets.mjs and LICENSES.md). */
export const MEDIAPIPE_VERSION = '1.4.0';
export const ASSETS = {
  wasmLoader: `vendor/mediapipe/${MEDIAPIPE_VERSION}/vision_wasm_internal.js`,
  wasmBinary: `vendor/mediapipe/${MEDIAPIPE_VERSION}/vision_wasm_internal.wasm`,
  model: 'models/pose_landmarker_lite_f16_v1.task',
} as const;
/** Approximate uncompressed sizes for progress estimates when Content-Length is unavailable. */
export const ASSET_SIZES = { wasmLoader: 336_883, wasmBinary: 14_754_812, model: 5_777_746 } as const;

export function assetUrl(path: string, base: string): string {
  return new URL(path, base).href;
}

export const TOTAL_ASSET_BYTES = ASSET_SIZES.wasmLoader + ASSET_SIZES.wasmBinary + ASSET_SIZES.model;
