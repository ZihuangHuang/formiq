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

/** No bytes for this long means the connection has stalled (common on slow cross-border links). */
const STALL_MS = 25_000;
const RETRY_DELAYS_MS = [1_500, 5_000];

/**
 * Download one runtime file with byte progress. A stalled or short download is retried
 * automatically (twice); bytes from a failed attempt are taken back out of the progress.
 */
async function fetchWithProgress(url: string, expected: number, onBytes: (n: number) => void, signal?: AbortSignal): Promise<Uint8Array> {
  let lastErr: unknown = null;
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, RETRY_DELAYS_MS[attempt - 1]));
    if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
    let counted = 0;
    try {
      const buf = await fetchOnce(url, (n) => { counted += n; onBytes(n); }, signal);
      if (buf.byteLength !== expected) throw new Error(`load: ${url} is ${buf.byteLength} bytes, expected ${expected}`);
      return buf;
    } catch (e) {
      onBytes(-counted);
      if (signal?.aborted) throw e;
      lastErr = e;
    }
  }
  // Always report a load failure (a stall surfaces as an abort), so the app offers 重试.
  throw new Error(`load failed after ${RETRY_DELAYS_MS.length + 1} attempts: ${url}: ${String((lastErr as Error)?.message ?? lastErr)}`);
}

async function fetchOnce(url: string, onBytes: (n: number) => void, signal?: AbortSignal): Promise<Uint8Array> {
  const ctl = new AbortController();
  const onAbort = () => ctl.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  let timer = 0;
  const arm = () => { clearTimeout(timer); timer = self.setTimeout(() => ctl.abort(), STALL_MS); };
  try {
    arm();
    const res = await fetch(url, { signal: ctl.signal, cache: 'default' });
    if (!res.ok) throw new Error(`load ${res.status} ${url}`);
    if (!res.body) {
      const buf = new Uint8Array(await res.arrayBuffer());
      onBytes(buf.byteLength);
      return buf;
    }
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    for (;;) {
      arm();
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      onBytes(value.byteLength);
    }
    const out = new Uint8Array(received);
    let off = 0;
    for (const c of chunks) { out.set(c, off); off += c.byteLength; }
    return out;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

import { TOTAL_ASSET_BYTES } from './assets';
export { TOTAL_ASSET_BYTES };

export async function loadAssets(base: string, onProgress: (loaded: number, total: number) => void, signal?: AbortSignal): Promise<LoadedAssets> {
  let loaded = 0;
  const bump = (n: number) => { loaded = Math.max(0, loaded + n); onProgress(Math.min(loaded, TOTAL_ASSET_BYTES), TOTAL_ASSET_BYTES); };
  const [loader, binary, model] = await Promise.all([
    fetchWithProgress(assetUrl(ASSETS.wasmLoader, base), ASSET_SIZES.wasmLoader, bump, signal),
    fetchWithProgress(assetUrl(ASSETS.wasmBinary, base), ASSET_SIZES.wasmBinary, bump, signal),
    fetchWithProgress(assetUrl(ASSETS.model, base), ASSET_SIZES.model, bump, signal),
  ]);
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
