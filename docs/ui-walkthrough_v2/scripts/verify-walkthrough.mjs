import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { PAPER_TRANSITION_MS, PAPER_VIDEO_FPS, PAPER_VIDEO_FRAMES, PAPER_SAMPLE_INDICES } from '../src/stage/paperTiming.js';
import { SOURCE_PAPER_INDICES, SOURCE_PAPER_TIMESTAMPS, SOURCE_PAPER_CROP, SOURCE_PAPER_DURATION_MS } from '../src/stage/sourcePaperTiming.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const REQUIRED_ASSETS = [
  'assets/motion/s02-s03/ui-alpha-v004/manifest.json',
  ...SOURCE_PAPER_INDICES.map(n => `assets/motion/s02-s03/ui-alpha-v004/frame-${String(n).padStart(4, '0')}.webp`),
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

for (const retired of ['PAPER_FOLD_STUDY.html', 'src/studies/paper-fold',
  'assets/motion/s01-s02/ui-v003']) {
  if (fs.existsSync(path.join(rootDir, retired))) {
    console.error(`FAIL: Retired element remains: ${retired}`); failed = true;
  }
}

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
  const retired = JSON.parse(fs.readFileSync(path.join(rootDir,
    'reviews/asset-prune-20261129/retired-ui-v003-manifest.json'), 'utf8'));
  const retiredPosters = new Set(retired.files.filter(file => file.name.endsWith('.webp')).map(file => file.sha256));
  const inlineWebpHashes = new Set();
  for (const match of preview.matchAll(/data:image\/webp;base64,([A-Za-z0-9+/=]+)/g)) {
    const hash = crypto.createHash('sha256').update(Buffer.from(match[1], 'base64')).digest('hex');
    inlineWebpHashes.add(hash);
    if (retiredPosters.has(hash)) { console.error('FAIL: Opaque legacy poster still embedded'); failed = true; }
  }
  const newDir = path.join(rootDir, 'assets/motion/s02-s03/ui-alpha-v004');
  const newSourceDir = path.join(rootDir, 'assets/motion/s02-s03/frames-alpha-v001');
  const newManifest = JSON.parse(fs.readFileSync(path.join(newDir, 'manifest.json')));
  const newSourceBytes = fs.readFileSync(path.join(newSourceDir, 'manifest.json'));
  const newSource = JSON.parse(newSourceBytes);
  const eq = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  if (newManifest.frameCount !== SOURCE_PAPER_INDICES.length || newManifest.durationMs !== SOURCE_PAPER_DURATION_MS ||
      newManifest.width !== 1440 || newManifest.height !== 350 || !eq(newManifest.crop, SOURCE_PAPER_CROP) ||
      !eq(newManifest.timestamps, SOURCE_PAPER_TIMESTAMPS) ||
      !eq(newManifest.files.map(f => f.sourceIndex), SOURCE_PAPER_INDICES) ||
      !eq(newManifest.files.map(f => f.atMs), SOURCE_PAPER_TIMESTAMPS) ||
      newManifest.decodedRgbaBytes !== SOURCE_PAPER_INDICES.length*1440*350*4 ||
      // Dense rolling adds41real source crops; bounded encoded packet11MB.
      newManifest.totalBytes > 11000000 ||
      newManifest.totalBytes !== newManifest.files.reduce((total, file) => total + file.bytes, 0) ||
      crypto.createHash('sha256').update(newSourceBytes).digest('hex') !== newManifest.sourceManifestSha256) {
    console.error('FAIL: S02/S03 sequence, crop, timestamps or source manifest mismatch'); failed = true;
  }
  for (const frame of newManifest.files) {
    const source = newSource.frames.find(f => f.index === frame.sourceIndex);
    const bytes = fs.readFileSync(path.join(newDir, frame.name));
    const sourceBytes = fs.readFileSync(path.join(newSourceDir, frame.name));
    const hash = crypto.createHash('sha256').update(bytes).digest('hex');
    if (!source || source.sha256 !== frame.sourceSha256 ||
        crypto.createHash('sha256').update(sourceBytes).digest('hex') !== frame.sourceSha256 ||
        hash !== frame.sha256 || bytes.length !== frame.bytes || !inlineWebpHashes.has(hash)) {
      console.error(`FAIL: S02/S03 source or embedded frame mismatch ${frame.name}`); failed = true;
    }
  }
  if (newSource.frames.some(frame => inlineWebpHashes.has(frame.sha256))) {
    console.error('FAIL: Full 300-frame S02/S03 source must not be embedded'); failed = true;
  }
  console.log(`Checked${SOURCE_PAPER_INDICES.length}source-registered S02/S03 frames, per-pose timestamps and${SOURCE_PAPER_DURATION_MS}ms deadline.`);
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

if (failed) {
  process.exit(1);
}
console.log(`ALL VERIFICATION CHECKS PASSED (${REQUIRED_ASSETS.length} local assets, original paper artwork, no Blender runtime/models, 0 middle dots, 0 functional-screen italics, 0 temporary URLs, valid PREVIEW.html).`);
