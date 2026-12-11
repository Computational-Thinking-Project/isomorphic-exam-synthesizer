import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';
import { installS05Clock } from '../../test-support/s05Clock.js';
ensureDomEnvironment();
document.body = document.createElement('body');
register('../../test-loader.mjs', import.meta.url);
const { default: View } = await import('./GenerationProgressView.jsx');
function mount(t, props) {
  const container = document.createElement('div'), root = createRoot(container);
  const render = async next => act(async () => root.render(React.createElement(View, next ?? props)));
  t.after(async () => act(async () => root.unmount()));
  return { container, render };
}
const button = (container, text) => [...container.querySelectorAll('button')].find(node => node.textContent.includes(text));
test('lazy review automatically opens once on persisted first-source readiness without a review button', async t => {
  const clock = installS05Clock(); t.after(() => clock.restore());
  let calls = 0;
  const props = { sessionId: 'lazy-progress', serverStatus: 'generating', numVersions: 4,
    totalSourceQuestions: 20, progress: { completedCount: 1, totalCount: 80, percent: 1.25 },
    earlyReviewReady: false, onComplete: () => calls++ };
  const h = mount(t, props);
  await h.render();
  assert.equal(button(h.container, 'Bắt đầu duyệt'), undefined);
  await clock.advance(1000); assert.equal(calls, 0);
  await h.render({ ...props, earlyReviewReady: true });
  await clock.advance(0); assert.equal(calls, 1);
  await h.render({ ...props, earlyReviewReady: true });
  await clock.advance(1000); assert.equal(calls, 1);
});

test('Glass Mirroring replaces legacy stepper/table and retains truthful details, offline and retry', async t => {
  let reads = 0, retries = 0;
  const props = { sessionId: 'A', numVersions: 2, totalSourceQuestions: 2,
    progress: { completedCount: 1, totalCount: 4, percent: 25 },
    questionStatuses: { '1-1': { status: 'done' } }, serverStatus: 'partial_generated',
    onReconnect: () => reads++, onRetryGeneration: () => retries++, onComplete: () => {},
    config: { n_versions: 2, generation_mode: 'shuffle_only' } };
  const h = mount(t, props); await h.render();
  assert.equal(h.container.querySelector('.flow-stepper'), null);
  assert.equal(h.container.querySelector('table'), null);
  assert.ok(h.container.textContent.includes('Còn thiếu 3 câu'));
  assert.ok(button(h.container, 'Xem phần đã tạo'));
  await act(async () => button(h.container, 'Sinh bù').click()); assert.equal(retries, 1);
  await act(async () => button(h.container, 'Chi tiết tiến độ').click());
  assert.ok(h.container.querySelector('dialog'));
  assert.ok(h.container.textContent.includes('25%'));
  assert.ok(h.container.textContent.includes('Chỉ xáo trộn'));
  await act(async () => button(h.container, 'Đóng chi tiết').click());
  await h.render({ ...props, progress: { ...props.progress, is_partial: true }, serverStatus: 'generating', connectionState: 'offline' });
  assert.equal(h.container.textContent.includes('Một số câu chưa tạo được'), false, 'Retry must resume the script despite the retained partial snapshot');
  assert.ok(h.container.textContent.includes('không kết luận job thất bại'));
  await act(async () => button(h.container, 'Đọc lại trạng thái').click()); assert.equal(reads, 1);
});
test('dual gate waits 12.36 seconds, an open dialog and visibility; sends one handoff', async t => {
  const clock = installS05Clock(); t.after(() => clock.restore());
  let calls = 0;
  const props = { sessionId: 'A', runKey: 'A:1', automatic: true, serverStatus: 'generated',
    progress: { completedCount: 4, totalCount: 4 }, onComplete: () => calls++ };
  const h = mount(t, props); await h.render();
  await clock.advance(12359); assert.equal(calls, 0);
  await act(async () => button(h.container, 'Chi tiết tiến độ').click());
  await clock.advance(1000); assert.equal(calls, 0);
  await act(async () => button(h.container, 'Đóng chi tiết').click());
  document.hidden = true; await act(async () => document.dispatchEvent({ type: 'visibilitychange' }));
  await clock.advance(1000); assert.equal(calls, 0);
  document.hidden = false; await act(async () => document.dispatchEvent({ type: 'visibilitychange' }));
  await clock.advance(219); assert.equal(calls, 0);
  await clock.advance(1); assert.equal(calls, 1);
  await clock.advance(1000); assert.equal(calls, 1);
});
test('100 percent generating, partial and failed cannot auto handoff', async t => {
  const clock = installS05Clock(); t.after(() => clock.restore()); let calls = 0;
  const h = mount(t, {});
  for (const status of ['generating','partial_generated','failed']) {
    await h.render({ sessionId: 'A', runKey: status, automatic: true, serverStatus: status,
      progress: { percent: 100, completedCount: 4, totalCount: 4 }, onComplete: () => calls++ });
    await clock.advance(20000); assert.equal(calls, 0);
  }
});

test('PR139 partial unknown stays unknown in notices and dialog; partial 3/4 keeps recovery', async t => {
  const props = { sessionId: 'partial', serverStatus: 'partial_generated', numVersions: 2,
    totalSourceQuestions: 2, progress: null, questionStatuses: {}, onRetryGeneration: () => {} };
  const h = mount(t, props); await h.render();
  assert.equal(h.container.textContent.includes('Câu 1 / Mã'), false);
  assert.equal(h.container.textContent.includes('Còn thiếu'), false);
  assert.ok(button(h.container, 'Sinh bù'));
  await act(async () => button(h.container, 'Chi tiết tiến độ').click());
  for (const row of h.container.querySelectorAll('tr').slice(1)) {
    assert.ok(row.textContent.includes('Chưa có dữ liệu'));
    assert.ok(row.textContent.includes('—/2'));
    assert.equal(row.textContent.includes('Cần thử lại'), false);
  }
  const questionStatuses = { '1-1': { status: 'done' }, '1-2': { status: 'done' }, '2-1': { status: 'done' } };
  await h.render({ ...props, progress: { completedCount: 3, totalCount: 4, percent: 75 }, questionStatuses });
  assert.ok(h.container.textContent.includes('Còn thiếu 1 câu'));
  assert.ok(h.container.textContent.includes('3 / 4'));
  assert.ok(h.container.textContent.includes('Ít nhất 1/2'));
  assert.equal(h.container.textContent.includes('Câu 2 / Mã 102'), false);
  await h.render({ ...props, progress: { completedCount: 3, totalCount: 4, percent: 75 },
    questionStatuses: { ...questionStatuses, '2-2': { status: 'failed' } } });
  assert.ok(h.container.textContent.includes('Câu 2 / Mã 102 chưa tạo được'));
  const row = h.container.querySelectorAll('tr')[2];
  assert.ok(row.textContent.includes('1/2'));
  assert.ok(row.textContent.includes('Cần thử lại'));
  assert.equal(row.textContent.includes('Ít nhất'), false);
});

test('PR139 timed rows appear sequentially in one slot without stacking and keep neutral copy while generating', async t => {
  const clock = installS05Clock(); t.after(() => clock.restore());
  const h = mount(t, {});
  for (const mode of ['ai_generation', 'shuffle_only']) {
    await h.render({ sessionId: 'copy', runKey: mode, generationMode: mode, serverStatus: 'generating',
      progress: { hasData: true, completedCount: 4, totalCount: 4, percent: 100 }, automatic: true });
    let status = h.container.querySelector('.s05-status');
    assert.equal(status.querySelectorAll('.s05-status-row').length, 1);
    assert.equal(status.querySelector('.s05-status-row').getAttribute('data-status-phase'), 'running');
    await clock.advance(2400);
    status = h.container.querySelector('.s05-status');
    assert.equal(status.querySelectorAll('.s05-status-row').length, 1);
    assert.equal(status.querySelector('.s05-status-row').getAttribute('data-status-phase'), 'settled');
    await clock.advance(720);
    status = h.container.querySelector('.s05-status');
    assert.equal(status.querySelectorAll('.s05-status-row').length, 1);
    assert.equal(status.querySelector('.s05-status-row').getAttribute('data-status-phase'), 'running');
    await clock.advance(6240);
    status = h.container.querySelector('.s05-status');
    assert.equal(status.querySelectorAll('.s05-status-row').length, 1);
    assert.equal(status.querySelectorAll('.s05-tick').length, 0);
    assert.equal(status.querySelector('.s05-status-row').getAttribute('data-status-phase'), 'running');
    assert.equal(/Đã |thế số|đối chiếu đáp án/.test(status.textContent), false);
    assert.ok(status.textContent.includes(mode === 'ai_generation' ? 'Đang hoàn thiện bộ đề…' : 'Đang chuẩn bị bộ đề…'));
    assert.equal(h.container.querySelector('[data-s05-ready]').getAttribute('data-s05-ready'), 'false');
    assert.ok([...status.querySelectorAll('.s05-status-suffix')].every(node => node.getAttribute('aria-hidden') === 'true'));
  }
});
