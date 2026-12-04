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
const { MemoryRouter, Outlet, Route, Routes, useLocation, useNavigate, useOutletContext } = await import('react-router-dom');
const { AppRoutes } = await import('../../App.jsx');
const { default: Stage2ConfigPage } = await import('../stage2-config/Stage2ConfigPage.jsx');
const { default: ConfigMotionLayer } = await import('../paper-motion/ConfigMotionLayer.jsx');
const { default: PublicEntryShell } = await import('./PublicEntryShell.jsx');
const { default: Stage1Route } = await import('../stage1-ingestion/Stage1Route.jsx');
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
  assert.equal(container.querySelector('#config-heading')?.textContent.trim(), 'Bước 2/4 Cấu hình và sinh đề');
  assert.equal(container.textContent.includes('\u00b7'), false);
});

test('Pointer proceed from S03 Stage1Route -> S04 Stage2ConfigPage preserves PublicEntryShell and degrades gracefully when video is not buffered', async (t) => {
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
  const mainBefore = container.querySelector('main');
  assert.ok(mainBefore, 'Stage 1 nằm trong PublicEntryShell');

  const proceedBtn = Array.from(container.querySelectorAll('button')).find((b) =>
    b.textContent.includes('Tiếp tục cấu hình')
  );
  assert.ok(proceedBtn, 'Stage 1 ready phải hiển thị nút Tiếp tục cấu hình');

  await act(async () => {
    proceedBtn.dispatchEvent({
      type: 'click',
      bubbles: true,
      button: 0,
      detail: 1,
      preventDefault() {},
    });
  });

  assert.equal(container.querySelector('output').textContent, `/session/${handoffId}/stage2`);
  assert.equal(container.querySelector('main'), mainBefore, 'PublicEntryShell giữ nguyên shell qua boundary S03 -> S04');
  assert.ok(String(container.querySelector('main').getAttribute('class') || '').includes('entry-mode-config'));

  const tray = container.querySelector('.s04-tray');
  assert.ok(tray, 'S04 tray phải hiển thị sau điều hướng từ S03');
  assert.equal(
    tray.getAttribute('data-config-reveal'),
    'false',
    'Khi video chưa decode trong Node domHarness, shell fallback an toàn sang instant reveal'
  );
  assert.equal(container.querySelector('#config-heading')?.textContent.trim(), 'Bước 2/4 Cấu hình và sinh đề');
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

test('S03 -> S04 pointer proceed with decoded posters and buffered video paints finite canvas coordinates (never NaN black canvas) and keeps canvas visible across re-renders', async (t) => {
  const originalImage = globalThis.Image;
  const originalCreateImageBitmap = globalThis.createImageBitmap;
  const originalGetContext = window.HTMLElement.prototype.getContext;
  const originalRaf = globalThis.requestAnimationFrame;
  const originalCancelRaf = globalThis.cancelAnimationFrame;

  const drawCalls = [];
  class DecodedFakeImage {
    width = 1440;
    height = 810;
    src = '';
    decoding = 'async';
    decode() {
      return Promise.resolve();
    }
  }

  globalThis.createImageBitmap = undefined;
  globalThis.Image = DecodedFakeImage;
  window.HTMLElement.prototype.getContext = function getContext(type) {
    if (this.tagName === 'CANVAS' && type === '2d') {
      return {
        fillStyle: '',
        fillRect() {},
        drawImage(...args) {
          drawCalls.push(args);
        },
      };
    }
    return null;
  };
  let rafId = 0;
  const rafQueue = [];
  globalThis.requestAnimationFrame = (cb) => {
    rafQueue.push(cb);
    return ++rafId;
  };
  globalThis.cancelAnimationFrame = () => {};

  t.after(() => {
    globalThis.Image = originalImage;
    globalThis.createImageBitmap = originalCreateImageBitmap;
    window.HTMLElement.prototype.getContext = originalGetContext;
    globalThis.requestAnimationFrame = originalRaf;
    globalThis.cancelAnimationFrame = originalCancelRaf;
  });

  const handoffId = '10000000-0000-4000-8000-000000000099';
  sessionPayloads[handoffId] = {
    id: handoffId,
    user_id: profile.id,
    title: 'De_motion_full.docx',
    subject: 'Toán',
    grade: 10,
    status: 'blueprinted',
    source_revision: '20000000-0000-4000-8000-000000000099',
    created_at: '2026-11-02T00:00:00Z',
    updated_at: '2026-11-02T00:00:00Z',
    exam_versions: [],
    source_questions: [
      {
        id: 'q1',
        session_id: handoffId,
        question_no: 1,
        raw_content: 'x + 5 = 9',
        options: { A: '2', B: '4', C: '6', D: '8' },
        correct_key: 'B',
        question_blueprints: { internal: 'PRIVATE_BLUEPRINT' },
      },
    ],
    blueprint_summary: { is_ready: false },
  };

  const container = await mountRoute(t, `/session/${handoffId}/stage1`);
  const main = container.querySelector('main');
  main.clientWidth = 1440;
  main.clientHeight = 915;
  main.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1440, height: 915 });

  // Flush async poster decodes + video preload on S03 blueprinted state
  await act(async () => {
    window.dispatchEvent({ type: 'resize' });
    await new Promise((resolve) => setTimeout(resolve, 20));
  });

  const video = container.querySelector('video');
  assert.ok(video, 'ConfigMotionLayer mounts hidden preload video on S03 blueprinted');
  video.readyState = 4;
  video.videoWidth = 1440;
  video.videoHeight = 810;
  video.currentTime = 0;
  video.play = async () => {};
  video.pause = () => {};

  const proceedBtn = Array.from(container.querySelectorAll('button')).find((b) =>
    b.textContent.includes('Tiếp tục cấu hình')
  );
  assert.ok(proceedBtn);

  await act(async () => {
    proceedBtn.dispatchEvent({
      type: 'click',
      bubbles: true,
      button: 0,
      detail: 1,
      preventDefault() {},
    });
  });

  assert.equal(container.querySelector('output').textContent, `/session/${handoffId}/stage2`);
  const tray = container.querySelector('.s04-tray');
  assert.equal(tray.getAttribute('data-config-reveal'), 'true', 'Full S03->S04 motion activates configArrival');
  assert.equal(main.getAttribute('data-config-artwork'), 'canvas', 'Canvas artwork mode active immediately on S04 commit');

  const canvas = container.querySelector('.config-motion-canvas');
  assert.ok(canvas);
  assert.notEqual(canvas.style.opacity, '0', 'Canvas must not carry inline opacity: 0 overriding CSS');

  // Run a video tick and verify every single drawImage numeric coordinate is finite (never NaN)
  await act(async () => {
    video.currentTime = 0.4;
    const nextTick = rafQueue.shift();
    nextTick?.();
  });

  assert.ok(drawCalls.length >= 2, 'Must paint initial pose and video frame onto canvas');
  for (const args of drawCalls) {
    const numericArgs = args.slice(1);
    assert.equal(
      numericArgs.every(Number.isFinite),
      true,
      `Every drawImage coordinate must be finite, got: ${JSON.stringify(numericArgs)}`,
    );
  }

  // Settle via confirm modal open -> paints final pose-0224 cleanly and keeps data-config-artwork='canvas'
  const form = container.querySelector('form');
  await act(async () => {
    form.dispatchEvent({ type: 'submit', bubbles: true, cancelable: true, preventDefault() {} });
  });
  assert.ok(document.body.querySelector('.flow-modal'));
  assert.equal(main.getAttribute('data-config-artwork'), 'canvas');
  assert.notEqual(canvas.style.opacity, '0');
});

function installConfigMedia(t) {
  const saved = { Image: globalThis.Image, bitmap: globalThis.createImageBitmap,
    context: window.HTMLElement.prototype.getContext, raf: globalThis.requestAnimationFrame,
    cancel: globalThis.cancelAnimationFrame };
  globalThis.createImageBitmap = undefined;
  globalThis.Image = class { width = 1440; height = 810; decode() { return Promise.resolve(); } };
  window.HTMLElement.prototype.getContext = () => ({ fillRect() {}, drawImage() {} });
  const rafs = new Map(); let id = 0;
  globalThis.requestAnimationFrame = callback => { rafs.set(++id, callback); return id; };
  globalThis.cancelAnimationFrame = key => rafs.delete(key);
  t.after(() => {
    globalThis.Image = saved.Image; globalThis.createImageBitmap = saved.bitmap;
    window.HTMLElement.prototype.getContext = saved.context;
    globalThis.requestAnimationFrame = saved.raf; globalThis.cancelAnimationFrame = saved.cancel;
  });
  return () => { const batch = [...rafs.values()]; rafs.clear(); batch.forEach(callback => callback()); };
}

async function mountConfigLayer(t, extra = {}) {
  const host = document.createElement('main');
  host.clientWidth = 1440; host.clientHeight = 915;
  const detach = attachS04TestRoot(host);
  const root = createRoot(host);
  const ref = { current: host }, apiRef = { current: null };
  let props = { hostRef: ref, ref: apiRef, mode: 'source', routeKey: 'source-key',
    sourceComplete: true, allowPreload: true, instant: false, ...extra };
  const render = async patch => {
    props = { ...props, ...patch };
    await act(async () => { root.render(createElement(ConfigMotionLayer, props)); await new Promise(resolve => setTimeout(resolve, 10)); });
  };
  t.after(() => act(() => { root.unmount(); detach(); }));
  await render({});
  return { host, render, apiRef };
}

test('S03 config warmup is allowed after a previous instant arrival while current reduced-motion is off', async t => {
  installConfigMedia(t);
  const { host } = await mountConfigLayer(t, { instant: true, allowPreload: true });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
  assert.ok(host.querySelector('video').src, 'previous instant must not prevent the next pointer video preload');
  assert.equal(host.querySelector('[data-config-motion]').getAttribute('data-config-cache'), '2');
});

test('S04 waits on the first poster and joins media becoming ready after navigation instead of showing endpoint', async t => {
  const tick = installConfigMedia(t);
  const { host, render } = await mountConfigLayer(t);
  const video = host.querySelector('video');
  video.readyState = 1; video.videoWidth = 1440; video.videoHeight = 810;
  video.currentTime = 0; video.play = async () => {}; video.pause = () => {};
  const startedAt = performance.now();
  await render({ mode: 'config', routeKey: 'config-key', requested: true, allowPreload: false,
    startedAt, startRect: { x: 0, y: 137, width: 1440, height: 810, viewportWidth: 1440, viewportHeight: 915 } });
  const layer = host.querySelector('[data-config-motion]');
  assert.equal(layer.getAttribute('data-config-phase'), 'waiting-media');
  assert.equal(layer.getAttribute('data-config-slot'), '0', 'waiting must not display endpoint then rewind');
  await act(async () => {
    video.readyState = 2;
    video.dispatchEvent({ type: 'loadeddata' });
    tick();
  });
  assert.equal(layer.getAttribute('data-config-phase'), 'playing');
  assert.ok(video.currentTime >= 0);
  assert.equal(layer.getAttribute('data-config-cache'), '2');
});

test('StrictMode shell keyboard entry into S03 still preloads and the next pointer handoff joins cold video', async t => {
  const tick = installConfigMedia(t);
  const id = '10000000-0000-4000-8000-000000000088';
  sessionPayloads[id] = { id, user_id: profile.id, status: 'blueprinted', title: 'Strict cold source',
    subject: 'Toán', grade: 10, source_revision: '20000000-0000-4000-8000-000000000088',
    created_at: '2026-11-02T00:00:00Z', updated_at: '2026-11-02T00:00:00Z',
    source_questions: [{ id: 'q1', session_id: id, question_no: 1, raw_content: 'x = 2',
      options: { A: '1', B: '2', C: '3', D: '4' }, correct_key: 'B' }],
    exam_versions: [], blueprint_summary: { is_ready: false } };
  function KeyboardLibrary() {
    const context = useOutletContext(), navigate = useNavigate();
    return createElement('button', { onClick: event => {
      const target = '/session/' + id + '/stage1';
      context.prepareSourceArrival(event, target);
      navigate(target);
    } }, 'keyboard source');
  }
  const container = document.createElement('div');
  const detach = attachS04TestRoot(container), root = createRoot(container);
  t.after(() => act(() => { root.unmount(); detach(); }));
  await act(async () => {
    root.render(createElement(StrictMode, null,
      createElement(MemoryRouter, { initialEntries: ['/dashboard'],
        future: { v7_startTransition: true, v7_relativeSplatPath: true } },
      createElement(Routes, null, createElement(Route, { element: createElement(PublicEntryShell) },
        createElement(Route, { path: '/dashboard', element: createElement(KeyboardLibrary) }),
        createElement(Route, { path: '/session/:sessionId/stage1', element: createElement(Stage1Route) }),
        createElement(Route, { path: '/session/:sessionId/stage2', element: createElement(Stage2ConfigPage) }))))));
  });
  const main = container.querySelector('main');
  main.clientWidth = 1440; main.clientHeight = 915;
  main.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1440, height: 915 });
  await act(async () => {
    container.querySelector('button').dispatchEvent({ type: 'click', bubbles: true, detail: 0, preventDefault() {} });
  });
  await act(async () => {
    window.dispatchEvent({ type: 'resize' }); await new Promise(resolve => setTimeout(resolve, 20));
  });
  const video = container.querySelector('video');
  assert.ok(video.src, 'S03 video warms despite keyboard navigation into S03');
  video.readyState = 1; video.videoWidth = 1440; video.videoHeight = 810;
  video.currentTime = 0; let plays = 0; video.play = async () => { plays++; }; video.pause = () => {};
  const proceed = [...container.querySelectorAll('button')].find(button => button.textContent.includes('Tiếp tục cấu hình'));
  assert.ok(proceed);
  await act(async () => { proceed.dispatchEvent({ type: 'click', bubbles: true, detail: 1, preventDefault() {} }); });
  const layer = container.querySelector('[data-config-motion]');
  assert.equal(container.querySelector('main'), main);
  assert.equal(layer.getAttribute('data-config-phase'), 'waiting-media');
  assert.equal(container.querySelector('.s04-tray').getAttribute('data-config-reveal'), 'true');
  await act(async () => { video.readyState = 2; video.dispatchEvent({ type: 'canplay' }); tick(); });
  assert.equal(layer.getAttribute('data-config-phase'), 'playing');
  assert.equal(plays, 1, 'StrictMode and media events cannot double-start the controller');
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
    test(`draft confirmation ${canonicalStatus}, ${name} warms MP4 from child state before pointer proceed`, async t => {
      const tick = installConfigMedia(t);
      sessionPayloads[id] = { id, user_id: profile.id, status: 'draft', title: 'Fresh draft source',
        subject: 'Toán', grade: 10, source_revision: '20000000-0000-4000-8000-000000000066',
        created_at: '2026-12-02T00:00:00Z', updated_at: '2026-12-02T00:00:00Z', exam_versions: [],
        source_questions: [{ id: 'q1', session_id: id, question_no: 1, raw_content: '2x = 4',
          options: { A: '1', B: '2', C: '3', D: '4' }, correct_key: 'B' }],
        blueprint_summary: { is_ready: false } };
      const adapter = api.defaults.adapter;
      api.defaults.adapter = async config => {
        if (config.url === `/sessions/${routeId}`) return { config, status: 200, headers: {}, data: sessionPayloads[id] };
        if (config.url === `/sessions/${id}/confirm-source`) {
          sessionPayloads[id] = { ...sessionPayloads[id], status: 'blueprinted' };
          return { config, status: 200, headers: {}, data: { session_id: id,
            confirmation_id: config.headers.get('Idempotency-Key'), status: 'blueprinted', canonical_status: canonicalStatus } };
        }
        return adapter(config);
      };
      const container = await mountRoute(t, `/session/${routeId}/stage1`);
      assert.equal(container.querySelector('output').textContent, `/session/${routeId}/stage1`, 'the router retains the supplied UUID case');
      const main = container.querySelector('main');
      main.clientWidth = 1440; main.clientHeight = 915;
      main.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1440, height: 915 });
      await act(async () => { window.dispatchEvent({ type: 'resize' }); });
      const video = container.querySelector('video');
      assert.ok(!video.src, 'an unconfirmed draft cannot preload config video');
      const confirm = [...container.querySelectorAll('button')].find(button => button.textContent.includes('Xác nhận đề gốc và tiếp tục'));
      assert.ok(confirm && !confirm.disabled);
      await act(async () => {
        confirm.dispatchEvent({ type: 'click', bubbles: true, detail: 1, preventDefault() {} });
      });
      assert.equal(container.querySelector('[data-config-motion]').getAttribute('data-config-preload'), 'true',
        'the confirmed source immediately publishes readiness regardless of UUID case');
      // Asset import is asynchronous; UUID correctness does not impose a 50ms I/O deadline.
      for (let attempt = 0; !video.src && attempt < 100; attempt++) {
        await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
      }
      assert.ok(video.src, 'confirmed child must warm MP4 even though route parent still holds draft');
      assert.ok(container.querySelector('section[aria-label="Trạng thái chuẩn bị cấu trúc đề"]'));
      assert.equal(container.querySelector('button[aria-label="Sửa tên bộ đề"]'), null);
      assert.equal(container.querySelector('select[aria-label="Khối lớp"]'), null);
      if (canonicalStatus === 'pending') {
        const pendingProceed = [...container.querySelectorAll('button')].find(button => button.textContent.includes('Tiếp tục cấu hình'));
        assert.notEqual(pendingProceed.getAttribute('disabled'), null, 'media preload cannot bypass canonical readiness');
        await act(async () => { await new Promise(resolve => setTimeout(resolve, 2100)); });
      }
      video.readyState = 2; video.seeking = false; video.currentTime = 0;
      video.videoWidth = 1440; video.videoHeight = 810;
      let plays = 0; video.play = async () => { plays++; }; video.pause = () => {};
      const proceed = [...container.querySelectorAll('button')].find(button => button.textContent.includes('Tiếp tục cấu hình'));
      assert.ok(proceed && proceed.getAttribute('disabled') === null);
      await act(async () => { proceed.dispatchEvent({ type: 'click', bubbles: true, detail: 1, preventDefault() {} }); });
      await act(async () => { tick(); });
      assert.equal(container.querySelector('output').textContent, `/session/${id}/stage2`);
      assert.equal(container.querySelector('video'), video, 'route must preserve the preload video instance');
      const layer = container.querySelector('[data-config-motion]');
      assert.equal(layer.getAttribute('data-config-phase'), 'playing', JSON.stringify({ plays,
        readyState: video.readyState, pending: layer.getAttribute('data-config-pending'), cache: layer.getAttribute('data-config-cache'),
        reason: layer.getAttribute('data-config-reason') }));
      assert.equal(plays, 1);
    });
  }
}

test('cold config posters use a captured source band while real route media joins before decode', async t => {
  const tick = installConfigMedia(t), pending = [];
  globalThis.Image = class { width = 1440; height = 810; decode() { return new Promise(resolve => pending.push(resolve)); } };
  const { host, render, apiRef } = await mountConfigLayer(t, { allowPreload: false });
  const source = document.createElement('img'); source.setAttribute('data-source-paper-still', '');
  source.complete = true; source.naturalWidth = 1440; source.naturalHeight = 350; source.style.opacity = '1';
  host.appendChild(source);
  assert.equal(apiRef.current.captureSource({ left: 0, top: 565, width: 1440, height: 350 }), true);
  await render({ mode: 'config', requested: true, routeKey: 'cold-config', startedAt: performance.now(),
    startRect: { x: 0, y: 137, width: 1440, height: 810, viewportWidth: 1440, viewportHeight: 915 } });
  const layer = host.querySelector('[data-config-motion]'), video = host.querySelector('video');
  assert.equal(layer.getAttribute('data-config-phase'), 'waiting-assets');
  assert.equal(layer.getAttribute('data-config-bridge'), 'true');
  assert.notEqual(layer.getAttribute('data-config-slot'), '224');
  video.readyState = 2; video.videoWidth = 1440; video.videoHeight = 810;
  video.seeking = false; video.currentTime = 0; video.play = async () => {}; video.pause = () => {};
  await act(async () => { video.dispatchEvent({ type: 'canplay' }); tick(); });
  assert.equal(layer.getAttribute('data-config-phase'), 'playing');
  assert.equal(layer.getAttribute('data-config-bridge'), 'false');
  const firstPaint = Number(layer.getAttribute('data-config-first-video-paint-elapsed'));
  assert.ok(firstPaint >= 0 && firstPaint < 1250);
  await act(async () => { pending.forEach(resolve => resolve()); await Promise.resolve(); });
  assert.equal(layer.getAttribute('data-config-phase'), 'playing', 'late posters cannot replace a playing video with endpoint');
});

test('old route signals and cleanup cannot revoke a newer source preload owner', async t => {
  installConfigMedia(t);
  let publish, navigate, routeKey;
  function SignalSource() {
    publish = useOutletContext().setConfigPreloadReady; navigate = useNavigate(); routeKey = useLocation().key;
    return null;
  }
  const container = document.createElement('div');
  const detach = attachS04TestRoot(container), root = createRoot(container);
  t.after(() => act(() => { root.unmount(); detach(); }));
  await act(async () => { root.render(createElement(MemoryRouter, { initialEntries: ['/session/one/stage1'],
    future: { v7_startTransition: true, v7_relativeSplatPath: true } },
    createElement(Routes, null, createElement(Route, { element: createElement(PublicEntryShell) },
      createElement(Route, { path: '/session/:id/stage1', element: createElement(SignalSource) }))))); });
  const oldOwner = {}, nextOwner = {}, accountKey = `${profile.id}:${useAuthStore.getState().sessionVersion}`;
  const snapshot = { sessionId: 'one', sourceRevision: 'revision-one', accountKey, routeKey, confirmed: true };
  await act(async () => { publish(oldOwner, snapshot); });
  assert.equal(container.querySelector('[data-config-motion]').getAttribute('data-config-preload'), 'true');
  await act(async () => { navigate('/session/two/stage1'); });
  await act(async () => { publish(nextOwner, { ...snapshot, sessionId: 'two', routeKey, sourceRevision: 'revision-two' }); });
  await act(async () => { publish(oldOwner, null); publish(oldOwner, snapshot); });
  assert.equal(container.querySelector('[data-config-motion]').getAttribute('data-config-preload'), 'true');
  await act(async () => { publish(nextOwner, { ...snapshot, sessionId: 'two', routeKey, confirmed: false }); });
  assert.equal(container.querySelector('[data-config-motion]').getAttribute('data-config-preload'), 'false');
});

test('S03 UUID identity rejects invalid or different session signals and null cleanup cannot unlock metadata', async t => {
  installConfigMedia(t);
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
      signals.onConfigPreloadChange({ ...snapshot, sessionId });
    });
    assert.ok(container.querySelector('button[aria-label="Sửa tên bộ đề"]'), 'wrong identity cannot lock a different source');
    assert.equal(container.querySelector('[data-config-motion]').getAttribute('data-config-preload'), 'false');
  }
  await act(async () => signals.onConfirmed({ ...sessionPayloads[id], id: 'abcdefab-abcd-4abc-8abc-abcdefabcdee',
    status: 'blueprinted', blueprint_summary: { is_ready: true } }));
  assert.equal(container.querySelector('output').textContent, `/session/${routeId}/stage1`);
  await act(async () => {
    signals.onSourceStateChange(snapshot);
    signals.onConfigPreloadChange(snapshot);
  });
  assert.equal(container.querySelector('button[aria-label="Sửa tên bộ đề"]'), null);
  assert.equal(container.querySelector('[data-config-motion]').getAttribute('data-config-preload'), 'true');
  await act(async () => { signals.onSourceStateChange(null); signals.onConfigPreloadChange(null); });
  assert.equal(container.querySelector('button[aria-label="Sửa tên bộ đề"]'), null, 'null status cleanup does not unlock confirmed metadata');
  assert.equal(container.querySelector('[data-config-motion]').getAttribute('data-config-preload'), 'false');
});
