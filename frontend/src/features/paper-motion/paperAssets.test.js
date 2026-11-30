import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { test } from 'node:test';

const assets = new URL('../../assets/exam-mirror/', import.meta.url);
const readManifest = (path) => JSON.parse(readFileSync(new URL(path, assets), 'utf8').replace(/^\uFEFF/, ''));
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('Library posters and all 33 runtime frames match the tracked product manifests', () => {
  const library = readManifest('library/library-assets.json');
  const motionBytes = readFileSync(new URL('s01-s02/manifest.json', assets));
  assert.equal(hash(motionBytes), library.motionSourceManifestSha256);
  const motion = readManifest('s01-s02/manifest.json');
  assert.equal(motion.frameCount, 33);
  assert.equal(motion.durationSeconds, 1.1);
  assert.equal(motion.width, 960);
  assert.equal(motion.height, 540);
  assert.deepEqual(motion.files.map((f) => f.sourceIndex), Array.from({ length: 33 }, (_, i) => Math.round(i * 210 / 32)));
  let total = 0;
  for (const [folder, files] of [['library', library.files], ['s01-s02', motion.files]]) {
    for (const file of files) {
      const bytes = readFileSync(new URL(`${folder}/${file.name}`, assets));
      assert.equal(bytes.length, file.bytes, file.name);
      assert.equal(hash(bytes), file.sha256, file.name);
      if (folder === 's01-s02') total += bytes.length;
    }
  }
  assert.equal(total, 8351014);
  assert.equal(total, motion.totalBytes);
});
