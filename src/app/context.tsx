import { createContext, useContext } from 'react';
import type { ExerciseId, ViewMode } from '../engine/types';
import type { Session } from './session';
import type { AppConfig } from './config';

export interface AnalyzeJob {
  blob: Blob;
  source: 'camera' | 'import';
  exercise: ExerciseId;
  view: ViewMode;
  /** Duration known from the recorder (WebM files from MediaRecorder often report Infinity). */
  knownDuration?: number;
  limit: number;
}

export type Route =
  | { name: 'home' }
  | { name: 'capture' }
  | { name: 'analyze'; job: AnalyzeJob }
  | { name: 'result'; id: string }
  | { name: 'history' }
  | { name: 'settings' }
  | { name: 'compare'; a: string; b: string };

export type Tab = 'home' | 'history' | 'settings';

export interface AppApi {
  route: Route;
  navigate: (r: Route, opts?: { replace?: boolean }) => void;
  back: () => void;
  resetTo: (r: Route) => void;
  /** In-memory sessions (fresh analyses and opened records). */
  getSession: (id: string) => Session | undefined;
  putSession: (s: Session) => void;
  dropSession: (id: string) => void;
  toast: (msg: string) => void;
  /** True while recording: suppresses update prompts and tab bar. */
  setBusy: (busy: boolean) => void;
  config: AppConfig;
  openShare: () => void;
  openInstall: () => void;
  historyVersion: number;
  bumpHistory: () => void;
}

export const AppCtx = createContext<AppApi | null>(null);

export function useApp(): AppApi {
  const v = useContext(AppCtx);
  if (!v) throw new Error('AppCtx missing');
  return v;
}
