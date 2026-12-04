import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fitEntryHeroPaper } from './entryPaperGeometry.js';

const assetRoot = new URL('../../assets/exam-mirror/entry/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('entry-assets.json', assetRoot), 'utf8'));

test('entry runtime retains exact hashes without requiring prototype files to build', () => {
  assert.equal(manifest.files.length, 3);
  for (const file of manifest.files) {
    const bytes = readFileSync(new URL(file.file, assetRoot));
    assert.equal(bytes.length, file.bytes, file.file);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), file.sha256, file.file);
  }
});

test('hero registration preserves visible source bounds at desktop sizes', () => {
  for (const [width, height] of [[1366, 650], [1440, 900], [1440, 915], [1920, 1080], [960, 540]]) {
    const rect = fitEntryHeroPaper(width, height);
    const anchorWidth = Math.min(width * 0.82, 1260);
    const anchorHeight = Math.min(height * 0.92, 860);
    const oldWidth = Math.min(anchorWidth, anchorHeight * 1573 / 1000);
    const oldScale = oldWidth / 1573;
    const oldTop = height * 1.06 - oldWidth * 1000 / 1573;
    assert.ok(Math.abs(rect.left + rect.width - width * 1.04) < 1e-8);
    assert.ok(Math.abs(rect.top + 5 * rect.width / 960 - (oldTop + 68 * oldScale)) < 1e-8);
    assert.ok(Math.abs(rect.height / rect.width - 9 / 16) < 1e-10);
    assert.ok(Math.abs(535 * rect.width / 960 - 901 * oldScale) < 1e-8);
  }
  assert.equal(fitEntryHeroPaper(0, 915), null);
  assert.equal(fitEntryHeroPaper(1440, Number.NaN), null);
});
