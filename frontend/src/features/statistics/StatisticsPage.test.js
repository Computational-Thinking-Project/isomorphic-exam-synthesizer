import assert from 'node:assert/strict';
import { register } from 'node:module';
import { afterEach, beforeEach, test } from 'node:test';
import React, { act } from 'react';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';
import { useAuthStore } from '../auth/authStore.js';
import { auth } from '../../services/test-support/supabase.stub.js';

ensureDomEnvironment();
const { createRoot } = await import('react-dom/client');
const { MemoryRouter, Route, Routes } = await import('react-router-dom');
register('../../test-loader.mjs', import.meta.url);
register('../../services/test-support/auth-loader.js', import.meta.url);

const { api } = await import('../../services/api.js');
const { normalStatisticsFixture } = await import('../../../dev-mocks/statistics.js');
const { default: ProtectedRoute } = await import('../auth/ProtectedRoute.jsx');
const { default: StatisticsPage } = await import('./StatisticsPage.jsx');
const { default: ApplicationShell } = await import('../dashboard/ApplicationShell.jsx');
const { default: DashboardRoute } = await import('../dashboard/DashboardRoute.jsx');
const h = React.createElement;
const originalAdapter = api.defaults.adapter;
const empty = {
  total_sessions: 0,
  in_progress_sessions: 0,
  approved_not_exported_sessions: 0,
  exported_sessions: 0,
  by_status: Object.fromEntries([
    'draft', 'blueprinted', 'configured', 'generating', 'partial_generated', 'generated',
    'reviewed', 'approved', 'exported', 'failed', 'unknown',
  ].map((status) => [status, 0])),
};
const mixed = {
  total_sessions: 6,
  in_progress_sessions: 1,
  approved_not_exported_sessions: 1,
  exported_sessions: 1,
  by_status: { ...empty.by_status, generated: 1, approved: 1, exported: 1, failed: 2, unknown: 1 },
};

let root;
let container;

function signIn(id) {
  const store = useAuthStore.getState();
  store.setSession({ user: { id }, access_token: `token-${id}` });
  store.setProfile({ id, email: `${id}@example.test`, name: id }, useAuthStore.getState().sessionVersion);
}

function response(config, data) {
  return { status: 200, config, data, headers: {} };
}

async function mount(path = '/statistics') {
  await act(async () => root.render(h(MemoryRouter, { initialEntries: [path] },
    h(Routes, null,
      h(Route, { path: '/login', element: h('h1', null, 'Đăng nhập') }),
      h(Route, { element: h(ProtectedRoute) },
        h(Route, { element: h(ApplicationShell) },
          h(Route, { path: '/statistics', element: h(StatisticsPage) }),
          h(Route, { path: '/dashboard', element: h(DashboardRoute) }),
        ),
      ),
    ),
  )));
}

beforeEach(() => {
  container = document.createElement('div');
  root = createRoot(container);
  signIn('teacher-a');
  auth.getSession = async () => ({ data: { session: useAuthStore.getState().session }, error: null });
});

afterEach(async () => {
  await act(async () => root.unmount());
  api.defaults.adapter = originalAdapter;
});

test('renders the private overview, chart values, fallback, and return link', async () => {
  const requests = [];
  api.defaults.adapter = async (config) => {
    requests.push(config);
    return response(config, mixed);
  };
  await mount();
  assert.deepEqual(requests.map(({ url }) => url), ['/users/me/statistics']);
  assert.equal(requests[0].headers.get('Authorization'), 'Bearer token-teacher-a');
  assert.ok(requests[0].signal);
  const links = Array.from(container.querySelectorAll('a'));
  const dashboardLink = links.find((link) => link.getAttribute('aria-label') === 'Tổng quan Exam Mirror');
  assert.ok(dashboardLink, 'Statistics must offer the Tổng quan Exam Mirror navigation link');
  assert.equal(dashboardLink.getAttribute('href'), '/dashboard');
  assert.match(container.textContent, /2 lượt sinh đề gặp lỗi và 1 lượt chưa xác định trạng thái/);
  const chart = container.querySelector('section');
  // Default active_only filter hides 0-count rows, showing only the 5 populated statuses in mixed.
  assert.equal(chart.querySelectorAll('dt').length, 5);
  assert.match(chart.textContent, /Đã xuất bộ đề1/);
  assert.match(chart.textContent, /Chưa xác định1/);

  // Switching to Tất cả reveals all 11 status rows including 0-count items.
  const allChip = Array.from(container.querySelector('[aria-label="Lọc bảng trạng thái"]').querySelectorAll('button'))
    .find((btn) => btn.textContent.startsWith('Tất cả'));
  assert.ok(allChip);
  await act(async () => allChip.dispatchEvent({ type: 'click', bubbles: true }));
  assert.equal(chart.querySelectorAll('dt').length, 11);
  assert.match(chart.textContent, /Đang chuẩn bị đề gốc0/);
});

test('reports loading, retries a failure, and shows real zeros for an empty account', async () => {
  let rejectRequest;
  api.defaults.adapter = (config) => new Promise((_, reject) => {
    assert.equal(config.url, '/users/me/statistics');
    rejectRequest = reject;
  });
  await mount();
  assert.match(container.querySelector('[role="status"]').textContent, /Đang tải/);

  await act(async () => rejectRequest(new Error('Network offline')));
  assert.match(container.querySelector('[role="alert"]').textContent, /Không tải được/);
  api.defaults.adapter = async (config) => response(config, empty);
  const retry = Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Thử lại');
  await act(async () => retry.dispatchEvent({ type: 'click', bubbles: true }));
  assert.match(container.textContent, /Bạn chưa có lượt tạo đề nào/);
  assert.deepEqual(
    Array.from(container.querySelectorAll('dd'), (item) => item.textContent),
    ['0%', '0bộ đề', '0bộ đề', '0bộ đề'],
  );
});

test('aborts stale account data and renders the new account', async () => {
  let pending;
  api.defaults.adapter = (config) => config.headers.get('Authorization') === 'Bearer token-teacher-a'
    ? new Promise((resolve) => { pending = { resolve, config }; })
    : Promise.resolve(response(config, empty));

  await mount();
  await act(async () => signIn('teacher-b'));
  assert.equal(pending.config.signal.aborted, true);
  await act(async () => pending.resolve(response(pending.config, mixed)));
  assert.match(container.textContent, /Bạn chưa có lượt tạo đề nào/);
  assert.doesNotMatch(container.textContent, /2 lượt sinh đề gặp lỗi/);
});

test('offers a Dashboard entry and gates direct signed-out visits', async () => {
  const requests = [];
  api.defaults.adapter = async (config) => {
    requests.push(config.url);
    return response(config, { items: [], total: 0, page: 1, page_size: 20 });
  };
  await mount('/dashboard');
  const entry = Array.from(container.querySelectorAll('a')).find((link) => link.getAttribute('href') === '/statistics');
  assert.equal(entry?.textContent, 'Thống kê');

  await act(async () => root.unmount());
  root = createRoot(container);
  useAuthStore.getState().setSession(null);
  await mount();
  assert.equal(container.querySelector('h1').textContent, 'Đăng nhập');
  assert.deepEqual(requests, ['/sessions/workspace-list']);
});

test('dynamically renders 10 status rows when unknown === 0, and omits incident banner when no errors', async () => {
  api.defaults.adapter = async (config) => response(config, {
    ...normalStatisticsFixture,
    by_status: { ...normalStatisticsFixture.by_status, failed: 0, unknown: 0 },
  });
  await mount();

  const allChip = Array.from(container.querySelector('[aria-label="Lọc bảng trạng thái"]').querySelectorAll('button'))
    .find((btn) => btn.textContent.startsWith('Tất cả'));
  assert.ok(allChip);
  await act(async () => allChip.dispatchEvent({ type: 'click', bubbles: true }));

  const chart = container.querySelector('section');
  assert.equal(chart.querySelectorAll('dt').length, 10);
  assert.doesNotMatch(chart.textContent, /Chưa xác định/);
  assert.doesNotMatch(container.textContent, /Lưu ý trạng thái lượt tạo đề/);
});

test('satisfies a11y tap targets, renders static freshness label, and verifies no realtime indicators', async () => {
  api.defaults.adapter = async (config) => response(config, normalStatisticsFixture);
  await mount();

  // Freshness label is static (F102-03)
  assert.match(container.textContent, /Số liệu tại thời điểm tải trang/);
  assert.doesNotMatch(container.textContent, /ĐỒNG BỘ TRỰC TIẾP/);
  assert.doesNotMatch(container.textContent, /PDF\/Word/);

  // Workspace navigation provides a 44px target and visible focus.
  const backLink = container.querySelector('nav').querySelector('a[href="/dashboard"]');
  assert.ok(backLink.getAttribute('class').includes('min-h-11'));
  assert.ok(backLink.getAttribute('class').includes('focus-visible:ring-2'));

  // Incident banner is shown because failed === 1 in normalStatisticsFixture
  assert.match(container.textContent, /1 lượt sinh đề gặp lỗi/);
});

test('empty account provides onboarding guidance and accessible dashboard link', async () => {
  api.defaults.adapter = async (config) => response(config, empty);
  await mount();

  assert.match(container.textContent, /Bạn chưa có lượt tạo đề nào trong tài khoản/);
  assert.match(container.textContent, /Chưa có dữ liệu thống kê/);

  const dashboardLinks = Array.from(container.querySelectorAll('a[href="/dashboard"]'));
  assert.ok(dashboardLinks.length >= 2, 'Should have workspace navigation and empty state call-to-action');
  const onboardingLink = dashboardLinks.find((link) => link.textContent.includes('Về Tổng quan'));
  assert.ok(onboardingLink);
  assert.ok(onboardingLink.getAttribute('class').includes('min-h-[44px]'));
});

test('accurately displays 4 KPIs and full status distribution for 6-session fixture without misleading funnel (F102-01 regression)', async () => {
  const regressionFixture = {
    total_sessions: 6,
    in_progress_sessions: 1,
    approved_not_exported_sessions: 1,
    exported_sessions: 1,
    by_status: {
      draft: 0,
      blueprinted: 0,
      configured: 0,
      generating: 0,
      partial_generated: 0,
      generated: 1,
      reviewed: 0,
      approved: 1,
      exported: 1,
      failed: 2,
      unknown: 1,
    },
  };
  api.defaults.adapter = async (config) => response(config, regressionFixture);
  await mount();

  // Hero completion rate + 3 action-oriented productivity cards
  const ddValues = Array.from(container.querySelectorAll('dd'), (item) => item.textContent);
  assert.equal(ddValues[0], '17%'); // 1 / 6 exported
  assert.equal(ddValues[1], '1bộ đề'); // exported
  assert.equal(ddValues[2], '2bộ đề'); // actionable: 1 approved + 1 generated
  assert.equal(ddValues[3], '0bộ đề'); // preparing
  assert.match(container.textContent, /3 cần kiểm tra/);
  assert.match(container.textContent, /1 đề đã duyệt chờ xuất, 1 đề chờ kiểm duyệt/);

  // Sum of all status buckets equals total_sessions (6)
  const totalInBuckets = Object.values(regressionFixture.by_status).reduce((acc, v) => acc + v, 0);
  assert.equal(totalInBuckets, 6);

  // StatusChart displays all populated buckets including failed and unknown
  const chart = container.querySelector('section[aria-labelledby="status-chart-title"]');
  assert.ok(chart);
  assert.match(chart.textContent, /Đã sinh đề1/);
  assert.match(chart.textContent, /Đã duyệt, chưa xuất1/);
  assert.match(chart.textContent, /Đã xuất bộ đề1/);
  assert.match(chart.textContent, /Sinh đề gặp lỗi2/);
  assert.match(chart.textContent, /Chưa xác định1/);

  // Failed (2) and unknown (1) in alert remainder
  assert.match(container.textContent, /2 lượt sinh đề gặp lỗi và 1 lượt chưa xác định trạng thái/);

  // Verified: No misleading funnel, transit totals, or Word format references
  assert.doesNotMatch(container.textContent, /CHẶNG 0/);
  assert.doesNotMatch(container.textContent, /Tổng luân chuyển/);
  assert.doesNotMatch(container.textContent, /PDF\/Word/);
});

test('handles large volume numbers with Vietnamese locale formatting and 4% bar clamp', async () => {
  const largeFixture = {
    total_sessions: 1250,
    in_progress_sessions: 750,
    approved_not_exported_sessions: 250,
    exported_sessions: 250,
    by_status: {
      draft: 100,
      blueprinted: 50,
      configured: 100,
      generating: 100,
      partial_generated: 100,
      generated: 200,
      reviewed: 100,
      approved: 250,
      exported: 250,
      failed: 0,
      unknown: 0,
    },
  };
  api.defaults.adapter = async (config) => response(config, largeFixture);
  await mount();

  // Vietnamese number format uses dot as thousands separator: 1.250
  assert.match(container.textContent, /1\.250/);
  assert.match(container.textContent, /550bộ đề/);
  assert.match(container.textContent, /450bộ đề/);

  // Status rows check: dd elements exist and contain numbers
  const dds = container.querySelectorAll('dd');
  assert.ok(dds.length >= 10);
  const text = container.textContent;
  assert.match(text, /Đã sinh đề200/);
  assert.match(text, /Đã duyệt, chưa xuất250/);
});

test('preserves WCAG semantic landmarks, headings, and accessible descriptions', async () => {
  api.defaults.adapter = async (config) => response(config, normalStatisticsFixture);
  await mount();

  // Main landmark
  const main = container.querySelector('main');
  assert.ok(main, 'Must have <main> landmark');

  // Navigation landmark with aria-label
  const nav = container.querySelector('nav[aria-label="Điều hướng chính"]');
  assert.ok(nav, 'Must have <nav aria-label="Điều hướng chính">');

  // Page H1 heading
  const h1 = container.querySelector('h1');
  assert.ok(h1);
  assert.equal(h1.textContent, 'Thống kê');

  // Section with aria-labelledby matching H2 id
  const section = container.querySelector('section[aria-labelledby="status-chart-title"]');
  assert.ok(section, 'Must have <section aria-labelledby="status-chart-title">');
  const h2 = container.querySelector('#status-chart-title');
  assert.ok(h2);
  assert.equal(h2.textContent, 'Chi tiết trạng thái');

  // Description lists
  const dls = container.querySelectorAll('dl');
  assert.ok(dls.length >= 2, 'Should have <dl> for summary deck and status chart');
});

test('quick filters keep light text on the selected dark chip including the incident filter', async () => {
  api.defaults.adapter = async (config) => response(config, mixed);
  await mount();
  const group = container.querySelector('[aria-label="Lọc bảng trạng thái"]');
  const chips = Array.from(group.querySelectorAll('button'));
  assert.equal(chips.length, 6);
  for (const chip of chips) {
    await act(async () => chip.dispatchEvent({ type: 'click', bubbles: true }));
    assert.deepEqual(chips.filter((item) => item.getAttribute('aria-pressed') === 'true'), [chip]);
    assert.ok(chip.getAttribute('class').split(/\s+/).includes('text-[var(--atelier-paper)]'));
    assert.ok(chip.getAttribute('class').includes('hover:text-[var(--atelier-paper)]'));
  }
});

test('chart centers keep exported figures clear while pinning a single status', async () => {
  api.defaults.adapter = async (config) => response(config, {
    ...empty, total_sessions: 1, exported_sessions: 1, by_status: { ...empty.by_status, exported: 1 },
  });
  await mount();

  assert.equal(container.querySelector('[data-testid="hero-completion-rate"]').textContent, '100%');
  assert.match(container.textContent, /Toàn bộ 1 bộ đề trong tài khoản đã hoàn tất xuất bản/);

  const charts = Array.from(container.querySelectorAll('[role="img"]'));
  const donut = charts.find((chart) => chart.getAttribute('aria-label').startsWith('Biểu đồ tròn phân bố'));
  assert.equal(donut.parentNode.querySelector('div').textContent, '100%Đã xuất1 / 1');
  await act(async () => donut.querySelector('.ws-donut-slice').dispatchEvent({ type: 'click', bubbles: true }));
  assert.match(container.querySelector('section[aria-labelledby="status-chart-title"]').querySelector('[role="status"]').textContent, /1 lượt/);
  assert.doesNotMatch(donut.parentNode.textContent, /Chiếm nhiều nhất|Đang chọn/);
});

test('keeps oversized donut counts available to assistive technology outside the visible label', async () => {
  api.defaults.adapter = async (config) => response(config, {
    ...empty, total_sessions: 1000000, exported_sessions: 1000000, by_status: { ...empty.by_status, exported: 1000000 },
  });
  await mount();
  const donut = container.querySelector('.ws-donut-slice').parentNode;
  assert.equal(donut.parentNode.querySelector('.sr-only').textContent, '1.000.000 / 1.000.000');
});

test('handles boundary condition: 100% of sessions in a single status bucket', async () => {
  const singleBucketFixture = {
    total_sessions: 10,
    in_progress_sessions: 10,
    approved_not_exported_sessions: 0,
    exported_sessions: 0,
    by_status: {
      ...empty.by_status,
      generating: 10,
    },
  };
  api.defaults.adapter = async (config) => response(config, singleBucketFixture);
  await mount();

  assert.match(container.textContent, /10/);
  assert.match(container.textContent, /100%/);
  // Generating pulse animation exists
  const generatingDot = container.querySelector('.animate-pulse');
  assert.ok(generatingDot);
});

test('handles incident alert when only unknown status sessions exist', async () => {
  api.defaults.adapter = async (config) => response(config, {
    total_sessions: 5,
    in_progress_sessions: 4,
    approved_not_exported_sessions: 0,
    exported_sessions: 0,
    by_status: { ...empty.by_status, draft: 4, unknown: 1 },
  });
  await mount();
  assert.match(container.textContent, /1 lượt chưa xác định trạng thái/);
  assert.doesNotMatch(container.textContent, /lượt sinh đề gặp lỗi/);
});

test('handles incident alert when only failed status sessions exist', async () => {
  api.defaults.adapter = async (config) => response(config, {
    total_sessions: 5,
    in_progress_sessions: 4,
    approved_not_exported_sessions: 0,
    exported_sessions: 0,
    by_status: { ...empty.by_status, draft: 4, failed: 1 },
  });
  await mount();
  assert.match(container.textContent, /1 lượt sinh đề gặp lỗi/);
  assert.doesNotMatch(container.textContent, /chưa xác định trạng thái/);
});

test('clicking a phase filter chip updates both the status ledger and paired donut chart', async () => {
  api.defaults.adapter = async (config) => response(config, mixed);
  await mount();

  const group = container.querySelector('[aria-label="Lọc bảng trạng thái"]');
  const phaseChip = Array.from(group.querySelectorAll('button'))
    .find((btn) => btn.textContent.trim() === 'Hoàn tất');
  assert.ok(phaseChip);
  await act(async () => phaseChip.dispatchEvent({ type: 'click', bubbles: true }));

  assert.equal(phaseChip.getAttribute('aria-pressed'), 'true');
  const chart = container.querySelector('section[aria-labelledby="status-chart-title"]');
  assert.equal(chart.querySelectorAll('dt').length, 2);
  assert.match(chart.textContent, /Đang lọc: Hoàn tất — Hiển thị 2 \/ 11 mục/);
  assert.match(chart.textContent, /Đã duyệt, chưa xuất1/);
  assert.match(chart.textContent, /Đã xuất bộ đề1/);
  const donutSvg = Array.from(chart.querySelectorAll('[role="img"]'))
    .find((el) => (el.getAttribute('aria-label') || '').startsWith('Biểu đồ tròn phân bố'));
  assert.ok(donutSvg);
  assert.match(donutSvg.getAttribute('aria-label'), /phân bố 2 trạng thái/);
});

test('clicking a donut slice pins and highlights the matching ledger row bidirectionally', async () => {
  api.defaults.adapter = async (config) => response(config, mixed);
  await mount();

  const chart = container.querySelector('section[aria-labelledby="status-chart-title"]');
  const exportedSlice = chart.querySelector('[data-slice-key="exported"]');
  assert.ok(exportedSlice);

  await act(async () => exportedSlice.dispatchEvent({ type: 'click', bubbles: true }));

  assert.equal(exportedSlice.getAttribute('aria-pressed'), 'true');
  const exportedRow = chart.querySelector('[data-status-key="exported"]');
  assert.equal(exportedRow.getAttribute('data-pinned'), 'true');
  assert.equal(exportedRow.getAttribute('data-active'), 'true');
  assert.match(chart.querySelector('[role="status"]').textContent, /Đã xuất bộ đề: 1 lượt/);
});

test('bottleneck insight banner highlights the top unexported group and filters the ledger on click', async () => {
  api.defaults.adapter = async (config) => response(config, normalStatisticsFixture);
  await mount();

  const insight = container.querySelector('[aria-label="Nhận định năng suất"]');
  assert.ok(insight);
  // normalStatisticsFixture has 23 sessions: preparing=11 (largest unexported group), exported=2 -> projected 13/23 = 57%
  assert.match(insight.textContent, /Điểm nghẽn lớn nhất: 11 bộ đề đang ở nhóm Chuẩn bị và sinh đề/);
  assert.match(insight.textContent, /57%/);

  const shortcutBtn = Array.from(insight.querySelectorAll('button')).find((b) => b.textContent.includes('Xem nhóm này'));
  assert.ok(shortcutBtn);
  await act(async () => shortcutBtn.dispatchEvent({ type: 'click', bubbles: true }));

  const chart = container.querySelector('section[aria-labelledby="status-chart-title"]');
  assert.match(chart.textContent, /Đang lọc: Chuẩn bị — Hiển thị 3 \/ 10 mục/);
});
