import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { register } from 'node:module';
import { test } from 'node:test';

register('../../test-loader.mjs', import.meta.url);

const assets = new URL('../../assets/exam-mirror/', import.meta.url);
const readManifest = (path) => JSON.parse(readFileSync(new URL(path, assets), 'utf8').replace(/^\uFEFF/, ''));
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('Source runtime assets use vector artwork, tracked paperclip SVG, and remove legacy s02-s03 WebPs', async () => {
  const sourceAssets = readManifest('source/source-assets.json');
  assert.equal(sourceAssets.artworkMode, 'vector');
  assert.equal(existsSync(new URL('s02-s03', assets)), false, 'legacy s02-s03 WebP directory should be removed');

  for (const file of sourceAssets.files) {
    const bytes = readFileSync(new URL(`source/${file.name}`, assets));
    assert.equal(bytes.length, file.bytes, file.name);
    assert.equal(hash(bytes), file.sha256, file.name);
  }

  const { sourcePaperclip } = await import('./sourcePaperAssets.js');
  assert.ok(sourcePaperclip.endsWith('/brass-paperclip-3d.svg'));
});
