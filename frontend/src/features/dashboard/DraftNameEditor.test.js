import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { register } from 'node:module';
import axios from 'axios';
import React, { act } from 'react';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';
import { useAuthStore } from '../auth/authStore.js';
import { auth } from '../../services/test-support/supabase.stub.js';

ensureDomEnvironment();
document.oninput = null;
register('../../test-loader.mjs', import.meta.url);
register('../../services/test-support/auth-loader.js', import.meta.url);
const { createRoot } = await import('react-dom/client');
const { api } = await import('../../services/api.js');
const { default: DraftNameEditor } = await import('./DraftNameEditor.jsx');

beforeEach(() => {
  useAuthStore.getState().setChecking();
  useAuthStore.getState().setSession({ user: { id: 'owner-a' }, access_token: 'fixture-a' });
  useAuthStore.getState().setProfile({ id: 'owner-a', email: 'a@example.test' }, useAuthStore.getState().sessionVersion);
  auth.getSession = async () => ({ data: { session: useAuthStore.getState().session }, error: null });
});

function props(element) {
  return element[Object.keys(element).find((key) => key.startsWith('__reactProps$'))];
}

async function mount(onRefresh) {
  const container = document.createElement('div');
  const root = createRoot(container);
  const session = { id: 'draft/a', display_name: 'Tên quản lý', title: 'Tiêu đề in' };
  await act(async () => root.render(React.createElement(DraftNameEditor, { session, onRefresh })));
  await act(async () => container.querySelector('button').click());
  await act(async () => props(container.querySelector('input')).onChange({ target: { value: 'Tên mới' } }));
  return { container, session, submit: () => props(container.querySelector('form')).onSubmit({ preventDefault() {} }),
    unmount: () => act(async () => root.unmount()) };
}

test('an uncertain 401 rename is not replayed and requires explicit reread before another edit', async () => {
  let writes = 0, refreshes = 0, rereads = 0;
  auth.refreshSession = async () => { refreshes += 1; throw new Error('Unexpected auth replay'); };
  api.defaults.adapter = async (config) => {
    writes += 1;
    assert.equal(config.url, '/sessions/draft%2Fa/metadata');
    assert.deepEqual(JSON.parse(config.data), { new_display_name: 'Tên mới' });
    throw new axios.AxiosError('Uncertain 401', 'ERR_BAD_REQUEST', config, null,
      { status: 401, data: {}, headers: {}, config });
  };
  const editor = await mount(() => { rereads += 1; });
  try {
    await act(async () => editor.submit());
    assert.equal(writes, 1);
    assert.equal(refreshes, 0);
    assert.equal(rereads, 0);
    assert.match(editor.container.textContent, /Chưa xác nhận được kết quả đổi tên/);
    assert.notEqual(editor.container.querySelector('input').getAttribute('disabled'), null);
    await act(async () => editor.submit());
    assert.equal(writes, 1, 'A second submit cannot repeat an uncertain write');
    await act(async () => editor.container.querySelector('button').click());
    assert.equal(rereads, 1, 'Only the explicit recovery action rereads');
    assert.equal(editor.session.title, 'Tiêu đề in');
  } finally { await editor.unmount(); }
});

test('unmount aborts an in-flight rename and its late completion cannot refresh a new lifetime', async () => {
  let release, requestConfig, rereads = 0;
  const pending = new Promise((resolve) => { release = resolve; });
  api.defaults.adapter = async (config) => {
    requestConfig = config;
    await pending;
    return { status: 200, data: {}, headers: {}, config };
  };
  const editor = await mount(() => { rereads += 1; });
  let saving;
  await act(async () => { saving = editor.submit(); await new Promise((done) => setTimeout(done, 0)); });
  assert.ok(requestConfig.signal);
  await editor.unmount();
  assert.equal(requestConfig.signal.aborted, true);
  await act(async () => { release(); await saving; });
  assert.equal(rereads, 0);
});

test('cancel discards the unsaved management name without changing printed title or making a request', async () => {
  let writes = 0;
  api.defaults.adapter = async () => { writes += 1; throw new Error('Unexpected write'); };
  const editor = await mount(() => { throw new Error('Unexpected reread'); });
  try {
    const cancel = editor.container.querySelectorAll('button').find((button) => button.textContent === 'Hủy');
    await act(async () => cancel.click());
    await act(async () => editor.container.querySelector('button').click());
    assert.equal(editor.container.querySelector('input').value, 'Tên quản lý');
    assert.equal(editor.session.title, 'Tiêu đề in');
    assert.equal(writes, 0);
  } finally { await editor.unmount(); }
});


for (const initialName of ['Old', 'Taken (2)']) test(`authoritative reread replaces submitted name from ${initialName}`, async () => {
  const { createDraftRenameStore } = await import('./draftRenameStore.js');
  const store = createDraftRenameStore({ write: async () => ({ new_display_name: 'Taken (2)' }) });
  const container = document.createElement('div');
  const root = createRoot(container);
  const controller = store.entry('draft/a');
  const render = (display_name) => root.render(React.createElement(DraftNameEditor, {
    session: { id: 'draft/a', display_name }, controller, onRefresh: () => {},
  }));
  try {
    await act(async () => render(initialName));
    await act(async () => container.querySelector('button').click());
    await act(async () => props(container.querySelector('input')).onChange({ target: { value: 'Taken' } }));
    await act(async () => props(container.querySelector('form')).onSubmit({ preventDefault() {} }));
    assert.equal(container.querySelector('input').value, 'Taken');
    await act(async () => {
      render('Taken (2)');
      store.reconcile([{ id: 'draft/a' }], store.beginRead());
    });
    assert.equal(container.querySelector('input').value, 'Taken (2)');
    assert.equal(props(container.querySelector('input')).disabled, false);
  } finally {
    await act(async () => root.unmount());
    store.dispose();
  }
});

test('UI-08: DraftNameEditor enforces 100-char limit without truncating paste and displays n/100 counter', async () => {
  let writes = 0;
  api.defaults.adapter = async () => { writes += 1; throw new Error('Unexpected write'); };
  const editor = await mount(() => {});
  try {
    const over = 'C'.repeat(101);
    await act(async () => props(editor.container.querySelector('input')).onChange({ target: { value: over } }));
    assert.equal(editor.container.querySelector('input').value, over);
    assert.match(editor.container.textContent, /101\/100/);
    await act(async () => props(editor.container.querySelector('form')).onSubmit({ preventDefault() {} }));
    assert.equal(writes, 0);
    assert.match(editor.container.querySelector('[role="alert"]').textContent, /Tên bộ đề phải có từ 1 đến 100 ký tự\./);
    assert.equal(editor.session.title, 'Tiêu đề in');
  } finally { await editor.unmount(); }
});
