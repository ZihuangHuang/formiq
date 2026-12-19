/* FormIQ service worker — generated at build time. Caches only the versioned app shell
 * and the model/runtime files. It never caches user media (blob: URLs never pass here),
 * never caches POST requests and never contacts other origins. */
const VERSION = __VERSION__;
const SHELL = __SHELL__;
const MODELS = __MODELS__;
/** Exact byte size of each model/runtime file: a copy of any other size is never cached. */
const MODEL_SIZES = __MODEL_SIZES__;
const SHELL_CACHE = `formiq-shell-${VERSION}`;
const MODEL_CACHE = 'formiq-models-v1';

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await cache.addAll(SHELL);
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const keepModels = new Set(MODELS.map((m) => new URL(m, self.registration.scope).href));
    await Promise.all(keys.filter((k) => k.startsWith('formiq-shell-') && k !== SHELL_CACHE).map((k) => caches.delete(k)));
    // Drop model files from older app versions (paths are versioned).
    const mc = await caches.open(MODEL_CACHE);
    for (const req of await mc.keys()) if (!keepModels.has(req.url)) await mc.delete(req);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const scope = new URL(self.registration.scope);
  const rel = url.pathname.startsWith(scope.pathname) ? url.pathname.slice(scope.pathname.length) : null;
  if (rel === null) return;

  // Model + WASM: cache after a complete, successful download; serve from cache afterwards.
  if (MODELS.includes(rel)) {
    event.respondWith((async () => {
      const cache = await caches.open(MODEL_CACHE);
      const hit = await cache.match(req, { ignoreSearch: true, ignoreVary: true });
      if (hit) {
        const len = Number(hit.headers.get('content-length'));
        if (!len || len === MODEL_SIZES[rel]) return hit;
        await cache.delete(req, { ignoreSearch: true, ignoreVary: true });
      }
      const res = await fetch(req);
      if (res.ok && res.status === 200) {
        const copy = res.clone();
        // Store only when the whole body arrived (interrupted downloads are not cached).
        copy.arrayBuffer().then((buf) => {
          if (buf.byteLength === MODEL_SIZES[rel]) {
            return cache.put(req, new Response(buf, { status: 200, headers: { 'content-type': res.headers.get('content-type') || 'application/octet-stream' } }));
          }
        }).catch(() => undefined);
      }
      return res;
    })());
    return;
  }

  // Configuration: network first so a redeployed public URL is picked up.
  if (rel === 'app-config.json' || rel === 'version.json') {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      try {
        const res = await fetch(req, { cache: 'no-store' });
        if (res.ok) await cache.put(new URL(rel, self.registration.scope).href, res.clone());
        return res;
      } catch (e) {
        const hit = await cache.match(new URL(rel, self.registration.scope).href, { ignoreVary: true });
        if (hit) return hit;
        throw e;
      }
    })());
    return;
  }

  // Navigations and shell assets: cache first, fall back to network, then to the cached index.
  event.respondWith((async () => {
    const cache = await caches.open(SHELL_CACHE);
    const hit = await cache.match(req, { ignoreSearch: req.mode === 'navigate', ignoreVary: true });
    if (hit) return hit;
    try {
      return await fetch(req);
    } catch (e) {
      if (req.mode === 'navigate') {
        const index = await cache.match('./', { ignoreVary: true });
        if (index) return index;
      }
      throw e;
    }
  })());
});
