/**
 * Runtime configuration (public/app-config.json), editable after build so the same
 * static bundle can be hosted anywhere. The canonical URL is what the share sheet hands out.
 */
export interface AppConfig {
  canonicalUrl: string | null;
}

let pending: Promise<AppConfig> | null = null;

export function loadConfig(): Promise<AppConfig> {
  pending ??= (async () => {
    try {
      const res = await fetch(new URL('app-config.json', document.baseURI), { cache: 'no-cache' });
      if (!res.ok) return { canonicalUrl: null };
      const json = (await res.json()) as { canonicalUrl?: unknown };
      return { canonicalUrl: validCanonicalUrl(json.canonicalUrl) };
    } catch {
      return { canonicalUrl: null };
    }
  })();
  return pending;
}

const PRIVATE_HOST = /^(localhost|.*\.local|.*\.localhost|.*\.test|.*\.internal|.*\.lan|.*\.home\.arpa)$/i;

/** Only a public https:// URL with a DNS name may be shared — never localhost, a LAN or a bare IP. */
export function validCanonicalUrl(v: unknown): string | null {
  if (typeof v !== 'string' || !v.trim()) return null;
  let u: URL;
  try { u = new URL(v.trim()); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  const host = u.hostname;
  if (PRIVATE_HOST.test(host)) return null;
  if (/^[\d.]+$/.test(host) || host.includes(':') || host.startsWith('[')) return null; // IPv4 / IPv6 literals
  if (!host.includes('.')) return null;
  if (u.username || u.password || u.search || u.hash) return null;
  if (!u.pathname.endsWith('/')) u.pathname += '/';
  return u.href;
}

export const isWeChat = () => typeof navigator !== 'undefined' && /MicroMessenger/i.test(navigator.userAgent);
export const isIOS = () =>
  typeof navigator !== 'undefined' && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
export const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
