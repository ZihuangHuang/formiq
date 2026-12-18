import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { frameDiff, isCut } from '../../src/pose/sceneCut';
import { installNetworkGuard, isAllowedUrl } from '../../src/pose/networkGuard';
import { validCanonicalUrl } from '../../src/app/config';
import { pickVoice, spokenNumber } from '../../src/app/voice';
import { compareMaps, makeMap, progressOf } from '../../src/screens/Compare';
import { createDemoSession } from '../../src/demo/demo';
import { clearAll, deleteSession, listSessions, loadSession, saveSession } from '../../src/app/storage';
import type { Rep } from '../../src/engine/types';
import { translate } from '../../src/i18n';
import { zh } from '../../src/i18n/zh';
import { en } from '../../src/i18n/en';
import { sampleRateFor } from '../../src/app/analysis';

describe('scene cut detection', () => {
  const img = (f: (i: number) => number) => Float32Array.from({ length: 32 * 18 }, (_, i) => f(i));
  it('ignores a global brightness change', () => {
    const a = img((i) => (i % 32) / 32);
    const b = img((i) => (i % 32) / 32 + 0.2);
    expect(frameDiff(a, b)).toBeLessThan(1e-6);
  });
  it('flags a picture change much larger than recent motion, not ordinary movement', () => {
    expect(isCut(0.2, [0.01, 0.012, 0.009, 0.015])).toBe(true);
    expect(isCut(0.05, [0.01, 0.012, 0.009])).toBe(false);
    expect(isCut(0.12, [0.06, 0.07, 0.065])).toBe(false);
  });
});

describe('privacy network guard', () => {
  const origin = 'https://example.github.io';
  it('allows only same-origin, blob: and data: URLs', () => {
    expect(isAllowedUrl('https://example.github.io/formiq/models/x.task', origin)).toBe(true);
    expect(isAllowedUrl('./vendor/a.wasm', origin)).toBe(true);
    expect(isAllowedUrl('blob:https://example.github.io/abc', origin)).toBe(true);
    expect(isAllowedUrl('data:application/octet-stream;base64,AA==', origin)).toBe(true);
    expect(isAllowedUrl('https://odml.pa.googleapis.com/v1/log', origin)).toBe(false);
    expect(isAllowedUrl('https://storage.googleapis.com/mediapipe-models/x', origin)).toBe(false);
    expect(isAllowedUrl('http://example.github.io/', origin)).toBe(false);
  });
  it('blocks cross-origin fetch in a guarded scope', async () => {
    const calls: string[] = [];
    const scope = {
      location: { origin },
      fetch: (u: string) => { calls.push(u); return Promise.resolve(new Response('ok')); },
    } as unknown as typeof globalThis;
    installNetworkGuard(scope as never);
    await expect(scope.fetch('https://odml.pa.googleapis.com/v1/log', { method: 'POST' })).rejects.toThrow(/privacy guard/);
    await scope.fetch(`${origin}/models/a.task`);
    expect(calls).toEqual([`${origin}/models/a.task`]);
  });
});

describe('canonical share URL', () => {
  it('accepts only public https URLs with a DNS name', () => {
    expect(validCanonicalUrl('https://zihuanghuang.github.io/formiq')).toBe('https://zihuanghuang.github.io/formiq/');
    expect(validCanonicalUrl('https://formiq.example.com/')).toBe('https://formiq.example.com/');
    for (const bad of ['', 'http://formiq.example.com/', 'https://localhost:4173/', 'https://127.0.0.1/', 'https://192.168.1.5/',
      'https://[::1]/', 'https://my-mac.local/', 'https://formiq.test/', 'https://intranet/', 'https://a.example.com/?x=1', 'ftp://a.example.com/', 42, null]) {
      expect(validCanonicalUrl(bad), String(bad)).toBeNull();
    }
  });
});

describe('Mandarin voice selection', () => {
  const v = (lang: string, localService = true, name = lang) => ({ lang, localService, name, voiceURI: name, default: false }) as SpeechSynthesisVoice;
  it('prefers a local zh-CN voice, never Cantonese or network voices', () => {
    expect(pickVoice('zh', [v('zh-HK'), v('zh-CN', false, 'cloud'), v('zh-TW'), v('zh-CN', true, 'Tingting')])?.name).toBe('Tingting');
    expect(pickVoice('zh', [v('zh-HK'), v('yue-HK'), v('zh-CN', false)])).toBeNull();
    expect(pickVoice('zh', [v('zh-TW')])?.lang).toBe('zh-TW');
    expect(pickVoice('zh', [v('zh_CN')])?.lang).toBe('zh_CN');
  });
  it('reads countdown numbers as Mandarin numerals', () => {
    expect([5, 4, 3, 2, 1].map((n) => spokenNumber(n, 'zh')).join('')).toBe('五四三二一');
    expect(spokenNumber(3, 'en')).toBe('3');
  });
});

describe('translations', () => {
  it('every key exists in both languages and placeholders match', () => {
    for (const k of Object.keys(zh) as Array<keyof typeof zh>) {
      expect(en[k], k).toBeTruthy();
      const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
      expect(ph(en[k]), k).toBe(ph(zh[k]));
    }
  });
  it('Chinese UI text is Simplified Chinese (no common Traditional-only characters)', () => {
    const all = Object.values(zh).join('');
    expect(all).not.toMatch(/[們這個體們動數幾頭讓錄設確麼會應鐘檢準電後點]/);
  });
  it('fills placeholders', () => {
    expect(translate('zh', 'countHeadline', { n: 8 })).toBe('识别到 8 次完整动作');
    expect(translate('zh', 'observationSmaller', { n: 4, move: '下蹲' })).toBe('第 4 次下蹲幅度比前几次小，点此回看。');
  });
});

describe('sampling budget', () => {
  it('stays within 12–20 samples per second', () => {
    for (const s of [3, 10, 20, 30, 60, 90, 120]) {
      expect(sampleRateFor(s)).toBeGreaterThanOrEqual(12);
      expect(sampleRateFor(s)).toBeLessThanOrEqual(20);
    }
  });
});

describe('comparison time mapping', () => {
  const rep = (start: number, turn: number, end: number) => ({ start, turn, end } as Rep);
  it('aligns by start or turnaround with a fine offset', () => {
    const a = rep(2, 3, 4), b = rep(10, 11.5, 13);
    expect(compareMaps(a, b, 'start', 'elapsed', 0).aToB(2)).toBeCloseTo(10);
    expect(compareMaps(a, b, 'turn', 'elapsed', 0).aToB(3)).toBeCloseTo(11.5);
    expect(compareMaps(a, b, 'turn', 'elapsed', 0.1).aToB(3)).toBeCloseTo(11.6);
    const m = compareMaps(a, b, 'start', 'elapsed', 0.2);
    expect(m.bToA(m.aToB(3.3))).toBeCloseTo(3.3);
  });
  it('normalized progress maps start, turnaround and end onto each other', () => {
    const a = rep(2, 3, 4), b = rep(10, 11.5, 13);
    const { aToB, bToA } = compareMaps(a, b, 'start', 'normalized', 0);
    expect(aToB(2)).toBeCloseTo(10);
    expect(aToB(2.5)).toBeCloseTo(10.75);
    expect(aToB(3)).toBeCloseTo(11.5);
    expect(aToB(4)).toBeCloseTo(13);
    expect(bToA(12.25)).toBeCloseTo(3.5);
    expect(progressOf(a, 2.5)).toBeCloseTo(0.5);
    expect(progressOf(b, 12.25)).toBeCloseTo(1.5);
    expect(makeMap([0, 1], [0, 2])(3)).toBeCloseTo(4);
  });
});

describe('local history (IndexedDB)', () => {
  it('saves data only by default, keeps video only when asked, deletes and clears', async () => {
    await clearAll();
    const s = createDemoSession('squat', 'side');
    // Demo sessions are never stored.
    await expect(saveSession(s, false)).rejects.toThrow();
    const real = { ...s, id: 'real-1', source: 'import' as const, video: { blob: new Blob([new Uint8Array(1000)], { type: 'video/mp4' }), url: '', mime: 'video/mp4', hasAudio: true } };
    const r1 = await saveSession(real, false);
    expect(r1.videoSkipped).toBe(false);
    let list = await listSessions();
    expect(list).toHaveLength(1);
    expect(list[0]!.hasVideo).toBe(false);
    expect(list[0]!.result.tracked).toHaveLength(0);
    expect(list[0]!.result.counts.total).toBe(6);
    const real2 = { ...real, id: 'real-2', createdAt: real.createdAt + 1 };
    await saveSession(real2, true);
    list = await listSessions();
    expect(list.map((x) => x.id)).toEqual(['real-2', 'real-1']);
    const loaded = await loadSession('real-2');
    expect(loaded?.video?.blob.size).toBe(1000);
    expect(loaded?.result.series[0]?.smooth).toBeInstanceOf(Float64Array);
    await deleteSession('real-2');
    expect(await loadSession('real-2')).toBeNull();
    await clearAll();
    expect(await listSessions()).toHaveLength(0);
  });
});

import { missingTimes } from '../../src/pose/coverage';
import { markCuts } from '../../src/pose/sceneCut';

describe('sampling coverage after a playback pass', () => {
  it('asks for nothing when frames arrived at the target rate', () => {
    const times = Array.from({ length: 101 }, (_, k) => k * 0.05 + 0.012);
    expect(missingTimes(times, 0.05, 5)).toEqual([]);
  });
  it('fills a skipped stretch, a late start and an early stop', () => {
    const times = [0, 0.05, 0.1, 0.15, 1.0, 1.05, 1.1];
    const m = missingTimes(times, 0.05, 1.5);
    expect(m[0]).toBeCloseTo(0.2);
    expect(m.filter((t) => t > 0.15 && t < 1.0).length).toBe(16);
    expect(m.filter((t) => t > 1.1).length).toBeGreaterThan(5);
    expect(missingTimes([0.6, 0.65], 0.05, 0.65)[0]).toBe(0);
  });
  it('a background pass that captured nothing gets every target', () => {
    expect(missingTimes([], 0.1, 1).length).toBe(11);
  });
});

describe('scene cuts are marked in time order', () => {
  it('detects one hard cut among steady frames', () => {
    const a = Float32Array.from({ length: 576 }, (_, i) => (i % 32) / 32);
    const b = Float32Array.from({ length: 576 }, (_, i) => ((i * 7) % 18) / 18);
    const wobble = (x: Float32Array, k: number) => x.map((v, i) => v + ((i + k) % 5) * 0.002);
    const seq = [a, wobble(a, 1), wobble(a, 2), wobble(a, 3), b, wobble(b, 1), wobble(b, 2)];
    const marks = markCuts(seq);
    expect(marks.map((m) => m[0])).toEqual([false, false, false, false, true, false, false]);
    expect(markCuts([null, a, null, a])[3]![0]).toBe(false);
  });
});
