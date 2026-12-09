import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { register } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';

register('../../test-loader.mjs', import.meta.url);
const { CONFIG_DURATION_MS, CONFIG_FRAME_COUNT, CONFIG_END_FRAME } = await import('./configMotionLayout.js');

const {
  configMotionStart,
  configMotionEnd,
  configMotionFrames,
  loadConfigMotionVideo,
} = await import('./configPaperAssets.js');

const assetsRoot = path.resolve(import.meta.dirname, '../../assets/exam-mirror');

function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  return { bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex') };
}

test('S03-S04 runtime assets exist and S04 uses dom-vector mode without fallback PNGs', async () => {
  const motionManifest = JSON.parse(
    fs.readFileSync(path.join(assetsRoot, 's03-s04/manifest.json'), 'utf8'),
  );
  const s04Manifest = JSON.parse(
    fs.readFileSync(path.join(assetsRoot, 's04/s04-assets.json'), 'utf8'),
  );

  assert.equal(motionManifest.frameCount, 225);
  assert.equal(motionManifest.durationMs, 7500);
  assert.equal(motionManifest.frameCount, CONFIG_FRAME_COUNT);
  assert.equal(motionManifest.durationMs, CONFIG_DURATION_MS);
  assert.equal(motionManifest.files.find(item => item.role === 'poster-end').slot, CONFIG_END_FRAME);
  assert.equal(configMotionFrames.length, CONFIG_FRAME_COUNT);
  assert.equal(motionManifest.files.length, 3);
  assert.equal(s04Manifest.mode, 'dom-vector');
  assert.equal(s04Manifest.files.length, 0);

  for (const item of motionManifest.files) {
    const stats = sha256File(path.join(assetsRoot, 's03-s04', item.name));
    assert.equal(stats.bytes, item.bytes, `${item.name} size mismatch`);
    assert.equal(stats.sha256, item.sha256, `${item.name} sha256 mismatch`);
  }

  assert.equal(fs.readdirSync(path.join(assetsRoot, 's03-s04')).length, 4);
  assert.equal(fs.readdirSync(path.join(assetsRoot, 's04')).length, 1);
  assert.equal(fs.existsSync(path.join(assetsRoot, 's04/s04-incoming-algebra-paper.png')), false);
  assert.equal(fs.existsSync(path.join(assetsRoot, 's04/s04-roller-fanning-paper.png')), false);

  assert.ok(configMotionStart.endsWith('/pose-0000.webp'));
  assert.ok(configMotionEnd.endsWith('/pose-0224.webp'));
  assert.equal(configMotionFrames[0], configMotionStart);
  assert.equal(configMotionFrames[224], configMotionEnd);
  assert.equal(configMotionFrames[150], undefined);

  const videoUrl = await loadConfigMotionVideo();
  assert.ok(videoUrl.endsWith('/motion.mp4'));
});

test('trimmed runtime retains source frames 0..224 and removes the retired endpoint', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(assetsRoot, 's03-s04/manifest.json')));
  assert.deepEqual(manifest.trim.retainedSourceFrames, [0, 224]);
  assert.deepEqual(manifest.trim.discardedSourceFrames, [225, 299]);
  assert.equal(fs.existsSync(path.join(assetsRoot, 's03-s04/pose-0239.webp')), false);
});
