import assert from 'node:assert/strict';
import { register } from 'node:module';
import { afterEach, beforeEach, test } from 'node:test';
import { act, createElement } from 'react';
import { useAuthStore } from '../auth/authStore.js';
import { auth } from '../../services/test-support/supabase.stub.js';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';

ensureDomEnvironment();
register('../../test-loader.mjs', import.meta.url);
register('../../services/test-support/auth-loader.js', import.meta.url);
const { createRoot } = await import('react-dom/client');
const { createMemoryRouter, RouterProvider } = await import('react-router-dom');
const { AppRoutes } = await import('../../App.jsx');
const { api } = await import('../../services/api.js');

const originalAdapter = api.defaults.adapter;
const originalAuth = { ...auth };
const profile = { id: 'entry-teacher', email: 'teacher@example.test', name: 'Giáo viên' };
const session = { user: { id: profile.id }, access_token: 'fixture-token' };
let readSession;

beforeEach(() => {
  readSession = async () => ({ data: { session: null }, error: null });
  useAuthStore.getState().setSession(null);
  auth.getSession = () => readSession();
  auth.onAuthStateChange = () => ({ data: { subscription: { unsubscribe() {} } } });
  api.defaults.adapter = async (config) => {
    const data = config.url === '/users/me' ? profile : { items: [], total: 0, page: 1, page_size: 20 };
    return { config, data, status: 200, headers: {} };
  };
});

afterEach(() => {
  api.defaults.adapter = originalAdapter;
  for (const key of Object.keys(auth)) if (!(key in originalAuth)) delete auth[key];
  Object.assign(auth, originalAuth);
});

async function mountEntry(t, path = '/') {
  const container = document.createElement('div');
  const root = createRoot(container);
  const router = createMemoryRouter([{ path: '*', element: createElement(AppRoutes) }], {
    initialEntries: [path],
    future: { v7_relativeSplatPath: true },
  });
  t.after(async () => {
    await act(() => root.unmount());
    router.dispose();
  });
  await act(async () => root.render(createElement(RouterProvider, { router, future: { v7_startTransition: true } })));
  return container;
}

async function click(node) {
  assert.ok(node, 'Expected clickable element');
  await act(async () => node.dispatchEvent({ type: 'click', bubbles: true, button: 0, detail: 1, preventDefault() {} }));
}

test('S00 renders 5 sculptural vector sections without raster images, U+00B7, extra h1, or duplicate data-entry-cta', async (t) => {
  const container = await mountEntry(t);
  assert.equal(container.querySelectorAll('main').length, 1);
  assert.equal(container.querySelectorAll('h1').length, 1);
  assert.equal(container.querySelectorAll('[data-entry-cta]').length, 1);
  assert.equal(container.querySelectorAll('img').length, 0);
  assert.equal(container.querySelectorAll('canvas').length, 0);
  assert.equal(container.textContent.includes(String.fromCharCode(183)), false);
  assert.equal(container.textContent.toLowerCase().includes('mirroring'), false);
  assert.equal(container.textContent.toLowerCase().includes('đồng cấu'), false);
  assert.equal(container.querySelector('.s00-story-flow').textContent.toLowerCase().includes('đẳng cấu'), false);
  assert.equal(container.querySelector('#s00-mirror-demo'), null);

  for (const id of ['#s00-pain-points', '#s00-process', '#s00-features', '#s00-faq', '#s00-final-cta']) {
    const section = container.querySelector(id);
    assert.ok(section, `Expected extended section ${id}`);
    const edges = section.querySelectorAll('.s00-depth');
    assert.equal(edges.length, 1);
    assert.equal(edges[0].getAttribute('aria-hidden'), 'true');
    assert.equal(edges[0].textContent, '');
  }

  assert.equal(container.querySelector('h1').querySelector('.entry-ink-accent').textContent, 'mã đề Toán.');
  const papers = container.querySelectorAll('.s00-finished-paper');
  assert.equal(papers.length, 2);
  for (const paper of papers) assert.equal(paper.getAttribute('aria-hidden'), 'true');

  const loginContainer = await mountEntry(t, '/login');
  assert.equal(loginContainer.querySelectorAll('.s00-depth').length, 5);
  assert.equal(loginContainer.querySelectorAll('.s00-finished-paper').length, 2);
  assert.equal(loginContainer.textContent.toLowerCase().includes('đồng cấu'), false);
  assert.equal(loginContainer.querySelector('main').textContent.toLowerCase().includes('đẳng cấu'), false);
  assert.equal(loginContainer.textContent.toLowerCase().includes('mirroring'), false);
});

test('S00 comparison exposes both equations and the review caveat without decorative controls', async (t) => {
  const container = await mountEntry(t);
  const section = container.querySelector('#s00-pain-points');
  assert.equal(section.querySelectorAll('article').length, 2);
  assert.equal(section.querySelectorAll('button').length, 0);
  const changes = section.querySelector('.s00-example-paper--new').querySelectorAll('strong');
  assert.deepEqual(Array.from(changes, (node) => node.textContent), ['7', '12']);
  assert.match(section.textContent, /Nghiệm 2 và 3/);
  assert.match(section.textContent, /Nghiệm 3 và 4/);
  assert.match(section.textContent, /kiểm tra câu hỏi, đáp án và lời giải/);
});

test('S00ProcessShowcase, S00FeatureBento, and global AppFooter render cleanly without duplicate footer', async (t) => {
  const container = await mountEntry(t);

  const stationTitles = Array.from(container.querySelector('#s00-process').querySelectorAll('h3')).map(
    (heading) => heading.textContent.trim(),
  );
  assert.deepEqual(stationTitles, ['Nhập đề gốc', 'Tạo mã đề', 'Kiểm duyệt', 'Xuất bộ đề']);

  const features = container.querySelector('#s00-features');
  assert.equal(features.querySelectorAll('[data-feature-item]').length, 3);
  assert.equal(features.querySelectorAll('.s00-trust-item').length, 0);
  assert.equal(features.querySelector('.s00-feat-editorial--center'), null);

  const footers = container.querySelectorAll('footer');
  assert.equal(footers.length, 1);
  assert.equal(container.querySelector('.s00-footer'), null);
  const footerNav = footers[0].querySelector('nav[aria-label="Điều hướng chân trang"]');
  assert.ok(footerNav);
  assert.match(footers[0].textContent, /© 2026 Exam Mirror/);
  assert.match(footers[0].textContent, /Trường ĐH Khoa học Tự nhiên/);
});

test('S00 FAQ accordion toggles cleanly and Final CTA targets login or dashboard', async (t) => {
  const guest = await mountEntry(t);
  const faqButtons = guest.querySelector('#s00-faq').querySelectorAll('.s00-faq-trigger');
  assert.equal(faqButtons.length, 4);
  assert.equal(faqButtons[0].getAttribute('aria-expanded'), 'true');
  assert.equal(faqButtons[1].getAttribute('aria-expanded'), 'false');

  await click(faqButtons[1]);
  assert.equal(faqButtons[0].getAttribute('aria-expanded'), 'false');
  assert.equal(faqButtons[1].getAttribute('aria-expanded'), 'true');

  const guestFinalCta = guest.querySelector('#s00-final-cta').querySelector('.s00-final-cta-btn');
  assert.equal(guestFinalCta.getAttribute('href'), '/login');
  assert.equal(guestFinalCta.getAttribute('data-entry-cta'), null);

  readSession = async () => ({ data: { session }, error: null });
  const authed = await mountEntry(t);
  const authedFinalCta = authed.querySelector('#s00-final-cta').querySelector('.s00-final-cta-btn');
  assert.equal(authedFinalCta.getAttribute('href'), '/dashboard');
});
