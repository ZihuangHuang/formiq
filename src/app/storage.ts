/**
 * Local history in IndexedDB. Two stores: `sessions` (analysis data only, small) and
 * `videos` (optional, large). Nothing here ever leaves the device.
 */
import type { AnalysisResult, ExerciseId, ViewMode } from '../engine/types';
import type { Session, SessionSource } from './session';

const DB_NAME = 'formiq';
const DB_VERSION = 1;

export interface StoredSession {
  id: string;
  createdAt: number;
  exercise: ExerciseId;
  view: ViewMode;
  source: Exclude<SessionSource, 'demo'>;
  result: AnalysisResult;
  analysedSeconds: number;
  duration: number;
  hasVideo: boolean;
  videoBytes: number;
  videoMime: string | null;
  hasAudio: boolean | null;
  schema: 1;
}

export interface StoredVideo { id: string; blob: Blob; mime: string }

export class StorageError extends Error {
  constructor(public code: 'unavailable' | 'quota' | 'failed', message?: string) {
    super(message ?? code);
  }
}

let dbPromise: Promise<IDBDatabase> | null = null;

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new DOMException('aborted', 'AbortError'));
  });
}

export function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new StorageError('unavailable')); return; }
    let r: IDBOpenDBRequest;
    try { r = indexedDB.open(DB_NAME, DB_VERSION); } catch (e) { reject(new StorageError('unavailable', String(e))); return; }
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('sessions')) db.createObjectStore('sessions', { keyPath: 'id' }).createIndex('createdAt', 'createdAt');
      if (!db.objectStoreNames.contains('videos')) db.createObjectStore('videos', { keyPath: 'id' });
    };
    r.onsuccess = () => {
      const db = r.result;
      db.onversionchange = () => { db.close(); dbPromise = null; };
      resolve(db);
    };
    r.onerror = () => reject(new StorageError('unavailable', String(r.error)));
    r.onblocked = () => reject(new StorageError('unavailable', 'blocked'));
  }).catch((e) => { dbPromise = null; throw e; });
  return dbPromise;
}

function isQuota(e: unknown): boolean {
  const name = (e as DOMException)?.name ?? '';
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || /quota/i.test(String((e as Error)?.message ?? ''));
}

/** Strip per-frame poses when no video is kept: overlays need them, data-only comparisons do not. */
function compactResult(r: AnalysisResult, keepPoses: boolean): AnalysisResult {
  return keepPoses ? r : { ...r, tracked: [] };
}

/**
 * Save a session. With `withVideo`, the clip is stored too; when that exceeds the quota the
 * data are still saved and `videoSkipped` is returned.
 */
export async function saveSession(s: Session, withVideo: boolean): Promise<{ id: string; videoSkipped: boolean }> {
  if (s.source === 'demo') throw new StorageError('failed', 'demo sessions are never stored');
  const db = await openDb();
  const id = s.savedId ?? s.id;
  const wantVideo = withVideo && !!s.video;
  const record = (hasVideo: boolean): StoredSession => ({
    id,
    createdAt: s.createdAt,
    exercise: s.exercise,
    view: s.view,
    source: s.source as Exclude<SessionSource, 'demo'>,
    result: compactResult(s.result, hasVideo),
    analysedSeconds: s.analysedSeconds,
    duration: s.duration,
    hasVideo,
    videoBytes: hasVideo && s.video ? s.video.blob.size : 0,
    videoMime: hasVideo && s.video ? s.video.mime : null,
    hasAudio: hasVideo && s.video ? s.video.hasAudio : null,
    schema: 1,
  });
  if (wantVideo && s.video) {
    try {
      if (navigator.storage?.persist) void navigator.storage.persist().catch(() => false);
      const tx = db.transaction(['sessions', 'videos'], 'readwrite');
      tx.objectStore('videos').put({ id, blob: s.video.blob, mime: s.video.mime } satisfies StoredVideo);
      tx.objectStore('sessions').put(record(true));
      await txDone(tx);
      return { id, videoSkipped: false };
    } catch (e) {
      if (!isQuota(e)) throw new StorageError('failed', String(e));
      // fall through: save data only
    }
  }
  try {
    const tx = db.transaction(['sessions', 'videos'], 'readwrite');
    tx.objectStore('videos').delete(id);
    tx.objectStore('sessions').put(record(false));
    await txDone(tx);
  } catch (e) {
    throw new StorageError(isQuota(e) ? 'quota' : 'failed', String(e));
  }
  return { id, videoSkipped: wantVideo };
}

export async function listSessions(): Promise<StoredSession[]> {
  const db = await openDb();
  const all = await req(db.transaction('sessions').objectStore('sessions').getAll() as IDBRequest<StoredSession[]>);
  return all.sort((a, b) => b.createdAt - a.createdAt);
}

export async function getSession(id: string): Promise<StoredSession | null> {
  const db = await openDb();
  return (await req(db.transaction('sessions').objectStore('sessions').get(id) as IDBRequest<StoredSession | undefined>)) ?? null;
}

export async function getVideo(id: string): Promise<StoredVideo | null> {
  const db = await openDb();
  return (await req(db.transaction('videos').objectStore('videos').get(id) as IDBRequest<StoredVideo | undefined>)) ?? null;
}

export async function deleteSession(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(['sessions', 'videos'], 'readwrite');
  tx.objectStore('sessions').delete(id);
  tx.objectStore('videos').delete(id);
  await txDone(tx);
}

export async function clearAll(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(['sessions', 'videos'], 'readwrite');
  tx.objectStore('sessions').clear();
  tx.objectStore('videos').clear();
  await txDone(tx);
}

/** Rebuild an in-memory session from storage, attaching the video if it is still there. */
export async function loadSession(id: string): Promise<Session | null> {
  const rec = await getSession(id);
  if (!rec) return null;
  let video: Session['video'] = null;
  let videoMissing = false;
  if (rec.hasVideo) {
    const v = await getVideo(id).catch(() => null);
    if (v?.blob && v.blob.size > 0) video = { blob: v.blob, url: '', mime: v.mime, hasAudio: rec.hasAudio };
    else videoMissing = true;
  }
  return {
    id: rec.id,
    createdAt: rec.createdAt,
    exercise: rec.exercise,
    view: rec.view,
    source: rec.source,
    result: rec.result,
    video,
    analysedSeconds: rec.analysedSeconds,
    duration: rec.duration,
    savedId: rec.id,
    savedWithVideo: rec.hasVideo && !videoMissing,
    videoMissing,
  };
}

export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  try {
    const e = await navigator.storage?.estimate?.();
    if (!e || e.usage === undefined || e.quota === undefined) return null;
    return { usage: e.usage, quota: e.quota };
  } catch {
    return null;
  }
}

export function formatBytes(n: number, lang: 'zh' | 'en'): string {
  const mb = n / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  if (mb >= 10) return `${Math.round(mb)} MB`;
  if (mb >= 0.1) return `${mb.toFixed(1)} MB`;
  return lang === 'zh' ? '不到 0.1 MB' : '< 0.1 MB';
}
