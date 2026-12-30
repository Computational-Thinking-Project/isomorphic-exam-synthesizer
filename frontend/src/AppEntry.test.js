import assert from 'node:assert/strict';
import { register } from 'node:module';
import { afterEach, beforeEach, test } from 'node:test';
import { act, createElement, StrictMode } from 'react';
import { useAuthStore } from './features/auth/authStore.js';
import { auth } from './services/test-support/supabase.stub.js';
import { ensureDomEnvironment } from './test-support/domHarness.js';
import { peekLibraryLogin } from './features/entry/libraryArrivalIntent.js';
import { workspaceLoginTarget } from './features/auth/workspaceLoginTarget.js';

ensureDomEnvironment();
register('./test-loader.mjs', import.meta.url);
register('./services/test-support/auth-loader.js', import.meta.url);
const { createRoot } = await import('react-dom/client');
const { createMemoryRouter, RouterProvider, useLocation } = await import('react-router-dom');
const { AppRoutes } = await import('./App.jsx');
const { api } = await import('./services/api.js');

const originalAdapter = api.defaults.adapter;
const originalAuth = { ...auth };
const profile = { id: 'entry-teacher', email: 'teacher@example.test', name: 'Giáo viên' };
const session = { user: { id: profile.id }, access_token: 'fixture-token' };
let readSession, readProfile, listener, sessionCalls, activeSubscriptions, requests, oauthCalls;

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

beforeEach(() => {
  sessionCalls = 0; activeSubscriptions = 0; requests = []; oauthCalls = 0;
  readSession = async () => ({ data: { session: null }, error: null });
  readProfile = async () => profile;
  useAuthStore.getState().setSession(null);
  auth.getSession = () => { sessionCalls += 1; return readSession(); };
  auth.onAuthStateChange = (callback) => {
    listener = callback;
    activeSubscriptions += 1;
    return { data: { subscription: { unsubscribe() { activeSubscriptions -= 1; } } } };
  };
  auth.signInWithOAuth = async () => { oauthCalls += 1; return { error: null }; };
  api.defaults.adapter = async (config) => {
    requests.push({ url: config.url, method: config.method, params: config.params });
    const data = config.url === '/users/me' ? await readProfile() : { items: [], total: 0, page: 1, page_size: 20 };
    return { config, data, status: 200, headers: {} };
  };
});

afterEach(() => {
  api.defaults.adapter = originalAdapter;
  for (const key of Object.keys(auth)) if (!(key in originalAuth)) delete auth[key];
  Object.assign(auth, originalAuth);
});

function LocationProbe() {
  const location = useLocation();
  return createElement('output', null, location.pathname + location.search + location.hash);
}

async function mount(t, path = '/', strict = false, flags) {
  const container = document.createElement('div');
  const root = createRoot(container);
  const router = createMemoryRouter([{ path: '*', element: createElement(
    'div', null, createElement(AppRoutes, flags), createElement(LocationProbe),
  ) }], { initialEntries: [path], future: { v7_relativeSplatPath: true } });
  t.after(async () => { await act(() => root.unmount()); router.dispose(); });
  const children = createElement(RouterProvider, { router, future: { v7_startTransition: true } });
  await act(async () => root.render(strict ? createElement(StrictMode, null, children) : children));
  return container;
}

test('Global footer is shared by landing, integrated login and help, including signed-in help', async (t) => {
  const footer = 'nav[aria-label="Điều hướng chân trang"]';
  assert.ok((await mount(t, '/')).querySelector(footer));
  assert.ok((await mount(t, '/help?topic=review')).querySelector(footer));
  assert.ok((await mount(t, '/login')).querySelector(footer));
  readSession = async () => ({ data: { session }, error: null });
  assert.ok((await mount(t, '/help/')).querySelector(footer));
  const dashboard = await mount(t, '/dashboard');
  assert.equal(dashboard.querySelector('output').textContent, '/dashboard');
  assert.equal(dashboard.querySelector(footer), null);
});

test('Bank deep links and legacy URLs resolve outside the Dashboard shell', async (t) => {
  readSession = async () => ({ data: { session }, error: null });
  const id = '10000000-0000-4000-8000-000000000001';
  for (const [input, expected] of [
    ['/dashboard?view=bank', '/bank'],
    [`/dashboard?view=bank&bank_item_id=${id}`, `/bank/${id}`],
    [`/bank?bank_item_id=${id}`, `/bank/${id}`],
  ]) {
    const container = await mount(t, input, false, { bankEnabled: true });
    assert.equal(container.querySelector('output').textContent, expected);
    assert.equal(container.querySelectorAll('main').length, 1);
    assert.equal(container.querySelectorAll('header').length, 1);
    assert.equal(container.querySelector('.entry-route-frame'), null);
  }
  assert.ok(requests.some(({ url }) => url === `/exam-bank/${id}`));
});

test('legacy Bank links stay on Dashboard when Bank is disabled', async (t) => {
  readSession = async () => ({ data: { session }, error: null });
  const container = await mount(t, '/dashboard?view=bank', false, { bankEnabled: false });
  assert.match(container.querySelector('output').textContent, /^\/dashboard(?:\?|$)/);
  assert.equal(container.querySelector('h1').textContent, 'Tổng quan');
  assert.equal(requests.some(({ url }) => url === '/exam-bank'), false);
});

test('Tổng quan is the dedicated draft workspace', async (t) => {
  readSession = async () => ({ data: { session }, error: null });
  const container = await mount(t, '/dashboard', false, { bankEnabled: true });
  assert.equal(container.querySelector('h1').textContent, 'Tổng quan');
  assert.equal(container.querySelector('a[href="/dashboard/drafts"]'), null);
  assert.ok(container.querySelector('input[type="search"]'));
  assert.ok(requests.some(({ params }) => params?.view === 'drafts' && params.sort === 'updated'));
  assert.doesNotMatch(container.textContent, /Mới chỉnh sửa|Mới tạo|Xem toàn bộ đề/);
});

test('Old draft bookmarks preserve allowed list state through login and redirect', async (t) => {
  const prevAdapter = api.defaults.adapter;
  api.defaults.adapter = async (config) => {
    requests.push({ url: config.url, method: config.method, params: config.params });
    if (config.url === '/users/me') {
      return { config, data: await readProfile(), status: 200, headers: {} };
    }
    return { config, data: { items: [], total: 10, page: config.params?.page ?? 1, page_size: 20 }, status: 200, headers: {} };
  };
  try {
    const guest = await mount(t, '/drafts?status=review&page=2&q=de&sort=created');
    assert.equal(guest.querySelector('output').textContent, '/login');
    readSession = async () => ({ data: { session }, error: null });
    await act(async () => listener('SIGNED_IN', session));
    assert.equal(guest.querySelector('output').textContent, '/dashboard?q=de&status=review&page=2');
    assert.equal(guest.querySelector('h1').textContent, 'Tổng quan');
    assert.equal(guest.querySelector('[aria-current="page"]').textContent, 'Tổng quan');
  } finally {
    api.defaults.adapter = prevAdapter;
  }
});

test('Grading is protected and available from Dashboard with its own feature gate', async (t) => {
  const guest = await mount(t, '/grading', false, { gradingEnabled: true });
  assert.equal(guest.querySelector('output').textContent, '/login');
  assert.equal(requests.some(({ url }) => url === '/sessions'), false);
  readSession = async () => ({ data: { session }, error: null });
  await act(async () => listener('SIGNED_IN', session));
  assert.equal(guest.querySelector('output').textContent, '/grading');
  assert.equal(guest.querySelector('h1').textContent, 'Chấm bài');
  assert.equal(guest.querySelector('.entry-route-frame'), null);
});

test('Dashboard exposes Grading only with the pilot flag', async (t) => {
  readSession = async () => ({ data: { session }, error: null });
  const enabled = await mount(t, '/dashboard', false, { gradingEnabled: true });
  assert.ok(enabled.querySelector('a[href="/grading"]'));
  const disabled = await mount(t, '/dashboard', false, { gradingEnabled: false });
  assert.equal(disabled.querySelector('a[href="/grading"]'), null);
});

test('Bank login stores the requested item when starting OAuth', async (t) => {
  ticketEnvironment(t);
  const { readWorkspaceLoginTarget } = await import('./features/auth/workspaceLoginTarget.js');
  window.sessionStorage = globalThis.sessionStorage;
  t.after(() => { delete window.sessionStorage; });
  const item = '10000000-0000-4000-8000-000000000001';
  const target = `/bank?bank_item_id=${item}`;
  const guest = await mount(t, target, false, { bankEnabled: true });
  assert.equal(guest.querySelector('output').textContent, '/login');
  assert.equal(requests.some(({ url }) => url.startsWith('/exam-bank')), false);
  await click(guest.querySelector('[data-entry-cta]'));
  assert.equal(readWorkspaceLoginTarget(), `/bank/${item}`);
});

test('OAuth callback opens the saved Bank deep link once', async (t) => {
  ticketEnvironment(t);
  const { readWorkspaceLoginTarget, saveWorkspaceLoginTarget } = await import('./features/auth/workspaceLoginTarget.js');
  window.sessionStorage = globalThis.sessionStorage;
  t.after(() => { delete window.sessionStorage; });
  const target = '/bank?bank_item_id=10000000-0000-4000-8000-000000000001';
  saveWorkspaceLoginTarget(target);
  readSession = async () => ({ data: { session }, error: null });
  const callback = await mount(t, '/login?code=fixture', false, { bankEnabled: true });
  assert.equal(callback.querySelector('output').textContent, target.replace('?bank_item_id=', '/'));
  assert.equal(readWorkspaceLoginTarget(), null);
});

test('S00 explore link scrolls to the pain points section without leaving the hero route', async (t) => {
  const container = await mount(t, '/');
  const cue = container.querySelector('a[href="#s00-pain-points"]');
  assert.equal(cue.textContent, 'Khám phá thêm');
  const target = container.querySelector('#s00-pain-points');
  let options;
  target.scrollIntoView = (value) => { options = value; };
  await click(cue);
  assert.deepEqual(options, { behavior: 'smooth', block: 'start' });
  assert.equal(container.querySelector('output').textContent, '/');
});

async function click(node) {
  assert.ok(node, 'Expected an interactive element');
  await act(async () => node.dispatchEvent({ type: 'click', bubbles: true, button: 0, detail: 0, preventDefault() {} }));
}

test('create has one main landmark and the shared mobile menu closes and restores focus', async (t) => {
  readSession = async () => ({ data: { session }, error: null });
  const create = await mount(t, '/session/new/stage1');
  assert.equal(create.querySelectorAll('main').length, 1);
  const library = await mount(t, '/dashboard/drafts');
  const header = library.querySelector('header');
  const brand = header.querySelector('a[aria-label="Tổng quan Exam Mirror"]');
  assert.equal(header.querySelector('a, button'), brand, 'The logo precedes the collapsed menu in keyboard order');
  const menu = library.querySelector('button[aria-label="Mở menu điều hướng"]');
  const dialog = library.querySelector('dialog');
  // The lightweight DOM harness does not implement the native dialog methods.
  dialog.showModal = () => dialog.setAttribute('open', '');
  dialog.close = () => {
    dialog.removeAttribute('open');
    dialog.dispatchEvent({ type: 'close', bubbles: false });
  };
  await click(menu);
  assert.equal(menu.getAttribute('aria-expanded'), 'true');
  assert.equal(dialog.querySelector('[aria-current="page"]').textContent, 'Tổng quan');
  await click(dialog.querySelector('button[aria-label="Đóng menu"]'));
  assert.equal(menu.getAttribute('aria-expanded'), 'false');
  assert.equal(document.activeElement, menu);
});

function ticketEnvironment(t, navigation = 'navigate') {
  const storageDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  const navigationDescriptor = Object.getOwnPropertyDescriptor(performance, 'getEntriesByType');
  const data = new Map();
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: (key) => data.delete(key),
  } });
  Object.defineProperty(performance, 'getEntriesByType', { configurable: true, value: () => [{ type: navigation }] });
  t.after(() => {
    if (storageDescriptor) Object.defineProperty(globalThis, 'sessionStorage', storageDescriptor);
    else delete globalThis.sessionStorage;
    if (navigationDescriptor) Object.defineProperty(performance, 'getEntriesByType', navigationDescriptor);
    else delete performance.getEntriesByType;
  });
}

test('explicit pointer OAuth keeps its intent through profile_pending and replaces Login only after verification', async (t) => {
  ticketEnvironment(t);
  const pendingProfile = deferred();
  readProfile = () => pendingProfile.promise;
  const container = await mount(t, '/login', true);
  const host = container.querySelector('main');
  host.getBoundingClientRect = () => ({ left: 0, top: 0 });
  container.querySelector('.entry-paper').getBoundingClientRect = () => ({ left: -150, top: 360, width: 960, height: 540 });
  container.querySelector('.entry-brand').getBoundingClientRect = () => ({ left: 56, top: 16, width: 196, height: 81 });
  await act(async () => container.querySelector('[data-entry-cta]').dispatchEvent({ type: 'click', bubbles: true, button: 0, detail: 1 }));
  assert.equal(oauthCalls, 1);
  assert.equal(peekLibraryLogin()?.input, 'pointer');
  readSession = async () => ({ data: { session }, error: null });
  await act(async () => listener('SIGNED_IN', session));
  assert.equal(container.querySelector('output').textContent, '/login');
  assert.match(container.textContent, /Đang hoàn tất đăng nhập/);
  assert.equal(container.querySelector('[data-entry-cta]'), null);
  assert.equal(peekLibraryLogin()?.input, 'pointer', 'pending profile must not clear a valid OAuth presentation ticket');
  assert.equal(requests.some((request) => request.url === '/sessions'), false);
  await act(async () => pendingProfile.resolve(profile));
  assert.equal(container.querySelector('output').textContent, '/dashboard');
  assert.ok(container.querySelector('header').querySelector('nav[aria-label="Điều hướng chính"]'));
  assert.equal(host, container.querySelector('main'));
  assert.equal(host.getAttribute('data-entry-motion'), 'true');
  assert.equal(peekLibraryLogin(), null);
  assert.equal(container.querySelectorAll('main').length, 1);
  assert.equal(container.querySelectorAll('h1').length, 1);
  assert.equal(activeSubscriptions, 1);
});

test('an OAuth SDK error clears its presentation ticket and stays on Login', async (t) => {
  ticketEnvironment(t);
  auth.signInWithOAuth = async () => ({ error: new Error('OAuth fixture failed') });
  const container = await mount(t, '/login');
  await act(async () => container.querySelector('[data-entry-cta]').dispatchEvent({ type: 'click', bubbles: true, detail: 1 }));
  assert.equal(peekLibraryLogin(), null);
  assert.equal(container.querySelector('output').textContent, '/login');
  assert.match(container.textContent, /OAuth fixture failed/);
  assert.equal(requests.length, 0);
});

test('guest entry has real Login navigation without starting OAuth or creating a session', async (t) => {
  const container = await mount(t);
  assert.equal(container.querySelector('output').textContent, '/');
  assert.match(container.querySelector('h1').textContent, /Từ một đề gốc,tạo nhiều mã đề Toán/);
  assert.equal(container.querySelectorAll('h1').length, 1);
  assert.equal(container.querySelector('.entry-header').querySelector('a[href="/login"]').textContent, 'Đăng nhập');
  assert.equal(container.querySelector('[data-entry-cta]').textContent, 'Bắt đầu tạo đề');
  assert.deepEqual(requests, []);
  assert.equal(oauthCalls, 0);
  assert.equal(sessionCalls, 1);
  await click(container.querySelector('a[href="/login"]'));
  assert.equal(container.querySelector('output').textContent, '/login');
  assert.match(container.textContent, /Đăng nhập bằng Google/);
  assert.equal(sessionCalls, 1, 'entry → Login keeps the existing Auth bootstrap');
  assert.equal(activeSubscriptions, 1);
  assert.equal(oauthCalls, 0);
  assert.deepEqual(requests, []);
});

test('entry waits for restored profile before reaching the library, without flashing the Hero', async (t) => {
  const bootstrap = deferred(), profileRead = deferred();
  readSession = () => bootstrap.promise;
  readProfile = () => profileRead.promise;
  const container = await mount(t);
  assert.match(container.textContent, /Đang khôi phục phiên/);
  assert.equal(container.querySelector('h1'), null);
  await act(async () => bootstrap.resolve({ data: { session }, error: null }));
  assert.equal(container.querySelector('output').textContent, '/login');
  assert.equal(container.querySelector('.entry-actions'), null);
  assert.equal(useAuthStore.getState().status, 'profile_pending');
  await act(async () => profileRead.resolve(profile));
  assert.equal(container.querySelector('output').textContent, '/');
  assert.match(container.querySelector('.entry-header').textContent, /Giáo viên/);
  assert.match(container.querySelector('.entry-header').textContent, /Đăng xuất/);
  await click(container.querySelector('[data-entry-cta]'));
  assert.equal(container.querySelector('output').textContent, '/dashboard');
  assert.equal(container.querySelector('h1').textContent, 'Tổng quan');
  assert.equal(activeSubscriptions, 1);
});

test('failed bootstrap exposes public Hero and existing retry without unlocking Auth', async (t) => {
  readSession = async () => { throw new Error('Fixture unavailable'); };
  const container = await mount(t);
  assert.ok(container.querySelector('.entry-copy'));
  assert.ok(container.querySelector('[role="alert"]'));
  assert.equal(useAuthStore.getState().status, 'checking');
  readSession = async () => ({ data: { session: null }, error: null });
  await click(container.querySelector('button'));
  assert.equal(useAuthStore.getState().status, 'unauthenticated');
  assert.equal(container.querySelector('[role="alert"]'), null);
  assert.ok(container.querySelector('a[href="/login"]'));
  assert.equal(activeSubscriptions, 1);
});

test('late bootstrap result cannot undo a sign-out while entry is restoring', async (t) => {
  const bootstrap = deferred();
  readSession = () => bootstrap.promise;
  const container = await mount(t);
  await act(async () => listener('SIGNED_OUT', null));
  assert.ok(container.querySelector('.entry-copy'));
  await act(async () => bootstrap.resolve({ data: { session }, error: null }));
  assert.equal(useAuthStore.getState().status, 'unauthenticated');
  assert.equal(container.querySelector('output').textContent, '/');
  assert.deepEqual(requests, []);
});

test('direct Login/callback and unknown URLs do not replay entry', async (t) => {
  for (const [path, expected] of [['/login?code=fixture#callback', '/login?code=fixture#callback'], ['/missing', '/login']]) {
    await t.test(path, async (context) => {
      const container = await mount(context, path);
      assert.equal(container.querySelector('output').textContent, expected);
      assert.equal(container.querySelector('.entry-actions'), null);
      assert.match(container.textContent, /Đăng nhập bằng Google/);
    });
  }
});

test('entry renders sharp DOM Mirror Lens and inline SVG brand logo without raster images and keeps CTA usable', async (t) => {
  const container = await mount(t);
  const paper = container.querySelector('.entry-paper');
  assert.ok(paper);
  assert.equal(paper.getAttribute('data-paper-artwork'), 'dom');
  assert.equal(paper.querySelector('img'), null);
  assert.equal(paper.querySelector('canvas'), null);
  const header = container.querySelector('.entry-header');
  assert.ok(header);
  assert.equal(header.tagName.toLowerCase(), 'header');
  const brand = header.querySelector('.entry-brand');
  assert.ok(brand);
  assert.equal(brand.getAttribute('href'), '/');
  assert.equal(brand.getAttribute('aria-label'), 'Trang giới thiệu Exam Mirror');
  assert.ok(brand.querySelector('svg'));
  assert.equal(brand.querySelector('img'), null);
  await click(container.querySelector('a[href="/login"]'));
  assert.equal(container.querySelector('output').textContent, '/login');
  const loginHeader = container.querySelector('.entry-header');
  assert.ok(loginHeader);
  assert.equal(loginHeader.querySelector('.entry-brand'), brand);
});

test('StrictMode cleanup retains only one active Auth subscription', async (t) => {
  const container = await mount(t, '/', true);
  assert.ok(container.querySelector('.entry-copy'));
  assert.equal(activeSubscriptions, 1);
  assert.deepEqual(requests, []);
});

test('Login keeps the real OAuth arguments, pending guard and rejected request feedback', async (t) => {
  const pending = deferred();
  const calls = [];
  auth.signInWithOAuth = (options) => { calls.push(options); return pending.promise; };
  const container = await mount(t, '/login');
  const google = container.querySelectorAll('button').find((button) => button.textContent.includes('Đăng nhập bằng Google'));
  await click(google);
  await click(google);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], { provider: 'google', options: { redirectTo: 'http://localhost/login' } });
  assert.ok(google.getAttribute('disabled') !== null);
  await act(async () => pending.resolve({ error: new Error('OAuth fixture rejected') }));
  assert.match(container.textContent, /OAuth fixture rejected/);
  assert.equal(google.getAttribute('disabled'), null);
  assert.equal(container.querySelector('output').textContent, '/login');
});

test('Login profile failure can retry without bypassing verification', async (t) => {
  readSession = async () => ({ data: { session }, error: null });
  readProfile = async () => { throw new Error('Profile fixture unavailable'); };
  const container = await mount(t, '/login');
  assert.equal(useAuthStore.getState().status, 'profile_pending');
  assert.match(container.textContent, /Chưa thể tải hồ sơ/);
  readProfile = async () => profile;
  await click(container.querySelectorAll('button').find((button) => button.textContent.includes('Thử lại tải hồ sơ')));
  assert.equal(container.querySelector('output').textContent, '/dashboard');
  assert.equal(activeSubscriptions, 1);
});

test('Login retains local sign-out and its failure feedback during profile recovery', async (t) => {
  readSession = async () => ({ data: { session }, error: null });
  readProfile = () => deferred().promise;
  const calls = [];
  auth.signOut = async (options) => { calls.push(options); return { error: new Error('Sign-out fixture rejected') }; };
  const container = await mount(t, '/login');
  await click(container.querySelectorAll('button').find((button) => button.textContent.includes('Đăng xuất tài khoản hiện tại')));
  assert.deepEqual(calls, [{ scope: 'local' }]);
  assert.match(container.textContent, /Sign-out fixture rejected/);
  assert.equal(useAuthStore.getState().status, 'profile_pending');
  assert.equal(container.querySelector('output').textContent, '/login');
});

test('entry and Login share the same paper, brand, font link and Auth owner', async (t) => {
  const originalError = console.error;
  const duplicateKeys = [];
  console.error = (...args) => {
    if (String(args[0]).includes('same key')) duplicateKeys.push(args);
    else originalError(...args);
  };
  t.after(() => { console.error = originalError; });
  const container = await mount(t);
  const paper = container.querySelector('.entry-paper'), brand = container.querySelector('.entry-brand');
  const shell = container.querySelector('main'), font = container.querySelector('link[rel="stylesheet"]');
  await act(async () => container.querySelector('a[href="/login"]').dispatchEvent({ type: 'click', bubbles: true, button: 0, detail: 1, preventDefault() {} }));
  assert.equal(container.querySelector('output').textContent, '/login');
  assert.equal(container.querySelector('.entry-paper'), paper);
  assert.equal(container.querySelector('.entry-brand'), brand);
  assert.equal(container.querySelector('main'), shell);
  assert.equal(container.querySelector('link[rel="stylesheet"]'), font);
  assert.equal(shell.getAttribute('data-login-open'), 'true');
  assert.equal(container.querySelectorAll('h1').length, 1);
  assert.equal(container.querySelector('#login-intro-heading')?.textContent, 'Từ một đề gốc,tạo nhiều mã đề Toán.');
  assert.equal(container.querySelector('#login-intro-heading')?.querySelector('em'), null);
  assert.match(container.textContent, /Lưu đề gốc, tạo câu tương tự, duyệt từng câu và xuất bộ đề PDF trong Thư viện đề\./);
  assert.match(container.textContent, /Dùng tài khoản Google để mở Thư viện đề và lưu đề gốc, câu đang duyệt\./);
  assert.equal(sessionCalls, 1);
  assert.equal(activeSubscriptions, 1);
  assert.equal(oauthCalls, 0);
  assert.equal(container.querySelector('.login-card-help').querySelector('a').textContent, 'Xem hướng dẫn sử dụng');
  assert.ok(!container.textContent.includes('Mở thư viện đề để xem thử'));
  assert.ok(!container.textContent.includes(String.fromCharCode(183)));
  await click(container.querySelector('.login-back'));
  assert.equal(container.querySelector('output').textContent, '/');
  assert.equal(container.querySelector('.entry-paper'), paper);
  assert.equal(shell.getAttribute('data-entry-motion'), null, 'keyboard Back link goes directly to the static pose');
  assert.deepEqual(duplicateKeys, [], 'outgoing story and CTA bridge must have independent identities');
});

test('changing reduced motion during arrival cancels presentation without restarting Auth', async (t) => {
  const originalMatchMedia = window.matchMedia;
  let reduced = false;
  const listeners = new Set();
  window.matchMedia = () => ({ get matches() { return reduced; },
    addEventListener(type, fn) { listeners.add(fn); }, removeEventListener(type, fn) { listeners.delete(fn); } });
  t.after(() => { window.matchMedia = originalMatchMedia; });
  const container = await mount(t);
  await act(async () => container.querySelector('a[href="/login"]').dispatchEvent({ type: 'click', bubbles: true, button: 0, detail: 1, preventDefault() {} }));
  assert.equal(container.querySelector('main').getAttribute('data-login-open'), 'true');
  await act(async () => { reduced = true; for (const listener of listeners) listener(); });
  assert.equal(container.querySelector('main').getAttribute('data-reduced-motion'), 'true');
  assert.equal(container.querySelector('output').textContent, '/login');
  assert.equal(sessionCalls, 1);
  assert.equal(oauthCalls, 0);
});

test('F04: Grading filter query restores after sign-in and OAuth callback while respecting feature gate', async (t) => {
  const filteredTarget = '/grading?q=GiuaKy&status=exported&page=2';

  await t.test('sign-in restores /grading with q, status, and page', async (sub) => {
    useAuthStore.getState().setSession(null);
    readSession = async () => ({ data: { session: null }, error: null });
    const queryCalls = [];
    api.defaults.adapter = async (config) => {
      requests.push({ url: config.url, method: config.method });
      if (config.url === '/sessions/workspace-list') queryCalls.push(config.params);
      const data = config.url === '/users/me'
        ? await readProfile()
        : { items: [], total: 25, page: config.params?.page ?? 1, page_size: 20 };
      return { config, data, status: 200, headers: {} };
    };
    const guest = await mount(sub, filteredTarget, false, { gradingEnabled: true });
    assert.equal(guest.querySelector('output').textContent, '/login');
    readSession = async () => ({ data: { session }, error: null });
    await act(async () => listener('SIGNED_IN', session));
    assert.equal(guest.querySelector('output').textContent, filteredTarget);
    assert.deepEqual(queryCalls.at(-1), {
      view: 'grading',
      sort: undefined,
      q: 'GiuaKy',
      status: 'exported',
      page: 2,
      page_size: 3,
      session_id: undefined,
    });
  });

  await t.test('OAuth callback restores saved /grading filter URL once', async (sub) => {
    ticketEnvironment(sub);
    useAuthStore.getState().setSession(null);
    const { readWorkspaceLoginTarget, saveWorkspaceLoginTarget } = await import('./features/auth/workspaceLoginTarget.js');
    window.sessionStorage = globalThis.sessionStorage;
    sub.after(() => { delete window.sessionStorage; });
    api.defaults.adapter = async (config) => {
      const data = config.url === '/users/me'
        ? await readProfile()
        : { items: [], total: 25, page: config.params?.page ?? 1, page_size: 20 };
      return { config, data, status: 200, headers: {} };
    };
    saveWorkspaceLoginTarget(filteredTarget);
    readSession = async () => ({ data: { session }, error: null });
    const callback = await mount(sub, '/login?code=fixture', false, { gradingEnabled: true });
    assert.equal(callback.querySelector('output').textContent, filteredTarget);
    assert.equal(readWorkspaceLoginTarget(), null);
  });

  await t.test('sign-in restores session grading route', async (sub) => {
    useAuthStore.getState().setSession(null);
    readSession = async () => ({ data: { session: null }, error: null });
    const sessionGuest = await mount(sub, '/session/session-42/grading', false, { gradingEnabled: true });
    assert.equal(sessionGuest.querySelector('output').textContent, '/login');
    readSession = async () => ({ data: { session }, error: null });
    await act(async () => listener('SIGNED_IN', session));
    assert.equal(sessionGuest.querySelector('output').textContent, '/session/session-42/grading');
  });

  await t.test('disabled grading flag falls back to /dashboard instead of restoring /grading', async (sub) => {
    useAuthStore.getState().setSession(null);
    readSession = async () => ({ data: { session: null }, error: null });
    const disabledGuest = await mount(sub, filteredTarget, false, { gradingEnabled: false });
    assert.equal(disabledGuest.querySelector('output').textContent, '/login');
    readSession = async () => ({ data: { session }, error: null });
    await act(async () => listener('SIGNED_IN', session));
    assert.equal(disabledGuest.querySelector('output').textContent, '/dashboard');
  });
});

test('F04: workspaceLoginTarget preserves valid grading routes and rejects disabled or external targets', () => {
  assert.equal(
    workspaceLoginTarget('/grading?q=GiuaKy&status=exported&page=2', { bankEnabled: false, gradingEnabled: true }),
    '/grading?q=GiuaKy&status=exported&page=2',
  );
  assert.equal(
    workspaceLoginTarget('/grading', { bankEnabled: false, gradingEnabled: true }),
    '/grading',
  );
  assert.equal(
    workspaceLoginTarget('/session/session-42/grading', { bankEnabled: false, gradingEnabled: true }),
    '/session/session-42/grading',
  );
  assert.equal(
    workspaceLoginTarget('/grading?q=GiuaKy&status=exported&page=2', { bankEnabled: true, gradingEnabled: false }),
    null,
  );
  assert.equal(
    workspaceLoginTarget('/session/session-42/grading', { bankEnabled: true, gradingEnabled: false }),
    null,
  );
  assert.equal(
    workspaceLoginTarget('https://evil.com/grading', { bankEnabled: true, gradingEnabled: true }),
    null,
  );
  assert.equal(
    workspaceLoginTarget('//evil.com/grading', { bankEnabled: true, gradingEnabled: true }),
    null,
  );
  assert.equal(
    workspaceLoginTarget('/grading/invalid-route', { bankEnabled: true, gradingEnabled: true }),
    null,
  );
});

test('F144-07 & F144-09: Landing uses concise intro copy, a single four-step workflow, no duplicate bottom Help link, and swaps without a duplicate CTA bridge', async (t) => {
  const originalRect = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = () => ({ left: 100, top: 200, width: 180, height: 48, right: 280, bottom: 248 });
  t.after(() => { HTMLElement.prototype.getBoundingClientRect = originalRect; });

  const container = await mount(t, '/');
  assert.match(container.textContent, /AI hỗ trợ tạo câu tương tự. Bạn đối chiếu, duyệt từng câu và xuất bộ đề PDF\./);
  assert.equal(container.textContent.includes('Phiên bản hiện tại'), false);
  assert.equal(container.querySelector('.entry-copy').querySelector('ol'), null);
  const workflowList = container.querySelector('#s00-process').querySelector('ol');
  assert.ok(workflowList);
  const stepTexts = Array.from(workflowList.querySelectorAll('li'), (item) => item.querySelector('h3').textContent);
  assert.deepEqual(stepTexts, ['Nhập đề gốc', 'Tạo mã đề', 'Kiểm duyệt', 'Xuất bộ đề']);
  assert.equal(container.querySelector('.entry-actions').querySelector('a[href="/help"]'), null);
  assert.ok(container.querySelector('.entry-header').querySelector('a[href="/help"]'));
  assert.equal(container.textContent.includes('mirroring'), false);

  await act(async () => container.querySelector('a[href="/login"]').dispatchEvent({
    type: 'click', bubbles: true, button: 0, detail: 1, preventDefault() {},
  }));
  assert.equal(container.querySelector('output').textContent, '/login');
  assert.equal(container.querySelector('[data-entry-bridge]'), null);
  assert.ok(container.querySelector('.login-google'));

  await act(async () => container.querySelector('.login-back').dispatchEvent({
    type: 'click', bubbles: true, button: 0, detail: 1, preventDefault() {},
  }));
  assert.equal(container.querySelector('output').textContent, '/');
  assert.equal(container.querySelector('[data-entry-bridge]'), null);
  assert.equal(container.querySelector('[data-entry-cta]').textContent, 'Bắt đầu tạo đề');
  assert.equal(container.textContent.includes('mirroring'), false);
});

test('header moves Settings from primary nav to top-right Account trigger in ApplicationShell and S00', async (t) => {
  readSession = async () => ({ data: { session }, error: null });

  const shell = await mount(t, '/dashboard/drafts');
  const header = shell.querySelector('header');
  assert.ok(header);
  const nav = header.querySelector('nav[aria-label="Điều hướng chính"]');
  assert.ok(nav);
  assert.ok(nav.querySelector('[data-nav-indicator]'));
  assert.equal(nav.querySelector('a[href="/settings"]'), null);
  assert.equal(nav.textContent.includes('Cài đặt'), false);

  const accountLink = header.querySelector('a[href="/settings"]');
  assert.ok(accountLink);
  assert.match(accountLink.textContent, /Giáo viên/);
  await click(accountLink);
  assert.equal(shell.querySelector('output').textContent, '/settings');

  const landing = await mount(t, '/');
  const landingAccount = landing.querySelector('.entry-header').querySelector('a[href="/settings"]');
  assert.ok(landingAccount);
  assert.match(landingAccount.textContent, /Giáo viên/);
  await click(landingAccount);
  assert.equal(landing.querySelector('output').textContent, '/settings');
});

test('authenticated S00 "Bắt đầu" triggers 420ms CTA bridge to S02 "+ Tạo bộ đề mới"', async (t) => {
  readSession = async () => ({ data: { session }, error: null });
  const originalRect = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = () => ({ left: 120, top: 220, width: 180, height: 48, right: 300, bottom: 268 });
  t.after(() => { HTMLElement.prototype.getBoundingClientRect = originalRect; });

  const container = await mount(t, '/');
  const heroBrand = container.querySelector('.entry-header').querySelector('.entry-brand');
  assert.ok(heroBrand);
  assert.equal(heroBrand.getAttribute('href'), '/dashboard');
  assert.equal(heroBrand.getAttribute('aria-label'), 'Tổng quan Exam Mirror');
  assert.equal(container.querySelector('[data-entry-cta]').textContent, 'Vào Thư viện đề');
  await act(async () => container.querySelector('[data-entry-cta]').dispatchEvent({
    type: 'click', bubbles: true, button: 0, detail: 1, preventDefault() {},
  }));
  assert.equal(container.querySelector('output').textContent, '/dashboard');
  const bridge = container.querySelector('[data-entry-bridge]');
  assert.ok(bridge, 'expected EntryCtaBridge to mount on hero-to-library transition');
  assert.match(bridge.textContent, /Vào Thư viện đề/);
  assert.match(bridge.textContent, /Tạo bộ đề mới/);
  const createTarget = container.querySelector('[data-entry-cta]');
  assert.ok(createTarget);
  assert.match(createTarget.textContent, /Tạo bộ đề mới/);

  await click(container.querySelector('header').querySelector('a[href="/settings"]'));
  assert.equal(container.querySelector('output').textContent, '/settings');
  const brandLink = container.querySelector('header').querySelector('a[aria-label="Tổng quan Exam Mirror"]');
  assert.ok(brandLink);
  assert.equal(brandLink.getAttribute('href'), '/dashboard');
  await click(brandLink);
  assert.equal(container.querySelector('output').textContent, '/dashboard');
});

test('header nav indicator slides cross-shell via WAAPI ease-in-out and ignores initial ResizeObserver callback', async (t) => {
  readSession = async () => ({ data: { session }, error: null });

  const linkMetrics = {
    '/dashboard': { left: 8, top: 4, width: 96, height: 44 },
    '/statistics': { left: 112, top: 4, width: 88, height: 44 },
    '/help': { left: 208, top: 4, width: 80, height: 44 },
  };
  const savedDescriptors = {};
  for (const prop of ['offsetLeft', 'offsetTop', 'offsetWidth', 'offsetHeight', 'clientWidth']) {
    savedDescriptors[prop] = Object.getOwnPropertyDescriptor(HTMLElement.prototype, prop);
  }
  const originalAnimate = HTMLElement.prototype.animate;
  const originalResizeObserver = globalThis.ResizeObserver;

  const metricFor = (el) => {
    if (el.tagName === 'A') return linkMetrics[el.getAttribute('href')] || null;
    return null;
  };
  Object.defineProperties(HTMLElement.prototype, {
    offsetLeft: { configurable: true, get() { return metricFor(this)?.left ?? 0; } },
    offsetTop: { configurable: true, get() { return metricFor(this)?.top ?? 0; } },
    offsetWidth: { configurable: true, get() { return metricFor(this)?.width ?? 0; } },
    offsetHeight: { configurable: true, get() { return metricFor(this)?.height ?? 0; } },
    clientWidth: { configurable: true, get() { return this.tagName === 'NAV' ? 420 : 0; } },
  });

  const animateCalls = [];
  HTMLElement.prototype.animate = function mockAnimate(keyframes, options) {
    const entry = {
      targetAttr: this.getAttribute?.('data-nav-indicator'),
      keyframes,
      options,
      cancelled: false,
    };
    animateCalls.push(entry);
    return {
      cancel() { entry.cancelled = true; },
      finished: Promise.resolve(),
    };
  };

  globalThis.ResizeObserver = class MockResizeObserver {
    constructor(callback) { this.callback = callback; }
    observe() { this.callback(); }
    disconnect() {}
  };

  t.after(() => {
    for (const [prop, desc] of Object.entries(savedDescriptors)) {
      if (desc) Object.defineProperty(HTMLElement.prototype, prop, desc);
      else delete HTMLElement.prototype[prop];
    }
    if (originalAnimate) HTMLElement.prototype.animate = originalAnimate;
    else delete HTMLElement.prototype.animate;
    if (originalResizeObserver) globalThis.ResizeObserver = originalResizeObserver;
    else delete globalThis.ResizeObserver;
  });

  const container = await mount(t, '/dashboard', true);
  const header = container.querySelector('header');
  assert.ok(header);
  assert.ok(String(header.style.fontFamily).includes('Plus Jakarta Sans'));
  const initialIndicator = header.querySelector('[data-nav-indicator]');
  assert.ok(initialIndicator);
  assert.equal(String(initialIndicator.style.opacity), '1');
  assert.equal(initialIndicator.style.transform, 'translate3d(8px, 4px, 0)');
  assert.equal(initialIndicator.style.transformOrigin, 'left top');
  assert.equal(initialIndicator.style.transition, 'none');
  assert.equal(animateCalls.length, 0);

  const helpLink = container.querySelector('header').querySelector('a[href="/help"]');
  assert.ok(helpLink);
  await click(helpLink);
  assert.equal(container.querySelector('output').textContent, '/help');

  const toHelpLive = animateCalls.filter((call) => !call.cancelled);
  assert.equal(toHelpLive.length, 1);
  assert.equal(toHelpLive[0].targetAttr, '');
  assert.deepEqual(toHelpLive[0].options, {
    duration: 360,
    easing: 'cubic-bezier(0.645, 0.045, 0.355, 1)',
  });
  assert.deepEqual(toHelpLive[0].keyframes, [
    { transform: `translate3d(8px, 4px, 0) scaleX(${96 / 80}) scaleY(1)` },
    { transform: 'translate3d(208px, 4px, 0) scaleX(1) scaleY(1)' },
  ]);

  const dashboardLink = container.querySelector('nav[aria-label="Điều hướng chính"]').querySelector('a[href="/dashboard"]');
  assert.ok(dashboardLink);
  await click(dashboardLink);
  assert.equal(container.querySelector('output').textContent, '/dashboard');

  const toDashboardLive = animateCalls.filter((call) => !call.cancelled);
  assert.equal(toDashboardLive.length, 1);
  assert.deepEqual(toDashboardLive[0].options, {
    duration: 360,
    easing: 'cubic-bezier(0.645, 0.045, 0.355, 1)',
  });
  assert.deepEqual(toDashboardLive[0].keyframes, [
    { transform: `translate3d(208px, 4px, 0) scaleX(${80 / 96}) scaleY(1)` },
    { transform: 'translate3d(8px, 4px, 0) scaleX(1) scaleY(1)' },
  ]);
  const dashboardIndicator = container.querySelector('header').querySelector('[data-nav-indicator]');
  assert.ok(dashboardIndicator);
  assert.equal(String(dashboardIndicator.style.opacity), '1');
  assert.equal(dashboardIndicator.style.transition, 'none');
});

test('all authenticated stage, export, and grading routes render ApplicationShell header', async (t) => {
  readSession = async () => ({ data: { session }, error: null });
  for (const path of [
    '/session/new/stage1',
    '/session/s1/stage1',
    '/session/s1/stage2',
    '/session/s1/stage3',
    '/session/s1/stage3/preview',
    '/session/s1/export',
    '/session/s1/grading',
  ]) {
    const container = await mount(t, path, false, { bankEnabled: true, gradingEnabled: true, exportEnabled: true });
    const shell = container.querySelector('.application-shell');
    assert.ok(shell, `Expected .application-shell on ${path}`);
    const header = shell.querySelector('header');
    assert.ok(header && header.parentNode === shell, `Expected .application-shell > header on ${path}`);
    const headerClasses = (header.getAttribute('class') || '').split(/\s+/);
    assert.ok(headerClasses.includes('sticky') && headerClasses.includes('top-0'), `Expected sticky top-0 header on ${path}`);
    assert.ok(
      header.querySelector('nav[aria-label="Điều hướng chính"]'),
      `Expected primary navigation in header on ${path}`,
    );
  }
});

test('Final CTA keeps the FAQ mounted and Escape restores the original reading position', async (t) => {
  const container = await mount(t);
  const faq = container.querySelector('#s00-faq');
  const second = faq.querySelectorAll('.s00-faq-trigger')[1];
  await click(second);
  const { scrollTo, scrollY } = window;
  t.after(() => Object.assign(window, { scrollTo, scrollY }));
  window.scrollY = 2100;
  window.scrollTo = (_, y) => { window.scrollY = y; };
  await click(container.querySelector('.s00-final-cta-btn'));
  assert.equal(container.querySelector('output').textContent, '/login');
  assert.equal(window.scrollY, 0);
  assert.equal(container.querySelectorAll('[data-entry-cta]').length, 1);
  assert.equal(container.querySelector('#s00-faq') === faq, true);
  assert.equal(second.getAttribute('aria-expanded'), 'true');
  await act(async () => window.dispatchEvent({ type: 'keydown', key: 'Escape' }));
  assert.equal(container.querySelector('output').textContent, '/');
  assert.equal(window.scrollY, 2100);
  assert.equal(container.querySelector('#s00-faq') === faq, true);
  assert.equal(oauthCalls, 0);
});

test('direct login closes locally and preserves a manual scroll', async (t) => {
  const container = await mount(t, '/login');
  const { scrollTo, scrollY } = window;
  t.after(() => Object.assign(window, { scrollTo, scrollY }));
  window.scrollY = 700;
  window.scrollTo = (_, y) => { window.scrollY = y; };
  window.dispatchEvent({ type: 'scroll' });
  await click(container.querySelector('.login-back'));
  assert.equal(container.querySelector('output').textContent, '/');
  assert.equal(window.scrollY, 700);
  assert.equal(oauthCalls, 0);
});

test('manual wheel input interrupts a long login return before the route changes', async (t) => {
  const container = await mount(t);
  const { scrollY, requestAnimationFrame } = window;
  const oldCancel = globalThis.cancelAnimationFrame;
  const oldRequest = globalThis.requestAnimationFrame;
  t.after(() => {
    Object.assign(window, { scrollY, requestAnimationFrame });
    globalThis.cancelAnimationFrame = oldCancel;
    globalThis.requestAnimationFrame = oldRequest;
  });
  window.scrollY = 2500;
  let queued;
  window.requestAnimationFrame = globalThis.requestAnimationFrame = (callback) => { queued = callback; return 47; };
  globalThis.cancelAnimationFrame = (id) => { if (id === 47) queued = undefined; };
  await click(container.querySelector('.entry-header-action'));
  assert.equal(typeof queued, 'function');
  window.dispatchEvent({ type: 'wheel' });
  assert.equal(queued, undefined);
  assert.equal(container.querySelector('output').textContent, '/');
  assert.equal(window.scrollY, 2500);
});

test('navigating from Help footer to Landing resets window scroll to the top', async (t) => {
  const container = await mount(t, '/help');
  const { scrollTo, scrollY } = window;
  t.after(() => Object.assign(window, { scrollTo, scrollY }));
  window.scrollY = 1800;
  window.scrollTo = (_, y) => { window.scrollY = y; };
  const footerLink = Array.from(container.querySelector('footer')?.querySelectorAll('a') ?? [])
    .find((node) => node.getAttribute('href') === '/' && node.textContent.includes('Trang giới thiệu'));
  assert.ok(footerLink);
  await click(footerLink);
  assert.equal(container.querySelector('output').textContent, '/');
  assert.equal(window.scrollY, 0);
});

test('navigating from signed-in Help footer to Statistics resets window scroll to the top', async (t) => {
  readSession = async () => ({ data: { session }, error: null });
  const prevAdapter = api.defaults.adapter;
  api.defaults.adapter = async (config) => {
    if (config.url === '/users/me/statistics') {
      return {
        config,
        status: 200,
        headers: {},
        data: { total_sessions: 0, in_progress_sessions: 0, approved_not_exported_sessions: 0, exported_sessions: 0, by_status: {} },
      };
    }
    return prevAdapter(config);
  };
  const container = await mount(t, '/help');
  const { scrollTo, scrollY } = window;
  t.after(() => Object.assign(window, { scrollTo, scrollY }));
  window.scrollY = 1600;
  window.scrollTo = (_, y) => { window.scrollY = y; };
  const statsLink = Array.from(container.querySelector('footer')?.querySelectorAll('a') ?? [])
    .find((node) => node.getAttribute('href') === '/statistics');
  assert.ok(statsLink);
  await click(statsLink);
  assert.equal(container.querySelector('output').textContent, '/statistics');
  assert.equal(window.scrollY, 0);
});

test('login header stays Đăng nhập with active state while login card X closes back to Hero', async (t) => {
  const container = await mount(t);
  const headerAction = () => container.querySelector('.entry-header-action');
  assert.equal(headerAction().textContent, 'Đăng nhập');
  assert.equal((headerAction().getAttribute('class') || '').includes('is-active'), false);

  await click(headerAction());
  assert.equal(container.querySelector('output').textContent, '/login');
  assert.equal(headerAction().textContent, 'Đăng nhập');
  assert.ok((headerAction().getAttribute('class') || '').includes('is-active'));
  assert.equal(headerAction().getAttribute('aria-current'), 'page');

  const closeBtn = container.querySelector('.login-card')?.querySelector('.login-close');
  assert.ok(closeBtn);
  assert.equal(closeBtn.getAttribute('aria-label'), 'Đóng đăng nhập');
  await click(closeBtn);
  assert.equal(container.querySelector('output').textContent, '/');
  assert.equal((headerAction().getAttribute('class') || '').includes('is-active'), false);
  assert.equal(headerAction().getAttribute('aria-current'), null);
});
