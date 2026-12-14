import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';

ensureDomEnvironment();
register('../../test-loader.mjs', import.meta.url);
const { default: ExtFinalizePage } = await import('./ExtFinalizePage.jsx');

test('loading a receipt offers exact Bank and Export destinations without approving again', async () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  const bank = '20000000-0000-4000-8000-000000000100';
  let writes = 0;
  const client = {
    receipt: async () => ({
      session_id: 'round', status: 'approved', approved_at: '2026-11-28T08:30:00Z',
      bank_item_id: bank, save_action: 'append_existing', preview_revision: 'opaque',
      versions: [{ version_id: '20000000-0000-4000-8000-000000000201', public_version_code: '105' }],
    }),
    approve: async () => { writes += 1; },
  };
  try {
    await act(async () => root.render(React.createElement(MemoryRouter,
      { initialEntries: ['/session/round/stage3/preview'] },
      React.createElement(Routes, null, React.createElement(Route,
        { path: '/session/:sessionId/stage3/preview', element: React.createElement(ExtFinalizePage, { client, bankEnabled: true }) })))));
    assert.match(container.textContent, /Đã phê duyệt và lưu vào Ngân hàng đề/);
    assert.doesNotMatch(container.textContent, /Tổng quan/);
    const links = Object.fromEntries(container.querySelectorAll('a').map((link) => [link.textContent, link.getAttribute('href')]));
    assert.equal(links['Tổng quan'], undefined);
    assert.equal(links['Xem trong Ngân hàng đề'], `/bank/${bank}`);
    assert.equal(links['Xuất tài liệu'], '/session/round/export');
    assert.equal(writes, 0);
  } finally { await act(async () => root.unmount()); }
});

for (const [status, ready, step] of [
  ['draft', false, 'stage1'], ['configured', false, 'stage2'], ['failed', false, 'stage2'],
  ['blueprinted', false, 'stage2'], ['blueprinted', true, 'stage2'],
  ['generating', false, 'stage2'], ['partial_generated', false, 'stage3'], ['generated', false, 'stage3'],
  ['unrecognized', false, null],
]) {
  test(`resume ${status} readiness=${ready} opens ${step ?? 'no guessed destination'}`, async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    const client = {
      receipt: async () => { throw Object.assign(new Error('not approved'), {
        response: { status: 404, data: { error_code: 'ERR_FINALIZE_RECEIPT_NOT_FOUND' } },
      }); },
      session: async () => ({ id: 'round', status, blueprint_summary: { is_ready: ready } }),
      approve: async () => { throw new Error('Resume must never mutate'); },
    };
    try {
      await act(async () => root.render(React.createElement(MemoryRouter,
        { initialEntries: ['/session/round/stage3/preview'] },
        React.createElement(Routes, null, React.createElement(Route,
          { path: '/session/:sessionId/stage3/preview', element: React.createElement(ExtFinalizePage, { client }) })))));
      const link = container.querySelectorAll('a').find((node) => node.textContent === 'Tiếp tục lượt tạo đề');
      if (step) assert.equal(link?.getAttribute('href'), `/session/round/${step}`);
      else {
        assert.equal(link, undefined);
        assert.match(container.textContent, /chưa được hỗ trợ/);
      }
    } finally { await act(async () => root.unmount()); }
  });
}

function makeReceipt(overrides = {}) {
  return {
    session_id: 'round-1',
    status: 'approved',
    approved_at: '2026-12-05T08:30:00Z',
    bank_item_id: '20000000-0000-4000-8000-000000000100',
    save_action: 'create_new',
    preview_revision: 'rev-1',
    versions: [{ version_id: '20000000-0000-4000-8000-000000000201', public_version_code: '101' }],
    ...overrides,
  };
}

function renderFinalize(client, loadRound) {
  const container = document.createElement('div');
  const root = createRoot(container);
  return {
    container,
    async render() {
      await act(async () => root.render(React.createElement(MemoryRouter,
        { initialEntries: ['/session/round-1/stage3/preview'] },
        React.createElement(Routes, null, React.createElement(Route,
          { path: '/session/:sessionId/stage3/preview', element: React.createElement(ExtFinalizePage, { client, loadRound, bankEnabled: true }) })))));
    },
    async unmount() {
      await act(async () => root.unmount());
    },
  };
}

test('F144-05: phê duyệt thành công và workspace-list thành công hiển thị đầy đủ Bộ đề và Lượt tạo đề', async () => {
  const receipt = makeReceipt();
  let approveCalls = 0;
  const client = {
    receipt: async () => receipt,
    approve: async () => { approveCalls += 1; return receipt; },
  };
  const loadRound = async () => ({
    items: [{ session_id: 'round-1', display_name: 'Đề kiểm tra Đại số 10', round_number: 3, created_at: '2026-12-05T08:00:00Z' }],
    total: 1,
    page: 1,
  });
  const view = renderFinalize(client, loadRound);
  try {
    await view.render();
    assert.match(view.container.textContent, /Đã phê duyệt và lưu vào Ngân hàng đề/);
    assert.match(view.container.textContent, /Đề kiểm tra Đại số 10/);
    assert.match(view.container.textContent, /3 ·/);
    assert.equal(view.container.querySelectorAll('button').find((b) => b.textContent === 'Tải lại thông tin'), undefined);
    assert.equal(approveCalls, 0);
  } finally { await view.unmount(); }
});

test('F144-05: workspace-list lỗi giữ nguyên xác nhận phê duyệt, fallback trường thông tin và cho phép retry không phê duyệt lại', async () => {
  const receipt = makeReceipt();
  let approveCalls = 0;
  let roundCalls = 0;
  const client = {
    receipt: async () => receipt,
    approve: async () => { approveCalls += 1; return receipt; },
  };
  const loadRound = async () => {
    roundCalls += 1;
    if (roundCalls === 1) throw Object.assign(new Error('network'), { response: { status: 503 } });
    return {
      items: [{ session_id: 'round-1', display_name: 'Đề Đại số (đã tải lại)', round_number: 2, created_at: '2026-12-05T08:00:00Z' }],
      total: 1,
      page: 1,
    };
  };
  const view = renderFinalize(client, loadRound);
  try {
    await view.render();
    assert.match(view.container.textContent, /Đã phê duyệt và lưu vào Ngân hàng đề/);
    assert.match(view.container.textContent, /Bộ đề/);
    assert.match(view.container.textContent, /Lượt tạo đề/);
    assert.match(view.container.textContent, /Chưa tải được tên bộ đề/);
    const links = Object.fromEntries(view.container.querySelectorAll('a').map((link) => [link.textContent, link.getAttribute('href')]));
    assert.equal(links['Xem trong Ngân hàng đề'], `/bank/${receipt.bank_item_id}`);
    assert.equal(links['Xuất tài liệu'], '/session/round-1/export');
    const retryBtn = [...view.container.querySelectorAll('button')].find((b) => b.textContent === 'Tải lại thông tin');
    assert.ok(retryBtn);
    await act(async () => retryBtn.click());
    assert.equal(roundCalls, 2);
    assert.equal(approveCalls, 0);
    assert.match(view.container.textContent, /Đề Đại số \(đã tải lại\)/);
    assert.match(view.container.textContent, /2 ·/);
  } finally { await view.unmount(); }
});

test('F144-05: workspace-list trả danh sách rỗng hoặc sai session_id hiển thị fallback và cho phép tải lại', async () => {
  const receipt = makeReceipt();
  let mode = 'empty';
  const client = {
    receipt: async () => receipt,
    approve: async () => { throw new Error('must not re-approve'); },
  };
  const loadRound = async () => {
    if (mode === 'empty') return { items: [], total: 0, page: 1 };
    return {
      items: [{ session_id: 'other-session', display_name: 'Đề của phiên khác', round_number: 9, created_at: '2026-12-05T08:00:00Z' }],
      total: 1,
      page: 1,
    };
  };
  const view = renderFinalize(client, loadRound);
  try {
    await view.render();
    assert.match(view.container.textContent, /Chưa tìm thấy thông tin chi tiết lượt tạo đề/);
    assert.match(view.container.textContent, /Chưa tải được tên bộ đề/);
    mode = 'mismatch';
    const retryBtn = [...view.container.querySelectorAll('button')].find((b) => b.textContent === 'Tải lại thông tin');
    await act(async () => retryBtn.click());
    assert.equal(view.container.textContent.includes('Đề của phiên khác'), false);
    assert.match(view.container.textContent, /Chưa tìm thấy thông tin chi tiết lượt tạo đề/);
  } finally { await view.unmount(); }
});

test('F144-05: reload màn xác nhận vẫn khôi phục được receipt và chi tiết lượt đề', async () => {
  const receipt = makeReceipt({ save_action: 'append_existing' });
  let receiptCalls = 0;
  let approveCalls = 0;
  const client = {
    receipt: async () => { receiptCalls += 1; return receipt; },
    approve: async () => { approveCalls += 1; return receipt; },
  };
  const loadRound = async () => ({
    items: [{ session_id: 'round-1', display_name: 'Đề thi học kỳ 1', round_number: 4, created_at: '2026-12-05T08:10:00Z' }],
    total: 1,
    page: 1,
  });
  const firstMount = renderFinalize(client, loadRound);
  try {
    await firstMount.render();
    assert.match(firstMount.container.textContent, /Đề thi học kỳ 1/);
  } finally { await firstMount.unmount(); }

  const reloadedMount = renderFinalize(client, loadRound);
  try {
    await reloadedMount.render();
    assert.equal(receiptCalls, 2);
    assert.equal(approveCalls, 0);
    assert.match(reloadedMount.container.textContent, /Đã phê duyệt và lưu vào Ngân hàng đề/);
    assert.match(reloadedMount.container.textContent, /Đề thi học kỳ 1/);
    assert.match(reloadedMount.container.textContent, /Thêm vào bộ đề đã có/);
  } finally { await reloadedMount.unmount(); }
});
