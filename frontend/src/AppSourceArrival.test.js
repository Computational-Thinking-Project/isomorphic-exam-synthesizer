import assert from 'node:assert/strict';
import { register } from 'node:module';
import { after, afterEach, beforeEach, test } from 'node:test';
import { act, createElement } from 'react';
import { useAuthStore } from './features/auth/authStore.js';
import { auth } from './services/test-support/supabase.stub.js';
import { ensureDomEnvironment } from './test-support/domHarness.js';

ensureDomEnvironment();
document.oninput = null;
register('./test-loader.mjs', import.meta.url);
register('./services/test-support/auth-loader.js', import.meta.url);

const { createRoot } = await import('react-dom/client');
const { MemoryRouter, useLocation, useNavigate } = await import('react-router-dom');
const { AppRoutes } = await import('./App.jsx');
const { api } = await import('./services/api.js');

const originalAdapter = api.defaults.adapter;
const originalAuth = { ...auth };
const originalImage = globalThis.Image;
const originalRaf = globalThis.requestAnimationFrame;
const originalCancelRaf = globalThis.cancelAnimationFrame;
const originalGetContext = window.HTMLElement.prototype.getContext;

const profile = { id: 'teacher-a', email: 'teacher@example.test', name: 'Giáo viên A' };
const sessionA = { user: { id: 'teacher-a' }, access_token: 'token-a' };

const draftItem = (id = 'session-draft', title = 'Đề nháp Đại số') => ({
  id,
  user_id: 'teacher-a',
  title,
  display_name: title,
  subject: 'Toán',
  grade: 12,
  status: 'draft',
  created_at: '2026-11-30T00:00:00Z',
  updated_at: '2026-11-30T00:00:00Z',
});

const detailFor = (id, overrides = {}) => ({
  ...draftItem(id),
  source_questions: [],
  exam_versions: [],
  ...overrides,
});

function LocationProbe({ onNavigate }) {
  const location = useLocation();
  const nav = useNavigate();
  onNavigate?.(nav);
  return createElement('output', null, location.pathname);
}

function installGeometry(container) {
  const host = container.querySelector('main');
  if (!host) return;
  host.clientWidth = 1440;
  host.clientHeight = 915;
  host.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1440, height: 915 });
  const setBox = (selector, box) => {
    const node = host.querySelector(selector);
    if (!node) return;
    node.offsetParent = host;
    Object.assign(node, box);
    node.getBoundingClientRect = () => ({ left: box.offsetLeft, top: box.offsetTop, width: box.offsetWidth, height: box.offsetHeight });
  };
  setBox('[data-library-column]', { offsetLeft: 72, offsetTop: 124, offsetWidth: 512, offsetHeight: 700 });
  setBox('[data-library-controls]', { offsetLeft: 72, offsetTop: 124, offsetWidth: 420, offsetHeight: 130 });
  setBox('[data-library-list]', { offsetLeft: 632, offsetTop: 124, offsetWidth: 736, offsetHeight: 740 });
  setBox('[data-source-controls]', { offsetLeft: 64, offsetTop: 28, offsetWidth: 420, offsetHeight: 340 });
  for (const canvas of host.querySelectorAll('canvas')) {
    if (!canvas.getContext) {
      canvas.getContext = () => ({ clearRect() {}, drawImage() {} });
    }
  }
}

class FakeImage {
  static active = [];
  src = '';
  decoding = 'async';
  constructor() { FakeImage.active.push(this); }
  decode() { return Promise.resolve(); }
}

async function mountApp(t, initialPath = '/dashboard', { reduced = false } = {}) {
  const originalMatchMedia = window.matchMedia;
  window.matchMedia = () => ({
    matches: reduced,
    addEventListener() {},
    removeEventListener() {},
  });
  t.after(() => { window.matchMedia = originalMatchMedia; });

  const container = document.createElement('div');
  const root = createRoot(container);
  let nav;
  t.after(() => act(() => root.unmount()));

  await act(async () => {
    root.render(createElement(
      MemoryRouter,
      { initialEntries: [initialPath], future: { v7_startTransition: true, v7_relativeSplatPath: true } },
      createElement(AppRoutes),
      createElement(LocationProbe, { onNavigate: (fn) => { nav = fn; } }),
    ));
    await new Promise((resolve) => setTimeout(resolve, 40));
  });
  installGeometry(container);
  await act(async () => {
    window.dispatchEvent({ type: 'resize' });
  });
  return { container, navigate: (to) => act(async () => nav(to)) };
}

async function click(node, detail = 1) {
  assert.ok(node, 'Expected clickable element');
  await act(async () => {
    node.dispatchEvent({ type: 'click', bubbles: true, cancelable: true, button: 0, detail, preventDefault() {} });
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}

async function fillAndSubmitCreateModal(container, title = 'Bộ đề mới', detail = 1) {
  const modal = container.querySelector('[role="dialog"]');
  assert.equal(Boolean(modal), true, 'Expected CreateSessionModal popup to open');
  const titleInput = modal.querySelector('input');
  assert.ok(titleInput, 'Expected title input inside CreateSessionModal');
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(titleInput), 'value').set.call(titleInput, title);
    titleInput.dispatchEvent({ type: 'input', bubbles: true });
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  const submitBtn = modal.querySelector('button[type="submit"]');
  const form = modal.querySelector('form');
  await click(submitBtn, detail);
  if (form) {
    await act(async () => {
      form.dispatchEvent({ type: 'submit', bubbles: true, cancelable: true, detail, preventDefault() {} });
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
  }
}

beforeEach(() => {
  FakeImage.active = [];
  globalThis.Image = FakeImage;
  window.HTMLElement.prototype.getContext = function getContext(type) {
    if (this.tagName === 'CANVAS' && type === '2d') {
      return { clearRect() {}, drawImage() {} };
    }
    return null;
  };
  let rafId = 0;
  globalThis.requestAnimationFrame = () => ++rafId;
  globalThis.cancelAnimationFrame = () => {};

  let activeSession = sessionA;
  useAuthStore.getState().setSession(sessionA);
  useAuthStore.getState().setProfile(profile, useAuthStore.getState().sessionVersion);
  auth.getSession = async () => ({ data: { session: activeSession }, error: null });
  auth.onAuthStateChange = () => ({ data: { subscription: { unsubscribe() {} } } });

  api.defaults.adapter = async (config) => {
    if (config.url === '/users/me') return { config, status: 200, headers: {}, data: profile };
    if (config.url === '/users/me/settings' && config.method === 'get') {
      return {
        config,
        status: 200,
        headers: {},
        data: {
          school: null,
          subject: null,
          exam_type: null,
          grade: null,
          semester: null,
          academic_year: null,
          exam_date: null,
          duration_minutes: null,
        },
      };
    }
    if (config.url === '/sessions/workspace-list' && config.method === 'get') {
      return {
        config,
        status: 200,
        headers: {},
        data: {
          items: [
            draftItem('session-draft', 'Đề nháp Đại số'),
            { ...draftItem('session-ready', 'Đề đã chốt'), status: 'approved' },
          ],
          total: 2,
          page: 1,
          page_size: 20,
        },
      };
    }
    if (config.url === '/sessions/session-draft' && config.method === 'get') {
      return { config, status: 200, headers: {}, data: detailFor('session-draft') };
    }
    if (config.url === '/sessions/session-ready' && config.method === 'get') {
      return { config, status: 200, headers: {}, data: detailFor('session-ready', { status: 'approved' }) };
    }
    if (config.url === '/sessions' && config.method === 'post') {
      const body = JSON.parse(config.data);
      return { config, status: 201, headers: {}, data: detailFor('session-created', body) };
    }
    if (config.url === '/sessions/session-created' && config.method === 'get') {
      return { config, status: 200, headers: {}, data: detailFor('session-created', { title: 'Bộ đề mới' }) };
    }
    if (config.url === '/sessions/session-created' && config.method === 'patch') {
      const body = JSON.parse(config.data);
      return { config, status: 200, headers: {}, data: detailFor('session-created', { title: 'Bộ đề mới', ...body }) };
    }
    throw new Error(`Unexpected request: ${config.method} ${config.url}`);
  };
});

afterEach(() => {
  api.defaults.adapter = originalAdapter;
  for (const key of Object.keys(auth)) if (!(key in originalAuth)) delete auth[key];
  Object.assign(auth, originalAuth);
});

after(() => {
  globalThis.Image = originalImage;
  globalThis.requestAnimationFrame = originalRaf;
  globalThis.cancelAnimationFrame = originalCancelRaf;
  if (originalGetContext) window.HTMLElement.prototype.getContext = originalGetContext;
  else delete window.HTMLElement.prototype.getContext;
});

test('pointer click on draft card in S02 plays S02->S03 motion and opens S03 with upload tab default', async (t) => {
  const { container } = await mountApp(t, '/dashboard');
  const openBtn = container.querySelector('.library-open');
  await click(openBtn, 1);

  assert.equal(container.querySelector('output').textContent, '/session/session-draft/stage1');
  assert.equal(container.querySelector('.entry-brand'), null, 'S03 hides persistent library logo');
  const motionLayer = container.querySelector('[data-source-paper]');
  assert.ok(motionLayer, 'Pointer S02->S03 arrival mounts 93-pose canvas layer');
  assert.ok(['loading', 'playing'].includes(motionLayer.getAttribute('data-source-paper-phase')));
  assert.ok(
    Boolean(container.querySelector('[data-testid="s03-upload-desk"]'))
    && Boolean(container.querySelector('input[type="file"]')),
    'Upload desk dropzone (Chọn tệp / file input) should be active by default on S03',
  );
});

test('pointer click on + Tạo bộ đề opens large CreateSessionModal, creates draft via POST, runs S02->S03 motion, and supports inline rename', async (t) => {
  const patches = [];
  const origAdapter = api.defaults.adapter;
  api.defaults.adapter = async (config) => {
    if (config.method === 'patch') patches.push(JSON.parse(config.data));
    return origAdapter(config);
  };

  const { container } = await mountApp(t, '/dashboard');
  const createBtn = container.querySelector('.library-create');
  await click(createBtn, 1);
  await fillAndSubmitCreateModal(container, 'Bộ đề mới', 1);

  assert.equal(Boolean(container.querySelector('[role="dialog"]')), false, 'CreateSessionModal should close after navigation');
  assert.equal(container.querySelector('output').textContent, '/session/session-created/stage1');
  assert.ok(container.querySelector('[data-source-paper]'), 'Create from S02 triggers S02->S03 motion');
  assert.equal(container.querySelector('h1').textContent, 'Bộ đề mới');

  // Interactive controls remain usable while S02->S03 motion is running.
  await click(container.querySelector('button[aria-label="Sửa tên bộ đề"]'));
  const titleInput = container.querySelector('input[aria-label="Tên bộ đề"]');
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(titleInput), 'value').set.call(titleInput, 'Đề kiểm tra 1 tiết');
    titleInput.dispatchEvent({ type: 'input', bubbles: true });
  });
  await act(async () => {
    titleInput.parentNode.dispatchEvent({ type: 'submit', bubbles: true, cancelable: true, preventDefault() {} });
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  assert.deepEqual(patches, [{ title: 'Đề kiểm tra 1 tiết' }]);
  assert.equal(container.querySelector('h1').textContent, 'Đề kiểm tra 1 tiết');
});

test('keyboard open, reduced motion, direct S03 URL, and POP back stay static without loading 93 frames', async (t) => {
  const kb = await mountApp(t, '/dashboard');
  await click(kb.container.querySelector('.library-open'), 0);
  assert.equal(kb.container.querySelector('output').textContent, '/session/session-draft/stage1');
  assert.equal(kb.container.querySelector('[data-source-paper]'), null);
  assert.ok(kb.container.querySelector('[data-source-paper-still]'));
  assert.equal(FakeImage.active.length, 0);

  const reduced = await mountApp(t, '/dashboard', { reduced: true });
  await click(reduced.container.querySelector('.library-open'), 1);
  assert.equal(reduced.container.querySelector('[data-source-paper]'), null);
  assert.equal(FakeImage.active.length, 0);

  const direct = await mountApp(t, '/session/session-draft/stage1');
  assert.equal(direct.container.querySelector('[data-source-paper]'), null);
  assert.ok(direct.container.querySelector('[data-source-paper-still]'));
  assert.equal(FakeImage.active.length, 0);

  await direct.navigate(-1);
  // POP navigation never replays source paper playback.
  assert.equal(direct.container.querySelector('[data-source-paper]'), null);
});

test('opening an approved session cancels warmup and clears frame references', async (t) => {
  const { container } = await mountApp(t, '/dashboard');
  const openButtons = container.querySelectorAll('.library-open');
  await click(openButtons[1], 1);
  assert.equal(container.querySelector('output').textContent, '/session/session-ready/export');
  assert.equal(container.querySelector('[data-source-paper]'), null);
  assert.ok(FakeImage.active.every((im) => im.src === ''));
});

test('logout on S03 immediately tears down source view and paper motion', async (t) => {
  const { container } = await mountApp(t, '/dashboard');
  await click(container.querySelector('.library-open'), 1);
  assert.ok(container.querySelector('[data-source-paper]'));

  await act(async () => useAuthStore.getState().setSession(null));
  assert.equal(container.querySelector('output').textContent, '/login');
  assert.equal(container.querySelector('[data-source-paper]'), null);
  assert.ok(FakeImage.active.every((im) => im.src === ''));
});

test('F144-13: sign-out cancels pending open and warmup before signOut resolves without navigating', async (t) => {
  let openSignal;
  let releaseOpen;
  let releaseSignOut;
  const origAdapter = api.defaults.adapter;
  api.defaults.adapter = async (config) => {
    if (config.url === '/sessions/session-draft' && config.method === 'get') {
      openSignal = config.signal;
      return new Promise((resolve) => {
        releaseOpen = () => resolve({ config, status: 200, headers: {}, data: detailFor('session-draft') });
      });
    }
    return origAdapter(config);
  };
  auth.signOut = () => new Promise((resolve) => {
    releaseSignOut = () => {
      useAuthStore.getState().setSession(null);
      resolve({ error: null });
    };
  });

  const { container } = await mountApp(t, '/dashboard');
  await click(container.querySelector('.library-open'), 1);
  assert.equal(openSignal.aborted, false);

  const signOutBtn = container.querySelectorAll('button').find((el) => el.textContent === 'Đăng xuất');
  await click(signOutBtn, 1);

  assert.equal(openSignal.aborted, true);
  assert.ok(FakeImage.active.every((im) => im.src === ''), 'Source warmup must be cancelled immediately');
  assert.equal(container.querySelector('.library-create').getAttribute('disabled') !== null, true);

  await act(async () => releaseOpen());
  assert.equal(container.querySelector('output').textContent, '/dashboard');
  assert.equal(container.querySelector('[data-source-paper]'), null);

  await act(async () => releaseSignOut());
  assert.equal(container.querySelector('output').textContent, '/login');
});

test('F144-13: sign-out cancels pending create, blocks new operations while pending, and blocks stale navigation', async (t) => {
  let createSignal;
  let releaseCreate;
  let releaseSignOut;
  let createCalls = 0;
  let openCalls = 0;
  const origAdapter = api.defaults.adapter;
  api.defaults.adapter = async (config) => {
    if (config.url === '/sessions' && config.method === 'post') {
      createCalls += 1;
      createSignal = config.signal;
      return new Promise((resolve) => {
        releaseCreate = () => resolve({ config, status: 201, headers: {}, data: detailFor('session-created', { title: 'Bộ đề mới' }) });
      });
    }
    if (config.url === '/sessions/session-draft' && config.method === 'get') {
      openCalls += 1;
    }
    return origAdapter(config);
  };
  auth.signOut = () => new Promise((resolve) => {
    releaseSignOut = () => {
      useAuthStore.getState().setSession(null);
      resolve({ error: null });
    };
  });

  const { container } = await mountApp(t, '/dashboard');
  await click(container.querySelector('.library-create'), 1);
  await fillAndSubmitCreateModal(container, 'Bộ đề mới', 1);
  assert.equal(createCalls, 1);
  assert.equal(createSignal.aborted, false);

  const signOutBtn = container.querySelectorAll('button').find((el) => el.textContent === 'Đăng xuất');
  await click(signOutBtn, 1);

  assert.equal(createSignal.aborted, true);
  assert.ok(FakeImage.active.every((im) => im.src === ''));

  // Trying to trigger create or open while sign-out is pending must be ignored.
  await click(container.querySelector('.library-create'), 1);
  await click(container.querySelector('.library-open'), 1);
  assert.equal(createCalls, 1);
  assert.equal(openCalls, 0);

  await act(async () => releaseCreate());
  assert.equal(container.querySelector('output').textContent, '/dashboard');
  assert.equal(container.querySelector('[data-source-paper]'), null);

  await act(async () => releaseSignOut());
  assert.equal(container.querySelector('output').textContent, '/login');
});

test('F144-13: failed sign-out keeps user on dashboard and allows recovery/normal operations', async (t) => {
  let releaseCreate;
  let releaseSignOut;
  const origAdapter = api.defaults.adapter;
  api.defaults.adapter = async (config) => {
    if (config.url === '/sessions' && config.method === 'post') {
      return new Promise((resolve) => {
        releaseCreate = () => resolve({ config, status: 201, headers: {}, data: detailFor('session-created', { title: 'Bộ đề mới' }) });
      });
    }
    return origAdapter(config);
  };
  auth.signOut = () => new Promise((resolve) => {
    releaseSignOut = () => resolve({ error: new Error('network error') });
  });

  const { container } = await mountApp(t, '/dashboard');
  await click(container.querySelector('.library-create'), 1);
  await fillAndSubmitCreateModal(container, 'Bộ đề mới', 1);
  const signOutBtn = container.querySelectorAll('button').find((el) => el.textContent === 'Đăng xuất');
  await click(signOutBtn, 1);

  await act(async () => releaseCreate());
  await act(async () => releaseSignOut());

  assert.equal(container.querySelector('output').textContent, '/dashboard');
  assert.equal(Boolean(container.querySelector('[role="dialog"]')), false);
  assert.match(container.textContent, /Không thể đăng xuất\. Vui lòng thử lại\./);
  assert.doesNotMatch(container.textContent, /Đang khởi tạo…/);

  // Dashboard remains usable: teacher can open an existing draft normally.
  await click(container.querySelector('.library-open'), 1);
  assert.equal(container.querySelector('output').textContent, '/session/session-draft/stage1');
});
