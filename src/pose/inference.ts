/**
 * Pose inference runtime shared by the worker and the main-thread fallback.
 * Loads the self-hosted WASM + model with real byte progress, tries the GPU
 * delegate first and falls back to CPU/WASM.
 */
import { PoseLandmarker, type WasmFileset } from '@mediapipe/tasks-vision';
import { packLandmarks } from '../engine/landmarks';
import { ASSETS, ASSET_SIZES, assetUrl } from './assets';
import type { Delegate } from './protocol';

export interface LoadedAssets {
  loaderUrl: string;
  binaryUrl: string;
  model: Uint8Array;
}

async function fetchWithProgress(url: string, expected: number, onBytes: (n: number) => void, signal?: AbortSignal): Promise<Uint8Array> {
  const res = await fetch(url, { signal, cache: 'default' });
  if (!res.ok) throw new Error(`load ${res.status} ${url}`);
  const total = Number(res.headers.get('content-length')) || expected;
  if (!res.body) {
    const buf = new Uint8Array(await res.arrayBuffer());
    onBytes(buf.byteLength);
    return buf;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    onBytes(value.byteLength);
  }
  // Content-Encoding may make the body larger than Content-Length; trust the bytes.
  void total;
  const out = new Uint8Array(received);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.byteLength; }
  return out;
}

import { TOTAL_ASSET_BYTES } from './assets';
export { TOTAL_ASSET_BYTES };

export async function loadAssets(base: string, onProgress: (loaded: number, total: number) => void, signal?: AbortSignal): Promise<LoadedAssets> {
  let loaded = 0;
  const bump = (n: number) => { loaded += n; onProgress(Math.min(loaded, TOTAL_ASSET_BYTES), TOTAL_ASSET_BYTES); };
  const [loader, binary, model] = await Promise.all([
    fetchWithProgress(assetUrl(ASSETS.wasmLoader, base), ASSET_SIZES.wasmLoader, bump, signal),
    fetchWithProgress(assetUrl(ASSETS.wasmBinary, base), ASSET_SIZES.wasmBinary, bump, signal),
    fetchWithProgress(assetUrl(ASSETS.model, base), ASSET_SIZES.model, bump, signal),
  ]);
  if (model.byteLength < 1_000_000) throw new Error('load: model file is incomplete');
  const loaderUrl = URL.createObjectURL(new Blob([loader as BlobPart], { type: 'text/javascript' }));
  const binaryUrl = URL.createObjectURL(new Blob([binary as BlobPart], { type: 'application/wasm' }));
  return { loaderUrl, binaryUrl, model };
}

export class PoseRuntime {
  private landmarker: PoseLandmarker | null = null;
  private lastTs = -1;
  delegate: Delegate = 'CPU';

  constructor(private assets: LoadedAssets) {}

  async create(preferGpu: boolean): Promise<Delegate> {
    const fileset: WasmFileset = { wasmLoaderPath: this.assets.loaderUrl, wasmBinaryPath: this.assets.binaryUrl };
    const order: Delegate[] = preferGpu ? ['GPU', 'CPU'] : ['CPU'];
    let lastErr: unknown = null;
    for (const delegate of order) {
      try {
        this.landmarker = await PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetBuffer: new Uint8Array(this.assets.model), delegate },
          runningMode: 'VIDEO',
          numPoses: 2,
          minPoseDetectionConfidence: 0.5,
          minPosePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
          outputSegmentationMasks: false,
        });
        this.delegate = delegate;
        this.lastTs = -1;
        return delegate;
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr ?? new Error('unsupported');
  }

  /** Reset tracker state between videos by recreating the task. */
  async reset(): Promise<void> {
    this.landmarker?.close();
    this.landmarker = null;
    await this.create(this.delegate === 'GPU');
  }

  /**
   * Run inference for one frame. `t` is the source-media time (s). Timestamps passed to
   * MediaPipe are the media time in integer ms and must strictly increase.
   */
  detect(image: TexImageSource, t: number, width: number, height: number): Float32Array[] | null {
    if (!this.landmarker) throw new Error('inference: not initialised');
    const ts = Math.round(t * 1000);
    if (ts <= this.lastTs) return null;
    this.lastTs = ts;
    const res = this.landmarker.detectForVideo(image, ts);
    return res.landmarks.map((lms) => packLandmarks(lms, width, height));
  }

  close(): void {
    this.landmarker?.close();
    this.landmarker = null;
  }
}
