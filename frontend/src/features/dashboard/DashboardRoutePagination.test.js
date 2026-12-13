import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { register } from 'node:module';
import React, { act } from 'react';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';
import { useAuthStore } from '../auth/authStore.js';
import { auth } from '../../services/test-support/supabase.stub.js';

ensureDomEnvironment();
document.oninput = null;
document.body = document.createElement('body');
document.getElementById = (id) => document.body.querySelector(`#${id}`);

const { createRoot } = await import('react-dom/client');
const { MemoryRouter, useLocation, useNavigate } = await import('react-router-dom');
register('../../test-loader.mjs', import.meta.url);
register('../../services/test-support/auth-loader.js', import.meta.url);

const { api } = await import('../../services/api.js');
const { default: DashboardRoute } = await import('./DashboardRoute.jsx');
const {
  resolveDashboardPageSize,
  buildPaginationTokens,
} = await import('./dashboardPagination.js');

function createSampleSession(id, title) {
  return {
    id,
    user_id: 'account-a',
    title,
    subject: 'Toán',
    grade: 12,
    status: 'draft',
    created_at: '2026-11-01T00:00:00Z',
    updated_at: '2026-11-01T00:00:00Z',
  };
}

describe('DashboardRoute Pagination (F01 Regression Tests)', () => {
  let listCalls = [];

  beforeEach(() => {
    listCalls = [];
    useAuthStore.getState().setSession({
      user: { id: 'account-a' },
      access_token: 'fixture-token-a',
    });
    useAuthStore.getState().setProfile(
      { id: 'account-a', email: 'teacher@example.test', name: 'Giáo viên A' },
      useAuthStore.getState().sessionVersion,
    );
    auth.getSession = async () => ({
      data: { session: useAuthStore.getState().session },
      error: null,
    });
  });

  async function mountDashboard(totalItems = 25, loadResponse, bankEnabled = false, mutate, {
    initialEntry = '/dashboard', loadRecent,
  } = {}) {
    const container = document.createElement('div');
    const root = createRoot(container);

    api.defaults.adapter = async (config) => {
      if (mutate && (config.method === 'delete' || config.url !== '/sessions/workspace-list')) return mutate(config);
      if (config.params?.view === 'recent') {
        if (loadRecent) return loadRecent(config);
        return { status: 200, headers: {}, config, data: { items: [], total: 0, page: 1, page_size: 10 } };
      }
      if (config.url?.includes('/sessions') && config.method === 'get') {
        const page = config.params?.page || 1;
        const pageSize = config.params?.page_size || 20;
        listCalls.push({ page, pageSize, config });

        if (loadResponse) return loadResponse(config);

        const startIndex = (page - 1) * pageSize;
        const items = [];
        for (let i = startIndex; i < Math.min(startIndex + pageSize, totalItems); i++) {
          items.push(createSampleSession(`s-${i + 1}`, `Đề thi số ${i + 1}`));
        }

        return {
          status: 200,
          data: {
            items,
            total: totalItems,
            page,
            page_size: pageSize,
          },
          headers: {},
          config,
        };
      }
      return { status: 200, data: {}, headers: {}, config };
    };

    let navigate;
    let currentPath = initialEntry;
    function Navigator() {
      navigate = useNavigate();
      currentPath = useLocation().pathname;
      return null;
    }
    await act(async () => {
      root.render(
        React.createElement(
          MemoryRouter,
          { initialEntries: [initialEntry] },
          React.createElement(DashboardRoute, { bankEnabled }),
          React.createElement(Navigator),
        ),
      );
      // Wait for initial session loading
      await new Promise((r) => setTimeout(r, 60));
    });

    function getPaginationElements() {
      const nav = container.querySelector('nav[aria-label="Phân trang bộ đề"]');
      const buttons = nav ? nav.querySelectorAll('button') : [];
      const prevButton = buttons.find((b) => b.textContent.includes('Trước')) || null;
      const nextButton = buttons.find((b) => b.textContent.includes('Sau')) || null;
      const pageInfo = nav ? nav.querySelector('p') : null;

      const isPrevDisabled = prevButton
        ? (prevButton.getAttribute('disabled') !== null || Boolean(prevButton.disabled))
        : true;
      const isNextDisabled = nextButton
        ? (nextButton.getAttribute('disabled') !== null || Boolean(nextButton.disabled))
        : true;

      return {
        nav,
        prevButton,
        nextButton,
        pageInfoText: pageInfo ? pageInfo.textContent : '',
        isPrevDisabled,
        isNextDisabled,
      };
    }

    async function clickNext() {
      const { nextButton, isNextDisabled } = getPaginationElements();
      assert.ok(nextButton, 'Nút Sau phải tồn tại');
      if (isNextDisabled) return false;
      await act(async () => {
        nextButton.dispatchEvent({ type: 'click', bubbles: true });
        await new Promise((r) => setTimeout(r, 60));
      });
      return true;
    }

    async function clickPrev() {
      const { prevButton, isPrevDisabled } = getPaginationElements();
      assert.ok(prevButton, 'Nút Trước phải tồn tại');
      if (isPrevDisabled) return false;
      await act(async () => {
        prevButton.dispatchEvent({ type: 'click', bubbles: true });
        await new Promise((r) => setTimeout(r, 60));
      });
      return true;
    }

    async function clickPage(pageNumber) {
      const nav = container.querySelector('nav[aria-label="Phân trang bộ đề"]');
      const button = nav ? nav.querySelector(`button[aria-label="Trang ${pageNumber}"]`) : null;
      assert.ok(button, `Nút Trang ${pageNumber} phải tồn tại`);
      await act(async () => {
        button.dispatchEvent({ type: 'click', bubbles: true });
        await new Promise((r) => setTimeout(r, 60));
      });
    }

    async function unmount() {
      await act(async () => {
        root.unmount();
      });
    }

    return {
      container,
      root,
      getPaginationElements,
      getPath: () => currentPath,
      visit: (delta) => act(async () => navigate(delta)),
      clickNext,
      clickPrev,
      clickPage,
      unmount,
    };
  }

  it('cancels the modal, sends one DELETE for a reviewed draft and recovers from the last page', async () => {
    let total = 21;
    let writes = 0;
    let complete;
    const dashboard = await mountDashboard(21, (config) => {
      const { page } = config.params;
      const page_size = 20;
      const items = page === 2 && total === 21
        ? [{ ...createSampleSession('last', 'Tiêu đề in'), display_name: 'Đề quản lý', status: 'reviewed' }]
        : page === 1
          ? Array.from({ length: 20 }, (_, i) => createSampleSession(`s-${i + 1}`, `Đề ${i + 1}`))
          : [];
      return { config, status: 200, data: { page, page_size, total, items } };
    }, true, async (config) => {
      assert.equal(config.url, '/sessions/last');
      writes += 1;
      await new Promise((resolve) => { complete = resolve; });
      total = 20;
      return { config, status: 204 };
    }, { initialEntry: '/dashboard?page=6' });
    try {
      await dashboard.clickNext();
      const remove = dashboard.container.querySelector('button[aria-label="Xóa Đề quản lý"]');
      const click = (node) => node.dispatchEvent({ type: 'click', bubbles: true });
      const dialog = () => document.body.querySelector('[role="alertdialog"]');
      await act(async () => click(remove));
      assert.match(dialog().textContent, /Đề quản lý/);
      await act(async () => click(dialog().querySelector('button')));
      assert.equal(writes, 0);
      await act(async () => click(remove));
      await act(async () => {
        const submit = dialog().querySelectorAll('button').at(-1);
        click(submit);
        click(submit);
      });
      assert.equal(writes, 1);
      assert.equal(dialog(), null);
      assert.equal(dashboard.container.querySelector('button[aria-label="Xóa Đề quản lý"]'), null);
      assert.match(dashboard.container.textContent, /Đang xóa bộ đề/);
      await act(async () => complete());
      assert.equal(dialog(), null);
      assert.match(dashboard.container.textContent, /Đã xóa đề nháp/);
      // 20 drafts remain, so page 7 (items 19-20) is still valid and reloads from block 1 only.
      assert.deepEqual(listCalls.map(({ page }) => page), [1, 2, 1]);
    } finally { await dashboard.unmount(); }
  });

  it('restores the original draft and count after a denied optimistic delete', async () => {
    let rejectDelete;
    const dashboard = await mountDashboard(3, null, false, async () => {
      await new Promise((resolve) => { rejectDelete = resolve; });
      throw Object.assign(new Error('forbidden'), { response: { status: 403 } });
    });
    try {
      const titles = () => dashboard.container.querySelectorAll('.library-title').map(node => node.textContent);
      const before = titles();
      assert.equal(before.length, 3);
      await act(async () => dashboard.container.querySelectorAll('.library-options')[1].querySelector('button').click());
      await act(async () => dashboard.container.querySelectorAll('.library-delete')[1].click());
      await act(async () => document.body.querySelector('[role="alertdialog"]').querySelectorAll('button').at(-1).click());
      assert.deepEqual(titles(), [before[0], before[2]]);
      assert.match(dashboard.container.textContent, /\(2\)/);
      await act(async () => rejectDelete());
      assert.deepEqual(titles(), before);
      assert.match(dashboard.container.textContent, /\(3\)/);
      assert.match(document.body.querySelector('[role="alertdialog"]').textContent, /không có quyền/);
    } finally { await dashboard.unmount(); }
  });

  it('reconciles a lost DELETE response using detail and list reads', async () => {
    const calls = [];
    const draft = createSampleSession('draft', 'Đề nháp');
    const dashboard = await mountDashboard(1, (config) => ({
      config, status: 200, data: { page: config.params.page, page_size: 20, total: calls.length ? 0 : 1, items: calls.length ? [] : [draft] },
    }), false, async (config) => {
      calls.push(config.method);
      if (config.method === 'delete') throw new Error('timeout after commit');
      throw Object.assign(new Error('missing'), { response: { status: 404 } });
    });
    try {
      const click = (node) => node.dispatchEvent({ type: 'click', bubbles: true });
      await act(async () => click(dashboard.container.querySelector('button[aria-label="Xóa Đề nháp"]')));
      await act(async () => click(document.body.querySelector('[role="alertdialog"]').querySelectorAll('button').at(-1)));
      assert.deepEqual(calls, ['delete', 'get']);
      assert.match(dashboard.container.textContent, /Bộ đề không còn khả dụng/);
      assert.equal(listCalls.length, 2);
    } finally { await dashboard.unmount(); }
  });

  it('Ẩn phân trang cho danh sách rỗng và một trang; chỉ có một CTA tạo bộ đề', async () => {
    for (const total of [0, 1, 3]) {
      const dashboard = await mountDashboard(total);
      assert.equal(Boolean(dashboard.getPaginationElements().nav), false);
      const createButtons = dashboard.container.querySelectorAll('button').filter(
        (element) => /Tạo bộ đề/.test(element.textContent),
      );
      assert.equal(createButtons.length, 1);
      assert.equal(dashboard.container.querySelector('select'), null);
      assert.ok(dashboard.container.querySelector('[data-filter-toggle]'));
      assert.equal(dashboard.container.querySelector('[data-filter-dot]'), null);
      assert.ok(!dashboard.container.textContent.includes('Bước hiện tại'));
      assert.equal(dashboard.container.querySelector('input').getAttribute('aria-label'), 'Tìm bộ đề');
      assert.equal(dashboard.container.querySelector('.library-completed'), null);
      assert.equal(dashboard.container.querySelector('.library-section-title')?.textContent, `Danh sách bộ đề (${total})`);
      await dashboard.unmount();
    }
  });

  it('Q-BANK-01 uses server draft bucket and management names, not printed titles', async () => {
    const dashboard = await mountDashboard(2, (config) => ({ status: 200, headers: {}, config,
      data: { items: [createSampleSession('a', 'Tiêu đề in A'), createSampleSession('b', 'Tiêu đề in B')]
        .map((row) => ({ ...row, display_name: 'Tên quản lý trùng' })), total: 2, page: 1, page_size: 20 },
    }), true);
    assert.equal(listCalls[0].config.params.view, 'drafts');
    assert.equal(dashboard.container.querySelectorAll('.library-title').length, 2);
    assert.equal(dashboard.container.querySelectorAll('.library-title')[0].textContent, 'Tên quản lý trùng');
    assert.ok(!dashboard.container.textContent.includes('Tiêu đề in'));
    await dashboard.unmount();
  });

  it('F133-01 corrects a positive-total out-of-range page once', async () => {
    const dashboard = await mountDashboard(61, (config) => {
      const page = config.params.page;
      const total = page === 1 ? 61 : page === 2 ? 1 : 0;
      return { status: 200, headers: {}, config, data: {
        items: page === 1 ? Array.from({ length: 20 }, (_, i) => ({ ...createSampleSession(`a-${i}`, 'In'), display_name: `Nháp ${i + 1}` })) : [],
        total, page, page_size: 20,
      } };
    }, true, undefined, { initialEntry: '/dashboard?page=6' });
    await dashboard.clickNext(); // Trang 7 spans API pages 1 and 2
    await act(async () => { await new Promise((done) => setTimeout(done, 60)); });
    assert.deepEqual(listCalls.map((call) => call.page), [1, 2, 1]);
    await dashboard.unmount();
  });

  it('F133-01 stops when the list shrinks again during automatic recovery', async () => {
    let shrinking = false;
    const makeBlock = (page) => Array.from({ length: 20 }, (_, i) => ({
      ...createSampleSession(`p${page}-${i}`, 'In'),
      display_name: `Nháp ${page}-${i}`,
    }));
    const dashboard = await mountDashboard(61, (config) => {
      const page = config.params.page;
      if (page === 4) shrinking = true;
      const total = !shrinking ? 61 : page === 4 ? 41 : 21;
      return { status: 200, headers: {}, config, data: { items: shrinking ? [] : makeBlock(page), total, page, page_size: 20 } };
    }, true, undefined, { initialEntry: '/dashboard?page=6' });
    // Trang 7 -> apiPage 2, Trang 14 -> apiPage 3, Trang 21 -> apiPage 4 (shrinking -> 41 -> 21)
    for (let target = 7; target <= 21; target += 1) await dashboard.clickNext();
    await act(async () => { await new Promise((done) => setTimeout(done, 60)); });
    // Page 21 sees 41 items -> recover to page 14, whose block 2 already shows 21 -> stop with an alert.
    assert.deepEqual(listCalls.map((call) => call.page), [1, 2, 3, 4, 2]);
    assert.ok(dashboard.container.querySelector('[role="alert"]'));
    await dashboard.unmount();
  });

  it('F133-01 recovers to page one when all results disappear', async () => {
    const dashboard = await mountDashboard(21, (config) => {
      const page = config.params.page;
      return { status: 200, headers: {}, config, data: { items: page === 1
        ? Array.from({ length: 20 }, (_, i) => ({ ...createSampleSession(`a-${i}`, 'In'), display_name: `Nháp ${i + 1}` })) : [],
      total: page === 1 && listCalls.length === 1 ? 21 : 0, page, page_size: 20 } };
    }, true, undefined, { initialEntry: '/dashboard?page=6' });
    await dashboard.clickNext(); // Trang 7 spans API pages 1 and 2
    assert.deepEqual(listCalls.map((call) => call.page), [1, 2, 1]);
    assert.equal(Boolean(dashboard.getPaginationElements().nav), false);
    await dashboard.unmount();
  });

  it('F01: Có 2 trang — Trang 1 bấm Sau chuyển sang Trang 2; Trang 2 bấm Trước quay về Trang 1', async () => {
    const dashboard = await mountDashboard(5); // 5 items -> 2 trang (3 + 2)

    // Lúc đầu ở Trang 1
    let pagination = dashboard.getPaginationElements();
    assert.equal(pagination.isPrevDisabled, true, 'Trang 1: nút Trước phải disabled');
    assert.equal(pagination.isNextDisabled, false, 'Trang 1: nút Sau phải enabled');
    assert.match(pagination.pageInfoText, /Trang 1 \/ 2/);
    assert.equal(dashboard.container.querySelectorAll('.library-title').length, 3);
    assert.equal(listCalls.length, 1, 'Trang 1 chỉ cần 1 API call');

    // Bấm "Sau" -> Chuyển sang Trang 2 (cùng block API page=1 nên dùng cache)
    const clickedNext = await dashboard.clickNext();
    assert.equal(clickedNext, true, 'Phải click được nút Sau');

    pagination = dashboard.getPaginationElements();
    assert.equal(pagination.isPrevDisabled, false, 'Trang 2: nút Trước phải enabled');
    assert.equal(pagination.isNextDisabled, true, 'Trang 2: nút Sau phải disabled vì là trang cuối');
    assert.match(pagination.pageInfoText, /Trang 2 \/ 2/);
    assert.equal(dashboard.container.querySelectorAll('.library-title').length, 2);
    assert.equal(listCalls.length, 1, 'Chuyển trang trong block 20 item không fetch thừa API');

    // Bấm "Trước" -> Quay về Trang 1
    const clickedPrev = await dashboard.clickPrev();
    assert.equal(clickedPrev, true, 'Phải click được nút Trước');

    pagination = dashboard.getPaginationElements();
    assert.equal(pagination.isPrevDisabled, true, 'Quay về Trang 1: nút Trước phải disabled');
    assert.equal(pagination.isNextDisabled, false, 'Quay về Trang 1: nút Sau phải enabled');
    assert.match(pagination.pageInfoText, /Trang 1 \/ 2/);
    assert.equal(dashboard.container.querySelectorAll('.library-title').length, 3);

    await dashboard.unmount();
  });

  it('Ở trang cuối cùng (2/2), bấm Sau không chuyển trang vượt quá giới hạn', async () => {
    const dashboard = await mountDashboard(5);

    // Chuyển sang trang 2
    await dashboard.clickNext();
    const callsBefore = listCalls.length;

    // Cố bấm Sau khi đang ở trang 2 (đang disabled)
    const clicked = await dashboard.clickNext();
    assert.equal(clicked, false, 'Không cho phép bấm nút Sau khi đã disabled');
    assert.equal(listCalls.length, callsBefore, 'Không gửi thêm request khi đã ở trang cuối');

    await dashboard.unmount();
  });

  it('Search moves to page one and queries the complete draft set', async () => {
    const dashboard = await mountDashboard(8, (config) => ({
      status: 200, headers: {}, config, data: {
        items: config.params.q
          ? [{ id: 'other-page', display_name: 'Chỉ khớp ngoài trang đầu', status: 'draft', created_at: '2026-12-01' }]
          : Array.from({ length: 8 }, (_, i) => createSampleSession(`s-${i + 1}`, `Đề ${i + 1}`)),
        total: config.params.q ? 1 : 8, page: config.params.page, page_size: 20,
      },
    }));
    try {
      await dashboard.clickNext();
      const input = dashboard.container.querySelector('input');
      const props = input[Object.keys(input).find((key) => key.startsWith('__reactProps$'))];
      await act(async () => props.onChange({ target: { value: 'ngoài trang đầu' } }));
      await act(async () => new Promise((done) => setTimeout(done, 350)));
      assert.equal(listCalls.at(-1).config.params.q, 'ngoài trang đầu');
      assert.equal(listCalls.at(-1).page, 1);
      assert.match(dashboard.container.textContent, /Chỉ khớp ngoài trang đầu/);
    } finally {
      await dashboard.unmount();
    }
  });

  it('A late response for the old query cannot replace the current search results', async () => {
    let release;
    const late = new Promise((resolve) => { release = resolve; });
    const reply = (config, title) => ({ config, status: 200, headers: {},
      data: { items: [createSampleSession(title, title)], total: 1, page: 1, page_size: 20 } });
    const dashboard = await mountDashboard(1, async (config) => config.params.q
      ? reply(config, 'Bộ đang soạn') : (await late, reply(config, 'Danh sách cũ')));
    try {
      const input = dashboard.container.querySelector('input[type="search"]');
      const props = input[Object.keys(input).find((key) => key.startsWith('__reactProps$'))];
      await act(async () => props.onChange({ target: { value: 'bo dang soan' } }));
      await act(async () => new Promise((done) => setTimeout(done, 350)));
      assert.match(dashboard.container.textContent, /Bộ đang soạn/);
      await act(async () => release());
      assert.doesNotMatch(dashboard.container.textContent, /Danh sách cũ/);
    } finally {
      await dashboard.unmount();
    }
  });

  it('Tổng quan requests only drafts in updated order and honors a page bookmark', async () => {
    const dashboard = await mountDashboard(25, undefined, true, undefined, { initialEntry: '/dashboard?page=7' });
    try {
      assert.equal(listCalls.at(-1).config.params.view, 'drafts');
      assert.equal(listCalls.at(-1).config.params.sort, 'updated');
      assert.equal(listCalls.at(-1).page, 2);
      assert.equal(dashboard.container.querySelectorAll('.library-title').length, 3);
      assert.equal(dashboard.container.querySelectorAll('.library-title')[0].textContent, 'Đề thi số 19');
      assert.equal(dashboard.container.querySelectorAll('.library-title')[2].textContent, 'Đề thi số 21');
      assert.doesNotMatch(dashboard.container.textContent, /Mới chỉnh sửa|Mới tạo/);
    } finally {
      await dashboard.unmount();
    }
  });
  it('keeps draft browsing available when recent fails and filters completed in the unified list', async () => {
    let attempts = 0;
    const dashboard = await mountDashboard(25, undefined, true, undefined, {
      initialEntry: '/dashboard?q=de',
      loadRecent(config) {
        assert.equal(config.params.status, 'completed');
        assert.equal(config.params.sort, 'updated');
        if (++attempts === 1) throw new Error('recent offline');
        return { status: 200, headers: {}, config, data: {
          items: [{ bank_item_id: 'bank-completed', display_name: 'Bộ vừa khóa', status: 'approved', updated_at: '2026-12-05T10:00:00Z' }],
          total: 1, page: 1, page_size: 10,
        } };
      },
    });
    try {
      assert.equal(dashboard.container.querySelector('.library-completed'), null);
      assert.match(dashboard.container.textContent, /Đề thi số 1/);
      const filterToggle = dashboard.container.querySelector('[data-filter-toggle]');
      assert.equal(filterToggle.getAttribute('aria-expanded'), 'false');
      await act(async () => filterToggle.click());
      assert.equal(filterToggle.getAttribute('aria-expanded'), 'true');
      const completedTag = dashboard.container.querySelector('[data-stage-tag="completed"]');
      assert.ok(completedTag, 'Phải có tag Đã hoàn thành trong bộ lọc');
      assert.equal(completedTag.textContent.trim(), 'Đã hoàn thành');
      await act(async () => {
        completedTag.click();
        await new Promise((done) => setTimeout(done, 40));
      });
      assert.equal(attempts, 2);
      assert.equal(dashboard.container.querySelectorAll('.library-folio').length, 1);
      assert.equal(dashboard.container.querySelector('.library-title').textContent, 'Bộ vừa khóa');
      assert.match(dashboard.container.textContent, /Đã hoàn thành/);
      assert.match(dashboard.container.textContent, /Xem bộ đề/);
      const completedButtons = dashboard.container.querySelectorAll('button');
      assert.equal(completedButtons.find((b) => (b.getAttribute('aria-label') || '').startsWith('Đổi tên')), undefined);
      assert.equal(completedButtons.find((b) => (b.getAttribute('aria-label') || '').startsWith('Nhân bản')), undefined);
      assert.equal(completedButtons.find((b) => (b.getAttribute('aria-label') || '').startsWith('Xóa')), undefined);

      const reviewTag = dashboard.container.querySelector('[data-stage-tag="review"]');
      await act(async () => reviewTag.click());
      assert.ok(dashboard.container.querySelector('[data-filter-dot]'));
      assert.equal(listCalls.at(-1).config.params.status, 'review');
      assert.equal(listCalls.at(-1).config.params.q, 'de');
      assert.equal(listCalls.at(-1).page, 1);
      await dashboard.visit(-2);
      assert.equal(listCalls.at(-1).page, 1);
      assert.equal(listCalls.at(-1).config.params.status, undefined);
      await dashboard.visit(2);
      assert.equal(listCalls.at(-1).page, 1);
      assert.equal(listCalls.at(-1).config.params.status, 'review');

    } finally {
      await dashboard.unmount();
    }
  });

  it('merges completed items into unified list on Tất cả and navigates to bank detail on click', async () => {
    const dashboard = await mountDashboard(1, (config) => ({
      status: 200,
      headers: {},
      config,
      data: {
        items: [{ ...createSampleSession('draft-1', 'Đề đang soạn'), display_name: 'Đề đang soạn', updated_at: '2026-12-04T09:00:00Z' }],
        total: 1,
        page: 1,
        page_size: 20,
      },
    }), true, undefined, {
      initialEntry: '/dashboard',
      loadRecent(config) {
        return {
          status: 200,
          headers: {},
          config,
          data: {
            items: [{ bank_item_id: 'bank-merged', display_name: 'Bộ đã duyệt', status: 'exported', updated_at: '2026-12-06T09:00:00Z' }],
            total: 1,
            page: 1,
            page_size: 10,
          },
        };
      },
    });
    try {
      const titles = dashboard.container.querySelectorAll('.library-title').map((el) => el.textContent);
      assert.deepEqual(titles, ['Bộ đã duyệt', 'Đề đang soạn']);
      assert.equal(dashboard.container.querySelector('.library-completed'), null);
      assert.match(dashboard.container.textContent, /\(2\)/);
      await act(async () => {
        dashboard.container.querySelectorAll('.library-title')[0].click();
      });
      assert.equal(dashboard.getPath(), '/bank/bank-merged');
    } finally {
      await dashboard.unmount();
    }
  });

  it('F144-26: debounces rapid search typing, replaces query history, resets page to 1, and syncs on Back/Forward', async () => {
    const dashboard = await mountDashboard(25, undefined, true, undefined, { initialEntry: '/dashboard?page=2' });
    try {
      const requestsBefore = listCalls.length;
      const input = dashboard.container.querySelector('input[type="search"]');
      const inputProps = input[Object.keys(input).find((key) => key.startsWith('__reactProps$'))];
      await act(async () => {
        inputProps.onChange({ target: { value: 'Đ' } });
        inputProps.onChange({ target: { value: 'Đề' } });
        inputProps.onChange({ target: { value: 'Đề kiểm' } });
      });
      assert.equal(dashboard.container.querySelector('input[type="search"]').value, 'Đề kiểm');
      assert.equal(listCalls.length, requestsBefore, 'Typing does not fire immediate per-keystroke requests');
      await act(async () => new Promise((done) => setTimeout(done, 350)));
      assert.equal(listCalls.length, requestsBefore + 1);
      assert.equal(listCalls.at(-1).config.params.q, 'Đề kiểm');
      assert.equal(listCalls.at(-1).page, 1);

      await act(async () => inputProps.onChange({ target: { value: '' } }));
      await act(async () => new Promise((done) => setTimeout(done, 350)));
      assert.equal(listCalls.length, requestsBefore + 2);
      assert.equal(listCalls.at(-1).config.params.q, undefined);

      // Going back skips intermediate search states because query updates use replace.
      const filterToggle = dashboard.container.querySelector('[data-filter-toggle]');
      if (filterToggle.getAttribute('aria-expanded') !== 'true') {
        await act(async () => filterToggle.click());
      }
      await act(async () => dashboard.container.querySelector('[data-stage-tag="review"]').click());
      await act(async () => inputProps.onChange({ target: { value: 'toán' } }));
      await act(async () => new Promise((done) => setTimeout(done, 350)));
      assert.equal(dashboard.container.querySelector('input[type="search"]').value, 'toán');
      await dashboard.visit(-1);
      assert.equal(dashboard.container.querySelector('input[type="search"]').value, '');
      assert.equal(listCalls.at(-1).config.params.status, undefined);
      await dashboard.visit(1);
      assert.equal(dashboard.container.querySelector('input[type="search"]').value, 'toán');
      assert.equal(listCalls.at(-1).config.params.status, 'review');
    } finally {
      await dashboard.unmount();
    }
  });

  it('F144-27: opening a session cancels pending search debounce and does not abort opening', async () => {
    const dashboard = await mountDashboard(1, undefined, true);
    try {
      const baseAdapter = api.defaults.adapter;
      let openAborted = false;
      let releaseOpen;
      const openPending = new Promise((resolve) => { releaseOpen = resolve; });
      api.defaults.adapter = async (config) => {
        if (config.url === '/sessions/s-1' && config.method === 'get') {
          config.signal?.addEventListener('abort', () => { openAborted = true; }, { once: true });
          await openPending;
          return { status: 200, headers: {}, config, data: { id: 's-1', title: 'Đề thi số 1', status: 'draft' } };
        }
        return baseAdapter(config);
      };

      const requestsBefore = listCalls.length;
      const input = dashboard.container.querySelector('input[type="search"]');
      const inputProps = input[Object.keys(input).find((key) => key.startsWith('__reactProps$'))];
      await act(async () => inputProps.onChange({ target: { value: 'tìm dở' } }));
      assert.equal(dashboard.container.querySelector('input[type="search"]').value, 'tìm dở');

      await act(async () => {
        dashboard.container.querySelector('.library-title').click();
      });
      assert.equal(dashboard.container.querySelector('input[type="search"]').value, '');
      await act(async () => new Promise((done) => setTimeout(done, 350)));
      assert.equal(openAborted, false, 'Cancelled search debounce must not abort opening');
      assert.equal(listCalls.length, requestsBefore, 'Cancelled debounce must not fire search request');
      releaseOpen();
      await act(async () => {});
    } finally {
      await dashboard.unmount();
    }
  });

  it('F144-28: Back/Forward cancels pending search debounce even when q is unchanged', async () => {
    const dashboard = await mountDashboard(25, undefined, true, undefined, { initialEntry: '/dashboard?page=6&q=toan' });
    try {
      await dashboard.clickNext();
      assert.equal(listCalls.at(-1).page, 2);
      assert.equal(listCalls.at(-1).config.params.q, 'toan');

      const requestsBefore = listCalls.length;
      const input = dashboard.container.querySelector('input[type="search"]');
      const inputProps = input[Object.keys(input).find((key) => key.startsWith('__reactProps$'))];
      await act(async () => inputProps.onChange({ target: { value: 'lý' } }));
      assert.equal(dashboard.container.querySelector('input[type="search"]').value, 'lý');

      await dashboard.visit(-1);
      assert.equal(dashboard.container.querySelector('input[type="search"]').value, 'toan');
      assert.equal(dashboard.container.querySelectorAll('.library-title')[0].textContent, 'Đề thi số 16');

      await act(async () => new Promise((done) => setTimeout(done, 350)));
      assert.equal(listCalls.length, requestsBefore, 'Back uses block 1 cache and cancelled debounce must not fire');
      assert.equal(dashboard.container.querySelector('input[type="search"]').value, 'toan');
    } finally {
      await dashboard.unmount();
    }
  });

  it('resolveDashboardPageSize is 3 at every width and buildPaginationTokens handles ellipsis', () => {
    for (const width of [1440, 1024, 1023, 900, 768, 767, 390]) {
      assert.equal(resolveDashboardPageSize(width), 3, `${width}px shows 3 cards`);
    }

    assert.deepEqual(
      buildPaginationTokens(2, 5),
      [
        { type: 'page', page: 1 },
        { type: 'page', page: 2 },
        { type: 'page', page: 3 },
        { type: 'page', page: 4 },
        { type: 'page', page: 5 },
      ],
    );

    const midTokens = buildPaginationTokens(6, 12);
    assert.deepEqual(
      midTokens.map((t) => (t.type === 'page' ? t.page : '…')),
      [1, '…', 5, 6, 7, '…', 12],
    );
  });

  it('maps UI pages 1..6 to cached API page 1 and fetches API page 2 only on page 7, scrolling smoothly to list', async () => {
    const dashboard = await mountDashboard(25);
    try {
      const listEl = dashboard.container.querySelector('[data-library-list]');
      assert.ok(listEl);
      const scrollCalls = [];
      listEl.scrollIntoView = (opts) => scrollCalls.push(opts);

      assert.equal(listCalls.length, 1);
      assert.equal(dashboard.container.querySelectorAll('.library-title').length, 3);
      assert.equal(dashboard.container.querySelector('button[aria-current="page"]')?.textContent, '1');
      assert.equal(scrollCalls.length, 0, 'Không scroll khi mới mount trang đầu');

      await dashboard.clickNext();
      await dashboard.clickNext();
      assert.equal(listCalls.length, 1, 'Trang 3 dùng chung block API 1 không fetch lại');
      assert.equal(dashboard.container.querySelector('button[aria-current="page"]')?.textContent, '3');
      assert.equal(dashboard.container.querySelectorAll('.library-title')[0].textContent, 'Đề thi số 7');
      assert.equal(scrollCalls.length, 2);
      assert.deepEqual(scrollCalls[0], { behavior: 'smooth', block: 'start' });

      for (let target = 4; target <= 6; target += 1) await dashboard.clickNext();
      assert.equal(listCalls.length, 1, 'Trang 4..6 vẫn nằm trong block API 1');
      await dashboard.clickNext();
      assert.equal(listCalls.length, 2, 'Trang 7 mới gọi API page 2');
      assert.equal(listCalls.at(-1).page, 2);
      assert.equal(dashboard.container.querySelector('button[aria-current="page"]')?.textContent, '7');
      assert.equal(dashboard.container.querySelectorAll('.library-title')[0].textContent, 'Đề thi số 19');
      assert.equal(scrollCalls.length, 6);
    } finally {
      await dashboard.unmount();
    }
  });

  it('respects prefers-reduced-motion for scroll behavior', async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = (query) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    try {
      const dashboard = await mountDashboard(5); // 5 items -> 2 trang (3 + 2)
      try {
        const listEl = dashboard.container.querySelector('[data-library-list]');
        const scrollCalls = [];
        listEl.scrollIntoView = (opts) => scrollCalls.push(opts);
        assert.equal(dashboard.container.querySelectorAll('.library-title').length, 3);
        assert.match(dashboard.getPaginationElements().pageInfoText, /Trang 1 \/ 2/);
        await dashboard.clickPage(2);
        assert.equal(dashboard.container.querySelectorAll('.library-title').length, 2);
        assert.deepEqual(scrollCalls, [{ behavior: 'auto', block: 'start' }]);
      } finally {
        await dashboard.unmount();
      }
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it('paginates across merged drafts + completed items cleanly at 3 items per page', async () => {
    const dashboard = await mountDashboard(20, (config) => ({
      status: 200,
      headers: {},
      config,
      data: {
        items: Array.from({ length: 20 }, (_, i) => ({
          ...createSampleSession(`d-${i + 1}`, `Nháp ${i + 1}`),
          display_name: `Nháp ${i + 1}`,
          updated_at: `2026-12-01T00:${String(20 - i).padStart(2, '0')}:00Z`,
        })),
        total: 20,
        page: 1,
        page_size: 20,
      },
    }), true, undefined, {
      loadRecent: (config) => ({
        status: 200,
        headers: {},
        config,
        data: {
          items: [
            { bank_item_id: 'bank-1', display_name: 'Đã hoàn thành 1', status: 'approved', updated_at: '2026-12-06T09:00:00Z' },
            { bank_item_id: 'bank-2', display_name: 'Đã hoàn thành 2', status: 'exported', updated_at: '2026-12-06T08:00:00Z' },
          ],
          total: 2,
          page: 1,
          page_size: 10,
        },
      }),
    });

    try {
      assert.equal(dashboard.container.querySelectorAll('.library-title').length, 3);
      assert.match(dashboard.getPaginationElements().pageInfoText, /Trang 1 \/ 8/);
      assert.doesNotMatch(dashboard.getPaginationElements().pageInfoText, /Tổng/);
      assert.match(dashboard.container.textContent, /\(22\)/);

      await dashboard.clickPage(8);
      assert.equal(dashboard.container.querySelectorAll('.library-title').length, 1);
      assert.equal(listCalls.length, 1, 'Trang 8 trên tổng 22 (20 draft + 2 completed) lấy từ block 1 không gọi thừa API');
    } finally {
      await dashboard.unmount();
    }
  });

  it('surfaces preparing, failed, and ready Blueprint progress states on DashboardSessionCard without U+00B7', async () => {
    const { default: DashboardSessionCard } = await import('./DashboardSessionCard.jsx');
    const container = document.createElement('div');
    const root = createRoot(container);
    const baseSession = {
      ...createSampleSession('prep-1', 'Đề giữa kỳ I'),
      status: 'blueprinted',
      source_ready: false,
      question_count: 20,
    };
    try {
      await act(async () => {
        root.render(
          React.createElement(DashboardSessionCard, {
            session: baseSession,
            blueprintProgress: {
              ready: false,
              canonical_status: 'running',
              completed_count: 12,
              total_questions: 20,
            },
            onOpen: () => {},
          }),
        );
      });
      assert.match(container.textContent, /Đang phân tích đề/);
      assert.match(container.textContent, /12\/20 câu/);
      assert.match(container.textContent, /Xem tiến độ/);
      assert.equal(container.textContent.includes('\u00B7'), false);

      await act(async () => {
        root.render(
          React.createElement(DashboardSessionCard, {
            session: baseSession,
            blueprintProgress: {
              ready: false,
              canonical_status: 'failed',
              completed_count: 5,
              total_questions: 20,
            },
            onOpen: () => {},
          }),
        );
      });
      assert.match(container.textContent, /Chưa phân tích được đề/);
      assert.match(container.textContent, /Xem tiến độ/);

      await act(async () => {
        root.render(
          React.createElement(DashboardSessionCard, {
            session: baseSession,
            blueprintProgress: {
              ready: true,
              canonical_status: 'ready',
              completed_count: 20,
              total_questions: 20,
            },
            onOpen: () => {},
          }),
        );
      });
      assert.match(container.textContent, /Đã phân tích 20 câu/);
      assert.match(container.textContent, /Tiếp tục cấu hình/);
      assert.equal(container.querySelector('.library-prep-meter'), null);
    } finally {
      await act(async () => root.unmount());
    }
  });

});
