import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';

test('S05 runtime contains only the manifest and verified video/posters', () => {
  const root = new URL('../../assets/exam-mirror/s05/', import.meta.url);
  const manifest = JSON.parse(fs.readFileSync(new URL('manifest.json', root)));
  assert.deepEqual(fs.readdirSync(root).sort(), ['manifest.json', 'motion.mp4', 'poster-start.webp', 'poster-still.webp']);
  assert.equal(manifest.audio, false);
  assert.equal(manifest.frameCount, 190);
  assert.equal(manifest.width, 1280);
  for (const file of manifest.files) {
    const bytes = fs.readFileSync(new URL(file.name, root));
    assert.equal(bytes.length, file.bytes);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), file.sha256);
  }
});
