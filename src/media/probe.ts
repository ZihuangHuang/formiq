/**
 * Open a local video and verify it can actually be decoded (not just by MIME type).
 */
export type VideoErrorCode = 'unsupported' | 'corrupt' | 'too-long' | 'empty' | 'too-large' | 'no-video-track';

export class VideoError extends Error {
  constructor(public code: VideoErrorCode, message: string = code) {
    super(message);
  }
}

export interface ProbedVideo {
  url: string;
  duration: number;
  width: number;
  height: number;
  /** null when the browser cannot tell. */
  hasAudio: boolean | null;
  mime: string;
}

export const MAX_IMPORT_BYTES = 1024 * 1024 * 1024; // 1 GB
export const MAX_IMPORT_SECONDS = 10 * 60;

export function waitFor(target: EventTarget, ok: string, fail: string[] = ['error'], timeoutMs = 15000): Promise<Event> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      target.removeEventListener(ok, onOk);
      for (const f of fail) target.removeEventListener(f, onFail);
      clearTimeout(timer);
    };
    const onOk = (e: Event) => { cleanup(); resolve(e); };
    const onFail = (e: Event) => { cleanup(); reject(e); };
    const timer = setTimeout(() => { cleanup(); reject(new Error('timeout')); }, timeoutMs);
    target.addEventListener(ok, onOk);
    for (const f of fail) target.addEventListener(f, onFail);
  });
}

export function makeHiddenVideo(): HTMLVideoElement {
  const v = document.createElement('video');
  v.muted = true;
  v.defaultMuted = true;
  v.playsInline = true;
  v.setAttribute('playsinline', '');
  v.setAttribute('webkit-playsinline', '');
  v.preload = 'auto';
  v.crossOrigin = 'anonymous';
  Object.assign(v.style, { position: 'fixed', left: '-10px', top: '-10px', width: '2px', height: '2px', opacity: '0', pointerEvents: 'none' });
  v.setAttribute('aria-hidden', 'true');
  document.body.appendChild(v);
  return v;
}

export function releaseVideo(v: HTMLVideoElement): void {
  try { v.pause(); } catch { /* ignore */ }
  v.removeAttribute('src');
  try { v.load(); } catch { /* ignore */ }
  v.remove();
}

/** Recorded WebM files often report Infinity duration until the end is visited. */
export async function resolveDuration(v: HTMLVideoElement): Promise<number> {
  if (Number.isFinite(v.duration) && v.duration > 0) return v.duration;
  const done = waitFor(v, 'durationchange', ['error'], 5000).catch(() => null);
  v.currentTime = 1e7;
  await done;
  await new Promise((r) => setTimeout(r, 50));
  const d = v.duration;
  v.currentTime = 0;
  await waitFor(v, 'seeked', ['error'], 5000).catch(() => null);
  return Number.isFinite(d) && d > 0 ? d : NaN;
}

function detectAudio(v: HTMLVideoElement): boolean | null {
  const anyV = v as HTMLVideoElement & { mozHasAudio?: boolean; webkitAudioDecodedByteCount?: number; audioTracks?: { length: number } };
  if (typeof anyV.mozHasAudio === 'boolean') return anyV.mozHasAudio;
  if (anyV.audioTracks && typeof anyV.audioTracks.length === 'number') return anyV.audioTracks.length > 0;
  return null;
}

export async function probeVideo(blob: Blob, knownDuration?: number): Promise<ProbedVideo> {
  if (blob.size === 0) throw new VideoError('empty');
  if (blob.size > MAX_IMPORT_BYTES) throw new VideoError('too-large');
  const url = URL.createObjectURL(blob);
  const v = makeHiddenVideo();
  try {
    v.src = url;
    try {
      await waitFor(v, 'loadedmetadata', ['error'], 20000);
    } catch (e) {
      const err = v.error;
      if (err && (err.code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED || err.code === MediaError.MEDIA_ERR_DECODE)) {
        throw new VideoError(err.code === MediaError.MEDIA_ERR_DECODE ? 'corrupt' : 'unsupported');
      }
      throw new VideoError((e as Error)?.message === 'timeout' ? 'corrupt' : 'unsupported');
    }
    // A video the browser can only play as audio (e.g. HEVC without decoder) has no picture size.
    if (!v.videoWidth || !v.videoHeight) {
      await waitFor(v, 'loadeddata', ['error'], 5000).catch(() => null);
      if (!v.videoWidth || !v.videoHeight) throw new VideoError('no-video-track');
    }
    let duration = knownDuration && knownDuration > 0 ? knownDuration : await resolveDuration(v);
    if (!Number.isFinite(duration)) duration = knownDuration ?? NaN;
    if (!Number.isFinite(duration) || duration <= 0.2) throw new VideoError('corrupt');
    if (duration > MAX_IMPORT_SECONDS) throw new VideoError('too-long');
    // Actually decode one frame.
    const target = Math.min(0.1, duration / 2);
    v.currentTime = target;
    try {
      await waitFor(v, 'seeked', ['error'], 10000);
    } catch {
      throw new VideoError('corrupt');
    }
    const hasAudio = detectAudio(v);
    return { url, duration, width: v.videoWidth, height: v.videoHeight, hasAudio, mime: blob.type || 'video/*' };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e instanceof VideoError ? e : new VideoError('unsupported', String(e));
  } finally {
    releaseVideo(v);
  }
}
