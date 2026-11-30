import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { register } from 'node:module';
import { test } from 'node:test';
import { SOURCE_PAPER_INDICES } from './sourcePaperTiming.js';

register('../../test-loader.mjs', import.meta.url);

const assets = new URL('../../assets/exam-mirror/', import.meta.url);
const readManifest = (path) => JSON.parse(readFileSync(new URL(path, assets), 'utf8').replace(/^\uFEFF/, ''));
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('Source runtime assets match tracked manifests, 93 frames, and library-fan frame-0000 parity', async () => {
  const motion = readManifest('s02-s03/manifest.json');
  const sourceAssets = readManifest('source/source-assets.json');
  const libraryAssets = readManifest('library/library-assets.json');

  assert.equal(motion.frameCount, 93);
  assert.equal(motion.durationMs, 7000);
  assert.equal(motion.width, 1440);
  assert.equal(motion.height, 350);
  assert.deepEqual(motion.crop, [0, 428, 1440, 778]);
  assert.deepEqual(motion.files.map((f) => f.sourceIndex), SOURCE_PAPER_INDICES);

  let total = 0;
  for (const file of motion.files) {
    const bytes = readFileSync(new URL(`s02-s03/${file.name}`, assets));
    assert.equal(bytes.length, file.bytes, file.name);
    assert.equal(hash(bytes), file.sha256, file.name);
    total += bytes.length;
  }
  assert.equal(total, 10133086);
  assert.equal(total, motion.totalBytes);

  const fan = libraryAssets.files.find((f) => f.name === 'library-fan.webp');
  assert.equal(motion.files[0].sha256, fan.sha256);

  for (const file of sourceAssets.files) {
    const bytes = readFileSync(new URL(`source/${file.name}`, assets));
    assert.equal(bytes.length, file.bytes, file.name);
    assert.equal(hash(bytes), file.sha256, file.name);
  }

  const { sourcePaperFrames } = await import('./sourcePaperFrames.js');
  const { sourcePaperStart, sourcePaperEnd, sourcePaperclip } = await import('./sourcePaperAssets.js');
  assert.equal(sourcePaperFrames.length, 93);
  assert.ok(sourcePaperStart.endsWith('/library-fan.webp'));
  assert.ok(sourcePaperEnd.endsWith('/frame-0299.webp'));
  assert.ok(sourcePaperclip.endsWith('/brass-paperclip-3d.svg'));
});
