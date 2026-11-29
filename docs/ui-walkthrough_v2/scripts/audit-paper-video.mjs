import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ffmpeg = process.argv[2];
if (!ffmpeg || !fs.existsSync(ffmpeg)) throw new Error('Pass the existing ffmpeg.exe path as the first argument.');
const source = path.join(root, 'assets/motion/s01-s02/frames-v001');
const output = path.join(root, 'reviews/paper-video-curation-20261128');
const names = fs.readdirSync(source).filter(name => /^frame-\d{4}\.webp$/.test(name)).sort();
if (names.length !== 300 || names.some((name, i) => name !== `frame-${String(i).padStart(4, '0')}.webp`)) {
  throw new Error('Expected a complete, ordered 0000..0299 source sequence.');
}
fs.mkdirSync(output, { recursive: true });
const sourceFiles = names.map(name => {
  const bytes = fs.readFileSync(path.join(source, name));
  return { name, bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
});

// Analysis only: downsample in memory; never rewrite the source image files.
const width = 96, height = 54, stride = width * height * 3;
const decoded = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-framerate', '30',
  '-start_number', '0', '-i', path.join(source, 'frame-%04d.webp'),
  '-vf', `scale=${width}:${height}`, '-frames:v', String(names.length),
  '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'], { maxBuffer: 32 * 1024 * 1024 });
if (decoded.status !== 0) throw new Error(decoded.stderr?.toString() || decoded.error?.message || 'FFmpeg analysis failed.');
if (decoded.stdout.length !== names.length * stride) throw new Error('Unexpected decoded frame count.');
const metrics = names.map((name, i) => {
  const frame = decoded.stdout.subarray(i * stride, (i + 1) * stride);
  const previous = i ? decoded.stdout.subarray((i - 1) * stride, i * stride) : frame;
  let black = 0, difference = 0, edgeSum = 0, edgePixels = 0;
  for (let pixel = 0; pixel < width * height; pixel++) {
    const at = pixel * 3;
    if (Math.max(frame[at], frame[at + 1], frame[at + 2]) < 24) black++;
    for (let channel = 0; channel < 3; channel++) difference += Math.abs(frame[at + channel] - previous[at + channel]);
    const x = pixel % width, y = Math.floor(pixel / width);
    if ((x < 8 || x >= width - 8) && y < 8) {
      edgeSum += (frame[at] + frame[at + 1] + frame[at + 2]) / 3;
      edgePixels++;
    }
  }
  return { frame: i, sourceSeconds: i / 30,
    blackFraction: Number((black / (width * height)).toFixed(5)),
    meanAbsoluteDifference: Number((difference / stride).toFixed(5)),
    upperCornerLuma: Number((edgeSum / edgePixels).toFixed(3)) };
});
const firstBlack = metrics.find(row => row.blackFraction > 0.05)?.frame ?? null;
const largestChanges = [...metrics].sort((a, b) => b.meanAbsoluteDifference - a.meanAbsoluteDifference).slice(0, 12);
const report = { version: 'v001', status: 'pending-user-review', sourceDirectory: 'assets/motion/s01-s02/frames-v001',
  sourceFps: 30, sourceFrameCount: names.length, sourceBytes: sourceFiles.reduce((sum, file) => sum + file.bytes, 0),
  firstBlackBackgroundFrame: firstBlack, analysisSize: [width, height],
  method: 'RGB mean absolute difference and black-pixel fraction; numerical flags require visual interpretation.',
  largestChanges, metrics, sourceFiles };
fs.writeFileSync(path.join(output, 'audit.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ frames: names.length, bytes: report.sourceBytes, firstBlack, largestChanges,
  sampledMetrics: metrics.filter(row => row.frame % 10 === 0) }, null, 2));
