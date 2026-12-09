// Private local test server: never imported by the product entry or production build.
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const supabase = resolve(root, 'src/services/supabase.js');
const stub = fileURLToPath(new URL('./supabase.stub.js', import.meta.url));
const server = await createServer({
  root,
  configFile: false,
  plugins: [react(), {
    name: 'source-browser-fixture',
    enforce: 'pre',
    resolveId(source, importer) {
      if (importer && resolve(dirname(importer.split('?')[0]), source) === supabase) return stub;
    },
    configureServer(vite) {
      vite.middlewares.use((req, _res, next) => {
        const cleanUrl = (req.url || '/').split('?')[0];
        if (['/', '/login', '/dashboard'].includes(cleanUrl) || /^\/session\/[^/]+\/stage1\/?$/i.test(cleanUrl)) {
          req.url = '/tests/browser/source/index.html';
        }
        next();
      });
    },
  }],
  server: { host: '127.0.0.1', port: 3017, strictPort: true },
});
await server.listen();
server.printUrls();
