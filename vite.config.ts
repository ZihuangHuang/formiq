import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

/** Generate dist/sw.js with the exact app-shell file list and a content hash version. */
function serviceWorker(): Plugin {
  let outDir = 'dist';
  return {
    name: 'formiq-service-worker',
    apply: 'build',
    configResolved(c) { outDir = c.build.outDir; },
    closeBundle() {
      const files: string[] = [];
      const walk = (d: string) => {
        for (const f of readdirSync(d)) {
          const p = join(d, f);
          if (statSync(p).isDirectory()) walk(p);
          else files.push(relative(outDir, p).split(sep).join('/'));
        }
      };
      walk(outDir);
      const isModel = (f: string) => f.startsWith('vendor/') || f.startsWith('models/');
      const shell = files.filter((f) => !isModel(f) && f !== 'sw.js' && !f.endsWith('.map') && f !== 'app-config.json' && f !== 'LICENSES.txt' && !f.startsWith('guide/'));
      const models = files.filter(isModel);
      const hash = createHash('sha256');
      for (const f of [...shell, ...models].sort()) hash.update(f).update(readFileSync(join(outDir, f)));
      const version = `${pkg.version}-${hash.digest('hex').slice(0, 12)}`;
      const tpl = readFileSync(new URL('./scripts/sw-template.js', import.meta.url), 'utf8');
      const sw = tpl
        .replace('__VERSION__', JSON.stringify(version))
        .replace('__SHELL__', JSON.stringify(['./', ...shell.filter((f) => f !== 'index.html')]))
        .replace('__MODELS__', JSON.stringify(models))
        .replace('__MODEL_SIZES__', JSON.stringify(Object.fromEntries(models.map((f) => [f, statSync(join(outDir, f)).size]))));
      writeFileSync(join(outDir, 'sw.js'), sw);
      writeFileSync(join(outDir, 'version.json'), JSON.stringify({ version }) + '\n');
    },
  };
}

/**
 * Strict Content-Security-Policy for the production build (dev keeps Vite's inline HMR preamble).
 * connect-src 'self' blocks any request to another origin, including telemetry from bundled libraries.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' blob: 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "connect-src 'self' blob: data:",
  "img-src 'self' blob: data:",
  "media-src 'self' blob: mediastream:",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

function csp(): Plugin {
  return {
    name: 'formiq-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace('<meta charset="utf-8" />', `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`);
    },
  };
}

export default defineConfig({
  // Relative base: the same build works at a domain root or any sub-path (e.g. /formiq/).
  base: './',
  plugins: [react(), csp(), serviceWorker()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  worker: { format: 'iife' },
  build: {
    target: ['es2020', 'safari15', 'chrome90', 'firefox90'],
    sourcemap: false,
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1200,
  },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
});
