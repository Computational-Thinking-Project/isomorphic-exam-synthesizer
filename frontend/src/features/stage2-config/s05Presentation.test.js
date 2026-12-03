import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canLeaveS05, s05PresentationAt, summarizeS05 } from './s05Presentation.js';

test('script accumulates rows at exact boundaries; only the dual gate can leave', () => {
  assert.equal(s05PresentationAt(2399).rows[0].complete, false);
  assert.equal(s05PresentationAt(2400).rows[0].complete, true);
  assert.equal(s05PresentationAt(3120).rows.length, 2);
  assert.equal(s05PresentationAt(9360).rows.length, 4);
  assert.equal(s05PresentationAt(12359).holdDone, false);
  assert.equal(s05PresentationAt(12360).holdDone, true);
  const ready = { status: 'generated', holdDone: true, visible: true, detailsOpen: false, automatic: true };
  assert.equal(canLeaveS05(ready), true);
  for (const override of [{ status: 'generating' }, { status: 'partial_generated' }, { status: 'failed' }, { holdDone: false }, { visible: false }, { detailsOpen: true }, { automatic: false }]) assert.equal(canLeaveS05({ ...ready, ...override }), false);
  assert.equal(s05PresentationAt(0, 'ai_generation', true).holdDone, true);
  assert.equal(s05PresentationAt(400).dots, '..');
  assert.ok(s05PresentationAt(9360, 'shuffle_only').rows.every(row => !/thế số|đối chiếu|xáo trộn/.test(row.text)));
});

test('real progress distinguishes unknown and zero without inventing per-version counts', () => {
  assert.equal(summarizeS05({}).total, null);
  assert.equal(summarizeS05({}).completed, null);
  assert.equal(summarizeS05({ progress: { hasData: false, completedCount: 0, percent: 0 } }).completed, null);
  const zero = summarizeS05({ progress: { completedCount: 0, totalCount: 4 }, numVersions: 2, totalSourceQuestions: 2 });
  assert.equal(zero.completed, 0);
  assert.equal(zero.rows[0].done, 0);
  const restored = summarizeS05({ progress: { completedCount: 3, totalCount: 4 }, numVersions: 2, totalSourceQuestions: 2 });
  assert.equal(restored.rows[0].done, null);
  const partial = summarizeS05({ status: 'partial_generated', numVersions: 2, totalSourceQuestions: 2, questionStatuses: { '1-1': { status: 'done' } } });
  assert.equal(partial.failed.length, 3);
});
