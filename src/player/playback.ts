/**
 * A small playback abstraction shared by real videos and the labelled demo.
 * Time is always source-media time in seconds; frame callbacks use the presented frame's
 * media time where the browser exposes it (requestVideoFrameCallback).
 */
type FrameCb = (t: number) => void;
type RVFCVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: (now: number, meta: { mediaTime: number }) => void) => number;
  cancelVideoFrameCallback?: (h: number) => void;
};

export interface Playback {
  readonly kind: 'video' | 'virtual';
  duration(): number;
  time(): number;
  paused(): boolean;
  rate(): number;
  play(): void;
  pause(): void;
  seek(t: number): void;
  setRate(r: number): void;
  /** Called for every presented frame while playing and after every seek. */
  onFrame(cb: FrameCb): () => void;
  /** Called when paused / rate / duration change. */
  onState(cb: () => void): () => void;
  destroy(): void;
}

class Emitter {
  frame = new Set<FrameCb>();
  state = new Set<() => void>();
  emitFrame(t: number) { for (const cb of this.frame) cb(t); }
  emitState() { for (const cb of this.state) cb(); }
}

export class VideoPlayback implements Playback {
  readonly kind = 'video' as const;
  private e = new Emitter();
  private handle = 0;
  private raf = 0;
  private lastT = 0;
  private seeking = false;
  private seekStarted = 0;
  private queued: number | null = null;
  /** Requested before the video knew its duration; applied on loadedmetadata. */
  private early: number | null = null;
  private destroyed = false;
  private readonly offs: Array<() => void> = [];

  constructor(private v: RVFCVideo, private knownDuration: number) {
    v.muted = true;
    v.defaultMuted = true;
    v.playsInline = true;
    v.preload = 'auto';
    const on = (ev: string, fn: () => void) => { v.addEventListener(ev, fn); this.offs.push(() => v.removeEventListener(ev, fn)); };
    on('play', () => { this.loop(); this.e.emitState(); });
    on('pause', () => { this.e.emitState(); this.lastT = v.currentTime; this.e.emitFrame(this.lastT); });
    on('ratechange', () => this.e.emitState());
    on('durationchange', () => this.e.emitState());
    on('loadedmetadata', () => {
      this.e.emitState();
      if (this.early !== null) { const t = this.early; this.early = null; this.seek(t); }
    });
    // A source reset cancels any seek in progress; no 'seeked' will follow.
    on('emptied', () => { this.seeking = false; });
    on('ended', () => this.e.emitState());
    on('seeked', () => {
      this.seeking = false;
      if (this.queued !== null) { const q = this.queued; this.queued = null; this.seek(q); return; }
      this.lastT = v.currentTime;
      this.e.emitFrame(this.lastT);
    });
  }

  private loop() {
    if (this.destroyed) return;
    const v = this.v;
    if (v.requestVideoFrameCallback) {
      const step = (_now: number, meta: { mediaTime: number }) => {
        if (this.destroyed) return;
        this.lastT = meta.mediaTime;
        this.e.emitFrame(this.lastT);
        if (!v.paused) this.handle = v.requestVideoFrameCallback!(step);
      };
      if (this.handle && v.cancelVideoFrameCallback) v.cancelVideoFrameCallback(this.handle);
      this.handle = v.requestVideoFrameCallback(step);
    } else {
      cancelAnimationFrame(this.raf);
      const tick = () => {
        if (this.destroyed) return;
        this.lastT = v.currentTime;
        this.e.emitFrame(this.lastT);
        if (!v.paused) this.raf = requestAnimationFrame(tick);
      };
      this.raf = requestAnimationFrame(tick);
    }
  }

  duration() {
    const d = this.v.duration;
    return Number.isFinite(d) && d > 0 ? d : this.knownDuration;
  }
  time() { return this.v.paused || this.seeking || this.early !== null ? (this.early ?? this.queued ?? this.lastT) : this.v.currentTime; }
  paused() { return this.v.paused; }
  rate() { return this.v.playbackRate; }
  play() {
    if (this.v.ended || this.v.currentTime >= this.duration() - 0.05) this.seek(0);
    void this.v.play().catch(() => this.e.emitState());
  }
  pause() { this.v.pause(); }
  /** Precise seek; rapid calls are coalesced so scrubbing never queues a backlog. */
  seek(t: number) {
    const target = Math.max(0, Math.min(this.duration() - 0.001, t));
    this.lastT = target;
    // Before metadata, setting currentTime only sets the start position and fires no
    // 'seeked' event, so remember the request and apply it once the video is ready.
    if (this.v.readyState < 1) { this.early = target; this.e.emitFrame(target); return; }
    // A seek that never reported back (decoder hiccup) must not block every later seek.
    if (this.seeking && performance.now() - this.seekStarted < 2000) { this.queued = target; this.e.emitFrame(target); return; }
    this.seeking = true;
    this.seekStarted = performance.now();
    this.queued = null;
    this.v.currentTime = target;
    this.e.emitFrame(target);
  }
  setRate(r: number) { this.v.playbackRate = r; this.v.defaultPlaybackRate = r; }
  onFrame(cb: FrameCb) { this.e.frame.add(cb); return () => this.e.frame.delete(cb); }
  onState(cb: () => void) { this.e.state.add(cb); return () => this.e.state.delete(cb); }
  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    if (this.handle && this.v.cancelVideoFrameCallback) this.v.cancelVideoFrameCallback(this.handle);
    this.offs.forEach((f) => f());
    this.e.frame.clear();
    this.e.state.clear();
  }
}

/** Clock without media: drives the demo animation and data-only comparisons. */
export class VirtualPlayback implements Playback {
  readonly kind = 'virtual' as const;
  private e = new Emitter();
  private t = 0;
  private r = 1;
  private playing = false;
  private raf = 0;
  private last = 0;

  constructor(private d: number) {}

  duration() { return this.d; }
  time() { return this.t; }
  paused() { return !this.playing; }
  rate() { return this.r; }
  play() {
    if (this.playing) return;
    if (this.t >= this.d - 0.01) this.t = 0;
    this.playing = true;
    this.last = performance.now();
    const tick = (now: number) => {
      if (!this.playing) return;
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      this.t = Math.min(this.d, this.t + dt * this.r);
      this.e.emitFrame(this.t);
      if (this.t >= this.d) { this.playing = false; this.e.emitState(); return; }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
    this.e.emitState();
  }
  pause() {
    if (!this.playing) return;
    this.playing = false;
    cancelAnimationFrame(this.raf);
    this.e.emitState();
  }
  seek(t: number) { this.t = Math.max(0, Math.min(this.d, t)); this.e.emitFrame(this.t); }
  setRate(r: number) { this.r = r; this.e.emitState(); }
  onFrame(cb: FrameCb) { this.e.frame.add(cb); return () => this.e.frame.delete(cb); }
  onState(cb: () => void) { this.e.state.add(cb); return () => this.e.state.delete(cb); }
  destroy() { this.pause(); this.e.frame.clear(); this.e.state.clear(); }
}

/** Binary search: index of the last element ≤ t (or -1). */
export function floorIndex(times: ArrayLike<number>, t: number): number {
  let lo = 0, hi = times.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if ((times[mid] as number) <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}
