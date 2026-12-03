// Isolated product App fixture; never imported by the production entry/build.
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const root = fileURLToPath(new URL('../../../', import.meta.url));
const supabase = resolve(root, 'src/services/supabase.js');
const stub = fileURLToPath(new URL('../source/supabase.stub.js', import.meta.url));
let delayedMedia = false;
const server = await createServer({ root, configFile: false, plugins: [react(), {
  name: 'config-native-fixture', enforce: 'pre',
  resolveId(source, importer) {
    if (importer && resolve(dirname(importer.split('?')[0]), source) === supabase) return stub;
  },
  configureServer(vite) {
    vite.middlewares.use((req, res, next) => {
      const path = (req.url || '/').split('?')[0];
      if (/\/assets\/exam-mirror\/s03-s04\/.*\.(mp4|webp)$/.test(path) && !req.url.includes('?import')) {
        const started = Date.now();
        res.on('finish', () => console.log('[fixture-media]', JSON.stringify({ path, status: res.statusCode,
          range: req.headers.range ?? null, contentType: res.getHeader('content-type'), elapsedMs: Date.now() - started })));
        if (delayedMedia) { setTimeout(next, 900); return; }
      }
      if (['/', '/login', '/dashboard'].includes(path) || /^\/session\/[^/]+\/stage[12]\/?$/.test(path)) {
        delayedMedia = new URL(req.url, 'http://127.0.0.1').searchParams.get('media') === 'late';
        req.url = '/tests/browser/config/index.html';
      }
      next();
    });
  },
}], server: { host: '127.0.0.1', port: 3018, strictPort: true } });
await server.listen(); server.printUrls();
