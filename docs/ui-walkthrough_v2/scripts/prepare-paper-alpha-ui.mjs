import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PAPER_SAMPLE_INDICES, PAPER_TRANSITION_MS, PAPER_VIDEO_FPS } from '../src/stage/paperTiming.js';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ffmpeg = process.argv[2];
if (!ffmpeg || !fs.existsSync(ffmpeg)) throw Error('Pass existing ffmpeg.exe');
const sourceDir = path.join(root, 'assets/motion/s01-s02/frames-alpha-v001');
const manifest = JSON.parse(fs.readFileSync(path.join(sourceDir, 'manifest.json'), 'utf8'));
const sourceManifestSha256 = hash(path.join(sourceDir, 'manifest.json'));
if (JSON.stringify(manifest.files.map(f => f.sourceIndex)) !== JSON.stringify(PAPER_SAMPLE_INDICES)) throw Error('Wrong alpha source mapping');
const out = path.join(root, 'assets/motion/s01-s02/ui-alpha-v001');
const finalize = process.argv.includes('--finalize-existing');
if (fs.existsSync(out)) {
  if (!finalize || fs.existsSync(path.join(out, 'manifest.json'))) throw Error('Refusing to overwrite alpha runtime');
  const actual = fs.readdirSync(out).sort();
  if (JSON.stringify(actual) !== JSON.stringify(manifest.files.map(f => f.name).sort())) throw Error('Unexpected files in incomplete runtime');
} else {
  if (finalize) throw Error('Nothing to finalize');
  fs.mkdirSync(out);
}
function hash(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
const files = [];
for (const frame of manifest.files) {
  const source = path.join(sourceDir, frame.name);
  if (hash(source) !== frame.sha256) throw Error('Alpha source changed: ' + frame.name);
  const target = path.join(out, frame.name);
  const args = ['-hide_banner', '-loglevel', 'error', '-n', '-i', source, '-vf',
    'format=gbrap,premultiply=inplace=1,scale=960:540:flags=lanczos,unpremultiply=inplace=1,format=bgra',
    '-frames:v', '1', '-c:v', 'libwebp', '-lossless', '1', '-compression_level', '6', '-pix_fmt', 'bgra', target];
  if (!finalize) {
    const result = spawnSync(ffmpeg, args, { windowsHide: true });
    if (result.status !== 0) throw Error(result.stderr?.toString() || result.error?.message);
  }
  files.push({ name: frame.name, sourceIndex: frame.sourceIndex, sourceSha256: frame.sha256,
    bytes: fs.statSync(target).size, sha256: hash(target) });
}
const totalBytes = files.reduce((n, f) => n + f.bytes, 0);
if (totalBytes > 9000000) throw Error('Alpha runtime exceeds 9 MB encoded budget');
const result = { source: 'frames-alpha-v001', sourceManifestSha256, frameCount: 33, width: 960, height: 540,
  fps: PAPER_VIDEO_FPS, durationSeconds: PAPER_TRANSITION_MS / 1000, format: 'lossless WebP RGBA; premultiplied Lanczos downsample',
  decodedRgbaBytes: 33 * 960 * 540 * 4, totalBytes, visualApproval: 'pending-user-review', files };
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ frames: files.length, totalBytes, decodedRgbaBytes: result.decodedRgbaBytes }));
