/**
 * Main-thread handle to the pose runtime. Prefers a dedicated worker; falls back to a
 * throttled main-thread runtime where workers or OffscreenCanvas are unavailable.
 */
import { installNetworkGuard } from './networkGuard';
import { classifyError, type Delegate, type EngineErrorCode, type WorkerRequest, type WorkerResponse } from './protocol';

export class EngineError extends Error {
  constructor(public code: EngineErrorCode, message: string) {
    super(message);
  }
}

export interface PoseEngine {
  mode: 'worker' | 'main';
  delegate: Delegate;
  /** Run inference on a frame. The bitmap is consumed (closed) by the engine. */
  detect(bitmap: ImageBitmap, t: number, width: number, height: number): Promise<Float32Array[]>;
  /** Clear tracking state before the next video. */
  reset(): Promise<void>;
  dispose(): void;
}

export interface EngineOptions {
  base: string;
  onProgress?: (loaded: number, total: number) => void;
  signal?: AbortSignal;
  forceMainThread?: boolean;
  preferGpu?: boolean;
}

function workerEngine(opts: EngineOptions): Promise<PoseEngine> {
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./pose.worker.ts', import.meta.url), { type: 'classic', name: 'formiq-pose' });
    } catch (e) {
      reject(new EngineError('unsupported', String(e)));
      return;
    }
    let nextId = 1;
    const pending = new Map<number, { res: (p: Float32Array[]) => void; rej: (e: Error) => void }>();
    let resetWaiter: { res: () => void; rej: (e: Error) => void } | null = null;
    let ready = false;
    const engine: PoseEngine = {
      mode: 'worker',
      delegate: 'CPU',
      detect(bitmap, t, width, height) {
        const id = nextId++;
        return new Promise<Float32Array[]>((res, rej) => {
          pending.set(id, { res, rej });
          const msg: WorkerRequest = { type: 'frame', id, t, width, height, bitmap };
          worker.postMessage(msg, [bitmap]);
        });
      },
      reset() {
        return new Promise<void>((res, rej) => {
          resetWaiter = { res, rej };
          worker.postMessage({ type: 'reset' } satisfies WorkerRequest);
        });
      },
      dispose() {
        for (const p of pending.values()) p.rej(new EngineError('cancelled', 'disposed'));
        pending.clear();
        try { worker.postMessage({ type: 'close' } satisfies WorkerRequest); } catch { /* ignore */ }
        setTimeout(() => worker.terminate(), 200);
      },
    };
    worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
      const m = ev.data;
      if (m.type === 'progress') opts.onProgress?.(m.loaded, m.total);
      else if (m.type === 'ready') {
        engine.delegate = m.delegate;
        if (!ready) { ready = true; resolve(engine); }
        else if (resetWaiter) { resetWaiter.res(); resetWaiter = null; }
      } else if (m.type === 'result') {
        pending.get(m.id)?.res(m.poses);
        pending.delete(m.id);
      } else if (m.type === 'error') {
        const err = new EngineError(m.code, m.message);
        if (m.id !== undefined) { pending.get(m.id)?.rej(err); pending.delete(m.id); }
        else if (!ready) { worker.terminate(); reject(err); }
        else if (resetWaiter) { resetWaiter.rej(err); resetWaiter = null; }
      }
    };
    worker.onerror = (ev) => {
      ev.preventDefault();
      const err = new EngineError('unsupported', ev.message || 'worker failed');
      if (!ready) { worker.terminate(); reject(err); }
      for (const p of pending.values()) p.rej(err);
      pending.clear();
    };
    opts.signal?.addEventListener('abort', () => {
      if (!ready) { worker.terminate(); reject(new EngineError('cancelled', 'aborted')); }
    });
    worker.postMessage({ type: 'init', base: opts.base, preferGpu: opts.preferGpu ?? true } satisfies WorkerRequest);
  });
}

async function mainThreadEngine(opts: EngineOptions): Promise<PoseEngine> {
  installNetworkGuard();
  const { loadAssets, PoseRuntime } = await import('./inference');
  const assets = await loadAssets(opts.base, (l, t) => opts.onProgress?.(l, t), opts.signal);
  const rt = new PoseRuntime(assets);
  const delegate = await rt.create(opts.preferGpu ?? true);
  return {
    mode: 'main',
    delegate,
    async detect(bitmap, t, width, height) {
      try {
        // Yield first so the UI stays responsive between synchronous inferences.
        await new Promise((r) => setTimeout(r, 0));
        return rt.detect(bitmap, t, width, height) ?? [];
      } finally {
        bitmap.close();
      }
    },
    reset: () => rt.reset(),
    dispose: () => rt.close(),
  };
}

let cached: Promise<PoseEngine> | null = null;
let cachedMode: 'worker' | 'main' | null = null;

/** Create (or reuse) the engine. Retries on the main thread if the worker path is unsupported. */
export async function getPoseEngine(opts: EngineOptions): Promise<PoseEngine> {
  const want = opts.forceMainThread ? 'main' : 'worker';
  if (cached && cachedMode === want) {
    const e = await cached.catch(() => null);
    if (e) { await e.reset(); return e; }
  }
  cachedMode = want;
  cached = (async () => {
    if (!opts.forceMainThread && typeof Worker !== 'undefined') {
      try {
        return await workerEngine(opts);
      } catch (e) {
        const code = e instanceof EngineError ? e.code : classifyError(e);
        if (code === 'cancelled' || code === 'load-failed') throw e;
        // Fall through to the throttled main-thread runtime.
      }
    }
    cachedMode = 'main';
    try {
      return await mainThreadEngine(opts);
    } catch (e) {
      throw e instanceof EngineError ? e : new EngineError(classifyError(e), String((e as Error)?.message ?? e));
    }
  })();
  try {
    return await cached;
  } catch (e) {
    cached = null;
    cachedMode = null;
    throw e;
  }
}

export function disposePoseEngine(): void {
  void cached?.then((e) => e.dispose()).catch(() => undefined);
  cached = null;
  cachedMode = null;
}
