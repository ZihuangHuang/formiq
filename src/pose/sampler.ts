/**
 * Decode frames in strictly increasing source-media time and run pose inference.
 *
 * Preferred path ("sequential"): the hidden video plays muted; inside each
 * requestVideoFrameCallback the presented frame is drawn immediately, and playback pauses
 * while inference runs. Decoding stays linear, so long keyframe intervals cost nothing.
 * Playback pauses while the page is hidden. Any stretch the playback pass skipped is then
 * filled by seeking, so coverage never depends on how smoothly the browser played.
 * Fallback path ("seek"): seek to each target time and wait for `seeked` (+ rVFC when present).
 *
 * The timestamp stored for every sample is the presented frame's media time
 * (rVFC metadata.mediaTime, or currentTime in the seek fallback). Wall-clock time and
 * playback rate never enter the data. At most two frames are in flight. Scene cuts are
 * marked afterwards, over all frames in time order.
 */
import type { RawSample } from '../engine/types';
import type { PoseEngine } from './client';
import { makeHiddenVideo, releaseVideo, waitFor } from '../media/probe';
import { Thumbnailer, markCuts } from './sceneCut';
import { missingTimes } from './coverage';

export interface SampleOptions {
  url: string;
  duration: number;
  /** Seconds of video to analyse from the start. */
  limit: number;
  /** Target samples per second. */
  rate: number;
  /** Longest side of the frame passed to the model. */
  maxSide?: number;
  engine: PoseEngine;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
  /** Force a strategy (tests). */
  strategy?: 'sequential' | 'seek';
}

export interface SampleResult {
  samples: RawSample[];
  width: number;
  height: number;
  duration: number;
  timing: 'frame-callback' | 'current-time';
  strategy: 'sequential' | 'seek';
  /** Frames added by seeking after the playback pass skipped them. */
  filled: number;
}

type FrameMeta = { mediaTime: number };
type RVFCVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: (now: number, meta: FrameMeta) => void) => number;
  cancelVideoFrameCallback?: (h: number) => void;
};

export class AbortError extends Error {
  constructor() { super('aborted'); this.name = 'AbortError'; }
}

interface Frame { t: number; poses: Float32Array[]; thumb: Float32Array | null }

interface Ctx {
  v: RVFCVideo;
  canvas: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  thumbs: Thumbnailer;
  cw: number;
  ch: number;
  width: number;
  height: number;
  end: number;
  step: number;
  total: number;
  frames: Frame[];
  seen: Set<number>;
  progress: () => void;
}

const key = (t: number) => Math.round(t * 1e4);

/** A uniformly black (or uniformly flat dark) thumbnail. */
function isBlank(g: Float32Array): boolean {
  let sum = 0, sq = 0;
  for (let i = 0; i < g.length; i++) { const v = g[i]!; sum += v; sq += v * v; }
  const mean = sum / g.length;
  return mean < 0.04 && sq / g.length - mean * mean < 0.0004;
}

/** Draw the presented frame, keep its thumbnail, and start inference (resolves when done). */
function capture(c: Ctx, opts: SampleOptions, t: number): Promise<void> {
  c.g.drawImage(c.v, 0, 0, c.cw, c.ch);
  const frame: Frame = { t, poses: [], thumb: c.thumbs.grab(c.canvas) };
  c.frames.push(frame);
  c.seen.add(key(t));
  return createImageBitmap(c.canvas)
    .then((bmp) => opts.engine.detect(bmp, t, c.width, c.height))
    .then((poses) => { frame.poses = poses; c.progress(); });
}

export async function sampleVideo(opts: SampleOptions): Promise<SampleResult> {
  const v = makeHiddenVideo() as RVFCVideo;
  try {
    v.src = opts.url;
    await waitFor(v, 'loadeddata', ['error'], 20000);
    const width = v.videoWidth, height = v.videoHeight;
    const maxSide = opts.maxSide ?? 960;
    const scale = Math.min(1, maxSide / Math.max(width, height));
    const cw = Math.max(2, Math.round(width * scale)), ch = Math.max(2, Math.round(height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const g = canvas.getContext('2d', { alpha: false });
    if (!g) throw new Error('unsupported: 2d canvas');
    const end = Math.min(opts.duration, opts.limit);
    const step = 1 / opts.rate;
    const total = Math.max(1, Math.floor(end / step) + 1);
    let done = 0;
    const c: Ctx = {
      v, canvas, g, thumbs: new Thumbnailer(), cw, ch, width, height, end, step, total, frames: [], seen: new Set(),
      progress: () => { done++; opts.onProgress?.(Math.min(total, done), total); },
    };

    let strategy: SampleResult['strategy'] = 'seek';
    let rvfc = typeof v.requestVideoFrameCallback === 'function';
    if (rvfc && opts.strategy !== 'seek') {
      try {
        await sequential(c, opts);
        strategy = 'sequential';
      } catch (e) {
        if (e instanceof AbortError || !(e instanceof PlaybackBlocked)) throw e;
        // Autoplay of the muted hidden video was refused: fall back to seeking.
      }
    }
    const before = c.frames.length;
    const targets = strategy === 'sequential'
      ? missingTimes(c.frames.map((f) => f.t), step, end)
      : Array.from({ length: total }, (_, k) => Math.min(k * step, Math.max(0, end - 0.001)));
    if (targets.length) {
      // The model's video mode needs increasing timestamps: start a fresh tracker for the
      // fill pass (its targets are in increasing order), so filled frames are not rejected.
      if (c.frames.length) await opts.engine.reset();
      rvfc = await seekTimes(c, opts, targets, rvfc);
    }
    const filled = strategy === 'sequential' ? c.frames.length - before : 0;

    const frames = c.frames.filter((f) => f.t <= end + 1e-3).sort((a, b) => a.t - b.t);
    // Some in-app browsers hand back black frames when a video is drawn to a canvas.
    // Say so plainly instead of reporting "no person found".
    const thumbs = frames.map((f) => f.thumb).filter((x): x is Float32Array => !!x);
    if (thumbs.length >= 8 && thumbs.filter(isBlank).length >= 0.95 * thumbs.length) throw new Error('unreadable: blank frames');
    const marks = markCuts(frames.map((f) => f.thumb));
    const samples: RawSample[] = frames.map((f, i) => ({ t: f.t, poses: f.poses, cut: marks[i]![0], sceneDiff: marks[i]![1] }));
    opts.onProgress?.(total, total);
    return {
      samples, width, height, duration: opts.duration, strategy, filled,
      timing: strategy === 'sequential' || rvfc ? 'frame-callback' : 'current-time',
    };
  } finally {
    releaseVideo(v);
  }
}

class PlaybackBlocked extends Error {}

async function sequential(c: Ctx, opts: SampleOptions): Promise<void> {
  const { v } = c;
  const jobs: Promise<void>[] = [];
  let next = 0;
  let lastT = -1;
  let pending = 0;
  let waiters: Array<() => void> = [];
  v.currentTime = 0;
  await waitFor(v, 'seeked', ['error'], 10000).catch(() => undefined);
  v.playbackRate = 1;

  await new Promise<void>((resolve, reject) => {
    let finished = false;
    let handle = 0;
    let stallTimer = 0;
    let backpressure = 0;
    let hiddenPaused = false;
    const hidden = () => document.visibilityState === 'hidden';
    const finish = (err?: unknown) => {
      if (finished) return;
      finished = true;
      clearTimeout(stallTimer);
      v.cancelVideoFrameCallback?.(handle);
      v.removeEventListener('ended', onEnded);
      document.removeEventListener('visibilitychange', onVisibility);
      v.pause();
      if (err) reject(err); else resolve();
    };
    const onEnded = () => finish();
    v.addEventListener('ended', onEnded);
    const armStall = () => {
      clearTimeout(stallTimer);
      // A stuck decoder: give up after a long silence (hidden pages simply wait).
      stallTimer = window.setTimeout(() => {
        if (!hidden()) finish(new Error('corrupt: decoding stalled'));
        else armStall();
      }, 15000);
    };
    const play = () => {
      if (finished) return;
      // Frames are not presented while the page is hidden: wait instead of skipping ahead.
      if (hidden()) { hiddenPaused = true; v.pause(); return; }
      armStall();
      v.play().catch((e) => finish(c.frames.length === 0 ? new PlaybackBlocked(String(e)) : e));
    };
    const onVisibility = () => {
      if (finished) return;
      if (hidden()) { hiddenPaused = true; v.pause(); }
      else if (hiddenPaused) { hiddenPaused = false; if (pending < 2) play(); }
    };
    document.addEventListener('visibilitychange', onVisibility);
    const onFrame = (_now: number, meta: FrameMeta) => {
      if (finished) return;
      if (opts.signal?.aborted) { finish(new AbortError()); return; }
      armStall();
      const t = meta.mediaTime;
      if (t > c.end + 1e-3) { finish(); return; }
      handle = v.requestVideoFrameCallback!(onFrame);
      if (t + 1e-4 < next * c.step || !(t > lastT + 1e-4)) return;
      lastT = t;
      while (next * c.step <= t + 1e-4) next++;
      pending++;
      const job = capture(c, opts, t).finally(() => {
        pending--;
        const w = waiters;
        waiters = [];
        w.forEach((f) => f());
      });
      job.catch((e) => finish(e));
      jobs.push(job);
      if (next * c.step > c.end + 1e-3) { finish(); return; }
      if (pending >= 2) {
        // Backpressure: pause until a slot frees up; slow playback if this keeps happening.
        v.pause();
        backpressure++;
        waiters.push(() => {
          if (backpressure > 4 && v.playbackRate > 0.5) { v.playbackRate = Math.max(0.5, v.playbackRate * 0.8); backpressure = 0; }
          play();
        });
      }
    };
    opts.signal?.addEventListener('abort', () => finish(new AbortError()), { once: true });
    handle = v.requestVideoFrameCallback!(onFrame);
    play();
  });
  await Promise.all(jobs);
}

/** Seek to each target time and capture the presented frame. Returns whether rVFC worked. */
async function seekTimes(c: Ctx, opts: SampleOptions, targets: number[], rvfc: boolean): Promise<boolean> {
  const { v } = c;
  const inflight: Promise<void>[] = [];
  let useRvfc = rvfc;
  let misses = 0, hits = 0;
  const seek = async (t: number): Promise<number> => {
    let frameTime: number | null = null;
    let handle = 0;
    const framePromise = useRvfc
      ? new Promise<void>((res) => { handle = v.requestVideoFrameCallback!((_n, meta) => { frameTime = meta.mediaTime; res(); }); })
      : null;
    v.currentTime = t;
    await waitFor(v, 'seeked', ['error'], 20000);
    if (framePromise) {
      await Promise.race([framePromise, new Promise((r) => setTimeout(r, 120))]);
      if (frameTime === null) {
        v.cancelVideoFrameCallback?.(handle);
        if (++misses >= 4 && hits === 0) useRvfc = false;
      } else hits++;
    }
    return frameTime ?? v.currentTime;
  };
  try {
    for (const target of targets) {
      if (opts.signal?.aborted) throw new AbortError();
      const t = await seek(target);
      if (c.seen.has(key(t))) { c.progress(); continue; }
      inflight.push(capture(c, opts, t));
      if (inflight.length >= 2) await inflight.shift();
    }
    await Promise.all(inflight);
  } finally {
    await Promise.allSettled(inflight);
  }
  return useRvfc;
}
