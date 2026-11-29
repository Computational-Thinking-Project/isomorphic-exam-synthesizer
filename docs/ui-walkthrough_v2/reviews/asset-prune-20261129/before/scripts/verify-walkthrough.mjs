import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { PAPER_TRANSITION_MS, PAPER_VIDEO_FPS, PAPER_VIDEO_FRAMES, PAPER_SAMPLE_INDICES } from '../src/stage/paperTiming.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const REQUIRED_ASSETS = [
  'assets/motion/s01-s02/ui-alpha-v001/manifest.json',
  'assets/motion/s01-s02/frames-alpha-v001/frame-0000.webp',
  ...PAPER_SAMPLE_INDICES.map(index => `assets/motion/s01-s02/ui-alpha-v001/frame-${String(index).padStart(4, '0')}.webp`),
  'assets/brand/logo-exam-mirror.png',
  'assets/s00-s02/s00-paper-spiral.png',
  'assets/s00-s02/s02-pleated-accordion-fan.png',
  'assets/s03/s03-prism-and-ribbon.png',
  'assets/s03/brass-paperclip-3d.svg',
  'assets/s04/s04-brass-101-cluster.png',
  'assets/s04/s04-fanning-exam-ribbons.png',
  'assets/s05/s05-brass-roller-loupe.png',
  'assets/s05/s05-bottom-action-ribbon.png',
  'assets/s05/dial-3d-starter.png',
  'assets/s05/dial-3d-streaming.png',
  'assets/s05/dial-3d-complete.png',
  'assets/s05/dial-3d-partial.png',
];

let failed = false;

for (const rel of REQUIRED_ASSETS) {
  const full = path.join(rootDir, rel);
  if (!fs.existsSync(full)) {
    console.error(`FAIL: Missing asset ${rel}`);
    failed = true;
    continue;
  }
  const bytes = fs.readFileSync(full);
  if (bytes.length < 100) {
    console.error(`FAIL: Empty or truncated asset ${rel} (${bytes.length} bytes)`);
    failed = true;
  }
}

function walkFiles(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results = [];
  for (const e of entries) {
    if (e.name === 'node_modules' || e.name === 'dist') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) results.push(...walkFiles(p));
    else results.push(p);
  }
  return results;
}

const files = walkFiles(rootDir);
for (const file of files) {
  if (/\.(?:blend\d*|glb|gltf)$/i.test(file)) {
    console.error(`FAIL: Retired Blender model remains in the walkthrough: ${path.relative(rootDir, file)}`);
    failed = true;
  }
}

const textFiles = files.filter(
  (p) => /\.(js|jsx|mjs|css|html|md|json)$/i.test(p) && !p.endsWith('package-lock.json'),
);

for (const file of textFiles) {
  const rel = path.relative(rootDir, file);
  const content = fs.readFileSync(file, 'utf8');
  if ((rel.startsWith(`src${path.sep}`) || rel === 'vite.config.mjs') &&
      /assets[\\/]blender|PersistentPaper|createBlenderPaperRenderer|paper3d|paper-glb-inline|paper-inline|stage[\\/]paper[\\/]/.test(content)) {
    console.error(`FAIL: Retired Blender runtime reference in ${rel}`);
    failed = true;
  }
  if (content.includes('\u00B7')) {
    console.error(`FAIL: Found middle dot (U+00B7) in ${rel}`);
    failed = true;
  }
  if (/figma\.com\/api\/mcp\/asset/i.test(content)) {
    console.error(`FAIL: Found temporary Figma asset URL in ${rel}`);
    failed = true;
  }
  if (/src[\\/]screens[\\/]S0[3-8]/.test(rel) && /\bitalic\b|font-style\s*:\s*italic|<(?:em|i)\b/i.test(content)) {
    console.error(`FAIL: Found italic styling in functional screen ${rel}`);
    failed = true;
  }
}

const previewPath = path.join(rootDir, 'PREVIEW.html');
if (!fs.existsSync(previewPath)) {
  console.error('FAIL: Missing PREVIEW.html');
  failed = true;
} else {
  const preview = fs.readFileSync(previewPath, 'utf8');
  const dataPngMatches = preview.match(/data:image\/png;base64,[A-Za-z0-9+/=]{100,}/g) || [];
  if (dataPngMatches.length < 12) {
    console.error(`FAIL: Expected at least 12 embedded PNG payloads in PREVIEW.html, found ${dataPngMatches.length}`);
    failed = true;
  } else {
    console.log(`PASS: Embedded PNG data URIs in PREVIEW.html = ${dataPngMatches.length}`);
  }

  if (/data:model\/gltf-binary|createBlenderPaperRenderer|persistent-paper-layer|paper3d/.test(preview)) {
    console.error('FAIL: PREVIEW must not contain the retired Blender runtime or embedded GLB');
    failed = true;
  } else console.log('PASS: PREVIEW contains no Blender runtime or embedded GLB.');
  for (const name of ['s00-paper-spiral.png', 's02-pleated-accordion-fan.png']) {
    const png = fs.readFileSync(path.join(rootDir, 'assets/s00-s02', name));
    if (png[25] !== 6 || !preview.includes(png.toString('base64'))) {
      console.error(`FAIL: Missing original RGBA paper artwork ${name}`); failed = true;
    }
  }
  const mediaDir = path.join(rootDir, 'assets/motion/s01-s02/ui-alpha-v001');
  const media = JSON.parse(fs.readFileSync(path.join(mediaDir, 'manifest.json'), 'utf8'));
  if (media.source !== 'frames-alpha-v001' || media.frameCount !== PAPER_VIDEO_FRAMES || media.width !== 960 || media.height !== 540 ||
      media.fps !== PAPER_VIDEO_FPS || media.durationSeconds !== PAPER_TRANSITION_MS / 1000 ||
      JSON.stringify(media.files.map(file => file.sourceIndex)) !== JSON.stringify(PAPER_SAMPLE_INDICES)) {
    console.error('FAIL: Expected all 33 ordered alpha frames, 960x540 over 1.1 seconds.'); failed = true;
  }
  const sourceDir = path.join(rootDir, 'assets/motion/s01-s02/frames-alpha-v001');
  const sourceBytes = fs.readFileSync(path.join(sourceDir, 'manifest.json'));
  const sourceManifest = JSON.parse(sourceBytes);
  if (!preview.includes(fs.readFileSync(path.join(sourceDir, 'frame-0000.webp')).toString('base64'))) {
    console.error('FAIL: Full-resolution shared S00/S01 alpha endpoint missing.'); failed = true;
  }
  if (crypto.createHash('sha256').update(sourceBytes).digest('hex') !== media.sourceManifestSha256) {
    console.error('FAIL: Full-resolution alpha source manifest changed.'); failed = true;
  }
  for (const file of media.files) {
    const source = sourceManifest.files.find(row => row.sourceIndex === file.sourceIndex);
    const sourceBytes = fs.readFileSync(path.join(sourceDir, file.name));
    if (!source || source.name !== file.name || source.sha256 !== file.sourceSha256 ||
        crypto.createHash('sha256').update(sourceBytes).digest('hex') !== file.sourceSha256) {
      console.error(`FAIL: Alpha source provenance mismatch: ${file.name}`); failed = true;
    }
    const bytes = fs.readFileSync(path.join(mediaDir, file.name));
    const hash = crypto.createHash('sha256').update(bytes).digest('hex');
    if (hash !== file.sha256 || bytes.length !== file.bytes || !preview.includes(bytes.toString('base64'))) {
      console.error(`FAIL: Missing or changed inline paper media ${file.name}`); failed = true;
    }
  }
  if (preview.includes('data:video/mp4;base64,') || media.files.reduce((n, file) => n + file.bytes, 0) > 9000000 ||
      media.decodedRgbaBytes !== 33 * 960 * 540 * 4) {
    console.error('FAIL: Expected alpha frames below 9 MB, correct decoded size, and no opaque MP4.'); failed = true;
  } else console.log('PASS: All 33 alpha frames and endpoint poses embedded with verified hashes; no opaque MP4.');
  for (const name of ['start.webp', 'end.webp']) {
    const old = fs.readFileSync(path.join(rootDir, 'assets/motion/s01-s02/ui-v003', name));
    if (preview.includes(old.toString('base64'))) {
      console.error(`FAIL: Opaque legacy poster still embedded: ${name}`); failed = true;
    }
  }
  if (/<script[^>]+src=|<script[^>]+type=["']module/i.test(preview)) {
    console.error('FAIL: PREVIEW must not require an external/module script'); failed = true;
  }

  const scriptMatch = preview.match(/<script>([\s\S]*)<\/script>/);
  if (!scriptMatch) {
    console.error('FAIL: Could not locate inline <script> in PREVIEW.html');
    failed = true;
  } else {
    try {
      new Function(scriptMatch[1]);
      console.log('PASS: Inline PREVIEW.html JavaScript syntax verified cleanly.');
    } catch (err) {
      console.error('FAIL: Invalid JavaScript syntax in PREVIEW.html:', err);
      failed = true;
    }
  }
}

const studyPath = path.join(rootDir, 'PAPER_FOLD_STUDY.html');
if (!fs.existsSync(studyPath)) {
  console.error('FAIL: Missing PAPER_FOLD_STUDY.html');
  failed = true;
} else {
  const study = fs.readFileSync(studyPath, 'utf8');
  const script = study.match(/<script>([\s\S]*)<\/script>/);
  try {
    if (!script) throw new Error('No inline study script');
    new Function(script[1]);
    if ((study.match(/data:image\/png;base64,/g) || []).length !== 2) throw new Error('Expected two embedded reference PNGs');
    if (/<script[^>]+src=|<script[^>]+type=["']module/i.test(study)) throw new Error('Study must run without a module server');
    console.log('PASS: Portable paper study syntax and two embedded references verified. WebGL rendering is not tested here.');
  } catch (error) {
    console.error('FAIL: Invalid portable paper study:', error.message);
    failed = true;
  }
}

if (failed) {
  process.exit(1);
}
console.log(`ALL VERIFICATION CHECKS PASSED (${REQUIRED_ASSETS.length} local assets, original paper artwork, no Blender runtime/models, 0 middle dots, 0 functional-screen italics, 0 temporary URLs, valid PREVIEW.html).`);
