import { test } from 'node:test';
import { installS05Clock } from '../../test-support/s05Clock.js';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';
import { attachS04TestRoot } from '../../test-support/s04DialogHarness.js';
import { useAuthStore } from '../auth/authStore.js';
import { readDefaultNumVersions, writeDefaultNumVersions } from '../settings/defaultVersionsPreference.js';
import { reuseModeIntent } from '../bank/reuseModeIntent.js';

ensureDomEnvironment();

register('../../test-loader.mjs', import.meta.url);
const { default: Stage2ConfigPage } = await import('./Stage2ConfigPage.jsx');

test('Reuse mode survives source confirmation/remount; saved config wins and only explicit save clears intent', async () => {
  const map = new Map();
  const storage = { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: (key) => map.delete(key) };
  useAuthStore.getState().setUser({ id: 'reuse-teacher' });
  const sid = 'reuse-target';
  const intent = reuseModeIntent('reuse-teacher', sid, storage);
  let status = 'draft';
  let serverConfig = null;
  const writes = [];
  const props = {
    bankEnabled: true,
    intentStorage: storage,
    loadSession: async () => ({ id: sid, status, config: serverConfig, title: 'Nguồn tái sử dụng', source_questions: [{ id: 'q' }],
      blueprint_summary: { is_ready: true, supported_modes: [] } }),
    saveConfig: async (_id, payload) => { writes.push(payload); },
    startGen: async () => { throw new Error('Test stops after config saved'); },
    useSSEHook: () => ({ progress: null, questionStatuses: {}, warnings: [], connectionState: 'idle', isDone: false, error: null, reconnectCount: 0 }),
  };
  for (const mode of ['shuffle_only', 'ai_generation']) {
    intent.write(mode);
    const before = renderPage(sid, props);
    await before.render();
    assert.equal(before.container.querySelector('[name="generation_mode"]'), null);
    assert.equal(intent.read(), mode);
    await before.unmount();
    status = 'analyzed'; // Source confirmation does not modify the per-session intent.
    const after = renderPage(sid, props);
    await after.render();
    assert.equal(after.container.querySelector(`[data-generation-mode="${mode}"]`).checked, true);
    assert.equal(writes.length, 0);
    await after.unmount();
    status = 'draft';
  }
  status = 'analyzed';
  serverConfig = { generation_mode: 'ai_generation', n_versions: 1 };
  intent.write('shuffle_only');
  const saved = renderPage(sid, props);
  await saved.render();
  assert.equal(saved.container.querySelector('[data-generation-mode="ai_generation"]').checked, true);
  await saved.unmount();
  serverConfig = null;
  const chosen = renderPage(sid, props);
  await chosen.render();
  await act(async () => {
    const input = chosen.container.querySelector('[data-generation-mode="ai_generation"]');
    const props = Object.keys(input).find((key) => key.startsWith('__reactProps$'));
    input[props].onChange();
  });
  await act(async () => chosen.container.querySelector('form').dispatchEvent({ type: 'submit', bubbles: true, preventDefault() {} }));
  assert.equal(writes.length, 0);
  await act(async () => document.body.querySelector('.flow-modal').querySelector('.button-primary').click());
  assert.equal(writes[0].generation_mode, 'ai_generation');
  assert.equal(intent.read(), null);
  await chosen.unmount();
  useAuthStore.getState().setChecking();
});

test('blocked intent storage leaves gate-off MVP untouched and asks for explicit mode with Bank enabled', async () => {
  useAuthStore.getState().setUser({ id: 'storage-teacher' });
  let reads = 0, writes = 0;
  const props = {
    intentStorage: { getItem() { reads++; throw new Error('Storage blocked'); } },
    loadSession: async () => ({ id: 'storage-target', status: 'analyzed', config: null, title: 'Đề',
      blueprint_summary: { is_ready: true, supported_modes: [] } }),
    saveConfig: async () => { writes++; },
    useSSEHook: () => ({ questionStatuses: {}, warnings: [], connectionState: 'idle' }),
  };
  const mvp = renderPage('storage-target', { ...props, bankEnabled: false });
  await mvp.render();
  assert.ok(mvp.container.querySelector('form'));
  assert.equal(reads, 0);
  await mvp.unmount();
  const bank = renderPage('storage-target', { ...props, bankEnabled: true });
  await bank.render();
  assert.match(bank.container.textContent, /Đã tải được lượt tạo đề nhưng không đọc được chế độ tái sử dụng đề/);
  assert.equal(bank.container.querySelector('form'), null);
  await act(async () => bank.container.querySelectorAll('button').find((node) => node.textContent === 'Chỉ xáo trộn, không dùng AI').click());
  assert.equal(bank.container.querySelector('[data-generation-mode="shuffle_only"]').checked, true);
  assert.equal(writes, 0);
  await bank.unmount();
  useAuthStore.getState().setChecking();
});

function renderPage(sessionId = 'session-123', customProps = {}) {
  const container = document.createElement('div');
  const detach = attachS04TestRoot(container);
  const root = createRoot(container);
  let navigateFn = null;
  let currentLocation = `/session/${sessionId}/stage2`;
  let currentState = null;

  function NavigationCapture() {
    navigateFn = useNavigate();
    const loc = useLocation();
    currentLocation = loc.pathname;
    currentState = loc.state;
    return null;
  }

  return {
    container,
    async openDetails() {
      const button = [...container.querySelectorAll('button')].find(node => node.textContent === 'Chi tiết tiến độ');
      if (button && !container.querySelector('dialog')) await act(async () => button.click());
    },
    getState() { return currentState; },
    getLocation() {
      return currentLocation;
    },
    async render() {
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { initialEntries: [`/session/${sessionId}/stage2`] },
            React.createElement(NavigationCapture),
            React.createElement(
              Routes,
              null,
              React.createElement(Route, {
                path: '/session/:id/stage2',
                element: React.createElement(Stage2ConfigPage, customProps),
              }),
              React.createElement(Route, {
                path: '/session/:id/stage1',
                element: React.createElement('div', null, 'Trang Stage 1 Đã Chuyển Hướng'),
              }),
              React.createElement(Route, {
                path: '/dashboard',
                element: React.createElement('div', null, 'Trang Dashboard Đã Chuyển Hướng'),
              }),
              React.createElement(Route, {
                path: '/session/:id/stage3',
                element: React.createElement('div', null, 'Trang Stage 3 Đã Chuyển Hướng'),
              }),
              React.createElement(Route, {
                path: '/session/:id/stage3/preview',
                element: React.createElement('div', null, 'Trang Stage 3 Preview Đã Chuyển Hướng'),
              }),
              React.createElement(Route, {
                path: '/session/:id/export',
                element: React.createElement('div', null, 'Trang Export Đã Chuyển Hướng'),
              }),
            ),
          ),
        );
      });
    },
    async navigate(nextId) {
      await act(async () => {
        navigateFn(`/session/${nextId}/stage2`);
      });
    },
    async unmount() {
      await act(async () => {
        root.unmount();
        detach();
      });
    },
  };
}

for (const transition of ['A→B', 'A→B→A', 'account']) {
  for (const outcome of ['resolve', 'reject']) {
    test(`PR139 recovery ${transition}: stale ${outcome} cannot retain or clear a new read lock`, async t => {
      const originalAuth = useAuthStore.getState();
      const pending = [], reconnects = [];
      const progress = { hasData: true, completedCount: 0, totalCount: 2, percent: 0 };
      const harness = renderPage('read-A', {
        loadSession: async id => ({ id, title: id, status: 'generating', progress,
          source_questions: [{ id: 'q1' }, { id: 'q2' }], config: { num_versions: 1 } }),
        fetchGenSnapshot: id => new Promise((resolve, reject) => pending.push({ id, resolve, reject })),
        useSSEHook: id => ({ connectionState: 'offline', progress, questionStatuses: {},
          isDone: false, reconnectCount: 0, reconnect: () => reconnects.push(id) }),
      });
      let unmounted = false;
      t.after(async () => { if (!unmounted) await harness.unmount(); useAuthStore.setState(originalAuth); });
      const readButton = () => [...harness.container.querySelectorAll('button')]
        .find(node => /Đọc lại trạng thái|Đang đọc/.test(node.textContent));
      await harness.render();
      await act(async () => readButton().click());
      assert.equal(pending.length, 1);
      assert.equal(readButton().getAttribute('disabled') !== null, true);
      if (transition === 'account') {
        await act(async () => useAuthStore.setState({ user: { id: 'pr139-another-account' },
          sessionVersion: originalAuth.sessionVersion + 1 }));
      } else {
        await harness.navigate('read-B');
        if (transition === 'A→B→A') await harness.navigate('read-A');
      }
      assert.equal(readButton().getAttribute('disabled') !== null, false, 'New visit/account must not inherit the old read lock');
      await act(async () => { readButton().click(); readButton().click(); });
      assert.equal(pending.length, 2, 'Same-render double click must not start another read');
      await act(async () => {
        if (outcome === 'reject') pending[0].reject(new Error('old snapshot unavailable'));
        else pending[0].resolve({ status: 'failed', generation_error_code: 'OLD_ERROR', progress });
      });
      assert.equal(readButton().getAttribute('disabled') !== null, true, 'Old finally must not clear the new read lock');
      assert.deepEqual(reconnects, []);
      assert.equal(harness.container.textContent.includes('OLD_ERROR'), false);
      await act(async () => pending[1].resolve({ status: 'generating', progress }));
      assert.equal(readButton().getAttribute('disabled') !== null, false);
      assert.equal(reconnects.length, 1);
      await act(async () => readButton().click());
      assert.equal(pending.length, 3);
      await harness.unmount();
      unmounted = true;
      await act(async () => pending[2].resolve({ status: 'generated', progress }));
      assert.equal(reconnects.length, 1, 'Unmounted read must not reconnect');
    });
  }
}

for (const snapshotAvailable of [false, true]) {
  test(`PR139 partial controller: snapshot ${snapshotAvailable ? '3/4' : 'unavailable'} keeps truthful details`, async t => {
    const progress = snapshotAvailable ? { hasData: true, completedCount: 3, totalCount: 4, percent: 75 } : null;
    const questionStatuses = snapshotAvailable ? { '1-1': { status: 'done' }, '1-2': { status: 'done' },
      '2-1': { status: 'done' }, '2-2': { status: 'missing' } } : {};
    const harness = renderPage('partial-coverage', {
      loadSession: async () => ({ id: 'partial-coverage', status: 'partial_generated',
        source_questions: [{ id: 'q1' }, { id: 'q2' }], config: { num_versions: 2 }, progress,
        question_statuses: questionStatuses }),
      fetchGenSnapshot: async () => { throw new Error('Snapshot unavailable'); },
      useSSEHook: () => ({ progress, questionStatuses, connectionState: 'connected', isDone: false }),
    });
    t.after(() => harness.unmount());
    await harness.render();
    await harness.openDetails();
    if (snapshotAvailable) {
      assert.ok(harness.container.textContent.includes('3 / 4'));
      assert.ok(harness.container.textContent.includes('Còn thiếu 1 câu'));
      assert.ok(harness.container.textContent.includes('Câu 2 / Mã 102 chưa tạo được'));
    } else {
      assert.equal(harness.container.textContent.includes('chưa tạo được.'), false);
      assert.equal(harness.container.textContent.includes('Cần thử lại'), false);
      assert.equal(harness.container.textContent.includes('0/2'), false);
      assert.ok(harness.container.textContent.includes('Chưa có dữ liệu'));
    }
    assert.equal(harness.getLocation(), '/session/partial-coverage/stage2');
    assert.ok(harness.container.textContent.includes('Xem phần đã tạo'));
  });
}

test('Stage2ConfigPage hiển thị cảnh báo khi phiên đang ở trạng thái draft chưa duyệt Stage 1', async () => {
  const mockLoadSession = async () => ({
    id: 'draft-session-1',
    title: 'Đề Toán nháp',
    status: 'draft',
  });

  const harness = renderPage('draft-session-1', {
    loadSession: mockLoadSession,
  });
  await harness.render();

  const text = harness.container.textContent;
  assert.ok(text.includes('Đề nguồn chưa được xác nhận'));
  assert.ok(text.includes('Giai đoạn 1'));

  await harness.unmount();
});

test('Issue 44: Direct Stage 2 URL khi blueprinted chưa ready: cho phép chỉnh nháp, hiển thị quay về Stage 1 và không gọi save config hay start generation', async () => {
  let saveCalls = 0;
  let startCalls = 0;
  const mockLoadSession = async () => ({
    id: 'blueprinted-not-ready',
    title: 'Đề chưa ready',
    status: 'blueprinted',
    subject: 'Toán',
    grade: 12,
    source_questions: [{ id: 'q1', question_no: 1 }],
    blueprint_summary: {
      total_questions: 1,
      is_ready: false,
      supported_modes: null,
    },
  });

  const harness = renderPage('blueprinted-not-ready', {
    loadSession: mockLoadSession,
    saveConfig: async () => { saveCalls++; },
    startGen: async () => { startCalls++; },
  });
  await harness.render();

  assert.ok(harness.container.querySelector('.s04-tray'));
  const submitBtn = harness.container.querySelector('button[type="submit"]');
  assert.ok(submitBtn);
  assert.equal(submitBtn.getAttribute('disabled') !== null, true);

  const fieldset = harness.container.querySelector('fieldset');
  assert.ok(fieldset);
  assert.equal(fieldset.getAttribute('disabled'), null);

  const buttons = Array.from(harness.container.querySelectorAll('button'));
  const returnBtn = buttons.find((b) => b.textContent.includes('Xem đề gốc'));
  assert.ok(returnBtn, 'Phải tìm thấy nút Quay về Giai đoạn 1');
  let fieldsetParent = returnBtn.parentElement;
  while (fieldsetParent && fieldsetParent.tagName !== 'FIELDSET') {
    fieldsetParent = fieldsetParent.parentElement;
  }
  assert.equal(Boolean(fieldsetParent && fieldsetParent.tagName === 'FIELDSET'), false, 'Nút Quay về Giai đoạn 1 phải nằm ngoài fieldset disabled (Phillip F01)');
  assert.equal(returnBtn.getAttribute('disabled'), null, 'Nút Quay về Giai đoạn 1 không bị disabled');

  await act(async () => {
    returnBtn.click();
  });
  assert.equal(harness.getLocation(), '/session/blueprinted-not-ready/stage1', 'Bấm nút phải điều hướng về stage1');

  assert.equal(saveCalls, 0);
  assert.equal(startCalls, 0);

  await harness.unmount();
});

test('BUG-11: ready configuration omits redundant footer dashboard action', async () => {
  const mockLoadSession = async () => ({
    id: 'ready-session-1',
    title: 'Đề đã ready',
    status: 'blueprinted',
    subject: 'Toán',
    grade: 12,
    source_questions: [{ id: 'q1', question_no: 1 }],
    blueprint_summary: {
      total_questions: 1,
      is_ready: true,
      supported_modes: [],
    },
  });

  const harness = renderPage('ready-session-1', {
    loadSession: mockLoadSession,
  });
  await harness.render();

  const buttons = Array.from(harness.container.querySelectorAll('button'));
  const footerBackBtn = buttons.find((b) => b.textContent.includes('Quay về Tổng quan'));
  assert.equal(footerBackBtn, undefined, 'BUG-11 removes the redundant configuration footer back button');
  assert.equal(harness.getLocation(), '/session/ready-session-1/stage2');

  await harness.unmount();
});

test('INT-02: Strict canonical readiness gating in Stage2ConfigPage (matrix)', async () => {
  const cases = [
    { name: 'is_ready: true, supported_modes: []', summary: { is_ready: true, supported_modes: [] }, allowed: true },
    { name: 'is_ready: true, supported_modes: valid array', summary: { is_ready: true, supported_modes: [{ id: 'NUMERICAL', is_available: true }] }, allowed: true },
    { name: 'is_ready: false', summary: { is_ready: false, supported_modes: [] }, allowed: false },
    { name: 'is_ready: null', summary: { is_ready: null, supported_modes: [] }, allowed: false },
    { name: 'is_ready missing', summary: { supported_modes: [] }, allowed: false },
    { name: 'supported_modes missing/null', summary: { is_ready: true, supported_modes: null }, allowed: false },
    { name: 'blueprint_summary: null', summary: null, allowed: false },
  ];

  for (const c of cases) {
    let saveCalls = 0;
    const harness = renderPage(`session-gate-${c.allowed ? 'ok' : 'blocked'}`, {
      loadSession: async () => ({
        id: 'session-gate',
        status: 'blueprinted',
        subject: 'Toán',
        grade: 12,
        source_questions: [{ id: 'q1' }],
        blueprint_summary: c.summary,
      }),
      saveConfig: async () => { saveCalls++; },
      startGen: async () => {},
    });
    await harness.render();

    const submitBtn = harness.container.querySelector('button[type="submit"]');
    assert.ok(submitBtn, `Submit button must exist for ${c.name}`);
    if (c.allowed) {
      assert.equal(submitBtn.getAttribute('disabled') === null, true, `${c.name} phải được mở submit`);
    } else {
      assert.equal(submitBtn.getAttribute('disabled') !== null, true, `${c.name} phải bị khóa submit`);
      const form = harness.container.querySelector('form');
      if (form) {
        await act(async () => {
          form.dispatchEvent({ type: 'submit', bubbles: true, cancelable: true, preventDefault: () => {} });
        });
      }
      assert.equal(saveCalls, 0, `${c.name} không được gọi saveConfig`);
    }
    await harness.unmount();
  }
});

test('Stage2ConfigPage hiển thị lỗi khi loadSession thất bại', async () => {
  const mockLoadSession = async () => {
    throw new Error('Lỗi kết nối máy chủ 500');
  };

  const harness = renderPage('err-session-1', {
    loadSession: mockLoadSession,
  });
  await harness.render();

  const alertBox = harness.container.querySelector('[role="alert"]');
  assert.ok(alertBox, 'Phải có alert box');
  assert.ok(alertBox.textContent.includes('Lỗi kết nối máy chủ 500'));

  await harness.unmount();
});

test('Stage2ConfigPage tải thành công và hiển thị form Stage2ConfigCard khi status là blueprinted', async () => {
  const mockLoadSession = async () => ({
    id: 'blueprinted-session-1',
    title: 'Đề thi chuẩn hóa',
    status: 'blueprinted',
    subject: 'Toán',
    grade: 12,
    source_questions: [
      { id: 'q1', question_no: 1 },
      { id: 'q2', question_no: 2 },
    ],
    blueprint_summary: {
      total_questions: 2,
      supported_modes: [
        {
          id: 'parameter_variation',
          label: 'Thay số',
          question_count: 2,
          is_available: true,
        },
      ],
    },
  });

  const harness = renderPage('blueprinted-session-1', {
    loadSession: mockLoadSession,
  });
  await harness.render();

  const text = harness.container.textContent;
  assert.ok(text.includes('Đề thi chuẩn hóa'));
  assert.equal(text.includes('câu đã xác nhận'), false);
  assert.ok(text.includes('2 câu gốc'));
  assert.ok(text.includes('Xem lại và tạo'));

  await harness.unmount();
});

test('Stage2ConfigPage xử lý lỗi Axios 400 có ERR_CONFIG_CONFLICT: đọc response.data.code và hiển thị tiếng Việt rõ ràng', async () => {
  const mockLoadSession = async () => ({
    id: 'conflict-session-1',
    title: 'Đề thi xung đột',
    status: 'blueprinted',
    source_questions: [{ id: 'q1', question_no: 1 }],
    blueprint_summary: {
      is_ready: true,
      total_questions: 1,
      supported_modes: [
        { id: 'parameter_variation', label: 'Thay số', question_count: 1, is_available: true },
      ],
    },
  });

  // Mô phỏng lỗi chuẩn của Axios khi server trả về HTTP 400 body { code: 'ERR_CONFIG_CONFLICT' }
  const mockSaveConfig = async () => {
    const axiosError = new Error('Request failed with status code 400');
    axiosError.code = 'ERR_BAD_REQUEST'; // Axios luôn gán err.code = 'ERR_BAD_REQUEST' trên HTTP 400
    axiosError.response = {
      status: 400,
      data: {
        code: 'ERR_CONFIG_CONFLICT',
        detail: 'Chế độ được chọn không tương thích với Blueprint câu hỏi đã thẩm định.',
      },
    };
    throw axiosError;
  };

  const harness = renderPage('conflict-session-1', {
    loadSession: mockLoadSession,
    saveConfig: mockSaveConfig,
  });
  await harness.render();

  const form = harness.container.querySelector('form');
  assert.ok(form, 'Phải có form cấu hình');

  await act(async () => {
    form.dispatchEvent({
      type: 'submit',
      bubbles: true,
      cancelable: true,
      preventDefault: () => {},
    });
  });

  const confirmBtn = document.body.querySelector('.flow-modal')?.querySelector('.button-primary');
  assert.doesNotMatch(document.body.querySelector('.flow-modal').textContent, /Tạo lượt mới sẽ thay bản nháp/);
  if (confirmBtn) {
    await act(async () => {
      confirmBtn.click();
    });
  }

  const alertBox = harness.container.querySelector('[role="alert"]');
  assert.ok(alertBox, 'Phải xuất hiện alert box thông báo lỗi');
  assert.ok(alertBox.textContent.includes('ma trận đề'), 'Phải hiển thị thông báo xung đột ma trận đề');
  assert.ok(!alertBox.textContent.includes('ERR_CONFIG_CONFLICT'), 'Không hiển thị mã lỗi kỹ thuật ERR_CONFIG_CONFLICT');
  assert.ok(alertBox.textContent.includes('không tương thích với Blueprint'), 'Phải hiển thị nội dung detail hướng dẫn');
  assert.equal(alertBox.textContent.includes('status code 400'), false, 'Không được hiển thị lỗi thô status code 400');

  await harness.unmount();
});

test('Stage2ConfigPage cô lập trạng thái: chuyển từ phiên A đang generating sang phiên B blueprinted hiển thị lại form cấu hình', async () => {
  const sessions = {
    'session-A': {
      id: 'session-A',
      title: 'Đề A đang sinh',
      status: 'generating',
      config: { n_versions: 2, active_variation_modes: ['parameter_variation'] },
      source_questions: [{ id: 'q1', question_no: 1 }],
      blueprint_summary: {
        total_questions: 1,
        supported_modes: [{ id: 'parameter_variation', label: 'Thay số', is_available: true }],
      },
    },
    'session-B': {
      id: 'session-B',
      title: 'Đề B mới duyệt',
      status: 'blueprinted',
      source_questions: [{ id: 'q2', question_no: 1 }],
      blueprint_summary: {
        total_questions: 1,
        supported_modes: [{ id: 'parameter_variation', label: 'Thay số', is_available: true }],
      },
    },
  };

  const mockLoadSession = async (id) => sessions[id];
  const mockUseSSE = () => ({
    connectionState: 'connected',
    progress: { percent: 50, completedCount: 1, totalCount: 2 },
    questionStatuses: {},
    warnings: [],
    isDone: false,
    error: null,
    reconnectCount: 0,
    reconnect: () => {},
  });

  const harness = renderPage('session-A', {
    loadSession: mockLoadSession,
    useSSEHook: mockUseSSE,
  });

  // 1. Tải phiên A: trạng thái generating có config -> hiển thị màn tiến độ
  await harness.render();
  let text = harness.container.textContent;
  assert.ok(text.includes('Mirroring'));

  // 2. Chuyển sang phiên B: trạng thái blueprinted -> phải lập tức reset isGenerating và hiển thị lại form
  await harness.navigate('session-B');
  text = harness.container.textContent;
  assert.ok(text.includes('Đề B mới duyệt'), 'Phải hiển thị tiêu đề đề B');
  assert.ok(text.includes('Xem lại và tạo'), 'Phải hiển thị nút Xem lại và tạo của form, không kẹt lại màn tiến độ A');

  await harness.unmount();
});

test('Stage2ConfigPage hiển thị trạng thái đồng bộ và không tự đoán 2 mã khi mở lại phiên generating thiếu config', async () => {
  const mockLoadSession = async () => ({
    id: 'session-gen-no-config',
    title: 'Đề generating thiếu config',
    status: 'generating',
    source_questions: [{ id: 'q1', question_no: 1 }],
    config: null,
    exam_versions: [],
    blueprint_summary: {
      total_questions: 1,
      supported_modes: [{ id: 'parameter_variation', label: 'Thay số', is_available: true }],
    },
  });

  const mockUseSSE = () => ({
    connectionState: 'connecting',
    progress: { percent: 0 },
    questionStatuses: {},
    warnings: [],
    isDone: false,
    error: null,
    reconnectCount: 0,
    reconnect: () => {},
  });

  const harness = renderPage('session-gen-no-config', {
    loadSession: mockLoadSession,
    useSSEHook: mockUseSSE,
  });
  await harness.render();

  const text = harness.container.textContent;
  assert.ok(
    text.includes('Đang đồng bộ tiến trình sinh đề') ||
    text.includes('Đang đồng bộ cấu hình số lượng mã đề'),
    'Phải hiển thị màn hình chờ đồng bộ',
  );
  assert.equal(text.includes('Mã đề #1'), false, 'Không tự vẽ tab mã đề #1 khi chưa biết số mã');
  assert.equal(text.includes('Mã đề #2'), false, 'Không tự đoán mặc định 2 mã đề');

  await harness.unmount();
});

test('Stage2ConfigPage cô lập submit: chuyển A đang lưu sang B thì form B không bị khoá và A không kích hoạt sinh đề', async () => {
  let resolveSaveA;
  const saveAPromise = new Promise((resolve) => {
    resolveSaveA = resolve;
  });

  let startGenCalledSession = null;

  const sessions = {
    'session-A': {
      id: 'session-A',
      title: 'Đề A',
      status: 'blueprinted',
      source_questions: [{ id: 'q1', question_no: 1 }],
      blueprint_summary: {
        is_ready: true,
        total_questions: 1,
        supported_modes: [{ id: 'parameter_variation', label: 'Thay số', is_available: true }],
      },
    },
    'session-B': {
      id: 'session-B',
      title: 'Đề B',
      status: 'blueprinted',
      source_questions: [{ id: 'q2', question_no: 1 }],
      blueprint_summary: {
        is_ready: true,
        total_questions: 1,
        supported_modes: [{ id: 'parameter_variation', label: 'Thay số', is_available: true }],
      },
    },
  };

  const harness = renderPage('session-A', {
    loadSession: async (id) => sessions[id],
    saveConfig: async (id) => {
      if (id === 'session-A') return saveAPromise;
      return { success: true };
    },
    startGen: async (id) => {
      startGenCalledSession = id;
    },
  });
  await harness.render();

  // Bấm submit ở phiên A
  const formA = harness.container.querySelector('form');
  await act(async () => {
    formA.dispatchEvent({
      type: 'submit',
      bubbles: true,
      cancelable: true,
      preventDefault: () => {},
    });
  });
  const confirmBtnA = document.body.querySelector('.flow-modal')?.querySelector('.button-primary');
  if (confirmBtnA) {
    await act(async () => {
      confirmBtnA.click();
    });
  }

  // Chuyển sang phiên B khi saveConfig(A) còn đang pending
  await harness.navigate('session-B');

  // Form B phải sẵn sàng, nút nộp trên B KHÔNG bị khoá ở trạng thái đang lưu của A
  const submitBtnB = harness.container.querySelector('button[type="submit"]');
  assert.ok(submitBtnB, 'Phải có nút submit trên form B');
  assert.equal(submitBtnB.getAttribute('disabled') === null, true, 'Nút submit của B không được bị khoá');
  assert.ok(submitBtnB.textContent.includes('Xem lại và tạo'));

  // Phản hồi saveConfig của A trả về muộn
  await act(async () => {
    resolveSaveA({ success: true });
  });

  // startGen(A) tuyệt đối không được gọi vì phiên đã chuyển sang B
  assert.equal(startGenCalledSession, null, 'Không được gọi startGen(A) sau khi đã chuyển sang phiên B');

  await harness.unmount();
});

test('Stage2ConfigPage ẩn danh sách cảnh báo SSE khỏi giao diện tiến trình S05', async () => {
  const mockLoadSession = async () => ({
    id: 'session-warnings',
    title: 'Đề có cảnh báo',
    status: 'generating',
    config: { n_versions: 2 },
    source_questions: [{ id: 'q1', question_no: 1 }],
    blueprint_summary: {
      total_questions: 1,
      supported_modes: [{ id: 'parameter_variation', label: 'Thay số', is_available: true }],
    },
  });

  const mockUseSSE = () => ({
    connectionState: 'connected',
    progress: { percent: 30, completedCount: 0, totalCount: 2 },
    questionStatuses: {},
    warnings: [
      {
        version_index: 1,
        question_no: 1,
        message: 'Phương sai bài toán hơi lớn, cần lưu ý khi thẩm định',
      },
    ],
    isDone: false,
    error: null,
    reconnectCount: 0,
    reconnect: () => {},
  });

  const harness = renderPage('session-warnings', {
    loadSession: mockLoadSession,
    useSSEHook: mockUseSSE,
  });
  await harness.render();

  const text = harness.container.textContent;
  assert.ok(text.includes('Mirroring'), 'Màn hình S05 vẫn hiển thị bình thường');
  assert.equal(text.includes('Phương sai bài toán hơi lớn'), false, 'Không hiển thị chi tiết cảnh báo SSE trên S05');
  assert.equal(text.includes('cảnh báo trong quá trình sinh đề'), false, 'Không hiển thị tiêu đề đếm cảnh báo trên S05');

  await harness.unmount();
});

test('Stage2ConfigPage nạp cấu hình đã lưu (initialConfig n_versions: 4) khi mở lại phiên', async () => {
  const mockLoadSession = async () => ({
    id: 'session-configured-4',
    title: 'Đề đã lưu 4 mã',
    status: 'configured',
    source_questions: [{ id: 'q1', question_no: 1 }],
    config: {
      n_versions: 4,
      active_variation_modes: ['parameter_variation'],
      ordering_preferences: { shuffle_questions: true },
    },
    blueprint_summary: {
      is_ready: true,
      total_questions: 1,
      supported_modes: [
        { id: 'parameter_variation', label: 'Thay số', question_count: 1, is_available: true },
      ],
    },
  });

  const harness = renderPage('session-configured-4', {
    loadSession: mockLoadSession,
  });
  await harness.render();

  const text = harness.container.textContent;
  assert.ok(text.includes('4 mã đề'), 'Phải hiển thị đúng 4 mã đề từ cấu hình đã lưu');

  await harness.unmount();
});

test('Stage 2 seeds only new forms from Settings and keeps persisted, edited, and locked sessions separate', async (t) => {
  const originalAuth = useAuthStore.getState();
  useAuthStore.setState({ user: { id: 'teacher-stage2' } });
  const values = new Map();
  window.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };

  const saveConfig = t.mock.fn(async () => {});
  const startGen = t.mock.fn(async () => { throw new Error('Offline'); });
  const harness = renderPage('unconfigured-default', {
    saveConfig,
    startGen,
    loadSession: async (id) => ({
      id,
      status: id === 'locked' ? 'approved' : id === 'saved' ? 'configured' : 'blueprinted',
      config: { n_versions: id === 'saved' ? 1 : 2 },
      savedNumVersions: id === 'saved' ? 1 : null,
      blueprint_summary: { is_ready: true, total_questions: 1, supported_modes: [] },
    }),
  });
  t.after(async () => {
    await harness.unmount();
    useAuthStore.setState(originalAuth);
    delete window.localStorage;
  });
  const getRadios = () =>
    Array.from(harness.container.querySelectorAll('input')).filter(
      (input) =>
        (input.type || input.getAttribute?.('type')) === 'radio' &&
        (input.name || input.getAttribute?.('name')) === 's04-versions'
    );
  const getCountInput = () =>
    getRadios().find((input) => Boolean(input.checked)) || null;
  const getRadioByValue = (value) =>
    getRadios().find(
      (input) => String(input.value ?? input.getAttribute?.('value')) === String(value)
    ) || null;
  await harness.render();
  assert.equal(getCountInput()?.value, '2');

  writeDefaultNumVersions('teacher-stage2', 4);
  await harness.navigate('unconfigured-with-preference');
  assert.equal(getCountInput()?.value, '4');

  await harness.navigate('saved');
  assert.equal(getCountInput()?.value, '1');

  await harness.navigate('locked');
  assert.equal(getCountInput(), null);
  assert.equal(saveConfig.mock.callCount(), 0);
  assert.equal(startGen.mock.callCount(), 0);

  await harness.navigate('unconfigured-with-preference');
  assert.equal(getCountInput()?.value, '4');
  const radio3 = getRadioByValue(3);
  await act(async () => {
    radio3.click();
  });
  const form = harness.container.querySelector('form');
  await act(async () => form.dispatchEvent({
    type: 'submit', bubbles: true, cancelable: true, preventDefault() {},
  }));
  const confirmBtn = document.body.querySelector('.flow-modal')?.querySelector('.button-primary');
  if (confirmBtn) {
    await act(async () => confirmBtn.click());
  }
  assert.equal(saveConfig.mock.calls[0].arguments[1].n_versions, 3);
  assert.equal(readDefaultNumVersions('teacher-stage2'), 4);
});

test('Stage2ConfigPage phiên generating thiếu config: SSE báo lỗi hiển thị rõ ràng và có nút kết nối lại', async () => {
  let reconnected = false;
  const mockLoadSession = async () => ({
    id: 'session-gen-err',
    title: 'Đề generating thiếu config',
    status: 'generating',
    source_questions: [{ id: 'q1', question_no: 1 }],
    config: null,
    exam_versions: [],
    blueprint_summary: {
      total_questions: 1,
      supported_modes: [],
      is_ready: true,
    },
  });

  const mockUseSSE = () => ({
    connectionState: 'failed',
    progress: { percent: 15 },
    questionStatuses: {},
    warnings: [],
    isDone: false,
    error: 'Hết hạn quota Gemini API (ERR_QUOTA_EXCEEDED)',
    reconnectCount: 1,
    reconnect: () => {
      reconnected = true;
    },
  });

  const harness = renderPage('session-gen-err', {
    loadSession: mockLoadSession,
    useSSEHook: mockUseSSE,
  });
  await harness.render();

  const text = harness.container.textContent;
  assert.ok(text.includes('Hết hạn quota Gemini API'), 'Lỗi SSE phải được hiển thị ngay cả khi thiếu config');

  const reconnectBtn = Array.from(harness.container.querySelectorAll('button')).find((b) =>
    b.textContent.includes('Đọc lại trạng thái'),
  );
  assert.ok(reconnectBtn, 'Phải có nút Kết nối lại');
  await act(async () => {
    reconnectBtn.click();
  });
  assert.equal(reconnected, true, 'Bấm nút phải gọi hàm reconnect của hook');

  await harness.unmount();
});

test('F108-08: Bấm Đọc lại trạng thái khi offline gọi fetchGenSnapshot tải snapshot mới và kích hoạt sseState.reconnect', async () => {
  let reconnected = false;
  let snapshotFetched = false;

  const mockLoadSession = async () => ({
    id: 'session-offline-resync',
    title: 'Đề offline',
    status: 'generating',
    source_questions: [{ id: 'q1', question_no: 1 }, { id: 'q2', question_no: 2 }],
    config: { n_versions: 2 },
    exam_versions: [],
    blueprint_summary: {
      total_questions: 2,
      supported_modes: [],
      is_ready: true,
    },
  });

  const mockFetchGenSnapshot = async () => {
    snapshotFetched = true;
    return {
      session_status: 'generating',
      progress: {
        percent: 60,
        completed_count: 3,
        total_count: 4,
      },
      question_statuses: {
        '1-1': { status: 'done' },
      },
    };
  };

  const mockUseSSE = () => ({
    connectionState: 'offline',
    progress: { percent: 50 },
    questionStatuses: {},
    warnings: [],
    isDone: false,
    error: null,
    reconnectCount: 1,
    reconnect: () => {
      reconnected = true;
    },
  });

  const harness = renderPage('session-offline-resync', {
    loadSession: mockLoadSession,
    fetchGenSnapshot: mockFetchGenSnapshot,
    useSSEHook: mockUseSSE,
  });
  await harness.render();

  const readStatusBtn = Array.from(harness.container.querySelectorAll('button')).find((b) =>
    b.textContent.includes('Đọc lại trạng thái'),
  );
  assert.ok(readStatusBtn, 'Phải có nút Đọc lại trạng thái khi offline');

  await act(async () => {
    readStatusBtn.click();
  });

  assert.equal(snapshotFetched, true, 'Phải gọi fetchGenSnapshot để lấy snapshot có thẩm quyền');
  assert.equal(reconnected, true, 'Phải gọi sseState.reconnect để kết nối lại SSE');

  await harness.unmount();
});

test('SSE done without authoritative generated keeps Stage 2 for reconciliation', async () => {
  const mockLoadSession = async () => ({
    id: 'session-gen-done-no-config',
    title: 'Đề generating thiếu config hoàn thành',
    status: 'generating',
    source_questions: [{ id: 'q1', question_no: 1 }],
    config: null,
    exam_versions: [],
    blueprint_summary: {
      total_questions: 1,
      supported_modes: [],
      is_ready: true,
    },
  });

  const mockUseSSE = () => ({
    connectionState: 'connected',
    progress: { percent: 100 },
    questionStatuses: {},
    warnings: [],
    isDone: true,
    error: null,
    reconnectCount: 0,
    reconnect: () => {},
  });

  const harness = renderPage('session-gen-done-no-config', {
    loadSession: mockLoadSession,
    useSSEHook: mockUseSSE,
  });
  await harness.render();

  const text = harness.container.textContent;
  assert.ok(text.includes('Mirroring'), 'Done alone cannot claim generation complete');

  // Đợi timer auto-redirect chạy
  await new Promise((r) => setTimeout(r, 1600));
  assert.equal(
    harness.getLocation(),
    '/session/session-gen-done-no-config/stage2',
    'Không chuyển khi máy chủ chưa xác nhận generated',
  );

  await harness.unmount();
});

test('Stage2ConfigPage phiên partial_generated: SSE báo done nhưng isPartial = true không tự động điều hướng sang Stage 3 và hiển thị cảnh báo sinh một phần', async () => {
  const mockLoadSession = async () => ({
    id: 'session-partial-gen',
    title: 'Đề sinh một phần',
    status: 'generating',
    source_questions: [{ id: 'q1', question_no: 1 }, { id: 'q2', question_no: 2 }],
    config: { num_versions: 2 },
    exam_versions: [],
    blueprint_summary: {
      total_questions: 2,
      supported_modes: [],
      is_ready: true,
    },
  });

  const mockUseSSE = () => ({
    connectionState: 'connected',
    progress: {
      percent: 50,
      completedCount: 2,
      totalVariants: 4,
      session_status: 'partial_generated',
      is_partial: true,
    },
    questionStatuses: {},
    warnings: [],
    isDone: true,
    isPartial: true,
    error: null,
    reconnectCount: 0,
    reconnect: () => {},
  });

  const harness = renderPage('session-partial-gen', {
    loadSession: mockLoadSession,
    fetchGenSnapshot: async () => ({ session_status: 'partial_generated', progress: mockUseSSE().progress }),
    useSSEHook: mockUseSSE,
  });
  await harness.render();

  const text = harness.container.textContent;
  assert.ok(text.includes('Một số câu chưa tạo được'), 'Phải hiển thị nhãn partial_generated');
  assert.ok(text.includes('Còn thiếu 2 câu'), 'Phải tính và hiển thị đúng số câu còn thiếu');

  // Đợi timer 1600ms để kiểm tra xem có redirect nhầm hay không
  await new Promise((r) => setTimeout(r, 1600));
  assert.equal(
    harness.getLocation(),
    '/session/session-partial-gen/stage2',
    'Không được tự động điều hướng sang Stage 3 khi chỉ mới hoàn thành một phần',
  );

  await harness.unmount();
});

test('Stage2ConfigPage xử lý lỗi 409 sinh bù dạng object detail: {code, message} an toàn, không làm crash React child', async () => {
  const mockLoadSession = async () => ({
    id: 'session-retry-error-test',
    title: 'Đề kiểm tra lỗi retry 409',
    status: 'generating',
    source_questions: [{ id: 'q1', question_no: 1 }, { id: 'q2', question_no: 2 }],
    config: { num_versions: 2 },
    exam_versions: [],
    blueprint_summary: {
      total_questions: 2,
      supported_modes: [],
      is_ready: true,
    },
  });

  const mockUseSSE = () => ({
    connectionState: 'connected',
    progress: {
      percent: 50,
      completedCount: 2,
      totalVariants: 4,
      session_status: 'partial_generated',
      is_partial: true,
    },
    questionStatuses: {},
    warnings: [],
    isDone: true,
    isPartial: true,
    error: null,
    reconnectCount: 0,
    reconnect: () => {},
  });

  // Giả lập lỗi HTTP 409 trả về object detail: { code, message }
  const mockRetryGen = async () => {
    const err = new Error('Request failed with status code 409');
    err.response = {
      status: 409,
      data: {
        detail: {
          code: 'ERR_SESSION_CONFLICT',
          message: 'Phiên đang trong tiến trình sinh đề nền, không thể sinh bù trùng lặp.',
        },
      },
    };
    throw err;
  };

  const harness = renderPage('session-retry-error-test', {
    loadSession: mockLoadSession,
    fetchGenSnapshot: async () => ({ session_status: 'partial_generated', progress: mockUseSSE().progress }),
    useSSEHook: mockUseSSE,
    retryGen: mockRetryGen,
  });
  await harness.render();

  const retryBtn = Array.from(harness.container.querySelectorAll('button')).find(
    (b) => b.textContent.includes('Sinh bù các câu còn thiếu'),
  );
  assert.ok(retryBtn, 'Phải có nút Sinh bù các câu còn thiếu');

  await act(async () => {
    retryBtn.click();
  });

  // Xác minh thông báo lỗi được hiển thị dưới dạng chuỗi an toàn, không gây crash màn hình React
  const alertBox = harness.container.querySelector('[role="alert"]');
  assert.ok(alertBox, 'Phải có alert box hiển thị lỗi');
  assert.ok(alertBox.textContent.includes('Phiên đang trong tiến trình sinh đề nền'));

  await harness.unmount();
});

test('F02: Stage2ConfigPage mở phiên partial_generated với response chỉ có metadata mã đề (PR32) hiển thị Chưa có dữ liệu tiến độ, không hiển thị 0/4 và vẫn có nút Sinh bù', async () => {
  // Mô phỏng response GET detail từ PR #32: chỉ có exam_versions rỗng (metadata mã đề), không có progress hay questions
  const mockLoadSession = async () => ({
    id: 'session-pr32-meta-only',
    title: 'Đề thi PR32',
    status: 'partial_generated',
    source_questions: [{ id: 'q1', question_no: 1 }, { id: 'q2', question_no: 2 }],
    config: { num_versions: 2 },
    exam_versions: [{ version_index: 1 }, { version_index: 2 }],
    blueprint_summary: {
      total_questions: 2,
      supported_modes: [],
      is_ready: true,
    },
    progress: null, // Không có snapshot DB
  });

  const harness = renderPage('session-pr32-meta-only', {
    loadSession: mockLoadSession,
  });
  await harness.render();

  const text = harness.container.textContent;
  // 1. Phải báo "Chưa có dữ liệu tiến độ"
  assert.ok(text.includes('Chưa có dữ liệu tiến độ'), 'Phải thông báo Chưa có dữ liệu tiến độ');
  // 2. Tuyệt đối không hiện "0 / 4" hoặc "0/4"
  assert.equal(/0\s*\/\s*4/.test(text), false, 'Không được hiển thị 0/4 khi thiếu snapshot');
  // 3. Vẫn hiển thị nút "Sinh bù các câu còn thiếu" vì session.status là partial_generated
  const retryBtn = Array.from(harness.container.querySelectorAll('button')).find(
    (b) => b.textContent.includes('Sinh bù các câu còn thiếu'),
  );
  assert.ok(retryBtn, 'Phải có nút Sinh bù các câu còn thiếu');

  await harness.unmount();
});

test('F02 Ca còn lỗi: F5/mở lại phiên partial_generated khi generation-snapshot có kết quả 3/4 thì đọc snapshot và hiển thị đúng 75%, 3/4 và lưới câu đã lưu', async () => {
  let fetchGenSnapshotCalled = false;
  const mockLoadSession = async (sessionId) => ({
    id: sessionId,
    title: 'Đề thi cần phục hồi snapshot',
    status: 'partial_generated',
    source_questions: [
      { id: 'q1', question_no: 1 },
      { id: 'q2', question_no: 2 },
    ],
    config: { num_versions: 2 },
    exam_versions: [{ version_index: 1 }, { version_index: 2 }],
    blueprint_summary: {
      total_questions: 2,
      supported_modes: [],
      is_ready: true,
    },
    progress: null, // Ban đầu session detail chưa nhúng progress
  });

  const mockFetchGenSnapshot = async () => {
    fetchGenSnapshotCalled = true;
    return {
      progress: {
        percent: 75,
        completed_count: 3,
        total_count: 4,
        completedCount: 3,
        totalCount: 4,
        hasData: true,
      },
      question_statuses: {
        '1-1': { version_index: 1, question_no: 1, status: 'done', message: 'Đã hoàn thành câu 1.1' },
        '1-2': { version_index: 1, question_no: 2, status: 'done', message: 'Đã hoàn thành câu 1.2' },
        '2-1': { version_index: 2, question_no: 1, status: 'done', message: 'Đã hoàn thành câu 2.1' },
      },
      resume_after_event_id: 72,
      stream_epoch: 'epoch-2',
    };
  };

  const harness = renderPage('session-f02-snapshot-reload', {
    loadSession: mockLoadSession,
    fetchGenSnapshot: mockFetchGenSnapshot,
  });
  await harness.render();

  assert.equal(fetchGenSnapshotCalled, true, 'fetchGenSnapshot phải được gọi chủ động khi mở phiên partial_generated');

  await harness.openDetails();
  const text = harness.container.textContent;
  // TIÊU CHÍ ĐẠT: FE đọc snapshot và hiển thị đúng 75%, 3/4 cùng lưới câu đã lưu
  assert.ok(text.includes('75%'), 'Phải hiển thị tiến độ 75%');
  assert.ok(text.includes('3 / 4'), 'Phải hiển thị 3 / 4 câu hỏi đã hoàn tất');
  assert.equal(text.includes('Chưa có dữ liệu tiến độ'), false, 'Không được hiển thị Chưa có dữ liệu tiến độ');

  await harness.unmount();
});

test('F06 Ca còn lỗi: Điều hướng A -> B -> A, snapshot của lượt A đầu tiên trả về muộn không được ghi đè lên lượt A thứ hai trên trang', async () => {
  let resolveSessionAFirstSnapshot;
  const sessionAFirstPromise = new Promise((resolve) => {
    resolveSessionAFirstSnapshot = resolve;
  });

  let loadACount = 0;
  const mockLoadSession = async (sessionId) => {
    if (sessionId === 'session-A') {
      loadACount += 1;
      return {
        id: 'session-A',
        title: 'Phiên A',
        status: 'partial_generated',
        source_questions: [{ id: 'q1', question_no: 1 }, { id: 'q2', question_no: 2 }],
        config: { num_versions: 2 },
        exam_versions: [{ version_index: 1 }, { version_index: 2 }],
        blueprint_summary: { total_questions: 2, supported_modes: [], is_ready: true },
        progress: null,
      };
    }
    return {
      id: 'session-B',
      title: 'Phiên B',
      status: 'partial_generated',
      source_questions: [{ id: 'q1', question_no: 1 }, { id: 'q2', question_no: 2 }],
      config: { num_versions: 2 },
      exam_versions: [{ version_index: 1 }, { version_index: 2 }],
      blueprint_summary: { total_questions: 2, supported_modes: [], is_ready: true },
      progress: { percent: 10, completed_count: 1, total_count: 4, hasData: true },
    };
  };

  const mockFetchGenSnapshot = async (sessionId) => {
    if (sessionId === 'session-A' && loadACount === 1) {
      // Lượt A đầu tiên: trả về chậm sau đó
      return await sessionAFirstPromise;
    }
    if (sessionId === 'session-A' && loadACount > 1) {
      // Lượt A thứ hai: trả về 25% (1/4 câu)
      return {
        progress: { percent: 25, completed_count: 1, total_count: 4, hasData: true },
        question_statuses: { '1-1': { status: 'done', message: 'Câu 1 Đề 1 xong' } },
      };
    }
    return {
      progress: { percent: 10, completed_count: 1, total_count: 4, hasData: true },
    };
  };

  const harness = renderPage('session-A', {
    loadSession: mockLoadSession,
    fetchGenSnapshot: mockFetchGenSnapshot,
  });
  await harness.render();

  // Chuyển sang phiên B
  await harness.navigate('session-B');
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });

  // Chuyển quay lại phiên A (lượt A thứ hai)
  await harness.navigate('session-A');
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });

  // Kiểm tra lượt A thứ hai trong Chi tiết tiến độ
  await harness.openDetails();
  let text = harness.container.textContent;
  assert.ok(text.includes('25%'), 'Lượt A thứ hai phải hiển thị tiến độ 25%');

  // Bây giờ snapshot của lượt A đầu tiên mới trả về với 90%
  await act(async () => {
    resolveSessionAFirstSnapshot({
      progress: { percent: 90, completed_count: 9, total_count: 10, hasData: true },
      question_statuses: { '1-1': { status: 'done', message: 'Lượt cũ 90%' } },
    });
    await new Promise((r) => setTimeout(r, 100));
  });

  // TIÊU CHÍ ĐẠT: Lượt A hiện tại phải giữ nguyên 25%, KHÔNG bị 90% của lượt cũ ghi đè
  text = harness.container.textContent;
  assert.ok(text.includes('25%'), 'Tiến độ của phiên A vẫn phải giữ nguyên 25%');
  assert.equal(text.includes('90%'), false, 'Tuyệt đối không bị 90% của lượt A cũ ghi đè');

  await harness.unmount();
});

test('F07: initial generated snapshot restores completion and opens review manually without replaying S05', async () => {
  const mockLoadSession = async (sessionId) => ({
    id: sessionId,
    title: 'Đề Toán hoàn thành nền',
    status: 'generating', // GET detail trả generating
    source_questions: [{ id: 'q1', question_no: 1 }, { id: 'q2', question_no: 2 }],
    config: { num_versions: 2 },
    exam_versions: [{ version_index: 1 }, { version_index: 2 }],
    blueprint_summary: { total_questions: 2, supported_modes: [], is_ready: true },
    progress: null,
  });

  const mockFetchGenSnapshot = async () => ({
    status: 'generated',
    progress: {
      percent: 100,
      completed_count: 4,
      total_count: 4,
      completedCount: 4,
      totalCount: 4,
      session_status: 'generated',
      hasData: true,
    },
    question_statuses: {
      '1-1': { version_index: 1, question_no: 1, status: 'done' },
      '1-2': { version_index: 1, question_no: 2, status: 'done' },
      '2-1': { version_index: 2, question_no: 1, status: 'done' },
      '2-2': { version_index: 2, question_no: 2, status: 'done' },
    },
  });

  const harness = renderPage('session-f07-done-without-stream', {
    loadSession: mockLoadSession,
    fetchGenSnapshot: mockFetchGenSnapshot,
  });
  await harness.render();

  await harness.openDetails();
  const text = harness.container.textContent;
  assert.ok(text.includes('100%'), 'Phải hiển thị tiến độ 100%');
  assert.ok(text.includes('Đã hoàn tất'), 'Phải hiển thị trạng thái Đã hoàn tất');

  await act(async () => [...harness.container.querySelectorAll('button')].find(node => node.textContent === 'Đóng chi tiết').click());
  await act(async () => [...harness.container.querySelectorAll('button')].find(node => node.textContent === 'Bắt đầu duyệt').click());
  assert.equal(harness.getLocation(), '/session/session-f07-done-without-stream/stage3');
  assert.ok(harness.container.textContent.includes('Trang Stage 3 Đã Chuyển Hướng'));

  await harness.unmount();
});

test('F08: Một lần F5/mở trang chỉ gọi endpoint snapshot đúng 1 lần khi loadSession đã có sẵn snapshot', async () => {
  let fetchGenSnapshotCalls = 0;
  const mockLoadSession = async (sessionId) => ({
    id: sessionId,
    title: 'Đề F5 không lặp snapshot',
    status: 'partial_generated',
    source_questions: [{ id: 'q1', question_no: 1 }, { id: 'q2', question_no: 2 }],
    config: { num_versions: 2 },
    exam_versions: [{ version_index: 1 }, { version_index: 2 }],
    blueprint_summary: { total_questions: 2, supported_modes: [], is_ready: true },
    progress: {
      percent: 75,
      completed_count: 3,
      total_count: 4,
      completedCount: 3,
      totalCount: 4,
      hasData: true,
    },
  });

  const mockFetchGenSnapshot = async () => {
    fetchGenSnapshotCalls += 1;
    return {
      progress: { percent: 75, completed_count: 3, total_count: 4, hasData: true },
    };
  };

  const harness = renderPage('session-f08-single-snapshot', {
    loadSession: mockLoadSession,
    fetchGenSnapshot: mockFetchGenSnapshot,
  });
  await harness.render();

  // TIÊU CHÍ ĐẠT: Khi loadSession đã có snapshot (từ fetchSessionDetail), Stage2ConfigPage không gọi lặp endpoint
  assert.equal(fetchGenSnapshotCalls, 0, 'Tuyệt đối không gọi lặp lại generation-snapshot khi đã có sẵn snapshot');

  await harness.openDetails();
  const text = harness.container.textContent;
  assert.ok(text.includes('75%'), 'Vẫn hiển thị đầy đủ tiến độ 75%');
  assert.ok(text.includes('3 / 4'), 'Vẫn hiển thị 3 / 4');

  await harness.unmount();
});

test('F06: Callback handleResyncSnapshot của lượt A đầu tiên trả về muộn sau khi chuyển A -> B -> A không được ghi đè vào lượt A thứ hai', async () => {
  let resolveFirstResync;
  const firstResyncPromise = new Promise((resolve) => {
    resolveFirstResync = resolve;
  });

  let capturedResyncCallback = null;
  const mockUseSSE = (sid, options) => {
    capturedResyncCallback = options.onResync;
    return {
      connectionState: 'connected',
      progress: {
        percent: sid === 'session-A' ? 25 : 10,
        completedCount: 1,
        totalCount: 4,
        hasData: true,
      },
      questionStatuses: {
        '1-1': { status: 'done', message: `Câu của ${sid} mới` },
      },
      warnings: [],
      isDone: false,
      isPartial: false,
      error: null,
      reconnectCount: 0,
      reconnect: () => {},
    };
  };

  let resyncCallCount = 0;
  const mockFetchGenSnapshot = async (sid) => {
    resyncCallCount += 1;
    if (sid === 'session-A' && resyncCallCount === 1) {
      return await firstResyncPromise;
    }
    return {
      progress: { percent: 25, completed_count: 1, total_count: 4, hasData: true },
      question_statuses: { '1-1': { status: 'done', message: 'Câu mới 25%' } },
    };
  };

  const mockLoadSession = async (sid) => ({
    id: sid,
    title: `Phiên ${sid}`,
    status: 'partial_generated',
    source_questions: [{ id: 'q1', question_no: 1 }, { id: 'q2', question_no: 2 }],
    config: { num_versions: 2 },
    exam_versions: [{ version_index: 1 }, { version_index: 2 }],
    blueprint_summary: { total_questions: 2, supported_modes: [], is_ready: true },
    progress: { percent: 25, completed_count: 1, total_count: 4, hasData: true },
  });

  const harness = renderPage('session-A', {
    loadSession: mockLoadSession,
    fetchGenSnapshot: mockFetchGenSnapshot,
    useSSEHook: mockUseSSE,
  });
  await harness.render();

  // Kích hoạt resync ở lượt A đầu tiên (bị hoãn lại bởi firstResyncPromise)
  assert.ok(capturedResyncCallback, 'Phải có capturedResyncCallback');
  const resyncPromise1 = capturedResyncCallback('session-A');

  // Chuyển sang phiên B rồi quay lại phiên A
  await harness.navigate('session-B');
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });

  await harness.navigate('session-A');
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });

  // Bây giờ snapshot của lượt A đầu tiên mới hoàn tất (trả 90% và câu cũ)
  await act(async () => {
    resolveFirstResync({
      progress: { percent: 90, completed_count: 9, total_count: 10, hasData: true },
      question_statuses: { '1-1': { status: 'done', message: 'Dữ liệu cũ 90% của lượt 1' } },
    });
    await resyncPromise1;
    await new Promise((r) => setTimeout(r, 100));
  });

  // TIÊU CHÍ ĐẠT: Lưới câu của lượt A thứ hai không nhận dữ liệu cũ của lượt 1!
  const text = harness.container.textContent;
  assert.equal(
    text.includes('Dữ liệu cũ 90% của lượt 1'),
    false,
    'Lưới câu của lượt A thứ hai tuyệt đối không được nhận dữ liệu cũ của lượt 1',
  );

  await harness.unmount();
});

test('F09: 100% and a done hint cannot override an authoritative generating response', async () => {
  let sseStateSetter = null;
  const mockLoadSession = async (sessionId) => ({
    id: sessionId,
    title: 'Đề Toán đang sinh 100% chưa done',
    status: 'generating',
    source_questions: [{ id: 'q1', question_no: 1 }, { id: 'q2', question_no: 2 }],
    config: { num_versions: 2 },
    exam_versions: [{ version_index: 1 }, { version_index: 2 }],
    blueprint_summary: { total_questions: 2, supported_modes: [], is_ready: true },
    progress: { percent: 50, completed_count: 2, total_count: 4, hasData: true },
  });

  function MockSSEHook() {
    const [state, setState] = React.useState({
      connectionState: 'connected',
      progress: {
        percent: 100,
        completed_count: 4,
        total_count: 4,
        completedCount: 4,
        totalCount: 4,
        hasData: true,
        session_status: 'generating',
      },
      questionStatuses: {
        '1-1': { status: 'done' },
        '1-2': { status: 'done' },
        '2-1': { status: 'done' },
        '2-2': { status: 'done' },
      },
      warnings: [],
      isDone: false, // CHƯA CÓ SỰ KIỆN DONE TỪ STREAM
      error: null,
      reconnectCount: 0,
      reconnect: () => {},
    });
    sseStateSetter = setState;
    return state;
  }

  const harness = renderPage('session-f09-stream-100-no-done', {
    loadSession: mockLoadSession,
    useSSEHook: MockSSEHook,
  });
  await harness.render();

  await harness.openDetails();
  const text = harness.container.textContent;
  assert.ok(text.includes('100%'), 'Phải hiển thị 100%');
  assert.equal(
    text.includes('Đã hoàn tất sinh đề!'),
    false,
    'Tuyệt đối không được hiển thị hoàn tất khi chưa có done',
  );

  // Đợi 1600ms (khoảng thời gian timer auto-redirect nếu có lỗi)
  await act(async () => {
    await new Promise((r) => setTimeout(r, 1600));
  });

  // TIÊU CHÍ ĐẠT: Vẫn ở lại Stage 2, không điều hướng sang Stage 3
  assert.equal(
    harness.getLocation(),
    '/session/session-f09-stream-100-no-done/stage2',
    'Phải tiếp tục ở lại Stage 2 theo dõi khi job vẫn generating và chưa có done',
  );

  // Bây giờ stream phát sự kiện done -> isDone = true
  await act(async () => {
    sseStateSetter((prev) => ({
      ...prev,
      isDone: true,
      progress: {
        ...prev.progress,
        session_status: 'generated',
      },
    }));
  });

  // Kiểm không chuyển nhầm trong khi đối soát chưa xác nhận generated
  await act(async () => {
    await new Promise((r) => setTimeout(r, 1600));
  });

  // Done vẫn phải đối soát; máy chủ của ca này tiếp tục trả generating.
  assert.equal(
    harness.getLocation(),
    '/session/session-f09-stream-100-no-done/stage2',
    'Done không được ghi đè trạng thái generating có thẩm quyền',
  );

  await harness.unmount();
});

test('F09 Ca 2: Snapshot phục hồi báo 100% nhưng session_status vẫn là generating -> KHÔNG chuyển Stage 3, tiếp tục theo dõi', async () => {
  const mockLoadSession = async (sessionId) => ({
    id: sessionId,
    title: 'Đề Toán phục hồi snapshot generating 100%',
    status: 'generating',
    source_questions: [{ id: 'q1', question_no: 1 }, { id: 'q2', question_no: 2 }],
    config: { num_versions: 2 },
    exam_versions: [{ version_index: 1 }, { version_index: 2 }],
    blueprint_summary: { total_questions: 2, supported_modes: [], is_ready: true },
    progress: null,
  });

  const mockFetchGenSnapshot = async () => ({
    status: 'generating',
    session_status: 'generating', // BACKEND VẪN GENERATING
    progress: {
      percent: 100,
      completed_count: 4,
      total_count: 4,
      completedCount: 4,
      totalCount: 4,
      session_status: 'generating',
      hasData: true,
    },
    question_statuses: {
      '1-1': { status: 'done' },
      '1-2': { status: 'done' },
      '2-1': { status: 'done' },
      '2-2': { status: 'done' },
    },
  });

  const harness = renderPage('session-f09-snapshot-generating-100', {
    loadSession: mockLoadSession,
    fetchGenSnapshot: mockFetchGenSnapshot,
  });
  await harness.render();

  await harness.openDetails();
  const text = harness.container.textContent;
  assert.ok(text.includes('100%'), 'Phải hiển thị tiến độ 100%');
  assert.equal(
    text.includes('Đã hoàn tất sinh đề!'),
    false,
    'Tuyệt đối không hiển thị hoàn tất khi snapshot báo session_status vẫn là generating',
  );

  // Chờ 1600ms timer
  await act(async () => {
    await new Promise((r) => setTimeout(r, 1600));
  });

  // TIÊU CHÍ ĐẠT: Không điều hướng sang Stage 3!
  assert.equal(
    harness.getLocation(),
    '/session/session-f09-snapshot-generating-100/stage2',
    'Không được chuyển Stage 3 khi snapshot báo 100% nhưng session_status vẫn là generating',
  );

  await harness.unmount();
});

test('Stage2ConfigPage: hiển thị Recovery View và mã lỗi generation_error_code khi phiên ở trạng thái failed', async () => {
  const mockLoadSession = async () => ({
    id: 'failed-session-1',
    title: 'Đề Toán lỗi',
    status: 'failed',
    generation_error_code: 'ERR_MODEL_QUOTA_EXHAUSTED',
  });

  const harness = renderPage('failed-session-1', {
    loadSession: mockLoadSession,
  });
  await harness.render();

  const text = harness.container.textContent;
  assert.ok(
    text.includes('Chưa thể tiếp tục tạo đề'),
    'Phải hiển thị tiêu đề Recovery View khi phiên bị failed',
  );
  assert.ok(
    text.includes('ERR_MODEL_QUOTA_EXHAUSTED'),
    'Phải hiển thị mã lỗi generation_error_code',
  );
  const retryBtn = harness.container.querySelector('button');
  assert.ok(retryBtn, 'Phải có nút bấm');
  assert.ok(
    text.includes('Thử lại tiến trình sinh đề'),
    'Phải có nút Thử lại tiến trình sinh đề',
  );

  await harness.unmount();
});

test('Stage2ConfigPage: bấm Thử lại tiến trình sinh đề khi phiên failed gọi retryGeneration thành công', async () => {
  let retryCalledWith = null;
  const mockLoadSession = async () => ({
    id: 'failed-session-2',
    title: 'Đề Toán lỗi retry',
    status: 'failed',
    generation_error_code: 'ERR_GENERATION_INTERRUPTED',
  });

  const mockRetryGen = async (id) => {
    retryCalledWith = id;
    return { ok: true };
  };

  const harness = renderPage('failed-session-2', {
    loadSession: mockLoadSession,
    retryGen: mockRetryGen,
  });
  await harness.render();

  const buttons = Array.from(harness.container.querySelectorAll('button'));
  const retryButton = buttons.find((btn) => btn.textContent.includes('Thử lại'));
  assert.ok(retryButton, 'Phải tìm thấy nút Thử lại');

  await act(async () => {
    retryButton.click();
  });

  assert.equal(
    retryCalledWith,
    'failed-session-2',
    'Phải gọi retryGen với đúng sessionId',
  );

  await harness.unmount();
});

test('Stage2ConfigPage: bấm Thử lại tiến trình sinh đề khi máy chủ báo lỗi hiển thị thông báo lỗi', async () => {
  const mockLoadSession = async () => ({
    id: 'failed-session-3',
    title: 'Đề Toán lỗi mạng',
    status: 'failed',
    generation_error_code: 'ERR_MODEL_TIMEOUT',
  });

  const mockRetryGen = async () => {
    const error = new Error('Lỗi kết nối máy chủ khi thử lại');
    error.response = { data: { error_message: 'Hệ thống đang bảo trì worker.' } };
    throw error;
  };

  const harness = renderPage('failed-session-3', {
    loadSession: mockLoadSession,
    retryGen: mockRetryGen,
  });
  await harness.render();

  const buttons = Array.from(harness.container.querySelectorAll('button'));
  const retryButton = buttons.find((btn) => btn.textContent.includes('Thử lại'));
  assert.ok(retryButton, 'Phải tìm thấy nút Thử lại');

  await act(async () => {
    retryButton.click();
  });

  const text = harness.container.textContent;
  assert.ok(
    text.includes('Hệ thống đang bảo trì worker.'),
    'Phải hiển thị thông báo lỗi an toàn khi retry thất bại',
  );

  await harness.unmount();
});

test('F03: Stage2ConfigPage đọc generation_error_code từ fetchGenSnapshot khi session đang generating chuyển sang failed', async () => {
  const mockLoadSession = async () => ({
    id: 'failed-snapshot-session',
    title: 'Đề Toán lỗi từ snapshot',
    status: 'generating',
  });

  const mockFetchGenSnapshot = async () => ({
    session_id: 'failed-snapshot-session',
    session_status: 'failed',
    generation_error_code: 'ERR_MODEL_TIMEOUT',
    progress: { percent: 50 },
    question_statuses: {},
  });

  const harness = renderPage('failed-snapshot-session', {
    loadSession: mockLoadSession,
    fetchGenSnapshot: mockFetchGenSnapshot,
  });
  await harness.render();

  const text = harness.container.textContent;
  assert.ok(
    text.includes('Chưa thể tiếp tục tạo đề'),
    'Phải hiển thị Recovery View khi snapshot báo failed',
  );
  assert.ok(
    text.includes('ERR_MODEL_TIMEOUT'),
    'Phải hiển thị mã lỗi ERR_MODEL_TIMEOUT từ snapshot',
  );

  await harness.unmount();
});

test('P2: generating → SSE onResync(failed) → recovery view with error code and retry action', async () => {
  let capturedResync = null;
  const mockUseSSE = (sid, options) => {
    capturedResync = options.onResync;
    return {
      connectionState: 'connected',
      progress: {
        percent: 45,
        completedCount: 2,
        totalCount: 6,
        hasData: true,
      },
      questionStatuses: {},
      warnings: [],
      isDone: false,
      isPartial: false,
      error: null,
      reconnectCount: 0,
      reconnect: () => {},
    };
  };

  const mockLoadSession = async (sid) => ({
    id: sid,
    title: 'Đề Toán đang sinh',
    status: 'generating',
    source_questions: [{ id: 'q1', question_no: 1 }, { id: 'q2', question_no: 2 }],
    config: { num_versions: 2 },
    exam_versions: [{ version_index: 1 }, { version_index: 2 }],
    blueprint_summary: { total_questions: 2, supported_modes: [], is_ready: true },
    progress: { percent: 45, completed_count: 2, total_count: 6, hasData: true },
  });

  const mockFetchGenSnapshot = async (sid) => ({
    session_id: sid,
    session_status: 'failed',
    generation_error_code: 'ERR_GENERATION_INTERRUPTED',
    progress: { percent: 45, completed_count: 2, total_count: 6 },
    question_statuses: {},
  });

  let retryCalledWith = null;
  const mockRetryGen = async (sid) => {
    retryCalledWith = sid;
    return { ok: true };
  };

  const harness = renderPage('failed-resync-session', {
    loadSession: mockLoadSession,
    fetchGenSnapshot: mockFetchGenSnapshot,
    useSSEHook: mockUseSSE,
    retryGen: mockRetryGen,
  });

  // 1. Initial render: Session is generating -> Progress view is active
  await harness.render();
  let text = harness.container.textContent;
  assert.ok(
    text.includes('Mirroring'),
    'Giao diện ban đầu phải hiển thị màn hình tiến độ sinh đề',
  );
  assert.equal(
    text.includes('Chưa thể tiếp tục tạo đề'),
    false,
    'Chưa được hiển thị Recovery View trước khi resync',
  );
  assert.ok(typeof capturedResync === 'function', 'Hook useSSE phải nhận được callback onResync');

  // 2. Trigger onResync returning failed status with generation_error_code
  await act(async () => {
    await capturedResync('failed-resync-session');
  });

  // 3. Verify that Recovery View is now displayed with error code and progress UI is dismissed
  text = harness.container.textContent;
  assert.ok(
    text.includes('Chưa thể tiếp tục tạo đề'),
    'Phải hiển thị Recovery View sau khi SSE onResync nhận kết quả failed',
  );
  assert.ok(
    text.includes('ERR_GENERATION_INTERRUPTED'),
    'Phải hiển thị mã lỗi ERR_GENERATION_INTERRUPTED từ snapshot',
  );
  assert.equal(
    text.includes('Đang tạo các biến thể đề thi'),
    false,
    'Màn hình tiến độ sinh đề phải được dọn dẹp khi chuyển sang Recovery View',
  );

  // 4. Verify retry action is available and clickable
  const buttons = Array.from(harness.container.querySelectorAll('button'));
  const retryBtn = buttons.find((btn) => btn.textContent.includes('Thử lại'));
  assert.ok(retryBtn, 'Recovery View phải có nút Thử lại');

  await act(async () => {
    retryBtn.click();
  });

  assert.equal(
    retryCalledWith,
    'failed-resync-session',
    'Thao tác thử lại phải kích hoạt retryGen với đúng mã phiên',
  );

  await harness.unmount();
});

test('P1: stale SSE error của session A resolve muộn sau khi chuyển sang session B không làm hỏng trạng thái session B', async () => {
  let capturedErrorA = null;
  let resolveSnapshotA;
  const deferredSnapshotAPromise = new Promise((resolve) => {
    resolveSnapshotA = resolve;
  });

  const sessions = {
    'session-A': {
      id: 'session-A',
      title: 'Phiên A đang sinh',
      status: 'generating',
      config: { num_versions: 2 },
      source_questions: [{ id: 'q1', question_no: 1 }],
      blueprint_summary: { total_questions: 1, is_ready: true, supported_modes: [] },
      progress: { percent: 30, completed_count: 1, total_count: 2, hasData: true },
    },
    'session-B': {
      id: 'session-B',
      title: 'Phiên B bình thường',
      status: 'blueprinted',
      source_questions: [{ id: 'q2', question_no: 1 }],
      blueprint_summary: { total_questions: 1, is_ready: true, supported_modes: [] },
    },
  };

  const mockLoadSession = async (sid) => sessions[sid];
  const mockFetchGenSnapshot = async (sid) => {
    if (sid === 'session-A') {
      return await deferredSnapshotAPromise;
    }
    return null;
  };

  const mockUseSSE = (sid, options) => {
    if (sid === 'session-A') {
      capturedErrorA = options.onError;
    }
    return {
      connectionState: 'connected',
      progress: { percent: 30, completedCount: 1, totalCount: 2, hasData: true },
      questionStatuses: {},
      warnings: [],
      isDone: false,
      isPartial: false,
      error: null,
      reconnectCount: 0,
      reconnect: () => {},
    };
  };

  const harness = renderPage('session-A', {
    loadSession: mockLoadSession,
    fetchGenSnapshot: mockFetchGenSnapshot,
    useSSEHook: mockUseSSE,
  });

  // 1. Tải phiên A đang sinh
  await harness.render();
  let text = harness.container.textContent;
  assert.ok(text.includes('Mirroring'));
  assert.ok(typeof capturedErrorA === 'function', 'Phải nhận được onError của phiên A');

  // 2. Kích hoạt onError của A nhưng promise fetch snapshot của A chưa resolve
  act(() => {
    capturedErrorA({
      code: 'ERR_GENERATION_INTERRUPTED',
      message: 'Lỗi tiến trình phiên A',
    });
  });

  // 3. Người dùng chuyển sang phiên B (trạng thái blueprinted)
  await harness.navigate('session-B');
  text = harness.container.textContent;
  assert.ok(text.includes('Phiên B bình thường'), 'Giao diện phải hiển thị phiên B');

  // 4. Lúc này snapshot của A mới resolve về trạng thái failed kèm mã lỗi
  await act(async () => {
    resolveSnapshotA({
      session_id: 'session-A',
      session_status: 'failed',
      generation_error_code: 'ERR_GENERATION_INTERRUPTED',
    });
    await new Promise((r) => setTimeout(r, 50));
  });

  // 5. Xác minh: Phiên B tuyệt đối không bị callback của A biến thành failed hoặc mở Recovery View
  text = harness.container.textContent;
  assert.equal(
    text.includes('Chưa thể tiếp tục tạo đề'),
    false,
    'Phiên B tuyệt đối không bị ảnh hưởng bởi lỗi trả muộn của phiên A',
  );
  assert.ok(
    text.includes('Phiên B bình thường'),
    'Phiên B vẫn giữ nguyên thông tin cấu hình của mình',
  );

  await harness.unmount();
});

test('P2: lỗi kết nối SSE transport khi snapshot vẫn generating không được chuyển nhầm sang Recovery View failed', async () => {
  let capturedError = null;

  const mockLoadSession = async (sid) => ({
    id: sid,
    title: 'Đề Toán đang sinh bình thường',
    status: 'generating',
    source_questions: [{ id: 'q1', question_no: 1 }],
    config: { num_versions: 2 },
    exam_versions: [{ version_index: 1 }, { version_index: 2 }],
    blueprint_summary: { total_questions: 1, is_ready: true, supported_modes: [] },
    progress: { percent: 60, completed_count: 1, total_count: 2, hasData: true },
  });

  // Snapshot đối soát từ backend báo job vẫn đang generating bình thường
  const mockFetchGenSnapshot = async (sid) => ({
    session_id: sid,
    session_status: 'generating',
    progress: { percent: 60, completed_count: 1, total_count: 2 },
    question_statuses: {},
  });

  const mockUseSSE = (sid, options) => {
    capturedError = options.onError;
    return {
      connectionState: 'connected',
      progress: { percent: 60, completedCount: 1, totalCount: 2, hasData: true },
      questionStatuses: {},
      warnings: [],
      isDone: false,
      isPartial: false,
      error: null,
      reconnectCount: 0,
      reconnect: () => {},
    };
  };

  const harness = renderPage('transport-error-session', {
    loadSession: mockLoadSession,
    fetchGenSnapshot: mockFetchGenSnapshot,
    useSSEHook: mockUseSSE,
  });

  await harness.render();
  let text = harness.container.textContent;
  assert.ok(
    text.includes('Mirroring'),
    'Giao diện ban đầu hiển thị tiến độ',
  );
  assert.ok(typeof capturedError === 'function', 'Phải nhận được callback onError');

  // Kích hoạt lỗi kết nối mạng SSE (lỗi transport / socket drop)
  await act(async () => {
    await capturedError({
      code: 'ERR_NETWORK',
      message: 'Mất kết nối EventSource tạm thời',
    });
  });

  // Xác minh: Vì authoritative snapshot báo status vẫn là generating,
  // giao diện KHÔNG ĐƯỢC biến thành failed, KHÔNG mở Recovery View sai
  text = harness.container.textContent;
  assert.equal(
    text.includes('Chưa thể tiếp tục tạo đề'),
    false,
    'Tuyệt đối không mở Recovery View khi lỗi chỉ là transport và snapshot vẫn generating',
  );
  assert.ok(
    text.includes('Mirroring'),
    'Vẫn tiếp tục duy trì giao diện theo dõi tiến độ để người dùng kết nối lại',
  );

  await harness.unmount();
});

test('W4-MVP-10: Deep-link Stage 2 khi phiên ở trạng thái reviewed/approved/exported khóa cấu hình và chuyển đúng đích', async () => {
  for (const [status, expectedPath, expectedHeading] of [
    ['reviewed', '/session/locked-s2/stage3/preview', /Phiên đã hoàn tất duyệt từng câu/],
    ['approved', '/session/locked-s2/export', /khóa cấu hình/],
    ['exported', '/session/locked-s2/export', /khóa cấu hình/],
  ]) {
    let saveCalls = 0;
    let startCalls = 0;
    let retryCalls = 0;
    const harness = renderPage('locked-s2', {
      loadSession: async () => ({
        id: 'locked-s2',
        title: 'Đề đã khóa',
        status,
        blueprint_summary: { is_ready: true, supported_modes: ['numeric_substitution'] },
      }),
      saveConfig: async () => { saveCalls += 1; },
      startGen: async () => { startCalls += 1; },
      retryGen: async () => { retryCalls += 1; },
    });

    await harness.render();
    assert.match(harness.container.textContent, expectedHeading);
    assert.equal(harness.container.querySelector('form'), null, 'Không được render form cấu hình khi phiên đã khóa');

    const gotoBtn = harness.container.querySelector('[data-testid="stage2-btn-goto-locked-target"]');
    assert.ok(gotoBtn);
    await act(async () => {
      gotoBtn.click();
    });

    assert.equal(harness.getLocation(), expectedPath);
    assert.equal(saveCalls, 0);
    assert.equal(startCalls, 0);
    assert.equal(retryCalls, 0);
    await harness.unmount();
  }
});

test('Issue 80: saved config survives startup error with backend details', async () => {
  let saves = 0;
  const harness = renderPage('source-no-solution', {
    loadSession: async () => ({ id: 'source-no-solution', status: 'blueprinted',
      source_questions: [{ id: 'q1', question_no: 1 }],
      blueprint_summary: { is_ready: true, total_questions: 1, supported_modes: [] } }),
    saveConfig: async () => { saves++; },
    startGen: async () => { throw { response: { data: { detail: {
      code: 'ERR_SOURCE_SOLUTION_REQUIRED', message: 'Backend startup message', question_numbers: [1, 3],
    } } } }; },
  });
  await harness.render();
  await act(async () => {
    harness.container.querySelector('form').dispatchEvent({ type: 'submit', bubbles: true,
      cancelable: true, preventDefault() {} });
  });
  const confirmBtn = document.body.querySelector('.flow-modal')?.querySelector('.button-primary');
  if (confirmBtn) {
    await act(async () => confirmBtn.click());
  }
  assert.equal(saves, 1);
  const text = harness.container.textContent;
  assert.match(text, /Đã lưu cấu hình/);
  assert.match(text, /Backend startup message/);
  assert.match(text, /ERR_SOURCE_SOLUTION_REQUIRED/);
  assert.match(text, /1, 3/);
  await harness.unmount();
});

test('PR #78 D2 TC01 — SSE failure + snapshot generating: UI retains running state without error collapse', async () => {
  let capturedErrorCb = null;
  const mockUseSSE = (sid, options) => {
    capturedErrorCb = options.onError;
    return {
      connectionState: 'connecting',
      progress: { percent: 40, completedCount: 2, totalCount: 5, hasData: true },
      questionStatuses: {},
      warnings: [],
      isDone: false,
      isPartial: false,
      error: null,
      reconnectCount: 1,
      reconnect: () => {},
    };
  };

  const harness = renderPage('session-tc01', {
    loadSession: async () => ({
      id: 'session-tc01',
      title: 'Đề TC01',
      status: 'generating',
      source_questions: [{ id: 'q1' }, { id: 'q2' }, { id: 'q3' }, { id: 'q4' }, { id: 'q5' }],
      config: { num_versions: 1 },
      progress: { percent: 40, completedCount: 2, totalCount: 5, hasData: true },
    }),
    fetchGenSnapshot: async () => ({
      session_id: 'session-tc01',
      session_status: 'generating',
      progress: { percent: 40, completedCount: 2, totalCount: 5, hasData: true },
    }),
    useSSEHook: mockUseSSE,
  });

  await harness.render();
  assert.ok(capturedErrorCb, 'Phải có capturedErrorCb');

  await act(async () => {
    await capturedErrorCb(new Error('503 Stream authorization is temporarily unavailable.'));
  });

  const text = harness.container.textContent;
  assert.equal(text.includes('Chưa thể tiếp tục tạo đề'), false);
  assert.equal(harness.container.querySelector('[role="alert"]'), null);
  await harness.unmount();
});

test('PR #78 D2 TC02 — SSE failure + snapshot generated: UI recovers 100% completion with Stage 3 button', async () => {
  let capturedErrorCb = null;
  const mockUseSSE = (sid, options) => {
    capturedErrorCb = options.onError;
    return {
      connectionState: 'disconnected',
      progress: { percent: 60, completedCount: 3, totalCount: 5, hasData: true },
      questionStatuses: { '1-1': { status: 'done' }, '1-2': { status: 'done' }, '1-3': { status: 'done' } },
      warnings: [],
      isDone: false,
      isPartial: false,
      error: 'Mất kết nối với máy chủ',
      reconnectCount: 5,
      reconnect: () => {},
    };
  };

  const harness = renderPage('session-tc02', {
    loadSession: async () => ({
      id: 'session-tc02',
      title: 'Đề TC02',
      status: 'generating',
      source_questions: [{ id: 'q1' }, { id: 'q2' }, { id: 'q3' }, { id: 'q4' }, { id: 'q5' }],
      config: { num_versions: 1 },
      progress: { percent: 60, completedCount: 3, totalCount: 5, hasData: true },
    }),
    fetchGenSnapshot: async () => ({
      session_id: 'session-tc02',
      session_status: 'generated',
      generation_error_code: null,
      progress: {
        hasData: true,
        completedCount: 5,
        totalCount: 5,
        percent: 100,
        session_status: 'generated',
        is_partial: false,
      },
      question_statuses: {
        '1-1': { status: 'done' },
        '1-2': { status: 'done' },
        '1-3': { status: 'done' },
        '1-4': { status: 'done' },
        '1-5': { status: 'done' },
      },
    }),
    useSSEHook: mockUseSSE,
  });

  await harness.render();
  assert.ok(capturedErrorCb, 'Phải có capturedErrorCb');

  await act(async () => {
    await capturedErrorCb(new Error('503 Service Unavailable'));
  });

  await harness.openDetails();
  const text = harness.container.textContent;
  assert.match(text, /100%/);
  assert.match(text, /5 \/ 5/);
  assert.equal(text.includes('Một số câu chưa tạo được'), false);
  assert.equal(harness.container.querySelector('[data-s05-ready]').getAttribute('data-s05-ready'), 'true');
  assert.equal(harness.getLocation(), '/session/session-tc02/stage2');
  await harness.unmount();
});

test('PR #78 D2 TC03 — SSE failure + snapshot partial_generated: UI displays partial count and retains retry button', async () => {
  let capturedErrorCb = null;
  const mockUseSSE = (sid, options) => {
    capturedErrorCb = options.onError;
    return {
      connectionState: 'disconnected',
      progress: { percent: 40, completedCount: 2, totalCount: 5, hasData: true },
      questionStatuses: {},
      warnings: [],
      isDone: false,
      isPartial: false,
      error: 'Mất kết nối',
      reconnectCount: 5,
      reconnect: () => {},
    };
  };

  const harness = renderPage('session-tc03', {
    loadSession: async () => ({
      id: 'session-tc03',
      title: 'Đề TC03',
      status: 'generating',
      source_questions: [{ id: 'q1' }, { id: 'q2' }, { id: 'q3' }, { id: 'q4' }, { id: 'q5' }],
      config: { num_versions: 1 },
      progress: { percent: 40, completedCount: 2, totalCount: 5, hasData: true },
    }),
    fetchGenSnapshot: async () => ({
      session_id: 'session-tc03',
      session_status: 'partial_generated',
      generation_error_code: 'ERR_MODEL_TIMEOUT',
      progress: {
        hasData: true,
        completedCount: 3,
        totalCount: 5,
        percent: 60,
        session_status: 'partial_generated',
        is_partial: true,
      },
      question_statuses: {
        '1-1': { status: 'done' },
        '1-2': { status: 'done' },
        '1-3': { status: 'done' },
      },
    }),
    useSSEHook: mockUseSSE,
  });

  await harness.render();
  assert.ok(capturedErrorCb, 'Phải có capturedErrorCb');

  await act(async () => {
    await capturedErrorCb(new Error('503 Service Unavailable'));
  });

  await harness.openDetails();
  const text = harness.container.textContent;
  assert.match(text, /3 \/ 5/);
  assert.equal(text.includes('100%'), false);
  const buttons = Array.from(harness.container.querySelectorAll('button'));
  const retryBtn = buttons.find((b) => b.textContent.includes('Sinh bù'));
  assert.ok(retryBtn, 'Phải có nút Sinh bù cho partial_generated');
  await harness.unmount();
});

test('PR #78 D2 TC04 — Snapshot failed: UI renders failed screen and error code', async () => {
  let capturedErrorCb = null;
  const mockUseSSE = (sid, options) => {
    capturedErrorCb = options.onError;
    return {
      connectionState: 'connected',
      progress: { percent: 20, completedCount: 1, totalCount: 5, hasData: true },
      questionStatuses: {},
      warnings: [],
      isDone: false,
      isPartial: false,
      error: null,
      reconnectCount: 0,
      reconnect: () => {},
    };
  };

  const harness = renderPage('session-tc04', {
    loadSession: async () => ({
      id: 'session-tc04',
      title: 'Đề TC04',
      status: 'generating',
      source_questions: [{ id: 'q1' }, { id: 'q2' }, { id: 'q3' }, { id: 'q4' }, { id: 'q5' }],
    }),
    fetchGenSnapshot: async () => ({
      session_id: 'session-tc04',
      session_status: 'failed',
      generation_error_code: 'ERR_WORKER_CRASHED',
      progress: { hasData: true, completedCount: 1, totalCount: 5, percent: 20 },
    }),
    useSSEHook: mockUseSSE,
  });

  await harness.render();
  assert.ok(capturedErrorCb, 'Phải có capturedErrorCb');

  await act(async () => {
    await capturedErrorCb(new Error('503 Service Unavailable'));
  });

  const text = harness.container.textContent;
  assert.match(text, /Chưa thể tiếp tục tạo đề/);
  assert.match(text, /ERR_WORKER_CRASHED/);
  await harness.unmount();
});

test('PR #78 D2 TC05 — Snapshot GET fails, detail GET fallback succeeds with generated', async () => {
  let capturedErrorCb = null;
  const mockUseSSE = (sid, options) => {
    capturedErrorCb = options.onError;
    return {
      connectionState: 'disconnected',
      progress: { percent: 60, completedCount: 3, totalCount: 5, hasData: true },
      questionStatuses: {},
      warnings: [],
      isDone: false,
      isPartial: false,
      error: 'Mất kết nối',
      reconnectCount: 5,
      reconnect: () => {},
    };
  };

  let detailCallCount = 0;
  const harness = renderPage('session-tc05', {
    loadSession: async () => {
      detailCallCount += 1;
      if (detailCallCount === 1) {
        return {
          id: 'session-tc05',
          title: 'Đề TC05',
          status: 'generating',
          source_questions: [{ id: 'q1' }, { id: 'q2' }, { id: 'q3' }, { id: 'q4' }, { id: 'q5' }],
          config: { num_versions: 1 },
        };
      }
      return {
        id: 'session-tc05',
        title: 'Đề TC05',
        status: 'generated',
        source_questions: [{ id: 'q1' }, { id: 'q2' }, { id: 'q3' }, { id: 'q4' }, { id: 'q5' }],
        config: { num_versions: 1 },
        progress: { hasData: true, completedCount: 5, totalCount: 5, percent: 100, session_status: 'generated' },
        question_statuses: { '1-1': { status: 'done' }, '1-2': { status: 'done' }, '1-3': { status: 'done' }, '1-4': { status: 'done' }, '1-5': { status: 'done' } },
      };
    },
    fetchGenSnapshot: async () => {
      throw new Error('404 Snapshot Not Found');
    },
    useSSEHook: mockUseSSE,
  });

  await harness.render();
  assert.ok(capturedErrorCb, 'Phải có capturedErrorCb');

  await act(async () => {
    await capturedErrorCb(new Error('503 Service Unavailable'));
  });

  await harness.openDetails();
  const text = harness.container.textContent;
  assert.match(text, /100%/);
  assert.match(text, /5 \/ 5/);
  await harness.unmount();
});

test('PR #78 D2 TC06 — Snapshot and detail both fail on SSE error: retains connection error without false failure', async () => {
  let capturedErrorCb = null;
  const mockUseSSE = (sid, options) => {
    capturedErrorCb = options.onError;
    return {
      connectionState: 'disconnected',
      progress: { percent: 40, completedCount: 2, totalCount: 5, hasData: true },
      questionStatuses: {},
      warnings: [],
      isDone: false,
      isPartial: false,
      error: 'Mất kết nối với máy chủ',
      reconnectCount: 5,
      reconnect: () => {},
    };
  };

  let detailCallCount = 0;
  const harness = renderPage('session-tc06', {
    loadSession: async () => {
      detailCallCount += 1;
      if (detailCallCount === 1) {
        return {
          id: 'session-tc06',
          title: 'Đề TC06',
          status: 'generating',
          source_questions: [{ id: 'q1' }, { id: 'q2' }, { id: 'q3' }, { id: 'q4' }, { id: 'q5' }],
          config: { num_versions: 1 },
        };
      }
      throw new Error('500 Network Failed');
    },
    fetchGenSnapshot: async () => {
      throw new Error('503 Service Unavailable');
    },
    useSSEHook: mockUseSSE,
  });

  await harness.render();
  assert.ok(capturedErrorCb, 'Phải có capturedErrorCb');

  await act(async () => {
    await capturedErrorCb(new Error('Transport disconnected'));
  });

  await harness.openDetails();
  const text = harness.container.textContent;
  // Không suy ra hoàn tất và không chuyển session thành failed
  assert.equal(text.includes('Chưa thể tiếp tục tạo đề'), false);
  assert.equal(text.includes('100%'), false);
  // Giữ lỗi kết nối từ SSE
  assert.match(text, /Mất kết nối với máy chủ/);
  await harness.unmount();
});

test('PR #78 D2 TC07 — Stale SSE 60% does not overwrite durable terminal snapshot 100%', async () => {
  let capturedErrorCb = null;
  const mockUseSSE = (sid, options) => {
    capturedErrorCb = options.onError;
    return {
      connectionState: 'connected',
      progress: { percent: 60, completedCount: 3, totalCount: 5, hasData: true },
      questionStatuses: { '1-1': { status: 'done' }, '1-2': { status: 'done' }, '1-3': { status: 'done' } },
      warnings: [],
      isDone: false,
      isPartial: false,
      error: null,
      reconnectCount: 0,
      reconnect: () => {},
    };
  };

  const harness = renderPage('session-tc07', {
    loadSession: async () => ({
      id: 'session-tc07',
      title: 'Đề TC07',
      status: 'generating',
      source_questions: [{ id: 'q1' }, { id: 'q2' }, { id: 'q3' }, { id: 'q4' }, { id: 'q5' }],
      config: { num_versions: 1 },
      progress: { percent: 60, completedCount: 3, totalCount: 5, hasData: true },
    }),
    fetchGenSnapshot: async () => ({
      session_id: 'session-tc07',
      session_status: 'generated',
      progress: {
        hasData: true,
        completedCount: 5,
        totalCount: 5,
        percent: 100,
        session_status: 'generated',
        is_partial: false,
      },
      question_statuses: {
        '1-1': { status: 'done' },
        '1-2': { status: 'done' },
        '1-3': { status: 'done' },
        '1-4': { status: 'done' },
        '1-5': { status: 'done' },
      },
    }),
    useSSEHook: mockUseSSE,
  });

  await harness.render();
  assert.ok(capturedErrorCb);

  await act(async () => {
    await capturedErrorCb(new Error('503 Stream authorization unavailable'));
  });

  await harness.openDetails();
  const text = harness.container.textContent;
  assert.match(text, /100%/);
  assert.match(text, /5 \/ 5/);
  assert.equal(text.includes('60%'), false);
  await harness.unmount();
});

test('PR #78 D2 TC08 — Late snapshot from session A does not overwrite session B', async () => {
  let resolveSnapshotA;
  const snapshotAPromise = new Promise((resolve) => {
    resolveSnapshotA = resolve;
  });

  let snapshotCalls = 0;
  const harness = renderPage('session-A-tc08', {
    loadSession: async (sid) => ({
      id: sid,
      title: `Đề ${sid}`,
      status: 'generating',
      source_questions: [{ id: 'q1' }],
      config: { num_versions: 1 },
    }),
    fetchGenSnapshot: async (sid) => {
      snapshotCalls += 1;
      if (sid === 'session-A-tc08') {
        return await snapshotAPromise;
      }
      return {
        session_id: sid,
        session_status: 'generating',
        progress: { percent: 10, completedCount: 1, totalCount: 10, hasData: true },
      };
    },
    useSSEHook: (sid, options) => {
      if (sid === 'session-A-tc08') {
        setTimeout(() => {
          options.onError?.(new Error('503'));
        }, 10);
      }
      return {
        connectionState: 'connected',
        progress: { percent: 10, completedCount: 1, totalCount: 10, hasData: true },
        questionStatuses: {},
        warnings: [],
        isDone: false,
        isPartial: false,
        error: null,
        reconnectCount: 0,
        reconnect: () => {},
      };
    },
  });

  await harness.render();

  // Chuyển sang session B
  await harness.navigate('session-B-tc08');
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });

  // Snapshot A trả về muộn
  await act(async () => {
    resolveSnapshotA({
      session_id: 'session-A-tc08',
      session_status: 'generated',
      progress: { percent: 100, completedCount: 5, totalCount: 5, hasData: true },
    });
    await new Promise((r) => setTimeout(r, 50));
  });

  // Session B không bị ảnh hưởng bởi snapshot A
  assert.ok(snapshotCalls >= 1);
  const text = harness.container.textContent;
  assert.equal(text.includes('Đề session-A-tc08'), false);
  assert.match(text, /Đề session-B-tc08/);
  await harness.unmount();
});

test('PR #78 D2 TC09 — Retry after partial generation: re-enables SSE and clears terminal lock', async () => {
  let sseEnabled = null;
  let retryCalls = 0;
  const mockUseSSE = (sid, options) => {
    sseEnabled = options.enabled;
    return {
      connectionState: options.enabled ? 'connecting' : 'idle',
      progress: { percent: 60, completedCount: 3, totalCount: 5, hasData: true },
      questionStatuses: {},
      warnings: [],
      isDone: false,
      isPartial: true,
      error: null,
      reconnectCount: 0,
      reconnect: () => {},
    };
  };

  const harness = renderPage('session-tc09', {
    loadSession: async () => ({
      id: 'session-tc09',
      title: 'Đề TC09',
      status: 'partial_generated',
      source_questions: [{ id: 'q1' }, { id: 'q2' }, { id: 'q3' }, { id: 'q4' }, { id: 'q5' }],
      config: { num_versions: 1 },
      progress: { percent: 60, completedCount: 3, totalCount: 5, hasData: true },
    }),
    retryGen: async () => {
      retryCalls += 1;
    },
    useSSEHook: mockUseSSE,
  });

  await harness.render();
  // Ở trạng thái partial_generated ban đầu (terminal), SSE không cần kết nối
  assert.equal(sseEnabled, false, 'Ban đầu ở partial_generated thì SSE không kết nối');

  const buttons = Array.from(harness.container.querySelectorAll('button'));
  const retryBtn = buttons.find((b) => b.textContent.includes('Sinh bù'));
  assert.ok(retryBtn, 'Phải có nút Sinh bù');

  await act(async () => {
    retryBtn.click();
  });

  assert.equal(retryCalls, 1);
  assert.equal(sseEnabled, true, 'Sau khi bấm Sinh bù, SSE phải được kích hoạt lại');
  await harness.unmount();
});

test('PR #78 D2 TC10 — F5 / initial load after generated: recovers completion without calling startGen or SSE', async () => {
  let sseEnabled = null;
  let startGenCalls = 0;
  const mockUseSSE = (sid, options) => {
    sseEnabled = options.enabled;
    return {
      connectionState: 'idle',
      progress: null,
      questionStatuses: {},
      warnings: [],
      isDone: false,
      isPartial: false,
      error: null,
      reconnectCount: 0,
      reconnect: () => {},
    };
  };

  const harness = renderPage('session-tc10', {
    loadSession: async () => ({
      id: 'session-tc10',
      title: 'Đề TC10 đã hoàn tất',
      status: 'generated',
      source_questions: [{ id: 'q1' }, { id: 'q2' }, { id: 'q3' }, { id: 'q4' }, { id: 'q5' }],
      config: { num_versions: 1 },
    }),
    fetchGenSnapshot: async () => ({
      session_id: 'session-tc10',
      session_status: 'generated',
      progress: {
        hasData: true,
        completedCount: 5,
        totalCount: 5,
        percent: 100,
        session_status: 'generated',
        is_partial: false,
      },
      question_statuses: { '1-1': { status: 'done' }, '1-2': { status: 'done' }, '1-3': { status: 'done' }, '1-4': { status: 'done' }, '1-5': { status: 'done' } },
    }),
    startGen: async () => {
      startGenCalls += 1;
    },
    useSSEHook: mockUseSSE,
  });

  await harness.render();
  await harness.openDetails();
  const text = harness.container.textContent;
  assert.match(text, /100%/);
  assert.match(text, /5 \/ 5/);
  assert.equal(startGenCalls, 0, 'Tuyệt đối không được gọi startGen khi mở phiên đã generated');
  assert.equal(sseEnabled, false, 'SSE không được bật khi mở phiên đã generated');
  assert.equal(harness.container.querySelector('[data-s05-ready]').getAttribute('data-s05-ready'), 'true');
  await harness.unmount();
});

test('PR #78 D2 TC11 — 100% progress but backend status is generating: UI continues monitoring and does not mark completed', async () => {
  const mockUseSSE = () => ({
    connectionState: 'connected',
    progress: { percent: 100, completedCount: 5, totalCount: 5, hasData: true, session_status: 'generating' },
    questionStatuses: {},
    warnings: [],
    isDone: false,
    isPartial: false,
    error: null,
    reconnectCount: 0,
    reconnect: () => {},
  });

  const harness = renderPage('session-tc11', {
    loadSession: async () => ({
      id: 'session-tc11',
      title: 'Đề TC11',
      status: 'generating',
      source_questions: [{ id: 'q1' }, { id: 'q2' }, { id: 'q3' }, { id: 'q4' }, { id: 'q5' }],
      config: { num_versions: 1 },
      progress: { percent: 100, completedCount: 5, totalCount: 5, hasData: true, session_status: 'generating' },
    }),
    useSSEHook: mockUseSSE,
  });

  await harness.render();
  const text = harness.container.textContent;
  // Backend chưa terminal -> không có thông báo hoàn thành tất cả các mã đề
  assert.equal(text.includes('Đã sinh xong tất cả các mã đề thi đẳng cấu!'), false);
  await harness.unmount();
});



test('S05 controller: 100% generating waits, done resyncs once, dialog postpones a real Stage3 replace', async t => {
  const clock = installS05Clock();
  const stream = { connectionState: 'connected', isDone: false, progress: { hasData: true, percent: 100, completedCount: 2, totalCount: 2 }, questionStatuses: {}, warnings: [] };
  let reads = 0;
  const harness = renderPage('s05-real-route', {
    loadSession: async id => ({ id, status: 'generating', title: 'Đại số', config: { n_versions: 1 },
      source_questions: [{ question_no: 1 }, { question_no: 2 }], progress: stream.progress }),
    useSSEHook: () => stream,
    fetchGenSnapshot: async () => { reads++; return { session_status: 'generated', progress: { ...stream.progress, session_status: 'generated' } }; },
  });
  t.after(async () => { await harness.unmount(); clock.restore(); });
  await harness.render();
  await clock.advance(20000);
  assert.equal(harness.getLocation(), '/session/s05-real-route/stage2');
  assert.equal(reads, 0);
  await harness.openDetails();
  stream.isDone = true;
  await harness.render();
  assert.equal(reads, 1);
  await clock.advance(1000);
  assert.equal(harness.getLocation(), '/session/s05-real-route/stage2');
  await act(async () => [...harness.container.querySelectorAll('button')].find(node => node.textContent === 'Đóng chi tiết').click());
  await clock.advance(360);
  assert.equal(harness.getLocation(), '/session/s05-real-route/stage3');
  assert.ok(harness.container.textContent.includes('Trang Stage 3 Đã Chuyển Hướng'));
});


test('S05 reduced motion skips the wait but keeps a one-use focus handoff after server confirmation', async t => {
  const clock = installS05Clock(), oldMedia = window.matchMedia;
  window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
  const progress = { hasData: true, completedCount: 1, totalCount: 1, percent: 100 };
  const h = renderPage('s05-reduced', {
    loadSession: async id => ({ id, status: 'generating', progress, config: { n_versions: 1 }, source_questions: [{ question_no: 1 }] }),
    fetchGenSnapshot: async () => ({ session_status: 'generated', progress }),
    useSSEHook: () => ({ progress, isDone: true, questionStatuses: {}, warnings: [], connectionState: 'completed' }),
  });
  t.after(async () => { await h.unmount(); clock.restore(); window.matchMedia = oldMedia; });
  await h.render();
  await clock.advance(0);
  assert.equal(h.getLocation(), '/session/s05-reduced/stage3');
  assert.ok(h.getState().s05ReviewArrival, 'Instant handoff must still carry the focus intent');
  assert.match(h.getState().s05ReviewArrival.runKey, /s05-reduced/);
  assert.equal(typeof h.getState().s05ReviewArrival.token, 'number');
});

test('BUG-13: only a persisted first-source variant opens lazy Review automatically', async t => {
  const clock = installS05Clock();
  let saved = {};
  const progress = { hasData: true, completedCount: 1, totalCount: 8 };
  const h = renderPage('lazy-early', {
    loadSession: async id => ({ id, status: 'generating', lazy: true, progress, config: { n_versions: 4 },
      source_question_numbers: [7, 13], question_statuses: saved }),
    fetchGenSnapshot: async () => ({ session_status: 'generating', progress,
      source_question_numbers: [7, 13], generation_focus: { lease_active: true }, question_statuses: saved }),
    useSSEHook: () => ({ connectionState: 'connected', questionStatuses: { '1-7': { status: 'done' } } }),
  });
  t.after(async () => { await h.unmount(); clock.restore(); });
  await h.render();
  assert.equal(h.container.querySelector('.s05-review-button'), null);
  await clock.advance(2000);
  assert.equal(h.getLocation(), '/session/lazy-early/stage2');
  saved = { '1-13': { status: 'done' } };
  await clock.advance(2000);
  assert.equal(h.getLocation(), '/session/lazy-early/stage2');
  saved = { '3-7': { status: 'done' } };
  await clock.advance(2000);
  assert.equal(h.getLocation(), '/session/lazy-early/stage3');
  assert.ok(h.getState().s05ReviewArrival);
});

for (const [status, buttonText, expected] of [
  ['generating', 'Bắt đầu duyệt', 'stage2'],
  ['generated', 'Bắt đầu duyệt', 'stage3'],
  ['partial_generated', 'Xem phần đã tạo', 'stage3'],
]) {
  test(`Non-lazy ${status} preserves its Stage 2 review route behavior`, async t => {
    const progress = { hasData: true, completedCount: 1, totalCount: 2 };
    const questionStatuses = { '1-1': { status: 'done' } };
    const h = renderPage('regular-review', {
      loadSession: async id => ({ id, status, progress, question_statuses: questionStatuses,
        source_questions: [{ question_no: 1 }, { question_no: 2 }], config: { n_versions: 1 } }),
      useSSEHook: () => ({ connectionState: 'connected', questionStatuses }),
    });
    t.after(() => h.unmount());
    await h.render();
    const button = [...h.container.querySelectorAll('button')].find(node => node.textContent === buttonText);
    if (expected === 'stage2') assert.equal(button, undefined);
    else await act(async () => button.click());
    assert.equal(h.getLocation(), `/session/regular-review/${expected}`);
  });
}

test('BUG-13 restored completed lazy generation automatically enters Review', async t => {
  const clock = installS05Clock();
  const h = renderPage('lazy-completed', {
    loadSession: async id => ({ id, status: 'generated', lazy: true, config: { n_versions: 1 },
      source_question_numbers: [7], question_statuses: { '1-7': { status: 'done' } },
      progress: { hasData: true, completedCount: 1, totalCount: 1 } }),
    useSSEHook: () => ({ connectionState: 'completed' }),
  });
  t.after(async () => { await h.unmount(); clock.restore(); });
  await h.render();
  await clock.advance(0);
  assert.equal(h.getLocation(), '/session/lazy-completed/stage3');
});

for (const change of ['session visit', 'account']) {
  test(`BUG-13 ignores a persisted response from the previous ${change}`, async t => {
    const clock = installS05Clock();
    useAuthStore.getState().setUser({ id: 'lazy-owner' });
    let finishOld, reads = 0;
    const progress = { hasData: true, completedCount: 0, totalCount: 2 };
    const h = renderPage('lazy-stale', {
      loadSession: async id => ({ id, status: 'generating', lazy: true, progress, config: { n_versions: 1 },
        source_question_numbers: [7, 13], question_statuses: {} }),
      fetchGenSnapshot: async () => {
        if (++reads === 1) return new Promise(resolve => { finishOld = resolve; });
        return { session_status: 'generating', progress, source_question_numbers: [7, 13],
          generation_focus: { lease_active: true }, question_statuses: {} };
      },
      useSSEHook: () => ({ connectionState: 'connected' }),
    });
    t.after(async () => { await h.unmount(); clock.restore(); useAuthStore.getState().setChecking(); });
    await h.render();
    const reading = clock.advance(0);
    await act(async () => {});
    if (change === 'account') await act(async () => useAuthStore.getState().setUser({ id: 'another-lazy-owner' }));
    else { await h.navigate('other-session'); await h.navigate('lazy-stale'); }
    if (finishOld) await act(async () => finishOld({ session_status: 'generating', progress,
      source_question_numbers: [7, 13], generation_focus: { lease_active: true },
      question_statuses: { '1-7': { status: 'done' } } }));
    await reading;
    await clock.advance(2000);
    assert.equal(h.getLocation(), '/session/lazy-stale/stage2');
  });
}

for (const terminal of ['reviewed', 'approved', 'exported']) {
  for (const recovery of ['done', 'error-snapshot', 'error-session']) {
    test(`F124-SYNC-01: Reuse shuffle-only reaches ${terminal} via ${recovery} without another generation`, async t => {
      useAuthStore.getState().setUser({ id: 'shuffle-completion-teacher' });
      const map = new Map();
      const storage = { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key) };
      const sid = 'shuffle-completion';
      reuseModeIntent('shuffle-completion-teacher', sid, storage).write('shuffle_only');
      const stream = { connectionState: 'connected', isDone: false, progress: null, questionStatuses: {}, warnings: [] };
      let starts = 0, saves = 0, snapshots = 0, loads = 0, onStreamError;
      const h = renderPage(sid, {
        bankEnabled: true, intentStorage: storage,
        loadSession: async () => ({ id: sid, status: ++loads === 1 ? 'analyzed' : terminal, config: null, title: 'Đề tái sử dụng',
          source_questions: [{ question_no: 1 }], blueprint_summary: { is_ready: true, supported_modes: [] } }),
        saveConfig: async (_id, payload) => { saves++; assert.equal(payload.generation_mode, 'shuffle_only'); },
        startGen: async () => { starts++; },
        useSSEHook: (_id, options) => { onStreamError = options.onError; return stream; },
        fetchGenSnapshot: async () => { snapshots++; if (recovery === 'error-session') throw new Error('Snapshot unavailable'); return { session_status: terminal, progress: { percent: 100, completedCount: 1, totalCount: 1 } }; },
      });
      t.after(async () => { await h.unmount(); useAuthStore.getState().setChecking(); });
      await h.render();
      assert.equal(h.container.querySelector('[data-generation-mode="shuffle_only"]').checked, true);
      await act(async () => h.container.querySelector('form').dispatchEvent({ type: 'submit', bubbles: true, preventDefault() {} }));
      await act(async () => document.body.querySelector('.flow-modal').querySelector('.button-primary').click());
      assert.equal(saves, 1);
      assert.equal(starts, 1);
      if (recovery === 'done') { stream.isDone = true; await h.render(); }
      else await act(async () => onStreamError({ code: 'STREAM_CLOSED' }));
      assert.equal(snapshots, 1);
      if (terminal === 'reviewed') {
        assert.equal(
          h.container.querySelector('[data-testid="stage2-btn-goto-locked-target"]'),
          null,
          'Luồng Chỉ xáo trộn hoàn tất không dừng ở trang trung gian trước Rà soát và phê duyệt',
        );
        assert.equal(h.getLocation(), `/session/${sid}/stage3/preview`);
      } else {
        const next = h.container.querySelector('[data-testid="stage2-btn-goto-locked-target"]');
        assert.ok(next, 'Authoritative terminal must leave S05 and expose locked destination');
        await act(async () => next.click());
        assert.equal(h.getLocation(), `/session/${sid}/export`);
      }
      assert.equal(starts, 1);
      assert.equal(saves, 1);
    });
  }
}


test('F166-02 Xem đề gốc carries explicit source-review navigation state', async () => {
  const app = renderPage('source-review', {
    loadSession: async id => ({ id, title: 'Review original', status: 'analyzed', config: null,
      source_questions: [{ id: 'q1' }], blueprint_summary: { is_ready: true, supported_modes: [] } }),
    useSSEHook: () => ({ progress: null, questionStatuses: {}, warnings: [], connectionState: 'idle', isDone: false }),
  });
  try {
    await app.render();
    const sourceButton = app.container.querySelectorAll('button').find(node => node.textContent === 'Xem đề gốc');
    assert.ok(sourceButton);
    await act(async () => sourceButton.click());
    assert.equal(app.getLocation(), '/session/source-review/stage1');
    assert.equal(app.getState()?.viewSourceOnly, true);
  } finally { await app.unmount(); }
});

test('S04 tương thích với lựa chọn cũ từ S03C, ưu tiên cấu hình đã lưu, vô hiệu hóa khi đổi source_revision và xóa sau khi lưu', async (t) => {
  const { writePreliminaryVersions, readPreliminaryVersions } = await import('../stage1-ingestion/preliminaryConfigStore.js');
  const originalAuth = useAuthStore.getState();
  useAuthStore.setState({
    status: 'signed_in',
    user: { id: 'teacher-prelim' },
    session: { user: { id: 'teacher-prelim' } },
  });
  const sessStorage = new Map();
  const prevSess = window.sessionStorage;
  window.sessionStorage = {
    get length() { return sessStorage.size; },
    key(i) { return Array.from(sessStorage.keys())[i] ?? null; },
    getItem(k) { return sessStorage.get(k) ?? null; },
    setItem(k, v) { sessStorage.set(String(k), String(v)); },
    removeItem(k) { sessStorage.delete(k); },
    clear() { sessStorage.clear(); },
  };
  const localValues = new Map();
  const prevLocal = window.localStorage;
  window.localStorage = {
    getItem: (key) => localValues.get(key) ?? null,
    setItem: (key, value) => localValues.set(key, value),
  };

  writeDefaultNumVersions('teacher-prelim', 4);
  writePreliminaryVersions('teacher-prelim', 'sess-prelim', 3, 'rev-1');
  writePreliminaryVersions('teacher-prelim', 'sess-saved', 1, 'rev-saved');
  writePreliminaryVersions('teacher-prelim', 'sess-stale', 1, 'rev-old');

  const saveConfig = t.mock.fn(async () => ({}));
  const harness = renderPage('sess-prelim', {
    saveConfig,
    startGen: async () => { throw new Error('stop before gen'); },
    loadSession: async (id) => ({
      id,
      status: id === 'sess-saved' ? 'configured' : 'blueprinted',
      source_revision: id === 'sess-saved' ? 'rev-saved' : id === 'sess-stale' ? 'rev-new' : 'rev-1',
      config: id === 'sess-saved' ? { n_versions: 2 } : null,
      savedNumVersions: id === 'sess-saved' ? 2 : null,
      blueprint_summary: { is_ready: true, total_questions: 5, supported_modes: [] },
    }),
  });
  t.after(async () => {
    await harness.unmount();
    useAuthStore.setState(originalAuth);
    window.sessionStorage = prevSess;
    window.localStorage = prevLocal;
  });

  const activeValue = () =>
    Array.from(harness.container.querySelectorAll('input'))
      .find((input) => (input.type || input.getAttribute?.('type')) === 'radio'
        && (input.name || input.getAttribute?.('name')) === 's04-versions'
        && Boolean(input.checked))
      ?.value;

  await harness.render();
  assert.equal(activeValue(), '3', 'Unconfigured session inherits preliminary S03C selection over Settings default');

  await harness.navigate('sess-saved');
  assert.equal(activeValue(), '2', 'Saved session config overrides preliminary S03C selection');

  await harness.navigate('sess-stale');
  assert.equal(activeValue(), '4', 'Mismatched source_revision invalidates preliminary selection and falls back');

  await harness.navigate('sess-prelim');
  const form = harness.container.querySelector('form');
  await act(async () => form.dispatchEvent({
    type: 'submit', bubbles: true, cancelable: true, preventDefault() {},
  }));
  const confirmBtn = document.body.querySelector('.flow-modal')?.querySelector('.button-primary');
  if (confirmBtn) {
    await act(async () => confirmBtn.click());
  }
  assert.equal(saveConfig.mock.calls[0].arguments[1].n_versions, 3);
  assert.equal(readPreliminaryVersions('teacher-prelim', 'sess-prelim', 'rev-1'), null);
});

test('lost start response reconciles the running job before another generation can be submitted', async () => {
  let reads = 0;
  let starts = 0;
  const harness = renderPage('lost-start', {
    loadSession: async id => ({
      id, title: 'Đề kiểm tra', status: ++reads === 1 ? 'blueprinted' : 'generating',
      blueprint_summary: { is_ready: true, total_questions: 5, supported_modes: [] },
      config: { n_versions: 2, generation_mode: 'ai_generation' },
    }),
    saveConfig: async () => {},
    startGen: async () => { starts++; throw new Error('offline'); },
    useSSEHook: () => ({ progress: null, questionStatuses: {}, warnings: [], connectionState: 'idle',
      isDone: false, error: null, reconnectCount: 0 }),
  });
  try {
    await harness.render();
    await act(async () => harness.container.querySelector('form').dispatchEvent({
      type: 'submit', bubbles: true, cancelable: true,
    }));
    await act(async () => document.body.querySelector('.flow-modal').querySelector('.button-primary').click());
    assert.equal(starts, 1);
    assert.equal(reads, 2);
    assert.equal(harness.container.querySelector('.s04-tray'), null);
    assert.doesNotMatch(harness.container.textContent, /Không thể bắt đầu sinh đề/);
  } finally { await harness.unmount(); }
});
