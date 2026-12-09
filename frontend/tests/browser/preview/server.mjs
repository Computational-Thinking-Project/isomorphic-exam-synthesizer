import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
process.chdir(root);
const server = await createServer({
  root,
  configFile: false,
  plugins: [
    react(),
    {
      name: 'preview-native-fixture',
      configureServer(vite) {
        vite.middlewares.use((req, _res, next) => {
          const path = (req.url || '/').split('?')[0];
          if (
            path === '/' ||
            path === '/dashboard' ||
            /^\/session\/[^/]+\/(stage[23](\/preview)?|export)\/?$/.test(path) ||
            /^\/bank\/[^/]+\/?$/.test(path)
          ) {
            req.url = '/tests/browser/preview/index.html';
          }
          next();
        });
      },
    },
  ],
  server: { host: '127.0.0.1', port: 3021, strictPort: true },
});
await server.listen();
server.printUrls();
