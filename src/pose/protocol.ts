export type Delegate = 'GPU' | 'CPU';

export type EngineErrorCode = 'load-failed' | 'unsupported' | 'out-of-memory' | 'inference-failed' | 'cancelled';

export interface InitRequest {
  type: 'init';
  base: string;
  preferGpu: boolean;
}
export interface FrameRequest {
  type: 'frame';
  id: number;
  t: number;
  width: number;
  height: number;
  bitmap: ImageBitmap;
}
export interface ResetRequest { type: 'reset' }
export interface CloseRequest { type: 'close' }
export type WorkerRequest = InitRequest | FrameRequest | ResetRequest | CloseRequest;

export interface ProgressMessage { type: 'progress'; loaded: number; total: number }
export interface ReadyMessage { type: 'ready'; delegate: Delegate }
export interface ResultMessage { type: 'result'; id: number; t: number; poses: Float32Array[] }
export interface ErrorMessage { type: 'error'; id?: number; code: EngineErrorCode; message: string }
export type WorkerResponse = ProgressMessage | ReadyMessage | ResultMessage | ErrorMessage;

export function classifyError(e: unknown): EngineErrorCode {
  const msg = String((e as { message?: string })?.message ?? e).toLowerCase();
  if (e instanceof RangeError || msg.includes('memory') || msg.includes('allocation') || msg.includes('oom')) return 'out-of-memory';
  if (msg.includes('webassembly') || msg.includes('webgl') || msg.includes('not supported') || msg.includes('unsupported')) return 'unsupported';
  if (msg.includes('fetch') || msg.includes('network') || msg.includes('load') || msg.includes('404')) return 'load-failed';
  return 'inference-failed';
}
