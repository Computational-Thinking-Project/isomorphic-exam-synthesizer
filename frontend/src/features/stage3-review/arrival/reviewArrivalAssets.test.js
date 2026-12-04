import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';

test('arrival ships exactly three verified five-second video-only runtime derivatives', () => {
  const root = new URL('../../../assets/exam-mirror/s05-s06-transition/', import.meta.url);
  const manifest = JSON.parse(fs.readFileSync(new URL('manifest.json', root), 'utf8').replace(/^\uFEFF/, ''));
  assert.deepEqual(fs.readdirSync(root).sort(), ['1366x650', '1440x915', '1920x1080', 'manifest.json']);
  assert.equal(manifest.sceneDurationSeconds, 10);
  assert.equal(manifest.durationSeconds, 5);
  assert.equal(manifest.frameCount, 120);
  assert.equal(manifest.fps, 24);
  assert.equal(manifest.audio, false);
  assert.equal(manifest.loop, false);
  let total = 0;
  for (const variant of manifest.variants) {
    assert.equal(variant.productRegistration, 'pending');
    assert.equal(variant.placement.scale, 1);
    assert.deepEqual(fs.readdirSync(new URL(`${variant.id}/`, root)).sort(), ['motion.mp4', 'poster-end.webp', 'poster-start.webp']);
    for (const file of variant.files) {
      const bytes = fs.readFileSync(new URL(file.path, root));
      assert.equal(bytes.length, file.bytes);
      assert.equal(createHash('sha256').update(bytes).digest('hex'), file.sha256);
      total += bytes.length;
    }
  }
  assert.equal(total, 7270089);
});
