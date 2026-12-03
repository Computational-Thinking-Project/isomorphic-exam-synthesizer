import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const frontendPkgUrl = new URL('../../frontend/package.json', import.meta.url);
const requireFromFrontend = createRequire(frontendPkgUrl);
const { defineConfig } = requireFromFrontend('vite');
const react = requireFromFrontend('@vitejs/plugin-react');
const tailwindcss = requireFromFrontend('tailwindcss');
const autoprefixer = requireFromFrontend('autoprefixer');

const frontendNodeModules = path.resolve(__dirname, '../../frontend/node_modules');

export default defineConfig({
  root: __dirname,
  base: './',
  plugins: [react(), {
    name: 'config-motion-portable-tokens',
    apply: 'build',
    enforce: 'pre',
    load(id) {
      const normalized = id.replace(/\\/g, '/');
      if(normalized.endsWith('/assets/motion/s05-s06/ui-video-v001/motion.mp4?url'))
        return 'export default "__EM_S05_VIDEO__";';
      const s05Poster = normalized.match(/\/assets\/motion\/s05-s06\/ui-video-v001\/(poster-(?:start|still)\.webp)\?url$/);
      if(s05Poster) return `export default "__EM_S05_POSTER_${s05Poster[1]}__";`;
      if(normalized.endsWith('/assets/motion/s03-s04/ui-video-v002/motion.mp4?url'))
        return 'export default "__EM_CONFIG_VIDEO__";';
      const match = normalized.match(/\/assets\/motion\/s03-s04\/ui-v001\/(pose-\d{4}\.webp)\?url$/);
      if (match) return `export default "__EM_CONFIG_FRAME_${match[1]}__";`;
    },
  }],
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: [
      { find: 'react/jsx-runtime', replacement: path.join(frontendNodeModules, 'react/jsx-runtime.js') },
      { find: 'react/jsx-dev-runtime', replacement: path.join(frontendNodeModules, 'react/jsx-dev-runtime.js') },
      { find: 'react-dom/client', replacement: path.join(frontendNodeModules, 'react-dom/client.js') },
      { find: /^react$/, replacement: path.join(frontendNodeModules, 'react/index.js') },
      { find: /^react-dom$/, replacement: path.join(frontendNodeModules, 'react-dom/index.js') },
      { find: 'lucide-react', replacement: path.join(frontendNodeModules, 'lucide-react') },
    ],
  },
  css: {
    postcss: {
      plugins: [
        tailwindcss({
          content: [
            path.join(__dirname, 'app.html'),
            path.join(__dirname, 'src/**/*.{js,jsx}'),
            // The isolated mesh study has its own stylesheet and portable build.
            `!${path.join(__dirname, 'src/studies/**/*').replace(/\\/g, '/')}`,
          ],
          theme: {
            extend: {
              fontFamily: {
                sans: ['Plus Jakarta Sans', 'Segoe UI', 'system-ui', 'sans-serif'],
                editorial: ['Newsreader', 'Georgia', 'serif'],
              },
            },
          },
        }),
        autoprefixer(),
      ],
    },
  },
  build: {
    outDir: path.join(__dirname, 'dist'),
    emptyOutDir: true,
    assetsInlineLimit: 15000000,
    cssCodeSplit: false,
    rollupOptions: {
      input: path.join(__dirname, 'app.html'),
      output: {
        format: 'iife',
        inlineDynamicImports: true,
        entryFileNames: 'bundle.js',
        assetFileNames: 'bundle.[ext]',
      },
    },
  },
});
