import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import React, { act } from 'react';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';
import { useAuthStore } from '../auth/authStore.js';
import { auth } from '../../services/test-support/supabase.stub.js';

ensureDomEnvironment();
register('../../test-loader.mjs', import.meta.url);
register('../../services/test-support/auth-loader.js', import.meta.url);
const { createRoot } = await import('react-dom/client');
const { MemoryRouter } = await import('react-router-dom');
const { api } = await import('../../services/api.js');
const { default: GradingIndexPage } = await import('./GradingIndexPage.jsx');

function signIn(id) {
  const store = useAuthStore.getState();
  store.setSession({ user: { id }, access_token: `token-${id}` });
  store.setProfile({ id, email: `${id}@example.test` }, useAuthStore.getState().sessionVersion);
}

function row(id, status) {
  return { session_id: id, status, display_name: id, round_number: 2, created_at: '2026-12-01',
    versions: [{ code: '101', question_count: 20 }] };
}

test('lists exported and approved rounds together with pagination, retry and account isolation', async (t) => {
  signIn('teacher-a');
  const oldAdapter = api.defaults.adapter;
  const oldGetSession = auth.getSession;
  auth.getSession = async () => ({ data: { session: useAuthStore.getState().session }, error: null });
  const container = document.createElement('div');
  const root = createRoot(container);
  t.after(async () => {
    await act(() => root.unmount());
    api.defaults.adapter = oldAdapter;
    auth.getSession = oldGetSession;
    useAuthStore.getState().setSession(null);
  });
  const calls = [];
  let failExported = true;
  let hold = false;
  let resume;
  let oldSignal;
  api.defaults.adapter = async (config) => {
    assert.equal(config.url, '/sessions/workspace-list');
    assert.equal(config.params.view, 'grading');
    const { status, page } = config.params;
    const page_size = 20;
    calls.push([status, page]);
    const response = (items, total) => ({ config, status: 200, data: { items, total, page, page_size } });
    if (hold) {
      hold = false;
      oldSignal = config.signal;
      await new Promise((resolve) => { resume = resolve; });
      return response([row('Kết quả cũ', status)], 1);
    }
    if (useAuthStore.getState().user.id === 'teacher-b') return response([], 0);
    if (status === 'exported') {
      if (failExported) { failExported = false; throw new Error('offline'); }
      return response([row('Đã xuất A', 'exported')], 1);
    }
    return response([...(status ? [] : [row('Đã xuất A', 'exported')]), row(`Lượt chưa xuất ${page}`, 'approved')], 21);
  };
  const statusLabels = { all: 'Tất cả', exported: 'Đã xuất bộ đề', approved: 'Đã phê duyệt, chưa xuất' };
  const click = (label) => act(async () => container.querySelectorAll('button').find((node) => node.textContent === label).click());
  const filter = (nextStatus) => click(statusLabels[nextStatus]);
  await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(GradingIndexPage))));
  assert.match(container.textContent, /Đã xuất A.*Lượt chưa xuất 1/);
  assert.doesNotMatch(container.textContent, /Lượt sai owner|Đề nháp/);
  assert.ok(container.querySelector('a[href="/session/L%C6%B0%E1%BB%A3t%20ch%C6%B0a%20xu%E1%BA%A5t%201/grading"]'));
  await click('Sau');
  assert.match(container.textContent, /Lượt chưa xuất 2/);
  await filter('exported');
  assert.match(container.textContent, /Không tải được danh sách/);
  await click('Thử lại');
  assert.match(container.textContent, /Đã xuất A/);
  await filter('approved');
  assert.match(container.textContent, /Lượt chưa xuất 1/);
  assert.deepEqual(calls, [[undefined, 1], [undefined, 2], ['exported', 1], ['exported', 1], ['approved', 1]]);
  hold = true;
  await filter('exported');
  assert.match(container.textContent, /Đang tải danh sách lượt đề/);
  await act(async () => signIn('teacher-b'));
  assert.equal(oldSignal.aborted, true);
  await act(async () => resume());
  assert.doesNotMatch(container.textContent, /Lượt chưa xuất|Kết quả cũ/);
  assert.match(container.textContent, /Không có lượt đề phù hợp/);
  assert.deepEqual(calls.at(-1), ['exported', 1]);
});

test('GradingIndex uses warm grading-route scope, structural row actions, and OMR scope badge', async (t) => {
  signIn('teacher-warm');
  const oldAdapter = api.defaults.adapter;
  const oldGetSession = auth.getSession;
  auth.getSession = async () => ({ data: { session: useAuthStore.getState().session }, error: null });
  const container = document.createElement('div');
  const root = createRoot(container);
  t.after(async () => {
    await act(() => root.unmount());
    api.defaults.adapter = oldAdapter;
    auth.getSession = oldGetSession;
    useAuthStore.getState().setSession(null);
  });
  api.defaults.adapter = async (config) => ({
    config,
    status: 200,
    data: {
      items: [
        row('session-warm', 'exported'),
        { ...row('session-non-omr', 'approved'), versions: [{ code: '101', question_count: 25 }] },
      ],
      total: 2,
      page: 1,
      page_size: 20,
    },
  });
  await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(GradingIndexPage))));
  assert.ok(container.querySelector('.grading-route'));
  const rowLinks = Array.from(container.querySelectorAll('a[href="/session/session-warm/grading"]'));
  assert.equal(rowLinks.length, 2);
  const actionLink = rowLinks.find((link) => link.textContent.includes('Chấm bài'));
  assert.ok(actionLink);
  assert.ok((actionLink.getAttribute('class') ?? '').includes('atelier-btn--structural'));
  assert.equal((actionLink.getAttribute('class') ?? '').includes('cobalt'), false);
  assert.match(container.textContent, /Ngoài phạm vi OMR/);
});
