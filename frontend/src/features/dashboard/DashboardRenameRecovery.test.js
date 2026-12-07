import assert from 'node:assert/strict';
import { test } from 'node:test';
import { register } from 'node:module';
import React, { act } from 'react';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';
import { useAuthStore } from '../auth/authStore.js';
import { auth } from '../../services/test-support/supabase.stub.js';

ensureDomEnvironment();
document.oninput = null;
register('../../test-loader.mjs', import.meta.url);
register('../../services/test-support/auth-loader.js', import.meta.url);
const { createRoot } = await import('react-dom/client');
const { MemoryRouter } = await import('react-router-dom');
const { api } = await import('../../services/api.js');
const { createDraftRenameStore } = await import('./draftRenameStore.js');
const { default: DashboardRoute } = await import('./DashboardRoute.jsx');
const props = (element) => element[Object.keys(element).find((key) => key.startsWith('__reactProps$'))];
const tick = () => new Promise((done) => setTimeout(done, 20));

for (const outcome of ['pending', 'lost']) test(`F03: search hide/show preserves ${outcome} rename until authoritative reread`, async () => {
  useAuthStore.getState().setSession({ user: { id: 'owner-a' }, access_token: 'fixture' });
  useAuthStore.getState().setProfile({ id: 'owner-a', email: 'a@example.test' }, useAuthStore.getState().sessionVersion);
  auth.getSession = async () => ({ data: { session: useAuthStore.getState().session }, error: null });
  let writes = 0, gets = 0, release;
  const pending = new Promise((resolve) => { release = resolve; });
  api.defaults.adapter = async (config) => {
    if (config.method === 'patch') {
      writes += 1;
      await pending;
      throw new Error('Lost response after commit');
    }
    if (config.params?.view === 'recent') {
      return { status: 200, headers: {}, config, data: { items: [], total: 0, page: 1, page_size: 10 } };
    }
    if (config.params?.q) return { status: 200, config, data: { items: [], total: 0, page: 1, page_size: 20 } };
    gets += 1;
    return { status: 200, headers: {}, config, data: { items: [{ id: 'draft-a', user_id: 'owner-a', title: 'Tiêu đề in',
      display_name: gets > 1 ? 'Tên mới' : 'Tên gốc', subject: 'Toán', status: 'draft', created_at: '2026-12-03' }],
    total: 1, page: 1, page_size: 20 } };
  };
  const container = document.createElement('div');
  const root = createRoot(container);
  const button = (name) => container.querySelectorAll('button').find((item) => item.textContent === name);
  const renameButton = () => container.querySelectorAll('button')
    .find((item) => (item.getAttribute('aria-label') || '').startsWith('Đổi tên quản lý'));
  async function search(value) {
    await act(async () => props(container.querySelector('input[type="search"]')).onChange({ target: { value } }));
    await act(async () => new Promise((done) => setTimeout(done, 350)));
  }
  try {
    await act(async () => { root.render(React.createElement(React.StrictMode, null,
      React.createElement(MemoryRouter, null, React.createElement(DashboardRoute, { bankEnabled: true, drafts: true })))); await tick(); });
    await act(async () => { await tick(); });
    assert.equal(button('Đổi tên'), undefined, 'Không còn nút chữ Đổi tên');
    assert.ok(renameButton(), 'Phải có nút icon bút đổi tên');
    const initialGets = gets;
    await act(async () => renameButton().click());
    await act(async () => props(container.querySelector('form').querySelector('input')).onChange({ target: { value: 'Tên mới' } }));
    await act(async () => { void props(container.querySelector('form')).onSubmit({ preventDefault() {} }); await tick(); });
    if (outcome === 'lost') await act(async () => { release(); await tick(); });
    await search('Ẩn thẻ này');
    assert.equal(container.querySelector('form'), null);
    if (outcome === 'lost') {
      await search('');
      assert.ok(renameButton(), 'An explicit server read after settlement reconciles the rename');
      assert.equal(writes, 1);
      return;
    }
    await search('');
    assert.notEqual(container.querySelector('form').querySelector('input').getAttribute('disabled'), null);
    assert.equal(renameButton(), undefined);
    await act(async () => props(container.querySelector('form')).onSubmit({ preventDefault() {} }));
    assert.equal(writes, 1);
    assert.equal(gets, initialGets + 1, 'Clearing search reads the server without replaying the write');
    if (outcome === 'pending') await act(async () => { release(); await tick(); });
    await act(async () => { button('Tải lại danh sách').click(); await tick(); });
    assert.equal(gets, initialGets + 2);
    assert.ok(renameButton());
    assert.equal(writes, 1);
  } finally { release(); await act(async () => root.unmount()); }
});

test('a read started before settlement cannot clear uncertainty, and unrelated rows cannot reconcile it', async () => {
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  const store = createDraftRenameStore({ write: async () => { await pending; throw new Error('lost'); } });
  const item = store.entry('a');
  const saving = item.save('Mới');
  const oldRead = store.beginRead();
  release(); await saving;
  store.reconcile([{ id: 'a' }], oldRead);
  assert.equal(item.getSnapshot().phase, 'reread');
  store.reconcile([{ id: 'b' }], store.beginRead());
  assert.equal(item.getSnapshot().phase, 'reread');
  store.reconcile([{ id: 'a' }], store.beginRead());
  assert.equal(item.getSnapshot().phase, 'idle');
  store.dispose();
});

test('disposing an account aborts writes; late completion cannot affect the next lifetime', async () => {
  let release, signal, refreshes = 0;
  const pending = new Promise((resolve) => { release = resolve; });
  const store = createDraftRenameStore({ write: async (_id, _name, config) => { signal = config.signal; await pending; },
    onSaved: () => { refreshes += 1; } });
  const item = store.entry('a');
  const saving = item.save('Mới');
  store.dispose(); store.activate();
  assert.equal(signal.aborted, true);
  release(); await saving;
  assert.equal(refreshes, 0);
  assert.equal(item.getSnapshot().phase, 'reread');
  store.dispose();
});
