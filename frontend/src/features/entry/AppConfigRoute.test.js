import assert from 'node:assert/strict';
import { register } from 'node:module';
import { afterEach, beforeEach, test } from 'node:test';
import { act, createElement, StrictMode, useState } from 'react';
import { useAuthStore } from '../auth/authStore.js';
import { auth } from '../../services/test-support/supabase.stub.js';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';
import { attachS04TestRoot } from '../../test-support/s04DialogHarness.js';

ensureDomEnvironment();
register('../../test-loader.mjs', import.meta.url);
register('../../services/test-support/auth-loader.js', import.meta.url);

const { createRoot } = await import('react-dom/client');
const { MemoryRouter, Outlet, Route, Routes, useLocation } = await import('react-router-dom');
const { AppRoutes } = await import('../../App.jsx');
const { default: Stage2ConfigPage } = await import('../stage2-config/Stage2ConfigPage.jsx');
const { api } = await import('../../services/api.js');

const originalAdapter = api.defaults.adapter;
const originalAuth = { ...auth };
const originalSessionStorage = Object.getOwnPropertyDescriptor(window, 'sessionStorage');
const originalInnerHeight = Object.getOwnPropertyDescriptor(window, 'innerHeight');
const profile = { id: 'config-route-teacher', email: 'teacher@example.test', name: 'Giáo viên' };
const authSession = { user: { id: profile.id }, access_token: 'fixture-token' };

let sessionPayloads;

function LocationProbe() {
  const location = useLocation();
  return createElement('output', null, location.pathname + location.search + location.hash);
}

beforeEach(() => {
  sessionPayloads = {};
  const storage = new Map();
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 915 });
  Object.defineProperty(window, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, String(value)),
      removeItem: (key) => storage.delete(key),
    },
  });
  useAuthStore.setState({
    status: 'authenticated',
    session: authSession,
    user: profile,
  });
  auth.getSession = async () => ({ data: { session: authSession }, error: null });
  auth.onAuthStateChange = () => ({ data: { subscription: { unsubscribe() {} } } });
  api.defaults.adapter = async (config) => {
    const url = String(config.url || '');
    if (url === '/users/me') {
      return { config, data: profile, status: 200, headers: {} };
    }
    const match = url.match(/^\/sessions\/([^/]+)/);
    if (match) {
      const id = decodeURIComponent(match[1]);
      if (url.endsWith('/source-artifacts')) {
        if (sessionPayloads[id]) {
          sessionPayloads[id] = {
            ...sessionPayloads[id],
            blueprint_summary: {
              is_ready: true,
              is_stale: false,
              total_questions: 1,
              supported_modes: [{ id: 'NUMERIC_CONSTANT', is_available: true }],
            },
          };
        }
        return {
          config,
          data: {
            session_id: id,
            ready: true,
            canonical_status: 'ready',
            supported_modes: ['NUMERIC_CONSTANT'],
            total_questions: 1,
            completed_count: 1,
          },
          status: 200,
          headers: {},
        };
      }
      if (url.includes('/generation-status')) {
        return {
          config,
          data: { session_status: sessionPayloads[id]?.status || 'generating', total_count: 2, completed_count: 1 },
          status: 200,
          headers: {},
        };
      }
      if (sessionPayloads[id]) {
        return { config, data: sessionPayloads[id], status: 200, headers: {} };
      }
    }
    return { config, data: { items: [], total: 0, page: 1, page_size: 20 }, status: 200, headers: {} };
  };
});

afterEach(() => {
  api.defaults.adapter = originalAdapter;
  for (const key of Object.keys(auth)) if (!(key in originalAuth)) delete auth[key];
  Object.assign(auth, originalAuth);
  if (originalSessionStorage) {
    Object.defineProperty(window, 'sessionStorage', originalSessionStorage);
  } else {
    delete window.sessionStorage;
  }
  if (originalInnerHeight) {
    Object.defineProperty(window, 'innerHeight', originalInnerHeight);
  } else {
    delete window.innerHeight;
  }
});

async function mountRoute(t, path) {
  const container = document.createElement('div');
  const detach = attachS04TestRoot(container);
  const root = createRoot(container);
  t.after(() => act(() => { root.unmount(); detach(); }));
  await act(async () => {
    root.render(
      createElement(
        MemoryRouter,
        {
          initialEntries: [path],
          future: { v7_startTransition: true, v7_relativeSplatPath: true },
        },
        createElement(AppRoutes),
        createElement(LocationProbe)
      )
    );
  });
  return container;
}

test('PublicEntryShell enters entry-mode-config on /session/:id/stage2 direct URL with instant reveal (no arrival motion) and zero U+00B7', async (t) => {
  sessionPayloads['s04-route-1'] = {
    id: 's04-route-1',
    title: 'De_dai_so_10.docx',
    status: 'blueprinted',
    source_questions: [
      { id: 'q1', question_no: 1, question_text: 'x + 1 = 0', is_confirmed: true },
      { id: 'q2', question_no: 2, question_text: 'x - 2 = 0', is_confirmed: true },
    ],
    blueprint_summary: { is_ready: true, is_stale: false, total_questions: 2, supported_modes: [] },
  };

  const container = await mountRoute(t, '/session/s04-route-1/stage2');
  assert.equal(container.querySelector('output').textContent, '/session/s04-route-1/stage2');

  const main = container.querySelector('main');
  assert.ok(main, 'Phải có main PublicEntryShell');
  const mainClass = String(main.getAttribute('class') || '');
  assert.ok(mainClass.includes('entry-mode-config'));
  assert.equal(mainClass.includes('entry-mode-config-flow'), false);

  assert.ok(container.querySelector('.s04-background'), 'Phải render S04Background');
  const tray = container.querySelector('.s04-tray');
  assert.ok(tray, 'Phải render S04 tray');
  assert.equal(tray.getAttribute('data-config-reveal'), 'false', 'Truy cập trực tiếp không replay motion S03->S04');
  assert.equal(container.querySelector('#config-heading')?.textContent.trim(), 'Cấu hình mã đề');
  assert.equal(container.textContent.includes('\u00b7'), false);
});

test('BUG-09 automatic S03 readiness opens S04 without a pointer or video handoff', async (t) => {
  const handoffId = '10000000-0000-4000-8000-000000000001';
  sessionPayloads[handoffId] = {
    id: handoffId,
    user_id: profile.id,
    title: 'De_handoff.docx',
    subject: 'Toán',
    grade: 10,
    status: 'blueprinted',
    source_revision: '20000000-0000-4000-8000-000000000001',
    created_at: '2026-11-02T00:00:00Z',
    updated_at: '2026-11-02T00:00:00Z',
    exam_versions: [],
    source_questions: [
      {
        id: 'q1',
        session_id: handoffId,
        question_no: 1,
        raw_content: '2x = 4',
        options: { A: '1', B: '2', C: '3', D: '4' },
        correct_key: 'B',
        question_blueprints: { internal: 'PRIVATE_BLUEPRINT' },
      },
    ],
    blueprint_summary: { is_ready: false },
  };

  const container = await mountRoute(t, `/session/${handoffId}/stage1`);
  assert.equal(container.querySelector('output').textContent, `/session/${handoffId}/stage2`);
  assert.ok(container.querySelector('main').getAttribute('class').includes('entry-mode-config'));
  assert.ok(container.querySelector('.s04-tray'));
  assert.equal(container.querySelector('.s04-tray').getAttribute('data-config-reveal'), 'false');
  assert.doesNotMatch(container.textContent, /Tiếp tục cấu hình/);
});

test('Stage2ConfigPage wires Outlet configArrival -> data-config-reveal and settleConfigMotion when confirm modal opens', async (t) => {
  sessionPayloads['s04-outlet-1'] = {
    id: 's04-outlet-1',
    title: 'De_outlet.docx',
    status: 'blueprinted',
    source_questions: [{ id: 'q1', question_no: 1 }],
    blueprint_summary: { is_ready: true, is_stale: false, total_questions: 1, supported_modes: [] },
  };

  let settleCalls = 0;
  let surfaceStates = [];

  function ShellOutletStub() {
    const [configArrival, setConfigArrival] = useState({ key: 'k-arrival', instant: false });
    return createElement(Outlet, {
      context: {
        configArrival,
        settleConfigMotion: () => {
          settleCalls += 1;
          setConfigArrival(null);
        },
        setConfigSurfaceActive: (active) => {
          surfaceStates.push(Boolean(active));
        },
      },
    });
  }

  const container = document.createElement('div');
  const detach = attachS04TestRoot(container);
  const root = createRoot(container);
  t.after(() => act(() => { root.unmount(); detach(); }));

  await act(async () => {
    root.render(
      createElement(
        MemoryRouter,
        {
          initialEntries: ['/session/s04-outlet-1/stage2'],
          future: { v7_startTransition: true, v7_relativeSplatPath: true },
        },
        createElement(
          Routes,
          null,
          createElement(
            Route,
            { element: createElement(ShellOutletStub) },
            createElement(Route, {
              path: '/session/:id/stage2',
              element: createElement(Stage2ConfigPage, {
                loadSession: async (id) => sessionPayloads[id],
              }),
            })
          )
        )
      )
    );
  });

  assert.equal(surfaceStates.at(-1), true, 'S04 form giữ configSurfaceActive = true');
  const tray = container.querySelector('.s04-tray');
  assert.ok(tray);
  assert.equal(tray.getAttribute('data-config-reveal'), 'true', 'configArrival kích hoạt data-config-reveal');

  const form = container.querySelector('form');
  await act(async () => {
    form.dispatchEvent({ type: 'submit', bubbles: true, cancelable: true, preventDefault() {} });
  });

  assert.equal(settleCalls, 1, 'Mở modal xác nhận phải gọi settleConfigMotion');
  assert.ok(document.body.querySelector('.flow-modal'), 'Modal xác nhận phải mở');
  assert.equal(
    container.querySelector('.s04-tray').getAttribute('data-config-reveal'),
    'false',
    'Sau settleConfigMotion, data-config-reveal trở về false'
  );
});

test('Stage2ConfigPage generating status switches PublicEntryShell to entry-mode-config-flow and hides S04Background, while /help stays outside shell', async (t) => {
  sessionPayloads['s05-route-1'] = {
    id: 's05-route-1',
    title: 'De_S05.docx',
    status: 'generating',
    config: { n_versions: 2, active_variation_modes: [] },
    source_questions: [{ id: 'q1', question_no: 1 }],
    blueprint_summary: { is_ready: true, total_questions: 1, supported_modes: [] },
  };

  const s05Container = await mountRoute(t, '/session/s05-route-1/stage2');
  const mainS05 = s05Container.querySelector('main');
  assert.ok(mainS05);
  assert.equal(s05Container.querySelectorAll('main').length, 1, 'S05 must not nest main landmarks');
  assert.ok(
    String(mainS05.getAttribute('class') || '').includes('entry-mode-config-flow'),
    'Khi chuyển sang S05 generating phải bật entry-mode-config-flow'
  );
  assert.equal(s05Container.querySelector('.s04-background'), null, 'S05 phải gỡ S04Background');
  assert.ok(s05Container.querySelector('[data-s05-screen="glass-mirroring"]'));
  assert.equal(s05Container.querySelector('.generation-table'), null);
  assert.ok(s05Container.textContent.includes('Chi tiết tiến độ'));

  const helpContainer = await mountRoute(t, '/help');
  assert.equal(helpContainer.querySelector('output').textContent, '/help');
  assert.equal(helpContainer.querySelector('.exam-entry'), null, '/help nằm ngoài PublicEntryShell');
});

test('BUG-09 automatic readiness does not wait for decoded media or paint invalid canvas coordinates', async t => {
  const id = '10000000-0000-4000-8000-000000000077';
  sessionPayloads[id] = readySourcePayload(id);
  const container = await mountRoute(t, `/session/${id}/stage1`);
  assert.equal(container.querySelector('output').textContent, `/session/${id}/stage2`);
  assert.equal(container.querySelector('.s04-tray').getAttribute('data-config-reveal'), 'false');
  assert.doesNotMatch(container.textContent, /NaN/);
});

function readySourcePayload(id) {
  return { id, user_id: profile.id, title: 'Ready source', subject: 'Toán', grade: 10,
    status: 'blueprinted', source_revision: '20000000-0000-4000-8000-000000000077',
    created_at: '2026-12-02T00:00:00Z', updated_at: '2026-12-02T00:00:00Z', exam_versions: [],
    source_questions: [{ id: 'q1', session_id: id, question_no: 1, raw_content: '2x = 4',
      options: { A: '1', B: '2', C: '3', D: '4' }, correct_key: 'B' }],
    blueprint_summary: { is_ready: true, total_questions: 1, supported_modes: [] } };
}

test('BUG-09 StrictMode automatic readiness enters S04 without requiring a pointer action', async t => {
  const id = '10000000-0000-4000-8000-000000000078';
  sessionPayloads[id] = readySourcePayload(id);
  const container = document.createElement('div'), root = createRoot(container);
  const detach = attachS04TestRoot(container);
  t.after(() => act(() => { root.unmount(); detach(); }));
  await act(async () => root.render(createElement(StrictMode, null,
    createElement(MemoryRouter, { initialEntries: [`/session/${id}/stage1`] },
      createElement(AppRoutes), createElement(LocationProbe)))));
  assert.equal(container.querySelector('output').textContent, `/session/${id}/stage2`);
  assert.ok(container.querySelector('.s04-tray'));
  assert.doesNotMatch(container.textContent, /Tiếp tục cấu hình/);
});

const configUuid = 'abcdefab-abcd-4abc-8abc-abcdefabcdef';
const configConfirmationCases = [
  { name: 'numeric ID', id: '10000000-0000-4000-8000-000000000066', routeId: '10000000-0000-4000-8000-000000000066' },
  { name: 'uppercase route', id: configUuid, routeId: configUuid.toUpperCase() },
  { name: 'mixed-case route', id: configUuid, routeId: 'AbCdEfAb-aBcD-4AbC-8aBc-AbCdEfAbCdEf' },
  { name: 'uppercase API', id: configUuid.toUpperCase(), routeId: configUuid },
];
for (const { name, id, routeId } of configConfirmationCases) {
  for (const canonicalStatus of ['ready', 'pending']) {
    test(`BUG-09 draft ${canonicalStatus}, ${name} opens configuration once the source is confirmed`, async t => {
      sessionPayloads[id] = { ...readySourcePayload(id), status: 'draft', blueprint_summary: { is_ready: false } };
      const adapter = api.defaults.adapter;
      const ready = canonicalStatus === 'ready';
      api.defaults.adapter = async config => {
        if (config.url === `/sessions/${routeId}`) return { config, status: 200, headers: {}, data: sessionPayloads[id] };
        if (config.url === `/sessions/${id}/confirm-source`) {
          sessionPayloads[id] = { ...sessionPayloads[id], status: 'blueprinted' };
          return { config, status: 200, headers: {}, data: { session_id: id,
            confirmation_id: config.headers.get('Idempotency-Key'), status: 'blueprinted', canonical_status: canonicalStatus } };
        }
        if (config.url === `/sessions/${id}/source-artifacts` && !ready) return { config, status: 200, headers: {},
          data: { session_id: id, ready: false, canonical_status: 'pending', total_questions: 1, completed_count: 1, supported_modes: null } };
        return adapter(config);
      };
      const container = await mountRoute(t, `/session/${routeId}/stage1`);
      const main = container.querySelector('main');
      const confirm = [...container.querySelectorAll('button')].find(button => button.textContent.includes('Xác nhận đề gốc và tiếp tục'));
      await act(async () => confirm.click());
      assert.equal(container.querySelector('output').textContent, `/session/${id}/stage2`);
      assert.ok(container.querySelector('main') === main, 'same shell survives confirmed S03->S04 transition');
      assert.ok(container.querySelector('.s04-tray'));
      assert.equal(container.querySelector('.s04-tray').getAttribute('data-config-reveal'), 'false');
    });
  }
}

test('S03 UUID identity rejects invalid or different session signals and null cleanup cannot unlock metadata', async t => {
  const id = configUuid, routeId = id.toUpperCase();
  sessionPayloads[id] = { id, user_id: profile.id, status: 'draft', title: 'UUID guard source',
    subject: 'Toán', grade: 10, source_revision: '20000000-0000-4000-8000-000000000066',
    created_at: '2026-12-02T00:00:00Z', updated_at: '2026-12-02T00:00:00Z',
    exam_versions: [], source_questions: [{ id: 'q1', session_id: id, question_no: 1, raw_content: '2x = 4',
      options: { A: '1', B: '2', C: '3', D: '4' }, correct_key: 'B' }] };
  const adapter = api.defaults.adapter;
  api.defaults.adapter = async config => config.url === `/sessions/${routeId}`
    ? { config, status: 200, headers: {}, data: sessionPayloads[id] } : adapter(config);
  const container = await mountRoute(t, `/session/${routeId}/stage1`);
  // Read the real component boundary through the DOM harness, without a replacement controller.
  const button = [...container.querySelectorAll('button')].find(node => node.textContent.includes('Xác nhận đề gốc và tiếp tục'));
  assert.ok(button, 'source confirmation is rendered');
  let fiber = button[Object.keys(button).find(key => key.startsWith('__reactFiber$'))];
  while (fiber && typeof fiber.memoizedProps?.onSourceStateChange !== 'function') fiber = fiber.return;
  assert.ok(fiber, 'Source panel callbacks are mounted in the route');
  const signals = fiber.memoizedProps;
  const snapshot = { sessionId: id, sourceRevision: sessionPayloads[id].source_revision, status: 'blueprinted', confirmed: true };
  for (const sessionId of ['abcdefab-abcd-4abc-8abc-abcdefabcdee', undefined, null, 42, '']) {
    await act(async () => {
      signals.onSourceStateChange({ ...snapshot, sessionId });
    });
    assert.ok(container.querySelector('button[aria-label="Sửa tên bộ đề"]'), 'wrong identity cannot lock a different source');
    assert.equal(container.querySelector('[data-config-motion]'), null);
  }
  await act(async () => signals.onConfirmed({ ...sessionPayloads[id], id: 'abcdefab-abcd-4abc-8abc-abcdefabcdee',
    status: 'blueprinted', blueprint_summary: { is_ready: true } }));
  assert.equal(container.querySelector('output').textContent, `/session/${routeId}/stage1`);
  await act(async () => {
    signals.onSourceStateChange(snapshot);
  });
  assert.equal(container.querySelector('button[aria-label="Sửa tên bộ đề"]'), null);
  assert.equal(container.querySelector('[data-config-motion]'), null);
  await act(async () => signals.onSourceStateChange(null));
  assert.equal(container.querySelector('button[aria-label="Sửa tên bộ đề"]'), null, 'null status cleanup does not unlock confirmed metadata');
  assert.equal(container.querySelector('[data-config-motion]'), null);
});

test('S04 keeps edits during two minutes of analysis, connectivity loss and retry, then stops polling', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const id = '10000000-0000-4000-8000-000000000045';
  sessionPayloads[id] = { ...readySourcePayload(id), blueprint_summary: { is_ready: false } };
  const adapter = api.defaults.adapter;
  let status = 'running';
  let reads = 0;
  let retries = 0;
  const writes = [];
  api.defaults.adapter = async config => {
    if (config.url.endsWith('/source-artifacts/retry')) {
      retries++;
      status = 'ready';
    } else if (config.url.endsWith('/source-artifacts')) {
      reads++;
      if (status === 'offline') throw new Error('offline');
    } else {
      if (config.method !== 'get') writes.push(config.url);
      return adapter(config);
    }
    return { config, status: 200, headers: {}, data: {
      session_id: id, canonical_status: status, ready: status === 'ready',
      supported_modes: status === 'ready' ? [] : null,
      total_questions: 20, completed_count: status === 'ready' ? 20 : 8,
    } };
  };
  const container = await mountRoute(t, `/session/${id}/stage2`);
  const tick = () => act(async () => t.mock.timers.tick(2000));
  const submit = container.querySelector('button[type="submit"]');
  assert.equal(reads, 1);
  assert.notEqual(submit.getAttribute('disabled'), null);
  const four = [...container.querySelectorAll('input[name="s04-versions"]')][3];
  await act(async () => four.click());
  await act(async () => container.querySelector('form').dispatchEvent({ type: 'submit', bubbles: true, cancelable: true }));
  assert.equal(document.body.querySelector('.flow-modal'), null);
  for (let i = 0; i < 60; i++) await tick();
  assert.equal(reads, 61);
  assert.equal(four.checked, true);
  status = 'offline';
  await tick();
  assert.match(container.textContent, /Đang kết nối lại/);
  assert.ok(container.textContent.includes('8/20 câu'));
  document.hidden = true;
  try {
    await tick();
    assert.equal(reads, 62);
  } finally { document.hidden = false; }
  status = 'failed';
  await act(async () => document.dispatchEvent({ type: 'visibilitychange' }));
  await tick();
  assert.equal(reads, 63);
  const retry = [...container.querySelectorAll('button')].find(b => b.textContent.includes('Thử lại'));
  assert.ok(retry);
  await act(async () => { retry.click(); retry.click(); });
  assert.equal(retries, 1);
  await tick();
  assert.equal(reads, 63);
  assert.equal(submit.getAttribute('disabled'), null);
  assert.equal(four.checked, true);
  assert.match(container.textContent, /Đề đã sẵn sàng/);
  assert.deepEqual(writes, []);
});
