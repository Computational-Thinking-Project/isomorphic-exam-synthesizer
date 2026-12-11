import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canLeaveS05, s05PresentationAt, summarizeS05 } from './s05Presentation.js';

test('script cycles single active row in sequence at exact boundaries; only the dual gate can leave', () => {
  assert.equal(s05PresentationAt(0).rows.length, 1);
  assert.equal(s05PresentationAt(0).rows[0].key, 0);
  assert.equal(s05PresentationAt(2399).rows.length, 1);
  assert.equal(s05PresentationAt(2399).rows[0].settled, false);
  assert.equal(s05PresentationAt(2400).rows.length, 1);
  assert.equal(s05PresentationAt(2400).rows[0].key, 0);
  assert.equal(s05PresentationAt(2400).rows[0].settled, true);
  assert.equal(s05PresentationAt(3120).rows.length, 1);
  assert.equal(s05PresentationAt(3120).rows[0].key, 1);
  assert.equal(s05PresentationAt(3120).rows[0].settled, false);
  assert.equal(s05PresentationAt(6240).rows.length, 1);
  assert.equal(s05PresentationAt(6240).rows[0].key, 2);
  assert.equal(s05PresentationAt(9360).rows.length, 1);
  assert.equal(s05PresentationAt(9360).rows[0].key, 3);
  assert.equal(s05PresentationAt(9360).rows[0].settled, false);
  assert.equal(s05PresentationAt(12359).holdDone, false);
  assert.equal(s05PresentationAt(12360).holdDone, true);
  const ready = { status: 'generated', holdDone: true, visible: true, detailsOpen: false, automatic: true };
  assert.equal(canLeaveS05(ready), true);
  for (const override of [{ status: 'generating' }, { status: 'partial_generated' }, { status: 'failed' }, { holdDone: false }, { visible: false }, { detailsOpen: true }, { automatic: false }]) assert.equal(canLeaveS05({ ...ready, ...override }), false);
  assert.equal(s05PresentationAt(0, 'ai_generation', true).holdDone, true);
  assert.equal(s05PresentationAt(400).dots, '..');
  assert.ok(s05PresentationAt(9360, 'shuffle_only').rows.every(row => !/thế số|đối chiếu|xáo trộn/.test(row.text)));
});

test('PR139 elapsed timing settles presentation without asserting backend checks completed', () => {
  for (const mode of ['ai_generation', 'shuffle_only']) {
    for (const time of [0, 2399, 2400, 3120, 5520, 6240, 8640, 9360, 12359, 12360, 30000]) {
      const value = s05PresentationAt(time, mode);
      assert.ok(value.rows.every(row => !/^Đã |thế số|đối chiếu đáp án/.test(row.text)));
      assert.equal(value.holdDone, time >= 12360);
      assert.equal(canLeaveS05({ status: 'generating', holdDone: value.holdDone,
        visible: true, detailsOpen: false, automatic: true }), false);
    }
    assert.equal(s05PresentationAt(2399, mode).rows[0].text, s05PresentationAt(2400, mode).rows[0].text);
  }
});

test('BUG-13 persisted early readiness skips presentation delay only for a visible generating run', () => {
  const ready = { status: 'generating', earlyReviewReady: true, visible: true,
    automatic: false, holdDone: false, detailsOpen: false };
  assert.equal(canLeaveS05(ready), true);
  assert.equal(canLeaveS05({ ...ready, earlyReviewReady: false }), false);
  assert.equal(canLeaveS05({ ...ready, visible: false }), false);
  assert.equal(canLeaveS05({ ...ready, status: 'failed' }), false);
  assert.equal(canLeaveS05({ ...ready, status: 'partial_generated' }), false);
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
  assert.equal(partial.failed.length, 0);
  assert.equal(partial.rows[0].done, 1);
  assert.equal(partial.rows[0].doneIsLowerBound, true);
  assert.equal(partial.rows[1].done, null);
});

test('PR139 partial without snapshot cannot invent failed slots or per-version zeroes', () => {
  for (const numVersions of [1, 2, 3, 4]) {
    for (const progress of [null, { hasData: false, completedCount: 0, percent: 0 },
      { hasData: true, completedCount: 3, totalCount: numVersions * 2 }]) {
      const summary = summarizeS05({ status: 'partial_generated', progress,
        questionStatuses: {}, numVersions, totalSourceQuestions: 2 });
      assert.deepEqual(summary.failed, []);
      assert.ok(summary.rows.every(row => row.done === null && row.missing === 0));
    }
  }
});

test('PR139 distinguishes partial coverage from a complete 3/4 snapshot and rejects out-of-scope keys', () => {
  const input = { status: 'partial_generated', progress: { completedCount: 3, totalCount: 4, percent: 75 },
    numVersions: 2, totalSourceQuestions: 2,
    questionStatuses: { '1-1': { status: 'done' }, '1-2': { status: 'done' }, '2-1': { status: 'done' } } };
  const incomplete = summarizeS05(input);
  assert.equal(incomplete.completed, 3);
  assert.equal(incomplete.rows[0].doneIsLowerBound, false);
  assert.equal(incomplete.rows[1].doneIsLowerBound, true);
  assert.deepEqual(incomplete.failed, []);
  for (const status of ['failed', 'missing']) {
    const full = summarizeS05({ ...input, questionStatuses: { ...input.questionStatuses,
      '2-2': { status }, '9-9': { status: 'failed' }, '1-0': { status: 'missing' }, 'x-y': { status: 'failed' } } });
    assert.deepEqual(full.failed, ['Câu 2 / Mã 102']);
    assert.equal(full.rows[1].done, 1);
    assert.equal(full.rows[1].doneIsLowerBound, false);
    assert.equal(full.rows[1].missing, 1);
  }
  const unconfigured = summarizeS05({ status: 'partial_generated', questionStatuses: { '1-1': { status: 'failed' } } });
  assert.deepEqual(unconfigured.failed, []);
});
