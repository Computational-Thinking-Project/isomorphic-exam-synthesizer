// Isolated product App fixture; never imported by the production entry/build.
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const root = fileURLToPath(new URL('../../../', import.meta.url));
const supabase = resolve(root, 'src/services/supabase.js');
const stub = fileURLToPath(new URL('../source/supabase.stub.js', import.meta.url));
const server = await createServer({ root, configFile: false, plugins: [react(), {
  name: 'config-native-fixture', enforce: 'pre',
  resolveId(source, importer) {
    if (importer && resolve(dirname(importer.split('?')[0]), source) === supabase) return stub;
  },
  configureServer(vite) {
    vite.middlewares.use((req, res, next) => {
      const path = (req.url || '/').split('?')[0];
      if (['/', '/login', '/dashboard'].includes(path) || /^\/session\/[^/]+\/stage[12]\/?$/.test(path)) {
        req.url = '/tests/browser/config/index.html';
      }
      next();
    });
  },
}], server: { host: '127.0.0.1', port: 3018, strictPort: true } });
await server.listen(); server.printUrls();
