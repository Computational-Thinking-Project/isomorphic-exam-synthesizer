import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sourceToTime, timeToSource } from '../src/studies/paper-video/review.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'reviews/paper-video-curation-20261128');
const audit = JSON.parse(fs.readFileSync(path.join(output, 'audit.json'), 'utf8'));
const selection = JSON.parse(fs.readFileSync(path.join(output, 'manifest.json'), 'utf8'));
for (const file of audit.sourceFiles) {
  const bytes = fs.readFileSync(path.join(root, audit.sourceDirectory, file.name));
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), file.sha256, `Source changed: ${file.name}`);
}
let roundTrips = 0;
for (const entry of [{ start: 0, end: 210, count: 211, duration: 8 },
  { start: 0, end: 299, count: 300, duration: 10 }, { start: 30, end: 210, count: 181, duration: 8 }]) {
  for (let frame = entry.start; frame <= entry.end; frame++) {
    assert.equal(timeToSource(sourceToTime(frame, entry), entry), frame);
    roundTrips++;
  }
  assert.equal(timeToSource(-10, entry), entry.start);
  assert.equal(timeToSource(100, entry), entry.end);
}
assert.equal(selection.frames.length, 211);
assert.equal(selection.approved, false);
assert.equal(selection.status, 'pending-user-review');
assert.ok(selection.frames.every((frame, i) => frame.sourceIndex === i));
assert.ok(audit.metrics.slice(0, 211).every(frame => frame.blackFraction < 0.01));
const html = fs.readFileSync(path.join(output, 'REVIEW.html'), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
assert.equal(scripts.length, 1);
new Function(scripts[0][1]);
assert.ok(!/<script[^>]+src=|<script[^>]+type=["']module/i.test(html));
const config = JSON.parse(html.match(/<script id="review-config" type="application\/json">([^<]+)<\/script>/)[1]);
assert.equal(config.entries.candidate.count, selection.frames.length);
assert.equal(config.entries.candidate.duration, selection.playbackDurationSeconds);
for (const relative of ['overview-30.png', 'fold-detail.png', 'candidate-v001.mp4', 'source-review.mp4', 'README.md']) {
  assert.ok(fs.existsSync(path.join(output, relative)), `Missing review artifact: ${relative}`);
}
const ffprobe = process.argv[2];
assert.ok(ffprobe && fs.existsSync(ffprobe), 'Pass ffprobe.exe as the first argument.');
const videos = {};
for (const [file, count, seconds] of [['candidate-v001.mp4', 211, 8], ['source-review.mp4', 300, 10]]) {
  const result = spawnSync(ffprobe, ['-v', 'error', '-count_frames', '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height,avg_frame_rate,nb_read_frames,duration', '-of', 'json', path.join(output, file)]);
  assert.equal(result.status, 0, result.stderr?.toString());
  const stream = JSON.parse(result.stdout).streams[0];
  assert.equal(Number(stream.nb_read_frames), count);
  assert.equal(Number(stream.duration), seconds);
  assert.equal(stream.width, 1440);
  assert.equal(stream.height, 810);
  videos[file] = stream;
}
const verification = { sourceHashesUnchanged: audit.sourceFiles.length, frameTimeRoundTrips: roundTrips,
  contiguousSelection: true, approved: false, sourceFramesAltered: false,
  portableSyntax: 'passed', browserVisualCheck: 'not performed; file URL denied in the earlier browser attempt', videos };
fs.writeFileSync(path.join(output, 'verification.json'), JSON.stringify(verification, null, 2) + '\n');
console.log(JSON.stringify(verification, null, 2));
