import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import React, { act, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';
import { reuseDestination } from './reuseDestination.js';
import { reuseAttemptStore } from './reuseAttemptStore.js';
import { reuseModeIntent } from './reuseModeIntent.js';
import { useAuthStore } from '../auth/authStore.js';
ensureDomEnvironment();
register('../../test-loader.mjs', import.meta.url);
const {
  default: BankPage,
  BANK_DOSSIER_NAVIGATE_MS,
  BANK_DOSSIER_TOTAL_MS,
  BANK_DURATION_PRESETS,
  validateCustomDuration,
} = await import('./BankPage.jsx');
const { default: BankRoute } = await import('./BankRoute.jsx');
const bank = '10000000-0000-4000-8000-000000000001';
const other = '10000000-0000-4000-8000-000000000002';
const session = '20000000-0000-4000-8000-000000000001';
const nextSession = '40000000-0000-4000-8000-000000000001';
const detail = { bank_item_id: bank, display_name: 'Bộ đã lưu', tags: [], metadata: { school: null }, created_at: '2026-12-01',
  rounds: [{ session_id: session, round_number: 1, created_at: '2026-12-01', versions: [{ code: 'A01', question_count: 1 }] }],
  original: { session_id: session, questions: [{ question_no: 1, content: 'Đề gốc', options: ['Một', 'Hai'], correct_key: 'A', solution_md: null }] },
  versions: [{ version_id: '30000000-0000-4000-8000-000000000001', session_id: session, public_version_code: 'A01', questions: [] }] };
function memory() {
  const map = new Map();
  return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: (key) => map.delete(key) };
}
function Location() { return React.createElement('output', { id: 'location' }, useLocation().pathname); }
// The detail page has no back link; tests return to the list the way the top menu does.
let navigateTo = null;
function Navigator() { navigateTo = useNavigate(); return null; }
async function mount(client, storage = memory(), gradingEnabled = false) {
  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => root.render(React.createElement(StrictMode, null,
    React.createElement(MemoryRouter, { initialEntries: [`/bank?bank_item_id=${bank}`] },
      bankRoutes(React.createElement(BankPage, { client, storage, gradingEnabled, accountScope: 'teacher-a', makeKey: () => 'durable-key' })),
      React.createElement(Location), React.createElement(Navigator)))));
  return { container, root, storage, close: () => act(async () => root.unmount()) };
}
function bankRoutes(element) {
  return React.createElement(Routes, null,
    React.createElement(Route, { path: '/bank', element }),
    React.createElement(Route, { path: '/bank/:bankItemId', element }),
    React.createElement(Route, { path: '/session/:sessionId/export', element: React.createElement('div', null, 'Export Route') }),
    React.createElement(Route, { path: '*', element: null }));
}
const goToBankList = () => act(async () => { navigateTo('/bank'); });
const button = (container, label) => container.querySelectorAll('button').find((node) => node.textContent === label);
const click = (node) => act(async () => node.dispatchEvent({ type: 'click', bubbles: true, button: 0 }));
const defaults = () => ({ list: async () => ({ page: 1, page_size: 20, total: 0, items: [] }), detail: async () => detail });

test('receipt deep link loads detail outside filters and exports the exact round', async () => {
  const view = await mount(defaults());
  try {
    assert.match(view.container.textContent, /Bộ đã lưu/);
    assert.equal(document.activeElement?.textContent, 'Bộ đã lưu');
    assert.match(view.container.textContent, /A\. Một/);
    const link = view.container.querySelectorAll('a').find((node) => node.textContent === 'Xuất bộ đề');
    assert.equal(link.getAttribute('href'), `/session/${session}/export`);
    assert.equal(view.container.querySelectorAll('a').some((node) => node.textContent === 'Chấm bài'), false);
  } finally { await view.close(); }
});
test('each round owns its codes and Export and Grading destinations', async () => {
  const client = { ...defaults(), detail: async () => ({ ...detail, rounds: [...detail.rounds,
    { session_id: nextSession, round_number: 2, created_at: '2026-12-02', versions: [{ code: '102', question_count: 1 }] }], versions: [
    ...detail.versions,
    { ...detail.versions[0], version_id: 'second-version', session_id: nextSession, public_version_code: '102' },
  ] }) };
  const view = await mount(client, memory(), true);
  try {
    const exportLinks = view.container.querySelectorAll('a').filter((node) => node.textContent === 'Xuất bộ đề');
    assert.deepEqual(exportLinks.map((node) => node.getAttribute('href')), [
      `/session/${session}/export`, `/session/${nextSession}/export`,
    ]);
    assert.match(exportLinks[0].parentNode.parentNode.textContent, /A01 \(1 câu\)/);
    assert.match(exportLinks[1].parentNode.parentNode.textContent, /102 \(1 câu\)/);
    const gradeLinks = view.container.querySelectorAll('a').filter((node) => node.textContent === 'Chấm bài');
    assert.deepEqual(gradeLinks.map((node) => node.getAttribute('href')), [
      `/session/${session}/grading`, `/session/${nextSession}/grading`,
    ]);
  } finally { await view.close(); }
});
test('StrictMode reuse loss then detail reload retains key/body and navigates once', async () => {
  const calls = [];
  let lose = true;
  const client = { ...defaults(), reuse: async (id, body, key) => {
    calls.push({ id, body, key });
    if (lose) throw new Error('response lost');
    return { session_id: nextSession, next_step: 'confirm_source' };
  } };
  const view = await mount(client);
  try {
    await click(button(view.container, 'Tạo lượt mới từ nguồn đã chọn'));
    assert.equal(calls.length, 1);
    await click(button(view.container, 'Đọc lại bộ đề để xác minh'));
    assert.equal(calls.length, 1);
    assert.ok(button(view.container, 'Kiểm tra lại cùng yêu cầu tái sử dụng đề'));
    await view.close();
    const resumed = await mount(client, view.storage);
    try {
      lose = false;
      await click(button(resumed.container, 'Kiểm tra lại cùng yêu cầu tái sử dụng đề'));
      assert.equal(calls.length, 2); assert.deepEqual(calls[1], calls[0]);
      assert.equal(resumed.container.querySelector('#location').textContent, `/session/${nextSession}/stage1`);
      assert.equal(reuseAttemptStore('teacher-a', bank, view.storage).read(), null);
      assert.equal(reuseModeIntent('teacher-a', nextSession, view.storage).read(), 'ai_generation');
    } finally { await resumed.close(); }
  } catch (error) { try { await view.close(); } catch { /* already unmounted */ } throw error; }
});

test('Bank displays saved metadata read-only and keeps comma-containing search tags', async () => {
  const filters = [];
  const client = { ...defaults(), detail: async () => ({ ...detail, tags: ['Đề, HSG', 'Khác'] }),
    list: async (value) => { filters.push(value); return { page: 1, page_size: 20, total: 0, items: [] }; },
    patch: async () => assert.fail('Locked bank item must not be edited') };
  const view = await mount(client);
  try {
    assert.match(view.container.textContent, /Thẻ: Đề, HSG, Khác/);
    assert.equal(view.container.querySelector('form'), null);
    assert.equal(button(view.container, 'Lưu tên/tag'), undefined);
    await goToBankList();
    assert.equal(button(view.container, 'Thêm tags lọc'), undefined);
    assert.equal(view.container.querySelector('[aria-label="Tags lọc 1"]'), null);
  } finally { await view.close(); }

  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => root.render(React.createElement(StrictMode, null,
    React.createElement(MemoryRouter, { initialEntries: ['/bank?tags=A%2CB'] },
      bankRoutes(React.createElement(BankPage, { client, accountScope: 'teacher-a' }))))));
  try {
    assert.equal(button(container, 'Thêm tags lọc'), undefined);
    await act(async () => container.querySelector('form')
      .dispatchEvent({ type: 'submit', bubbles: true, preventDefault() {} }));
    assert.deepEqual(filters.at(-1).tags, ['A,B']);
  } finally { await act(async () => root.unmount()); }
});

test('reuse mode storage survives remount and is isolated by account and target session', () => {
  const storage = memory();
  reuseModeIntent('a', nextSession, storage).write('shuffle_only');
  assert.equal(reuseModeIntent('a', nextSession, storage).read(), 'shuffle_only');
  assert.equal(reuseModeIntent('b', nextSession, storage).read(), null);
  assert.equal(reuseModeIntent('a', session, storage).read(), null);
  storage.setItem(`ext04:reuse-mode:a:${nextSession}`, '{"generation_mode":"unexpected"}');
  assert.throws(() => reuseModeIntent('a', nextSession, storage).read());
});
test('confirmed source rejection unlocks choices without replaying a write', async () => {
  const view = await mount({ ...defaults(), reuse: async () => {
    throw Object.assign(new Error('source not ready'), {
      response: { status: 422, data: { detail: { code: 'ERR_SOURCE_NOT_READY' } } },
    });
  } });
  try {
    await click(button(view.container, 'Tạo lượt mới từ nguồn đã chọn'));
    assert.ok(button(view.container, 'Tạo lượt mới từ nguồn đã chọn'));
    assert.equal(reuseAttemptStore('teacher-a', bank, view.storage).read(), null);
    assert.match(view.container.textContent, /Nguồn chưa đủ dữ liệu/);
  } finally { await view.close(); }
});
test('double click issues one reuse request and an unmounted result cannot navigate', async () => {
  let finish; let writes = 0;
  const pending = new Promise((resolve) => { finish = resolve; });
  const view = await mount({ ...defaults(), reuse: async () => { writes++; return pending; } });
  const node = button(view.container, 'Tạo lượt mới từ nguồn đã chọn');
  await act(async () => {
    node.dispatchEvent({ type: 'click', bubbles: true });
    node.dispatchEvent({ type: 'click', bubbles: true });
  });
  assert.equal(writes, 1);
  await view.close();
  await act(async () => finish({ session_id: nextSession, next_step: 'stage2_config' }));
  assert.equal(view.container.textContent, '');
  assert.ok(reuseAttemptStore('teacher-a', bank, view.storage).read());
});
test('lost commit followed by forbidden retry keeps the original key and body', async () => {
  const calls = [];
  const view = await mount({ ...defaults(), reuse: async (id, body, key) => {
    calls.push({ id, body, key });
    if (calls.length === 1) throw new Error('committed response lost');
    throw Object.assign(new Error('execute privilege temporarily missing'), {
      response: { status: 403, data: { detail: { code: 'ERR_FORBIDDEN' } } },
    });
  } });
  try {
    await click(button(view.container, 'Tạo lượt mới từ nguồn đã chọn'));
    await click(button(view.container, 'Kiểm tra lại cùng yêu cầu tái sử dụng đề'));
    assert.equal(calls.length, 2); assert.deepEqual(calls[1], calls[0]);
    assert.ok(reuseAttemptStore('teacher-a', bank, view.storage).read());
    assert.ok(button(view.container, 'Kiểm tra lại cùng yêu cầu tái sử dụng đề'));
  } finally { await view.close(); }
});
test('cancelled detail read cannot replace a newly selected bank', async () => {
  let resolveOld;
  const pending = new Promise((resolve) => { resolveOld = resolve; });
  const client = { ...defaults(), list: async () => ({ page: 1, page_size: 20, total: 1,
    items: [{ ...detail, bank_item_id: other, display_name: 'Bộ khác', version_count: 1 }] }),
  detail: async (id) => id === bank ? pending : { ...detail, bank_item_id: other, display_name: 'Bộ khác' } };
  const view = await mount(client);
  try {
    await goToBankList();
    await click(view.container.querySelector('[data-testid="bank-view-list"]'));
    await click(button(view.container, 'Bộ khác'));
    await act(async () => resolveOld(detail));
    assert.doesNotMatch(view.container.textContent, /Bộ đã lưu/);
    assert.match(view.container.textContent, /Bộ khác/);
  } finally { await view.close(); }
});
test('switching banks displays only the selected locked record name and tags', async () => {
  const client = { ...defaults(), list: async () => ({ page: 1, page_size: 20, total: 1,
    items: [{ ...detail, bank_item_id: other, display_name: 'Tên bộ thứ hai', version_count: 1 }] }),
  detail: async (id) => id === bank ? { ...detail, tags: ['A,B'] }
    : { ...detail, bank_item_id: other, display_name: 'Tên bộ thứ hai', tags: ['Chỉ bộ hai'] } };
  const view = await mount(client);
  try {
    await goToBankList();
    await click(view.container.querySelector('[data-testid="bank-view-list"]'));
    await click(button(view.container, 'Tên bộ thứ hai'));
    assert.match(view.container.textContent, /Tên bộ thứ hai/);
    assert.match(view.container.textContent, /Thẻ: Chỉ bộ hai/);
    assert.doesNotMatch(view.container.textContent, /A,B/);
  } finally { await view.close(); }
});
test('reuse request storage is isolated by account and malformed state fails closed', () => {
  const storage = memory(); const attempt = { key: 'keep', sourceSessionId: session, body: { source_type: 'original', generation_mode: 'ai_generation' } };
  reuseAttemptStore('a', bank, storage).write(attempt);
  assert.deepEqual(reuseAttemptStore('a', bank, storage).read(), attempt);
  assert.equal(reuseAttemptStore('b', bank, storage).read(), null);
  storage.setItem(`ext04:reuse:a:${bank}`, '{}');
  assert.throws(() => reuseAttemptStore('a', bank, storage).read());
  for (const broken of [
    { ...attempt, sourceSessionId: 'not-a-session' },
    { ...attempt, key: 'x'.repeat(201) },
    { ...attempt, body: { ...attempt.body, source_type: 'version' } },
    { ...attempt, body: { ...attempt.body, source_version_id: session } },
    { ...attempt, body: { ...attempt.body, unexpected: true } },
  ]) {
    storage.setItem(`ext04:reuse:a:${bank}`, JSON.stringify(broken));
    assert.throws(() => reuseAttemptStore('a', bank, storage).read());
  }
});
test('resumed version/shuffle controls match saved request even if source vanished from detail', async () => {
  const storage = memory();
  const missingVersion = '30000000-0000-4000-8000-000000000099';
  const attempt = { key: 'saved', sourceSessionId: session,
    body: { source_type: 'version', source_version_id: missingVersion, generation_mode: 'shuffle_only' } };
  reuseAttemptStore('teacher-a', bank, storage).write(attempt);
  let calls = 0;
  const view = await mount({ ...defaults(), reuse: async (id, body, key) => {
    calls++; assert.equal(id, bank); assert.equal(key, 'saved'); assert.deepEqual(body, attempt.body);
    return { session_id: nextSession, next_step: 'stage2_config' };
  } }, storage);
  try {
    const selects = view.container.querySelectorAll('select');
    assert.equal(selects.at(-2).options.find((option) => option.selected)?.value, missingVersion);
    assert.equal(selects.at(-1).options.find((option) => option.selected)?.value, 'shuffle_only');
    await click(button(view.container, 'Kiểm tra lại cùng yêu cầu tái sử dụng đề'));
    assert.equal(calls, 1);
    assert.equal(view.container.querySelector('#location').textContent, `/session/${nextSession}/stage2`);
  } finally { await view.close(); }
});
test('reuse next-step contract uses evidence rather than generation mode', () => {
  for (const next_step of ['confirm_source', 'analysis']) assert.equal(reuseDestination({ session_id: session, next_step }), `/session/${session}/stage1`);
  assert.equal(reuseDestination({ session_id: session, next_step: 'stage2_config' }), `/session/${session}/stage2`);
  assert.throws(() => reuseDestination({ session_id: session, next_step: 'unknown' }));
});
test('denied sessionStorage getter is deferred until the guarded read', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  try {
    Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get() { throw new Error('SecurityError'); } });
    const store = reuseAttemptStore('a', bank);
    assert.throws(() => store.read(), /SecurityError/);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'sessionStorage', descriptor);
    else delete globalThis.sessionStorage;
  }
});
test('Bank route drops displayed content on account switch', async () => {
  const container = document.createElement('div'); const root = createRoot(container);
  const client = { ...defaults(), detail: async () => {
    if (useAuthStore.getState().user?.id === 'a') return detail;
    throw new Error('not owned');
  } };
  try {
    useAuthStore.getState().setUser({ id: 'a' });
    await act(async () => root.render(React.createElement(MemoryRouter,
      { initialEntries: [`/bank?bank_item_id=${bank}`] },
      bankRoutes(React.createElement(BankRoute, { client })))));
    assert.match(container.textContent, /Bộ đã lưu/);
    await act(async () => useAuthStore.getState().setUser({ id: 'b' }));
    assert.doesNotMatch(container.textContent, /Bộ đã lưu/);
    assert.equal(container.querySelectorAll('a').some((node) => node.textContent === 'Xuất bộ đề'), false);
    assert.match(container.textContent, /Không hoàn tất được yêu cầu/);
  } finally { await act(async () => root.unmount()); useAuthStore.getState().setUser(null); }
});

test('view and reuse labels distinguish repeated codes, and Xem lại selects its own round', async () => {
  const versions = [session, nextSession].map((session_id, index) => ({
    ...detail.versions[0], session_id, version_id: `version-${index}`, public_version_code: '101',
    questions: [{ ...detail.original.questions[0], content: `Nội dung lượt ${index + 1}`,
      correct_key: index ? 'B' : 'A', solution_md: `Lời giải lượt ${index + 1}` }],
  }));
  const rounds = [session, nextSession, 'empty-round'].map((session_id, index) => ({
    session_id, round_number: index + 1, created_at: '2026-12-02',
    versions: index < 2 ? [{ code: '101', question_count: 1 }] : [],
  }));
  const reused = [];
  const view = await mount({
    ...defaults(),
    detail: async () => ({ ...detail, versions, rounds }),
    reuse: async (_id, body) => {
      reused.push(body.source_version_id);
      return { session_id: nextSession, next_step: 'confirm_source' };
    },
  });
  try {
    const selects = view.container.querySelectorAll('select').filter((node) =>
      node.querySelectorAll('option').some((option) => option.value === 'version-1'));
    assert.equal(selects.length, 2);
    for (const select of selects) {
      assert.deepEqual(select.querySelectorAll('option').map((option) => option.textContent),
        ['Đề gốc', 'Mã đề 101 — Lượt 1', 'Mã đề 101 — Lượt 2']);
    }
    const viewLinks = view.container.querySelectorAll('a').filter((node) => node.textContent === 'Xem lại');
    assert.equal(viewLinks.length, 2);
    const content = view.container.querySelector('[aria-label="Nội dung nguồn"]');
    for (const index of [1, 0]) {
      await click(viewLinks[index]);
      assert.match(content.textContent, new RegExp(`Nội dung lượt ${index + 1}.*Đáp án: ${index ? 'B' : 'A'}.*Lời giải lượt ${index + 1}`));
    }
    assert.match(view.container.textContent, /Chưa có mã đề để xem/);
    await act(async () => {
      selects[0].value = 'original';
      selects[0].dispatchEvent({ type: 'change', bubbles: true });
      selects[1].value = 'version-1';
      selects[1].dispatchEvent({ type: 'change', bubbles: true });
    });
    assert.match(content.textContent, /Đề gốc/);
    await click(button(view.container, 'Tạo lượt mới từ nguồn đã chọn'));
    assert.deepEqual(reused, ['version-1']);
  } finally { await view.close(); }
});

test('logout aborts reuse and a failed logout requires a read before replaying the same key', async () => {
  let finishReuse;
  let finishLogout;
  let reads = 0;
  const calls = [];
  const view = await mount({
    ...defaults(),
    detail: async () => { reads++; return detail; },
    reuse: async (id, body, key, { signal }) => {
      calls.push({ id, body, key, signal });
      if (calls.length === 1) return new Promise((resolve) => { finishReuse = resolve; });
      return { session_id: nextSession, next_step: 'confirm_source' };
    },
  });
  try {
    await click(button(view.container, 'Tạo lượt mới từ nguồn đã chọn'));
    let logout;
    await act(async () => {
      logout = useAuthStore.getState().signOut(() => new Promise((resolve) => { finishLogout = resolve; }));
    });
    assert.equal(calls[0].signal.aborted, true);
    await act(async () => {
      finishLogout({ error: new Error('unavailable') });
      await logout;
      finishReuse({ session_id: nextSession, next_step: 'confirm_source' });
    });
    assert.equal(view.container.querySelector('#location').textContent, '/bank/' + bank);
    const retryLabel = 'Kiểm tra lại cùng yêu cầu tái sử dụng đề';
    assert.equal(button(view.container, retryLabel).getAttribute('disabled'), '');
    await click(button(view.container, retryLabel));
    assert.equal(calls.length, 1);
    const previousReads = reads;
    await click(button(view.container, 'Đọc lại bộ đề để xác minh'));
    assert.ok(reads > previousReads);
    await click(button(view.container, retryLabel));
    assert.equal(calls.length, 2);
    assert.equal(calls[1].key, calls[0].key);
    assert.deepEqual(calls[1].body, calls[0].body);
    assert.equal(view.container.querySelector('#location').textContent, '/session/' + nextSession + '/stage1');
  } finally {
    await view.close();
    useAuthStore.setState({ signOutStatus: 'idle' });
  }
});

test('Bank history restores applied filters while pagination keeps the draft', async () => {
  const filtersSeen = [];
  const client = {
    ...defaults(),
    list: async (filters) => {
      filtersSeen.push(filters);
      return { page: filters.page, page_size: 20, total: 50, items: [] };
    },
  };
  let navigate;
  function Navigator() { navigate = useNavigate(); return null; }
  const container = document.createElement('div');
  const root = createRoot(container);
  const search = () => container.querySelector('input[type="search"]');
  await act(async () => root.render(React.createElement(MemoryRouter, {
    initialEntries: ['/bank?q=old', '/bank?q=current&tags=Toan%2C+12'],
  }, bankRoutes(React.createElement(BankPage, { client })), React.createElement(Navigator))));
  try {
    assert.equal(search().value, 'current');
    await act(async () => {
      search().value = 'draft';
      const props = Object.keys(search()).find((key) => key.startsWith('__reactProps$'));
      search()[props].onChange({ target: search() });
    });
    await click(button(container, 'Sau'));
    assert.equal(search().value, 'draft');
    assert.equal(filtersSeen.at(-1).page, 2);
    assert.equal(filtersSeen.at(-1).q, 'current');
    assert.deepEqual(filtersSeen.at(-1).tags, ['Toan, 12']);
    await act(async () => navigate(-1));
    assert.equal(search().value, 'draft');
    await act(async () => navigate(-1));
    assert.equal(search().value, 'old');
    assert.equal(filtersSeen.at(-1).q, 'old');
    await act(async () => navigate(1));
    assert.equal(search().value, 'current');
    await click(button(container, 'Xóa bộ lọc'));
    assert.equal(search().value, '');
    assert.deepEqual(filtersSeen.at(-1).tags, []);
    assert.equal(filtersSeen.at(-1).q, undefined);
  } finally { await act(async () => root.unmount()); }
});

test('validateCustomDuration accepts positive integers and rejects empty, zero, negative, or invalid input', () => {
  assert.deepEqual(BANK_DURATION_PRESETS, [15, 30, 45, 60, 90, 120]);
  assert.deepEqual(validateCustomDuration('20'), { valid: true, value: '20', error: '' });
  assert.deepEqual(validateCustomDuration(' 75 '), { valid: true, value: '75', error: '' });
  assert.deepEqual(validateCustomDuration('045'), { valid: true, value: '45', error: '' });

  for (const invalid of ['', '   ', '0', '-15', '45.5', 'abc', '30p']) {
    const res = validateCustomDuration(invalid);
    assert.equal(res.valid, false, `Expected "${invalid}" to be invalid`);
    assert.ok(res.error.length > 0);
  }
});

test('Bank duration filter supports presets, custom positive minutes validation, mode switching preservation, and URL initialization', async () => {
  const filtersSeen = [];
  const client = {
    ...defaults(),
    list: async (filters) => {
      filtersSeen.push(filters);
      return { page: 1, page_size: 20, total: 0, items: [] };
    },
  };
  const container = document.createElement('div');
  const root = createRoot(container);
  const trigger = () => container.querySelector('#bank-filter-duration_minutes');
  const optionByText = (text) => container.querySelectorAll('[role="option"]').find((node) => node.textContent.includes(text));
  const customInput = () => container.querySelector('#bank-filter-duration_minutes-custom-input');
  const submit = () => act(async () => container.querySelector('form')
    .dispatchEvent({ type: 'submit', bubbles: true, cancelable: true, preventDefault() {} }));

  await act(async () => root.render(React.createElement(StrictMode, null,
    React.createElement(MemoryRouter, { initialEntries: ['/bank'] },
      bankRoutes(React.createElement(BankPage, { client }))))));
  try {
    // 1. Preset selection passes value directly
    await click(trigger());
    const options = Array.from(container.querySelectorAll('[role="option"]')).map((node) => node.textContent);
    assert.deepEqual(options, ['Tất cả', '15 phút', '30 phút', '45 phút', '60 phút', '90 phút', '120 phút', 'Tùy chỉnh']);
    await click(optionByText('45 phút'));
    await submit();
    assert.equal(filtersSeen.at(-1).duration_minutes, '45');

    // 2. Custom empty blocks submit with alert error
    await click(trigger());
    await click(optionByText('Tùy chỉnh'));
    assert.ok(customInput());
    const initialCalls = filtersSeen.length;
    await submit();
    assert.equal(filtersSeen.length, initialCalls);
    assert.ok(container.querySelector('#bank-filter-duration_minutes-custom-error'));

    // 3. Invalid inputs (0, negative, text) block submit
    const setDraft = async (val) => {
      const input = customInput();
      const props = input[Object.keys(input).find((key) => key.startsWith('__reactProps$'))];
      await act(async () => props.onChange({ target: { value: val } }));
    };
    for (const bad of ['0', '-10', 'abc']) {
      await setDraft(bad);
      await submit();
      assert.equal(filtersSeen.length, initialCalls);
      assert.ok(container.querySelector('#bank-filter-duration_minutes-custom-error'));
    }

    // 4. Valid custom duration submits exact minutes
    await setDraft('75');
    assert.equal(container.querySelector('#bank-filter-duration_minutes-custom-error'), null);
    await submit();
    assert.equal(filtersSeen.at(-1).duration_minutes, '75');
    assert.match(trigger().textContent, /Tùy chỉnh \(75 phút\)/);

    // 5. Switching preset -> back to custom preserves entered custom draft
    await click(trigger());
    await click(optionByText('90 phút'));
    assert.equal(customInput(), null);
    await click(trigger());
    await click(optionByText('Tùy chỉnh'));
    assert.equal(customInput().value, '75');
  } finally { await act(async () => root.unmount()); }

  // 6. Deep-linking with custom duration initializes directly in custom mode
  const deepContainer = document.createElement('div');
  const deepRoot = createRoot(deepContainer);
  await act(async () => deepRoot.render(React.createElement(StrictMode, null,
    React.createElement(MemoryRouter, { initialEntries: ['/bank?duration_minutes=50'] },
      bankRoutes(React.createElement(BankPage, { client }))))));
  try {
    assert.match(deepContainer.querySelector('#bank-filter-duration_minutes').textContent, /Tùy chỉnh \(50 phút\)/);
    assert.equal(deepContainer.querySelector('#bank-filter-duration_minutes-custom-input').value, '50');
  } finally { await act(async () => deepRoot.unmount()); }
});

test('trailing arrow button navigates to each exact bank detail item just like clicking its title', async () => {
  const client = {
    ...defaults(),
    list: async () => ({
      page: 1,
      page_size: 20,
      total: 2,
      items: [
        { ...detail, bank_item_id: bank, display_name: 'Bộ đề thứ nhất', version_count: 1 },
        { ...detail, bank_item_id: other, display_name: 'Bộ đề thứ hai', version_count: 2 },
      ],
    }),
    detail: async (id) => (
      id === bank
        ? { ...detail, bank_item_id: bank, display_name: 'Bộ đề thứ nhất' }
        : { ...detail, bank_item_id: other, display_name: 'Bộ đề thứ hai' }
    ),
  };

  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => root.render(React.createElement(StrictMode, null,
    React.createElement(MemoryRouter, { initialEntries: ['/bank'] },
      bankRoutes(React.createElement(BankPage, { client })),
      React.createElement(Location), React.createElement(Navigator)))));

  try {
    await click(container.querySelector('[data-testid="bank-view-list"]'));
    await click(container.querySelector(`[data-testid="bank-item-arrow-${other}"]`));
    assert.equal(container.querySelector('#location').textContent, `/bank/${other}`);
    assert.match(container.textContent, /Bộ đề thứ hai/);

    await goToBankList();
    await click(container.querySelector('[data-testid="bank-view-list"]'));
    await click(container.querySelector(`[data-testid="bank-item-arrow-${bank}"]`));
    assert.equal(container.querySelector('#location').textContent, `/bank/${bank}`);
    assert.match(container.textContent, /Bộ đề thứ nhất/);
  } finally {
    await act(async () => root.unmount());
  }
});

test('Bank detail Export button navigates directly for valid exams and warns cleanly when export data is missing', async () => {
  const validView = await mount(defaults());
  try {
    const exportBtn = validView.container.querySelector('[data-testid="bank-detail-export-btn"]');
    assert.ok(exportBtn);
    await click(exportBtn);
    assert.equal(validView.container.querySelector('#location').textContent, `/session/${session}/export`);
  } finally {
    await validView.close();
  }

  const emptyDetailClient = {
    ...defaults(),
    detail: async () => ({
      ...detail,
      rounds: [{ session_id: session, round_number: 1, created_at: '2026-12-01', versions: [] }],
      original: { session_id: session, questions: [] },
      versions: [],
    }),
  };
  const emptyView = await mount(emptyDetailClient);
  try {
    const exportBtn = emptyView.container.querySelector('[data-testid="bank-detail-export-btn"]');
    await click(exportBtn);
    assert.equal(emptyView.container.querySelector('#location').textContent, `/bank/${bank}`);
    assert.ok(emptyView.container.querySelector('[data-testid="bank-detail-export-error"]'));
    assert.match(emptyView.container.textContent, /chưa có mã đề hoặc câu hỏi hợp lệ/);
  } finally {
    await emptyView.close();
  }
});

test('Bank UI polish preserves warm scope, Vietnamese export label, and highlights correct answer option', async () => {
  const listViewClient = {
    ...defaults(),
    list: async () => ({
      page: 1,
      page_size: 20,
      total: 1,
      items: [{ ...detail, version_count: 2 }],
    }),
  };
  const detailView = await mount(listViewClient);
  try {
    assert.ok(detailView.container.querySelector('.bank-route'));
    const exportBtn = detailView.container.querySelector('[data-testid="bank-detail-export-btn"]');
    assert.match(exportBtn.textContent, /Xuất bộ đề/);
    assert.ok((exportBtn.getAttribute('class') ?? '').includes('atelier-btn--structural'));
    const correctOption = detailView.container.querySelector('.bank-option-correct');
    assert.ok(correctOption);
    assert.match(correctOption.textContent, /A\.\s*Một.*Đáp án/);

    await goToBankList();
    assert.ok(detailView.container.querySelector('.bank-route'));
    await click(detailView.container.querySelector('[data-testid="bank-view-list"]'));
    const titleButton = button(detailView.container, 'Bộ đã lưu');
    assert.equal((titleButton.getAttribute('class') ?? '').includes('304c9d'), false);
    const applyButton = button(detailView.container, 'Áp dụng bộ lọc');
    assert.ok((applyButton.getAttribute('class') ?? '').includes('atelier-btn--primary'));
  } finally {
    await detailView.close();
  }
});

test('Bank detail omits whitespace-pre-wrap on solution articles and explains empty metadata', async () => {
  const missingMetaClient = {
    ...defaults(),
    detail: async () => ({
      ...detail,
      metadata: {
        subject: null,
        grade: null,
        exam_type: null,
        duration_minutes: null,
        academic_year: null,
        school: null,
        department: null,
        notes: null,
      },
    }),
  };
  const view = await mount(missingMetaClient);
  try {
    const articles = view.container.querySelectorAll('article');
    assert.ok(articles.length > 0);
    for (const article of articles) {
      assert.equal((article.getAttribute('class') ?? '').includes('whitespace-pre-wrap'), false);
    }
    assert.ok(view.container.querySelector('[data-testid="bank-empty-metadata"]'));
    assert.equal(view.container.textContent.includes('Chưa có thông tin'), false);
    const settingsLink = view.container.querySelector('[data-testid="bank-empty-metadata"]')?.querySelector('a[href="/settings"]');
    assert.ok(settingsLink);
    assert.match(view.container.textContent, /Một số thông tin bộ đề chưa được điền/);
  } finally {
    await view.close();
  }
});

test('Bank shelf view switches cleanly to list view, requests page_size 9, and syncs binder tone with BankDetail', async () => {
  const filtersSeen = [];
  const client = {
    ...defaults(),
    list: async (filters) => {
      filtersSeen.push(filters);
      return {
        page: 1,
        page_size: 9,
        total: 2,
        items: [
          { ...detail, bank_item_id: bank, display_name: 'Bộ số 1', version_count: 2 },
          { ...detail, bank_item_id: other, display_name: 'Bộ số 2', version_count: 3 },
        ],
      };
    },
    detail: async (id) => ({
      ...detail,
      bank_item_id: id,
      display_name: id === bank ? 'Bộ số 1' : 'Bộ số 2',
    }),
  };

  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => root.render(React.createElement(StrictMode, null,
    React.createElement(MemoryRouter, { initialEntries: ['/bank'] },
      bankRoutes(React.createElement(BankPage, { client })),
      React.createElement(Location), React.createElement(Navigator)))));

  try {
    assert.equal(filtersSeen.at(-1).page_size, 9);
    const shelfBtn = container.querySelector('[data-testid="bank-view-shelf"]');
    const listBtn = container.querySelector('[data-testid="bank-view-list"]');
    assert.equal(shelfBtn.getAttribute('aria-pressed'), 'true');
    assert.equal(listBtn.getAttribute('aria-pressed'), 'false');
    assert.ok(container.querySelector('[data-testid="bank-bookshelf"]'));
    assert.ok(container.querySelector('[data-testid="bank-shelf-3d-stage"]'));

    // Step to second item (other) on 3D shelf and capture its binder tone
    await click(container.querySelector('[data-testid="bank-shelf-next"]'));
    const stageEl = container.querySelector('[data-testid="bank-shelf-3d-stage"]');
    assert.equal(stageEl.getAttribute('data-active-bank-id'), other);
    const shelfTone = stageEl.getAttribute('data-binder-tone');
    assert.ok(shelfTone);

    // Toggle to list mode
    await click(listBtn);
    assert.equal(listBtn.getAttribute('aria-pressed'), 'true');
    assert.ok(container.querySelector('[data-testid="bank-list-view"]'));

    // Toggle back to shelf, select second item, and navigate to detail via spotlight CTA
    await click(shelfBtn);
    await click(container.querySelector('[data-testid="bank-shelf-next"]'));
    await click(container.querySelector('[data-testid="bank-spotlight-open-btn"]'));
    assert.equal(container.querySelector('#location').textContent, `/bank/${other}`);

    // Detail preserves binder tone, folio shell tone, seal, mini paper fans, and unified Vietnamese reuse diagram
    const folioShell = container.querySelector('.bank-dossier-folio');
    assert.ok(folioShell);
    assert.equal(folioShell.getAttribute('data-binder-tone'), shelfTone);
    const detailHeader = container.querySelector('.bank-detail-header');
    assert.equal(detailHeader.getAttribute('data-binder-tone'), shelfTone);
    assert.ok(container.querySelector('[data-testid="s07-approval-seal"]'));
    assert.ok(container.querySelector('[data-testid="bank-mini-paper-fan"]'));

    const diagram = () => container.querySelector('[data-testid="bank-reuse-diagram"]');
    assert.equal(diagram().getAttribute('data-reuse-mode'), 'ai_generation');
    assert.match(diagram().textContent, /AI tạo câu hỏi tương đương mới từ nguồn đã chọn/);
    const modeSelect = container.querySelectorAll('select').at(-1);
    await act(async () => {
      modeSelect.value = 'shuffle_only';
      modeSelect.dispatchEvent({ type: 'change', bubbles: true });
    });
    assert.equal(diagram().getAttribute('data-reuse-mode'), 'shuffle_only');
    assert.match(diagram().textContent, /Xáo trộn thứ tự câu và đáp án từ nguồn đã chọn/);
  } finally {
    await act(async () => root.unmount());
  }
});

test('Shelf open plays 3D book-open portal transition, guards double-clicks, and bypasses for reduced motion or list mode', async () => {
  const prevBody = document.body;
  const prevMatchMedia = window.matchMedia;
  const hostBody = document.createElement('body');
  document.body = hostBody;
  let reducedMotion = false;
  window.matchMedia = () => ({
    matches: reducedMotion,
    addEventListener() {},
    removeEventListener() {},
  });

  const client = {
    ...defaults(),
    list: async () => ({
      page: 1,
      page_size: 9,
      total: 2,
      items: [
        { ...detail, bank_item_id: bank, display_name: 'Hồ sơ 3D mở sách', version_count: 2 },
        { ...detail, bank_item_id: other, display_name: 'Hồ sơ thứ hai', version_count: 1 },
      ],
    }),
    detail: async (id) => ({
      ...detail,
      bank_item_id: id,
      display_name: id === bank ? 'Hồ sơ 3D mở sách' : 'Hồ sơ thứ hai',
    }),
  };

  const container = document.createElement('div');
  hostBody.appendChild(container);
  const root = createRoot(container);

  const attachCanvasRect = () => {
    const canvas = container.querySelector('[data-testid="bank-shelf-3d-canvas"]');
    if (canvas) {
      canvas.getBoundingClientRect = () => ({
        left: 40,
        top: 120,
        width: 1280,
        height: 360,
        right: 1320,
        bottom: 480,
      });
    }
  };

  try {
    await act(async () => root.render(React.createElement(StrictMode, null,
      React.createElement(MemoryRouter, { initialEntries: ['/bank'] },
        bankRoutes(React.createElement(BankPage, { client })),
        React.createElement(Location), React.createElement(Navigator)))));

    attachCanvasRect();
    const openBtn = () => container.querySelector('[data-testid="bank-spotlight-open-btn"]');

    // 1. Trigger shelf open -> shows portal overlay & prevents double navigation
    await act(async () => {
      openBtn().dispatchEvent({ type: 'click', bubbles: true, button: 0 });
    });

    const overlay = hostBody.querySelector('[data-testid="bank-dossier-open-overlay"]');
    assert.ok(overlay, 'Overlay mở sách phải được portal vào document.body');
    assert.equal(overlay.getAttribute('data-bank-id'), bank);
    assert.equal(container.querySelector('#location').textContent, '/bank');

    // Double-click during choreography stays ignored
    await act(async () => {
      openBtn().dispatchEvent({ type: 'click', bubbles: true, button: 0 });
    });
    assert.equal(hostBody.querySelectorAll('[data-testid="bank-dossier-open-overlay"]').length, 1);

    // Wait past BANK_DOSSIER_NAVIGATE_MS -> route transitions with book-open arrival flag
    await act(async () => {
      await new Promise((r) => setTimeout(r, BANK_DOSSIER_NAVIGATE_MS + 40));
    });
    assert.equal(container.querySelector('#location').textContent, `/bank/${bank}`);
    assert.ok(container.querySelector('[data-dossier-arrival="book-open"]'));

    // Wait past BANK_DOSSIER_TOTAL_MS -> portal overlay cleans up cleanly
    await act(async () => {
      await new Promise((r) => setTimeout(r, BANK_DOSSIER_TOTAL_MS - BANK_DOSSIER_NAVIGATE_MS + 60));
    });
    assert.equal(hostBody.querySelector('[data-testid="bank-dossier-open-overlay"]'), null);

    // 2. Reduced motion bypasses overlay and navigates immediately
    await goToBankList();
    attachCanvasRect();
    reducedMotion = true;
    await act(async () => {
      openBtn().dispatchEvent({ type: 'click', bubbles: true, button: 0 });
    });
    assert.equal(hostBody.querySelector('[data-testid="bank-dossier-open-overlay"]'), null);
    assert.equal(container.querySelector('#location').textContent, `/bank/${bank}`);
    assert.equal(container.querySelector('[data-dossier-arrival="book-open"]'), null);

    // 3. List mode bypasses overlay even when reduced motion is off
    reducedMotion = false;
    await goToBankList();
    await click(container.querySelector('[data-testid="bank-view-list"]'));
    await click(container.querySelector(`[data-testid="bank-item-arrow-${other}"]`));
    assert.equal(hostBody.querySelector('[data-testid="bank-dossier-open-overlay"]'), null);
    assert.equal(container.querySelector('#location').textContent, `/bank/${other}`);
    assert.equal(container.querySelector('[data-dossier-arrival="book-open"]'), null);
  } finally {
    await act(async () => root.unmount());
    document.body = prevBody;
    window.matchMedia = prevMatchMedia;
  }
});

test('Detail Dossier Folio renders Instant Dossier Shell while loading and back button preserves shelf search state', async () => {
  const prevBody = document.body;
  const prevMatchMedia = window.matchMedia;
  const hostBody = document.createElement('body');
  document.body = hostBody;
  window.matchMedia = () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  });

  function FullLocation() {
    const loc = useLocation();
    return React.createElement('output', { id: 'full-location' }, `${loc.pathname}${loc.search}`);
  }

  let resolvePendingDetail = null;
  const client = {
    ...defaults(),
    list: async () => ({
      page: 1,
      page_size: 9,
      total: 1,
      items: [{ ...detail, bank_item_id: bank, display_name: 'Hồ sơ chờ Instant Shell', version_count: 3 }],
    }),
    detail: () => new Promise((resolve) => {
      resolvePendingDetail = resolve;
    }),
  };

  const container = document.createElement('div');
  hostBody.appendChild(container);
  const root = createRoot(container);

  const attachCanvasRect = () => {
    const canvas = container.querySelector('[data-testid="bank-shelf-3d-canvas"]');
    if (canvas) {
      canvas.getBoundingClientRect = () => ({
        left: 40,
        top: 120,
        width: 1280,
        height: 360,
        right: 1320,
        bottom: 480,
      });
    }
  };

  try {
    await act(async () => root.render(React.createElement(StrictMode, null,
      React.createElement(MemoryRouter, { initialEntries: ['/bank?q=toan'] },
        bankRoutes(React.createElement(BankPage, { client })),
        React.createElement(FullLocation),
        React.createElement(Navigator)))));

    attachCanvasRect();
    const expectedTone = container.querySelector('[data-testid="bank-shelf-3d-stage"]')?.getAttribute('data-binder-tone');
    assert.ok(expectedTone);
    await act(async () => {
      container.querySelector('[data-testid="bank-spotlight-open-btn"]').dispatchEvent({ type: 'click', bubbles: true, button: 0 });
    });

    await act(async () => {
      await new Promise((r) => setTimeout(r, BANK_DOSSIER_NAVIGATE_MS + 40));
    });

    assert.equal(container.querySelector('#full-location').textContent, `/bank/${bank}`);

    // While client.detail is pending, Instant Dossier Shell already renders title, count, and matching spine tone
    const loadingShell = container.querySelector('[data-testid="bank-dossier-loading-shell"]');
    assert.ok(loadingShell, 'Instant Dossier Shell phải hiển thị trong lúc tải chi tiết');
    assert.match(loadingShell.textContent, /Hồ sơ chờ Instant Shell/);
    assert.match(loadingShell.textContent, /3 mã đề/);
    assert.match(loadingShell.textContent, /Đang tải bộ đề/);
    assert.equal(container.querySelector('.bank-dossier-folio')?.getAttribute('data-binder-tone'), expectedTone);

    // Resolve detail -> replaces loading shell with actual content and preserves back link search params
    await act(async () => {
      resolvePendingDetail({ ...detail, bank_item_id: bank, display_name: 'Hồ sơ chờ Instant Shell' });
    });
    assert.equal(container.querySelector('[data-testid="bank-dossier-loading-shell"]'), null);
    const backBtn = container.querySelector('[data-testid="bank-detail-back-btn"]');
    assert.ok(backBtn);
    assert.equal(backBtn.getAttribute('href'), '/bank?q=toan');

    await click(backBtn);
    assert.equal(container.querySelector('#full-location').textContent, '/bank?q=toan');

    // Direct entry without bankSearch falls back cleanly to /bank
    await act(async () => {
      navigateTo(`/bank/${bank}`);
    });
    const directBackBtn = container.querySelector('[data-testid="bank-detail-back-btn"]');
    assert.equal(directBackBtn.getAttribute('href'), '/bank');
  } finally {
    await act(async () => root.unmount());
    document.body = prevBody;
    window.matchMedia = prevMatchMedia;
  }
});
