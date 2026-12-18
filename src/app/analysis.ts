/** Runs the real decode → pose model → measurement path for one clip. */
import { analyze } from '../engine/analyze';
import type { AnalysisResult, ExerciseId, RawSample, ViewMode } from '../engine/types';
import { EngineError, getPoseEngine } from '../pose/client';
import { AbortError, sampleVideo } from '../pose/sampler';
import type { MessageKey } from '../i18n';

export type Progress =
  | { phase: 'model'; loaded: number; total: number }
  | { phase: 'frames'; done: number; total: number };

export interface RunInput {
  url: string;
  duration: number;
  limit: number;
  exercise: ExerciseId;
  view: ViewMode;
  signal: AbortSignal;
  onProgress: (p: Progress) => void;
}

export interface RunOutput {
  result: AnalysisResult;
  samples: RawSample[];
  analysedSeconds: number;
}

/** 12–20 samples per second: denser for short clips, lighter for long ones (phone budget). */
export function sampleRateFor(seconds: number): number {
  if (seconds <= 20) return 20;
  if (seconds <= 60) return 15;
  return 12;
}

let forceMain = false;
/** Test hook: ?engine=main forces the main-thread fallback. */
export function setForceMainThread(v: boolean) { forceMain = v; }

export async function runAnalysis(input: RunInput): Promise<RunOutput> {
  const engine = await getPoseEngine({
    base: document.baseURI,
    signal: input.signal,
    forceMainThread: forceMain,
    onProgress: (loaded, total) => input.onProgress({ phase: 'model', loaded, total }),
  });
  if (input.signal.aborted) throw new AbortError();
  const seconds = Math.min(input.limit, input.duration);
  const res = await sampleVideo({
    url: input.url,
    duration: input.duration,
    limit: seconds,
    rate: sampleRateFor(seconds),
    engine,
    signal: input.signal,
    onProgress: (done, total) => input.onProgress({ phase: 'frames', done, total }),
  });
  const result = analyze({
    exercise: input.exercise,
    view: input.view,
    width: res.width,
    height: res.height,
    samples: res.samples,
    duration: seconds,
  });
  return { result, samples: res.samples, analysedSeconds: seconds };
}

export function reanalyse(samples: RawSample[], base: AnalysisResult, mirrored: boolean): AnalysisResult {
  return analyze({ exercise: base.exercise, view: base.view, width: base.width, height: base.height, samples, duration: base.duration, mirrored });
}

export function isAbort(e: unknown): boolean {
  return e instanceof AbortError || (e instanceof EngineError && e.code === 'cancelled') || (e as Error)?.name === 'AbortError';
}

export function errorMessage(e: unknown): MessageKey {
  if (e instanceof EngineError) {
    if (e.code === 'load-failed') return 'errModelLoad';
    if (e.code === 'unsupported') return 'errModelUnsupported';
    if (e.code === 'out-of-memory') return 'errOutOfMemory';
  }
  const msg = String((e as Error)?.message ?? e).toLowerCase();
  if (msg.includes('memory')) return 'errOutOfMemory';
  if (msg.includes('blank frames')) return 'errBlankFrames';
  return 'errAnalysisFailed';
}
