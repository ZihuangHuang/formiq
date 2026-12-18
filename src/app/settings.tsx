import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { ExerciseId, ViewMode } from '../engine/types';
import type { Lang } from '../i18n';

export interface Settings {
  lang: Lang;
  largeText: boolean;
  exercise: ExerciseId;
  view: ViewMode;
  countdown: 0 | 5 | 10;
  clipLimit: 30 | 60 | 90;
  voice: boolean;
  facing: 'user' | 'environment';
  overlay: { skeleton: boolean; joints: boolean; angles: boolean };
}

export const DEFAULT_SETTINGS: Settings = {
  // Simplified Chinese is the default even on an English-language phone.
  lang: 'zh',
  largeText: false,
  exercise: 'squat',
  view: 'side',
  countdown: 5,
  clipLimit: 60,
  voice: true,
  facing: 'environment',
  overlay: { skeleton: true, joints: true, angles: true },
};

const KEY = 'formiq.settings.v1';

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const s = JSON.parse(raw) as Partial<Settings>;
    const pick = <T,>(v: unknown, ok: readonly T[], d: T): T => (ok.includes(v as T) ? (v as T) : d);
    return {
      lang: pick(s.lang, ['zh', 'en'] as const, 'zh'),
      largeText: s.largeText === true,
      exercise: pick(s.exercise, ['squat', 'pushup', 'curl'] as const, 'squat'),
      view: pick(s.view, ['side', 'front'] as const, 'side'),
      countdown: pick(s.countdown, [0, 5, 10] as const, 5),
      clipLimit: pick(s.clipLimit, [30, 60, 90] as const, 60),
      voice: s.voice !== false,
      facing: pick(s.facing, ['user', 'environment'] as const, 'environment'),
      overlay: {
        skeleton: s.overlay?.skeleton !== false,
        joints: s.overlay?.joints !== false,
        angles: s.overlay?.angles !== false,
      },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

interface Ctx { settings: Settings; update: (patch: Partial<Settings>) => void }
const SettingsCtx = createContext<Ctx>({ settings: DEFAULT_SETTINGS, update: () => undefined });

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const update = useCallback((patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch })), []);
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* storage unavailable: keep in memory */ }
    const root = document.documentElement;
    root.lang = settings.lang === 'zh' ? 'zh-CN' : 'en';
    root.dataset.large = settings.largeText ? 'true' : 'false';
  }, [settings]);
  return <SettingsCtx.Provider value={{ settings, update }}>{children}</SettingsCtx.Provider>;
}

export const useSettings = () => useContext(SettingsCtx);
