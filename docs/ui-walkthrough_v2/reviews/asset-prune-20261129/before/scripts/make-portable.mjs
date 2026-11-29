import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { buildPaperStudy } from './make-paper-study.mjs';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const viteBin = path.resolve(rootDir, '../../frontend/node_modules/vite/bin/vite.js');

console.log('Building Vite bundle for ui-walkthrough_v2...');
execFileSync(process.execPath, [viteBin, 'build', '--config', path.join(rootDir, 'vite.config.mjs')], {
  cwd: rootDir,
  stdio: 'inherit',
});

const distFiles = fs.readdirSync(distDir);
const jsFile = distFiles.find((f) => f.endsWith('.js'));
const cssFiles = distFiles.filter((f) => f.endsWith('.css'));

if (!jsFile) {
  throw new Error(`Missing built JS bundle in ${distDir}: found ${distFiles.join(', ')}`);
}

const cssContent = cssFiles.map((f) => fs.readFileSync(path.join(distDir, f), 'utf8')).join('\n');
const jsContent = fs.readFileSync(path.join(distDir, jsFile), 'utf8').replace(/<\/script>/gi, '<\\/script>');

const html = `<!doctype html>
<html lang="vi">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>exam mirror — Paper Atelier Interactive Preview (S00 đến S05)</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@1,6..72,700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
      rel="stylesheet"
    />
    <style>
${cssContent}
    </style>
  </head>
  <body>
    <div id="root"></div>
    <script>
${jsContent}
    </script>
  </body>
</html>
`;

const previewPath = path.join(rootDir, 'PREVIEW.html');
fs.writeFileSync(previewPath, html, 'utf8');

const buf = fs.readFileSync(previewPath);
const sha256 = crypto.createHash('sha256').update(buf).digest('hex');

fs.rmSync(distDir, { recursive: true, force: true });

console.log(`BUILT PREVIEW.html: bytes=${buf.length} sha256=${sha256}`);
await buildPaperStudy();
