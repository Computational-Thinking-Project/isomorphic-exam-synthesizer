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

function row(id, status, owner = 'teacher-a') {
  return { id, status, user_id: owner, title: id, subject: 'Toán', created_at: '2026-12-01' };
}

test('lists approved and exported rounds separately with pagination, retry and account isolation', async (t) => {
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
    assert.equal(config.url, '/sessions');
    const { status, page, page_size } = config.params;
    assert.deepEqual(config.params, { page, page_size: 20, status });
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
    return response([row(`Lượt chưa xuất ${page}`, 'approved'), row('Đề nháp', 'draft'),
      row('Lượt sai owner', 'approved', 'other-owner')], 21);
  };
  const click = (label) => act(async () => container.querySelectorAll('button').find((node) => node.textContent === label).click());
  await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(GradingIndexPage))));
  assert.match(container.textContent, /Lượt chưa xuất 1/);
  assert.doesNotMatch(container.textContent, /Lượt sai owner|Đề nháp/);
  assert.ok(container.querySelector('a[href="/session/L%C6%B0%E1%BB%A3t%20ch%C6%B0a%20xu%E1%BA%A5t%201/grading"]'));
  await click('Trang sau');
  assert.match(container.textContent, /Lượt chưa xuất 2/);
  await click('Đã xuất đề');
  assert.match(container.textContent, /Không tải được danh sách/);
  await click('Thử lại');
  assert.match(container.textContent, /Đã xuất A/);
  await click('Đã phê duyệt, chưa xuất');
  assert.match(container.textContent, /Lượt chưa xuất 2/);
  assert.deepEqual(calls, [['approved', 1], ['approved', 2], ['exported', 1], ['exported', 1], ['approved', 2]]);
  hold = true;
  await click('Đã xuất đề');
  assert.match(container.textContent, /Đang tải danh sách lượt đề/);
  await act(async () => signIn('teacher-b'));
  assert.equal(oldSignal.aborted, true);
  await act(async () => resume());
  assert.doesNotMatch(container.textContent, /Lượt chưa xuất|Kết quả cũ/);
  assert.match(container.textContent, /Chưa có lượt đề/);
  assert.deepEqual(calls.at(-1), ['approved', 1]);
});
