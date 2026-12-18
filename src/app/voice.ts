/**
 * Spoken Mandarin (and English) prompts through the platform's speech synthesiser.
 * Only on-device voices (voice.localService) are used, so no text leaves the phone.
 * Cantonese (zh-HK / yue) voices are excluded for Mandarin.
 */
import type { Lang } from '../i18n';

let cachedVoices: SpeechSynthesisVoice[] = [];

function synth(): SpeechSynthesis | null {
  return typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
}

export function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  const s = synth();
  if (!s) return Promise.resolve([]);
  const now = s.getVoices();
  if (now.length) { cachedVoices = now; return Promise.resolve(now); }
  return new Promise((resolve) => {
    const done = () => { cachedVoices = s.getVoices(); resolve(cachedVoices); };
    s.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, 1200);
  });
}

export function pickVoice(lang: Lang, voices: SpeechSynthesisVoice[] = cachedVoices): SpeechSynthesisVoice | null {
  const local = voices.filter((v) => v.localService);
  const norm = (v: SpeechSynthesisVoice) => v.lang.replace('_', '-').toLowerCase();
  if (lang === 'zh') {
    const mandarin = local.filter((v) => {
      const l = norm(v);
      return (l.startsWith('zh') || l.startsWith('cmn')) && !l.includes('hk') && !l.includes('yue');
    });
    const rank = (v: SpeechSynthesisVoice) => {
      const l = norm(v);
      if (l === 'zh-cn' || l.startsWith('zh-hans') || l.startsWith('cmn-hans')) return 0;
      if (l.startsWith('zh-cn')) return 1;
      if (l === 'zh') return 2;
      return 3; // zh-TW etc. still speak Mandarin
    };
    return mandarin.sort((a, b) => rank(a) - rank(b))[0] ?? null;
  }
  return local.find((v) => norm(v).startsWith('en-gb')) ?? local.find((v) => norm(v).startsWith('en')) ?? null;
}

export function canSpeak(lang: Lang): boolean {
  return !!synth() && !!pickVoice(lang);
}

export function speak(text: string, lang: Lang, opts: { rate?: number; interrupt?: boolean } = {}): void {
  const s = synth();
  const voice = pickVoice(lang);
  if (!s || !voice) return;
  if (opts.interrupt !== false) s.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = opts.rate ?? (lang === 'zh' ? 0.92 : 0.95);
  s.speak(u);
}

export function stopSpeaking(): void {
  synth()?.cancel();
}

const ZH_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
/** Spoken countdown number. Mandarin numerals read more clearly than digits on some voices. */
export function spokenNumber(n: number, lang: Lang): string {
  if (lang === 'zh' && n >= 0 && n <= 10) return ZH_DIGITS[n] ?? String(n);
  return String(n);
}
