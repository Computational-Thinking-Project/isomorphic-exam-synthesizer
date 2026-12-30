import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildDonutSlices,
  buildPhaseSummary,
  buildProductivityInsights,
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

test('buildProductivityInsights computes completion rate, bottleneck, and edge states from real counts', () => {
  const insights = buildProductivityInsights({
    total_sessions: 23,
    exported_sessions: 2,
    approved_not_exported_sessions: 3,
    by_status: sampleCounts,
  });

  assert.equal(insights.total, 23);
  assert.equal(insights.exported, 2);
  assert.equal(insights.completionRate, Math.round((2 / 23) * 100));
  assert.equal(insights.readyToExport, 3);
  assert.equal(insights.waitingReview, 6);
  assert.equal(insights.actionableTotal, 9);
  assert.equal(insights.preparingTotal, 11);
  assert.equal(insights.exceptionTotal, 1);
  assert.equal(insights.allCompleted, false);
  assert.deepEqual(insights.bottleneck, {
    id: 'preparing',
    label: 'Chuẩn bị và sinh đề',
    count: 11,
    filterPhase: 'setup',
  });
  assert.equal(insights.projectedCompletionRate, Math.round((13 / 23) * 100));

  // 100% exported account
  const completed = buildProductivityInsights({
    total_sessions: 5,
    exported_sessions: 5,
    approved_not_exported_sessions: 0,
    by_status: { exported: 5 },
  });
  assert.equal(completed.completionRate, 100);
  assert.equal(completed.allCompleted, true);
  assert.equal(completed.bottleneck, null);
  assert.equal(completed.projectedCompletionRate, 100);

  // Empty account
  const emptyInsights = buildProductivityInsights({ total_sessions: 0, exported_sessions: 0, by_status: {} });
  assert.equal(emptyInsights.total, 0);
  assert.equal(emptyInsights.completionRate, 0);
  assert.equal(emptyInsights.allCompleted, false);
  assert.equal(emptyInsights.bottleneck, null);
});
