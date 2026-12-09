import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildDonutSlices,
  buildPhaseSummary,
  describeDonutArc,
} from './statisticsConfig.js';

const sampleCounts = {
  draft: 4,
  blueprinted: 3,
  configured: 2,
  generating: 1,
  partial_generated: 1,
  generated: 4,
  reviewed: 2,
  approved: 3,
  exported: 2,
  failed: 1,
  unknown: 0,
};

test('buildPhaseSummary groups 11 statuses into coherent phases and omits empty exceptions', () => {
  const withErrors = buildPhaseSummary(sampleCounts, 23);
  assert.deepEqual(
    withErrors.map((phase) => [phase.id, phase.count]),
    [
      ['setup', 9],
      ['production', 8],
      ['delivery', 5],
      ['exceptions', 1],
    ],
  );
  // Unknown is excluded when count === 0
  const exceptionPhase = withErrors.find((phase) => phase.id === 'exceptions');
  assert.deepEqual(exceptionPhase.items.map((item) => item.key), ['failed']);

  const withoutErrors = buildPhaseSummary({ ...sampleCounts, failed: 0, unknown: 0 }, 22);
  assert.deepEqual(withoutErrors.map((phase) => phase.id), ['setup', 'production', 'delivery']);
});

test('buildDonutSlices computes slices, supports single-slice 100%, and recalculates on toggle', () => {
  const full = buildDonutSlices(sampleCounts);
  assert.equal(full.allActive.length, 10);
  assert.equal(full.visibleTotal, 23);
  assert.equal(full.slices.length, 10);
  assert.equal(full.slices.every((slice) => slice.isFullCircle === false), true);
  assert.ok(describeDonutArc(140, 140, 111, 68, full.slices[0].startAngle, full.slices[0].endAngle));

  // Hide draft (4) and generated (4) -> visibleTotal drops from 23 to 15
  const filtered = buildDonutSlices(sampleCounts, ['draft', 'generated']);
  assert.equal(filtered.allActive.length, 10);
  assert.equal(filtered.visibleTotal, 15);
  assert.equal(filtered.slices.length, 8);
  assert.equal(filtered.slices.find((s) => s.key === 'blueprinted').pct, Math.round((3 / 15) * 100));

  // Single active status renders full-circle indicator
  const single = buildDonutSlices({ exported: 5 });
  assert.equal(single.visibleTotal, 5);
  assert.equal(single.slices.length, 1);
  assert.equal(single.slices[0].pct, 100);
  assert.equal(single.slices[0].isFullCircle, true);

  // Empty counts
  const empty = buildDonutSlices({});
  assert.equal(empty.visibleTotal, 0);
  assert.deepEqual(empty.slices, []);
});
