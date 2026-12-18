/// <reference lib="webworker" />
/**
 * Classic (IIFE) worker: MediaPipe's loader uses importScripts, which module workers lack.
 * The network guard is installed before MediaPipe runs so its usage logger cannot phone home.
 */
import { installNetworkGuard } from './networkGuard';
import { classifyError, type WorkerRequest, type WorkerResponse } from './protocol';
import { loadAssets, PoseRuntime } from './inference';

installNetworkGuard(self as unknown as Parameters<typeof installNetworkGuard>[0]);

const ctx = self as unknown as DedicatedWorkerGlobalScope;
let runtime: PoseRuntime | null = null;

const post = (m: WorkerResponse, transfer: Transferable[] = []) => ctx.postMessage(m, transfer);

ctx.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
  const msg = ev.data;
  try {
    switch (msg.type) {
      case 'init': {
        if (!runtime) {
          const assets = await loadAssets(msg.base, (loaded, total) => post({ type: 'progress', loaded, total }));
          runtime = new PoseRuntime(assets);
          const delegate = await runtime.create(msg.preferGpu && typeof OffscreenCanvas !== 'undefined');
          post({ type: 'ready', delegate });
        } else {
          await runtime.reset();
          post({ type: 'ready', delegate: runtime.delegate });
        }
        break;
      }
      case 'reset':
        await runtime?.reset();
        if (runtime) post({ type: 'ready', delegate: runtime.delegate });
        break;
      case 'frame': {
        try {
          if (!runtime) throw new Error('inference: not initialised');
          const poses = runtime.detect(msg.bitmap, msg.t, msg.width, msg.height) ?? [];
          post({ type: 'result', id: msg.id, t: msg.t, poses }, poses.map((p) => p.buffer as ArrayBuffer));
        } finally {
          msg.bitmap.close();
        }
        break;
      }
      case 'close':
        runtime?.close();
        runtime = null;
        ctx.close();
        break;
    }
  } catch (e) {
    post({ type: 'error', id: msg.type === 'frame' ? msg.id : undefined, code: classifyError(e), message: String((e as Error)?.message ?? e) });
  }
};
