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
const { MemoryRouter } = await import('react-router-dom');
register('../../test-loader.mjs', import.meta.url);
register('../../services/test-support/auth-loader.js', import.meta.url);

const { api } = await import('../../services/api.js');
const { default: DashboardRoute } = await import('./DashboardRoute.jsx');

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
    drafts = true,
    initialEntry = drafts ? '/dashboard/drafts' : '/dashboard',
  } = {}) {
    const container = document.createElement('div');
    const root = createRoot(container);

    api.defaults.adapter = async (config) => {
      if (mutate && (config.method === 'delete' || config.url !== '/sessions/workspace-list')) return mutate(config);
      if (config.url?.includes('/sessions') && config.method === 'get') {
        const page = config.params?.page || 1;
        const pageSize = config.params?.view === 'recent' ? 10 : (config.params?.page_size || 20);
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

    await act(async () => {
      root.render(
        React.createElement(
          MemoryRouter,
          { initialEntries: [initialEntry] },
          React.createElement(DashboardRoute, { bankEnabled, drafts }),
        ),
      );
      // Wait for initial session loading
      await new Promise((r) => setTimeout(r, 60));
    });

    function getPaginationElements() {
      const nav = container.querySelector('nav[aria-label="Phân trang phiên đề"]');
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

    async function unmount() {
      await act(async () => {
        root.unmount();
      });
    }

    return {
      container,
      root,
      getPaginationElements,
      clickNext,
      clickPrev,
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
        : [];
      return { config, status: 200, data: { page, page_size, total, items } };
    }, true, async (config) => {
      assert.equal(config.url, '/sessions/last');
      writes += 1;
      await new Promise((resolve) => { complete = resolve; });
      total = 20;
      return { config, status: 204 };
    });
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
      await act(async () => complete());
      assert.equal(dialog(), null);
      assert.match(dashboard.container.textContent, /Đã xóa đề nháp/);
      assert.deepEqual(listCalls.map(({ page }) => page), [1, 2, 2, 1]);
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
      assert.match(dashboard.container.textContent, /Lượt tạo đề không còn khả dụng/);
      assert.equal(listCalls.length, 2);
    } finally { await dashboard.unmount(); }
  });

  it('Ẩn phân trang cho danh sách rỗng và một trang; chỉ có một CTA tạo bộ đề', async () => {
    for (const total of [0, 1, 20]) {
      const dashboard = await mountDashboard(total);
      assert.equal(dashboard.getPaginationElements().nav, null);
      const createButtons = dashboard.container.querySelectorAll('button').filter(
        (element) => /Tạo bộ đề/.test(element.textContent),
      );
      assert.equal(createButtons.length, 1);
      assert.equal(dashboard.container.querySelector('select'), null);
      assert.equal(dashboard.container.querySelector('input').getAttribute('aria-label'), 'Tìm đề đang thực hiện');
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
        items: page === 1 ? [{ ...createSampleSession('a', 'In'), display_name: 'Nháp' }] : [],
        total, page, page_size: 20,
      } };
    }, true);
    await dashboard.clickNext();
    await act(async () => { await new Promise((done) => setTimeout(done, 60)); });
    assert.deepEqual(listCalls.map((call) => call.page), [1, 2, 1]);
    await dashboard.unmount();
  });

  it('F133-01 stops when the list shrinks again during automatic recovery', async () => {
    let shrinking = false;
    const dashboard = await mountDashboard(61, (config) => {
      const page = config.params.page;
      if (page === 4) shrinking = true;
      const total = !shrinking ? 61 : page === 4 ? 41 : 21;
      return { status: 200, headers: {}, config, data: { items: [], total, page, page_size: 20 } };
    }, true);
    await dashboard.clickNext();
    await dashboard.clickNext();
    await dashboard.clickNext();
    await act(async () => { await new Promise((done) => setTimeout(done, 60)); });
    assert.deepEqual(listCalls.map((call) => call.page), [1, 2, 3, 4, 3]);
    assert.ok(dashboard.container.querySelector('[role="alert"]'));
    await dashboard.unmount();
  });

  it('F133-01 recovers to page one when all results disappear', async () => {
    const dashboard = await mountDashboard(21, (config) => {
      const page = config.params.page;
      return { status: 200, headers: {}, config, data: { items: page === 1
        ? [{ ...createSampleSession('a', 'In'), display_name: 'Nháp' }] : [],
      total: page === 1 && listCalls.length === 1 ? 21 : 0, page, page_size: 20 } };
    }, true);
    await dashboard.clickNext();
    assert.deepEqual(listCalls.map((call) => call.page), [1, 2, 1]);
    assert.equal(dashboard.getPaginationElements().nav, null);
    await dashboard.unmount();
  });

  it('F01: Có 2 trang — Trang 1 bấm Sau chuyển sang Trang 2; Trang 2 bấm Trước quay về Trang 1', async () => {
    const dashboard = await mountDashboard(25); // 25 items -> 2 trang (20 + 5)

    // Lúc đầu ở Trang 1
    let pagination = dashboard.getPaginationElements();
    assert.equal(pagination.isPrevDisabled, true, 'Trang 1: nút Trước phải disabled');
    assert.equal(pagination.isNextDisabled, false, 'Trang 1: nút Sau phải enabled');
    assert.match(pagination.pageInfoText, /Trang 1 \/ 2/);
    assert.equal(listCalls.at(-1)?.page, 1, 'Đang load trang 1');

    // Bấm "Sau" -> Chuyển sang Trang 2
    const clickedNext = await dashboard.clickNext();
    assert.equal(clickedNext, true, 'Phải click được nút Sau');

    pagination = dashboard.getPaginationElements();
    assert.equal(pagination.isPrevDisabled, false, 'Trang 2: nút Trước phải enabled');
    assert.equal(pagination.isNextDisabled, true, 'Trang 2: nút Sau phải disabled vì là trang cuối');
    assert.match(pagination.pageInfoText, /Trang 2 \/ 2/);
    assert.equal(listCalls.at(-1)?.page, 2, 'F01 Regression: Sau phải tăng page lên 2, không được giảm');

    // Bấm "Trước" -> Quay về Trang 1
    const clickedPrev = await dashboard.clickPrev();
    assert.equal(clickedPrev, true, 'Phải click được nút Trước');

    pagination = dashboard.getPaginationElements();
    assert.equal(pagination.isPrevDisabled, true, 'Quay về Trang 1: nút Trước phải disabled');
    assert.equal(pagination.isNextDisabled, false, 'Quay về Trang 1: nút Sau phải enabled');
    assert.match(pagination.pageInfoText, /Trang 1 \/ 2/);
    assert.equal(listCalls.at(-1)?.page, 1, 'Trước phải giảm page về 1');

    await dashboard.unmount();
  });

  it('Ở trang cuối cùng (2/2), bấm Sau không chuyển trang vượt quá giới hạn', async () => {
    const dashboard = await mountDashboard(25);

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
    const dashboard = await mountDashboard(25, (config) => ({
      status: 200, headers: {}, config, data: {
        items: config.params.q ? [{ id: 'other-page', display_name: 'Chỉ khớp ngoài trang đầu',
          status: 'draft', created_at: '2026-12-01' }] : [],
        total: config.params.q ? 1 : 25, page: config.params.page, page_size: 20,
      },
    }));
    try {
      await dashboard.clickNext();
      const input = dashboard.container.querySelector('input');
      const props = input[Object.keys(input).find((key) => key.startsWith('__reactProps$'))];
      await act(async () => props.onChange({ target: { value: 'ngoài trang đầu' } }));
      assert.equal(listCalls.at(-1).config.params.q, 'ngoài trang đầu');
      assert.equal(listCalls.at(-1).page, 1);
      assert.match(dashboard.container.textContent, /Chỉ khớp ngoài trang đầu/);
    } finally {
      await dashboard.unmount();
    }
  });

  it('Duy F128-01: selecting the active tab preserves page-one totals and can still navigate', async () => {
    for (const label of ['Tất cả', 'Rà soát và phê duyệt']) {
      const dashboard = await mountDashboard(25);
      try {
        const selectTab = () => dashboard.container.querySelectorAll('button').find(button => button.textContent === label).click();
        if (label !== 'Tất cả') await act(async () => selectTab());
        const requests = listCalls.length;
        await act(async () => selectTab());
        assert.equal(listCalls.length, requests, 'Reselecting page one is a no-op');
        assert.match(dashboard.getPaginationElements().pageInfoText, /Trang 1 \/ 2/);
        assert.match(dashboard.getPaginationElements().pageInfoText, /Tổng 25 phiên/);
        await dashboard.clickNext();
        assert.match(dashboard.getPaginationElements().pageInfoText, /Trang 2 \/ 2/);
        await act(async () => selectTab());
        assert.match(dashboard.getPaginationElements().pageInfoText, /Trang 1 \/ 2/);
        assert.equal(listCalls.at(-1).page, 1);
      } finally {
        await dashboard.unmount();
      }
    }
  });

  it('A late response for a previous tab cannot replace the current filtered list', async () => {
    let release;
    const late = new Promise((resolve) => { release = resolve; });
    const reply = (config, title) => ({ config, status: 200, headers: {},
      data: { items: [createSampleSession(title, title)], total: 1, page: 1, page_size: 20 } });
    const dashboard = await mountDashboard(1, async (config) => config.params.status
      ? reply(config, 'Bộ đã chốt') : (await late, reply(config, 'Danh sách cũ')));
    const tab = dashboard.container.querySelectorAll('button').find((button) => button.textContent === 'Rà soát và phê duyệt');
    await act(async () => { tab.click(); await new Promise((resolve) => setTimeout(resolve, 60)); });
    assert.match(dashboard.container.textContent, /Bộ đã chốt/);
    await act(async () => release());
    assert.doesNotMatch(dashboard.container.textContent, /Danh sách cũ/);
    await dashboard.unmount();
  });

  it('F02: Tổng quan không render phân trang và chỉ hiển thị tối đa 10 mục khi tổng số đề vượt quá 10', async () => {
    const dashboard = await mountDashboard(15, (config) => ({
      status: 200,
      headers: {},
      config,
      data: {
        items: Array.from({ length: 12 }, (_, index) =>
          createSampleSession(`recent-${index + 1}`, `Đề gần đây ${index + 1}`)),
        total: 15,
        page: 1,
        page_size: 10,
      },
    }), true, undefined, { drafts: false, initialEntry: '/dashboard?page=2' });
    try {
      assert.equal(listCalls[0].config.params.view, 'recent');
      assert.equal(listCalls[0].page, 1);
      assert.equal(dashboard.getPaginationElements().nav, null);
      assert.equal(dashboard.container.querySelectorAll('.library-title').length, 10);
      assert.match(dashboard.container.textContent, /10 đề/);
    } finally {
      await dashboard.unmount();
    }
  });

  it('F02: Chuyển chế độ sắp xếp trên Tổng quan cập nhật đúng danh sách và giữ nguyên ẩn phân trang', async () => {
    const dashboard = await mountDashboard(15, (config) => {
      const sort = config.params.sort;
      const prefix = sort === 'created' ? 'Mới tạo' : 'Mới sửa';
      return {
        status: 200,
        headers: {},
        config,
        data: {
          items: Array.from({ length: 10 }, (_, index) =>
            createSampleSession(`${sort}-${index + 1}`, `${prefix} ${index + 1}`)),
          total: 15,
          page: 1,
          page_size: 10,
        },
      };
    }, true, undefined, { drafts: false, initialEntry: '/dashboard' });
    try {
      assert.equal(listCalls.at(-1).config.params.sort, 'updated');
      assert.match(dashboard.container.textContent, /Mới sửa 1/);
      assert.equal(dashboard.getPaginationElements().nav, null);

      const createdTab = dashboard.container.querySelectorAll('button').find((button) => button.textContent === 'Mới tạo');
      await act(async () => {
        createdTab.click();
        await new Promise((resolve) => setTimeout(resolve, 60));
      });
      assert.equal(listCalls.at(-1).config.params.sort, 'created');
      assert.match(dashboard.container.textContent, /Mới tạo 1/);
      assert.doesNotMatch(dashboard.container.textContent, /Mới sửa 1/);
      assert.equal(dashboard.getPaginationElements().nav, null);
    } finally {
      await dashboard.unmount();
    }
  });
});
