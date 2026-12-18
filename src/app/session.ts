import type { AnalysisResult, ExerciseId, RawSample, ViewMode } from '../engine/types';

export type SessionSource = 'camera' | 'import' | 'demo';

export interface SessionVideo {
  blob: Blob;
  /** Object URL, created lazily by the player and revoked when the session is released. */
  url: string;
  mime: string;
  hasAudio: boolean | null;
}

/** One analysed set, in memory. Saved records are rebuilt into this shape when opened. */
export interface Session {
  id: string;
  createdAt: number;
  exercise: ExerciseId;
  view: ViewMode;
  source: SessionSource;
  result: AnalysisResult;
  /** Raw pose samples (memory only) so the left/right swap can be re-analysed instantly. */
  samples?: RawSample[];
  video: SessionVideo | null;
  /** Seconds of the clip that were analysed. */
  analysedSeconds: number;
  duration: number;
  /** Set once stored in IndexedDB. */
  savedId?: string;
  savedWithVideo?: boolean;
  /** A stored record whose video was saved but is no longer available. */
  videoMissing?: boolean;
}

export function newId(): string {
  const a = new Uint8Array(8);
  crypto.getRandomValues(a);
  return Date.now().toString(36) + '-' + Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function releaseSession(s: Session | null | undefined): void {
  if (s?.video?.url) {
    URL.revokeObjectURL(s.video.url);
    s.video.url = '';
  }
}

export function videoUrl(s: Session): string | null {
  if (!s.video) return null;
  if (!s.video.url) s.video.url = URL.createObjectURL(s.video.blob);
  return s.video.url;
}

/** Average of a rep metric, ignoring nulls. */
export function avg(values: Array<number | null | undefined>): number | null {
  const v = values.filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
