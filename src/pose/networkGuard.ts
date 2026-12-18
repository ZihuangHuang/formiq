/**
 * Privacy guard: only same-origin, blob: and data: requests may leave this context.
 * MediaPipe Tasks 1.x contains a usage logger that POSTs to a Google endpoint every
 * 60 s; there is no public switch to disable it, so inference contexts are sandboxed.
 */
type Scope = typeof globalThis & { fetch: typeof fetch; XMLHttpRequest?: typeof XMLHttpRequest; navigator?: Navigator };

export function isAllowedUrl(input: string | URL, origin: string): boolean {
  try {
    const u = new URL(String(input), origin);
    return u.protocol === 'blob:' || u.protocol === 'data:' || u.origin === origin;
  } catch {
    return false;
  }
}

export function installNetworkGuard(scope: Scope = globalThis as Scope): void {
  const marker = '__formiqGuard';
  if ((scope as unknown as Record<string, unknown>)[marker]) return;
  (scope as unknown as Record<string, unknown>)[marker] = true;
  const origin = scope.location?.origin ?? '';
  const realFetch = scope.fetch?.bind(scope);
  if (realFetch) {
    scope.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' || input instanceof URL ? String(input) : input.url;
      if (!isAllowedUrl(url, origin)) return Promise.reject(new TypeError('Blocked by FormIQ privacy guard'));
      return realFetch(input, init);
    }) as typeof fetch;
  }
  const XHR = scope.XMLHttpRequest;
  if (XHR) {
    const open = XHR.prototype.open;
    XHR.prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
      if (!isAllowedUrl(url, origin)) throw new TypeError('Blocked by FormIQ privacy guard');
      return (open as (...a: unknown[]) => void).call(this, method, url, ...rest);
    } as typeof XHR.prototype.open;
  }
  const nav = scope.navigator as (Navigator & { sendBeacon?: (u: string | URL, d?: unknown) => boolean }) | undefined;
  if (nav && typeof nav.sendBeacon === 'function') {
    const beacon = nav.sendBeacon.bind(nav);
    try {
      Object.defineProperty(nav, 'sendBeacon', {
        configurable: true,
        value: (u: string | URL, d?: BodyInit | null) => (isAllowedUrl(u, origin) ? beacon(u, d) : false),
      });
    } catch {
      /* non-configurable in this browser: CSP still applies in documents */
    }
  }
}
