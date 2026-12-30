import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useNavigate, useLocation } from 'react-router-dom';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';

ensureDomEnvironment();

register('../../test-loader.mjs', import.meta.url);
const { default: Stage3ReviewPage } = await import('./Stage3ReviewPage.jsx');
const { default: Stage3Comparison } = await import('./Stage3Comparison.jsx');
const { getVariantWarningFlags } = await import('./stage3ReviewPresentation.js');
const { prepareS05ReviewArrival } = await import('../stage2-config/s05ReviewArrival.js');
const { useAuthStore } = await import('../auth/authStore.js');

test('arrival card surfaces gate reading independently without removing real content or remounting selection', async () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  const render = async (paperReadable, mirrorReadable) => act(async () => root.render(React.createElement(Stage3Comparison, {
    source: { raw_content: 'Nguồn đại số', solution_md: 'Lời giải nguồn' }, questionNo: 1, versionIndex: 1,
    tabs: React.createElement('button', null, 'Mã 101'), actions: React.createElement('button', null, 'Duyệt'),
    paperReadable, mirrorReadable,
  }, React.createElement('p', null, 'Biến thể thật'))));
  try {
    await render(false, false);
    const paper = container.querySelector('[data-review-paper-content]');
    const mirror = container.querySelector('[data-review-mirror-content]');
    assert.equal(paper.getAttribute('inert'), ''); assert.equal(mirror.getAttribute('inert'), '');
    assert.match(container.textContent, /Nguồn đại số/); assert.match(container.textContent, /Biến thể thật/);
    await render(true, false);
    assert.equal(paper.getAttribute('inert'), null); assert.equal(mirror.getAttribute('inert'), '');
    await render(true, true);
    assert.equal(container.querySelector('[data-review-mirror-content]'), mirror);
    assert.equal(mirror.getAttribute('inert'), null);
  } finally { await act(async () => root.unmount()); }
});

test('automatic REPLACE retains arrival through snapshot loading and fails open without native animation APIs', async () => {
  const account = useAuthStore.getState();
  const accountKey = `${account.user?.id ?? ''}:${account.sessionVersion}`;
  let resolve;
  const loading = new Promise((done) => { resolve = done; });
  const arrivalState = prepareS05ReviewArrival('arrival-A', accountKey, 's05-visit', { runKey: 'run1' });
  const h = renderStage3Page('arrival-A', { arrivalState, loadSession: () => loading });
  try {
    await h.render();
    assert.equal(h.getLocation(), '/session/arrival-A/stage3');
    assert.equal(h.container.querySelector('[data-review-scene]'), null);
    await act(async () => resolve(comparisonSession('arrival-A')));
    assert.ok(h.container.querySelector('[data-review-scene]'));
    assert.equal(h.container.querySelector('[data-review-phase]').getAttribute('data-review-phase'), 'complete');
  } finally { await h.unmount(); }
});

test('changing review session cancels an arrival waiting for the old snapshot', async () => {
  const account = useAuthStore.getState(), accountKey = `${account.user?.id ?? ''}:${account.sessionVersion}`;
  let resolve;
  const loading = new Promise((done) => { resolve = done; });
  const arrivalState = prepareS05ReviewArrival('arrival-old', accountKey, 'visit', { runKey: 'run1' });
  const h = renderStage3Page('arrival-old', {
    arrivalState,
    loadSession: (id) => (id === 'arrival-old' ? loading : Promise.resolve(comparisonSession(id))),
  });
  try {
    await h.render();
    await h.navigate('arrival-new');
    await act(async () => resolve(comparisonSession('arrival-old')));
    assert.equal(h.getLocation(), '/session/arrival-new/stage3');
    assert.equal(h.container.querySelector('[data-review-phase]').getAttribute('data-review-phase'), 'complete');
  } finally { await h.unmount(); }
});

function renderStage3Page(
  sessionId,
  options = {},
) {
  let { loadSession, recoverSession, loadSessionDetail, retryGen, acceptQuestionFn, regenerateQuestionFn, revertQuestionFn, unapproveQuestionFn,
    updateGenerationFocusFn, arrivalState } = options;
  const autoAdvanceDelayMs = Object.prototype.hasOwnProperty.call(options, 'autoAdvanceDelayMs')
    ? options.autoAdvanceDelayMs
    : 0;
  // Accept/Revert return ReviewActionResponse (with session_id); Reject returns RegeneratedQuestionResponse (without session_id).
  const withSession = fn => fn && (async (sid, ...args) => {
    const result = await fn(sid, ...args);
    return result && { session_id: sid, ...result };
  });
  acceptQuestionFn = withSession(acceptQuestionFn);
  revertQuestionFn = withSession(revertQuestionFn);
  unapproveQuestionFn = withSession(unapproveQuestionFn);
  const container = document.createElement('div');
  const root = createRoot(container);
  let navigateFn = null;
  let currentLocation = `/session/${sessionId}/stage3`;

  function NavigationCapture() {
    const navigate = useNavigate();
    const kicked = React.useRef(false);
    navigateFn = navigate;
    const loc = useLocation();
    currentLocation = loc.pathname;
    React.useEffect(() => {
      if (arrivalState && !kicked.current) {
        kicked.current = true;
        navigate(`/session/${sessionId}/stage3`, { replace: true, state: arrivalState });
      }
    }, [navigate]);
    return null;
  }

  return {
    container,
    getLocation() {
      return currentLocation;
    },
    async render() {
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { initialEntries: [arrivalState ? '/arrival-start' : `/session/${sessionId}/stage3`] },
            React.createElement(NavigationCapture),
            React.createElement(
              Routes,
              null,
              React.createElement(Route, {
                path: '/session/:sessionId/stage3',
                element: React.createElement(Stage3ReviewPage, {
                  loadSession, recoverSession,
                  loadSessionDetail,
                  retryGen,
                  acceptQuestionFn,
                  unapproveQuestionFn,
                  regenerateQuestionFn,
                  revertQuestionFn,
                  updateGenerationFocusFn,
                  autoAdvanceDelayMs,
                }),
              }),
              React.createElement(Route, {
                path: '/session/:sessionId/stage2',
                element: React.createElement('div', null, 'Trang Stage 2 Đã Chuyển Hướng'),
              }),
              React.createElement(Route, {
                path: '/session/:sessionId/stage3/preview',
                element: React.createElement('div', null, 'Trang Stage 3 Preview Rà Bộ Đề'),
              }),
              React.createElement(Route, {
                path: '/session/:sessionId/export',
                element: React.createElement('div', null, 'Trang Stage 4 Export'),
              }),
            ),
          ),
        );
      });
    },
    async navigate(nextId) {
      await act(async () => {
        navigateFn(`/session/${nextId}/stage3`);
      });
    },
    async unmount() {
      await act(async () => {
        root.unmount();
      });
    },
  };
}

// The answer-only opener was removed by BUG-14. Shared dialog coverage enters
// through a real action and cancels before inspecting its retained content.
function reviewActionOpener(harness) {
  return harness.container.querySelector('[data-review-card-regenerate]')
    || harness.container.querySelector('[data-review-card-revert]');
}

async function openReviewActions(harness) {
  const opener = reviewActionOpener(harness);
  assert.ok(opener, 'An editable candidate exposes a real regeneration/revert action');
  await act(async () => opener.click());
  const cancel = [...harness.container.querySelector('[role="dialog"]').querySelectorAll('button')]
    .find(button => /^Hủy (tạo lại|khôi phục)$/.test(button.textContent));
  assert.ok(cancel, 'Opening the action requires confirmation');
  await act(async () => cancel.click());
  return harness.container.querySelector('[role="dialog"]');
}

function mockIndexWidth(t, width) {
  const previous = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class {
    constructor(callback) { this.callback = callback; }
    observe(element) {
      if (element.getAttribute('class') !== 'stage3-controls') return;
      Object.defineProperty(element, 'clientWidth', { configurable: true, value: width });
      this.callback();
    }
    disconnect() {}
  };
  t.after(() => {
    if (previous) globalThis.ResizeObserver = previous;
    else delete globalThis.ResizeObserver;
  });
}

test('lazy review can jump to missing slots and ignores earlier queued navigation', async t => {
  mockIndexWidth(t, 310);
  const focus = {
    snapshot_id: 'generation-snapshot', source_position: 1, revision: 0, window_end: 4, lease_active: true,
  };
  const calls = [];
  const fixture = {
    id: 'lazy-review',
    status: 'generating',
    generation_mode: 'ai_generation',
    generation_focus: focus,
    progress: { ready: false, expected_slots: 4, approved_slots: 0 },
    source_questions: [1, 2, 3, 4].map(question_no => ({
      id: 'source-' + question_no, question_no, raw_content: 'Source ' + question_no,
    })),
    exam_versions: [{
      version_index: 1,
      questions: [{
        id: 'first-variant', question_no: 1, status: 'pending_review', content: 'Ready candidate',
        correct_key: 'A', options: { A: '1', B: '2', C: '3', D: '4' }, solution_md: 'Solution',
      }],
      slots: ['done', 'waiting', 'generating', 'failed'].map((generation_state, index) => ({
        question_no: index + 1, generation_state,
      })),
    }],
  };
  const harness = renderStage3Page('lazy-review', {
    loadSession: async () => fixture,
    updateGenerationFocusFn: async (sessionId, current, position, retry) => {
      calls.push([sessionId, current.revision, position, retry]);
      return { ...current, source_position: position, revision: current.revision + 1 };
    },
  });
  try {
    await harness.render();
    const nextGroup = harness.container.querySelector('[aria-label="Nhóm câu tiếp theo"]');
    const prevGroup = harness.container.querySelector('[aria-label="Nhóm câu trước"]');
    assert.equal(prevGroup.getAttribute('aria-disabled'), 'true');
    await act(async () => nextGroup.click());
    assert.equal(nextGroup.getAttribute('aria-disabled'), 'true');
    assert.equal(harness.container.querySelector('[data-review-nav-q="3"]').getAttribute('tabindex'), '0');
    assert.equal(harness.container.querySelector('[data-review-nav-q="1"]').getAttribute('aria-current'), 'true');
    assert.ok(harness.container.textContent.includes('Ready candidate'));
    await act(async () => prevGroup.click());
    assert.deepEqual(calls, []);
    assert.ok(harness.container.querySelector('[aria-label="Câu 2: Chưa sinh"]'));
    assert.ok(harness.container.querySelector('[aria-label="Câu 3: Đang sinh"]'));
    await act(async () => {
      harness.container.querySelector('[data-review-nav-q="2"]').click();
      harness.container.querySelector('[data-review-nav-q="4"]').click();
    });
    assert.deepEqual(calls, [['lazy-review', 0, 4, false]]);
    assert.equal(harness.container.querySelector('[aria-current="true"]').getAttribute('data-review-nav-q'), '4');
    assert.ok(harness.container.textContent.includes('Thử lại câu này'));
  } finally {
    await harness.unmount();
  }
});

async function confirmInspection(harness) {
  const confirm = harness.container.querySelector('[data-review-confirm]');
  assert.ok(confirm, 'Mutation phải được xác nhận trong cùng popup');
  await act(async () => confirm.click());
}

test('accept keeps the selected source when lazy generation finishes during the action', async () => {
  const data = comparisonSession('lazy-final-slot');
  data.status = 'generating';
  data.generation_focus = {
    snapshot_id: 'generation-snapshot', source_position: 1, revision: 0, window_end: 2, lease_active: true,
  };
  const harness = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
    acceptQuestionFn: async () => {
      data.status = 'generated';
      data.generation_focus.lease_active = false;
      data.exam_versions[0].questions[0].status = 'approved';
      return { question_id: 'candidate-1-1' };
    },
  });
  try {
    await harness.render();
    await act(async () => harness.container.querySelector('[data-review-inline-approve]').click());
    assert.equal(harness.container.querySelector('[data-review-nav-q="1"]').getAttribute('aria-current'), 'true');
    assert.equal(harness.container.querySelector('[data-review-version="2"]').getAttribute('aria-selected'), 'true');
    assert.equal(data.exam_versions[0].questions[0].status, 'approved');
  } finally {
    await harness.unmount();
  }
});

test('Stage3ReviewPage cảnh báo partial_generated, khóa xuất bản và phục hồi câu thiếu qua retry cấp phiên', async () => {
  const retryCalls = [];
  const mockLoadSession = async (sId) => ({
    id: sId,
    title: 'Đề thi Toán 12 — Sinh thiếu một phần',
    status: 'partial_generated',
    subject: 'Toán',
    grade: 12,
    config: { n_versions: 2 },
    source_questions: [
      { id: 'q1', question_no: 1, raw_content: 'Tính tích phân $\\int_0^1 x dx$' },
      { id: 'q2', question_no: 2, raw_content: 'Tìm nghiệm của $x^2 - 4 = 0$' },
    ],
    exam_versions: [
      {
        version_index: 1,
        questions: [
          {
            question_no: 1,
            content: 'Tính tích phân $\\int_0^2 x dx$',
            options: { A: '1', B: '2', C: '3', D: '4' },
            correct_key: 'B',
            has_warning: false,
            solution_md: 'Ta có $\\int_0^2 x dx = \\frac{x^2}{2}\\Big|_0^2 = 2$.',
          },
          // Câu 2 bị thiếu trong mã đề 1
        ],
      },
      {
        version_index: 2,
        questions: [],
      },
    ],
  });

  const mockRetryGen = async (sId) => {
    retryCalls.push(sId);
    return { ok: true };
  };

  const harness = renderStage3Page('sess-partial-3', {
    loadSession: mockLoadSession,
    retryGen: mockRetryGen,
  });

  await harness.render();

  const text = harness.container.textContent;
  // 1. Kiểm tra banner partial_generated
  assert.ok(text.includes('Đề thi còn thiếu câu hỏi'), 'Phải hiển thị nhãn cảnh báo partial_generated');
  assert.ok(text.includes('Đề thi còn thiếu câu hỏi'), 'Phải có nội dung giải thích lỗi');

  // 2. Kiểm tra nút Xuất bản file bị vô hiệu hóa / khóa
  const exportBtn = Array.from(harness.container.querySelectorAll('button')).find(
    (b) => b.textContent.includes('Xuất bản file'),
  );
  assert.equal(exportBtn, undefined, 'Không hiển thị nút xuất bản giả');

  // 3. Kiểm tra câu 1 đã sinh có đầy đủ nội dung và badge Đạt chuẩn
  assert.ok(text.includes('Câu 1 (Đề 1)'), 'Phải hiển thị Câu 1');
  assert.ok(!text.includes('Đạt chuẩn'), 'Không đánh giá chất lượng khi chưa duyệt');

  // Ô thiếu phải chọn được; API hiện chỉ phục hồi cấp phiên.
  await act(async () => harness.container.querySelector('[data-review-nav-q="2"]').click());
  assert.ok(harness.container.textContent.includes('Câu 2 (Đề 1) — Chưa được sinh thành công'), 'Phải báo Câu 2 chưa hoàn tất');
  const retryBtn = Array.from(harness.container.querySelectorAll('button')).find(
    (b) => b.textContent.includes('Sinh bổ sung các câu còn thiếu'),
  );
  assert.ok(retryBtn, 'Câu thiếu phải có đường phục hồi cấp phiên');

  // Bấm nút "Sinh bù câu này" trên câu 2 bị thiếu
  await act(async () => {
    retryBtn.click();
  });

  assert.equal(retryCalls.length, 1);
  assert.equal(retryCalls[0], 'sess-partial-3');

  await harness.unmount();
});

test('Stage3ReviewPage hiển thị đúng badge Cần thẩm định (Có cảnh báo) khi câu hỏi mang has_warning: true', async () => {
  const mockLoadSession = async (sId) => ({
    id: sId,
    title: 'Đề thi Toán 12 — Có câu cảnh báo',
    status: 'generated',
    subject: 'Toán',
    grade: 12,
    config: { n_versions: 1 },
    source_questions: [{ id: 'q1', question_no: 1 }],
    exam_versions: [
      {
        version_index: 1,
        questions: [
          {
            question_no: 1,
            content: 'Giải phương trình $2x = 4$',
            options: { A: 'x = 1', B: 'x = 2' },
            correct_key: 'B',
            has_warning: true,
            warning_message: 'Nghiệm không phải số nguyên đẹp sau 3 lần retry.',
          },
        ],
      },
    ],
  });

  const harness = renderStage3Page('sess-warning-3', {
    loadSession: mockLoadSession,
  });

  await harness.render();

  const text = harness.container.textContent;
  // Tuyệt đối không được hiện Đạt chuẩn khi has_warning là true
  assert.ok(text.includes('Cần thẩm định (Có cảnh báo)'), 'Phải hiển thị badge cảnh báo');
  assert.ok(text.includes('Nghiệm không phải số nguyên đẹp sau 3 lần retry'), 'Phải hiển thị nội dung cảnh báo');
  assert.equal(text.includes('Đạt chuẩn'), false, 'Không được hiển thị Đạt chuẩn khi có cảnh báo');

  await harness.unmount();
});

test('Stage3ReviewPage hiển thị trạng thái chờ đồng bộ khi phiên chưa có dữ liệu biến thể thay vì báo sai câu thiếu', async () => {
  const mockLoadSession = async (sId) => ({
    id: sId,
    title: 'Đề thi vừa sinh xong chờ tải chi tiết',
    status: 'generated',
    subject: 'Toán',
    grade: 12,
    config: { n_versions: 2 },
    source_questions: [{ id: 'q1', question_no: 1 }, { id: 'q2', question_no: 2 }],
    exam_versions: [
      // exam_versions từ backend chỉ có metadata, chưa có mảng questions
      { id: 'v1', version_code: '101' },
      { id: 'v2', version_code: '102' },
    ],
  });

  const harness = renderStage3Page('sess-syncing-3', {
    loadSession: mockLoadSession,
  });

  await harness.render();

  const text = harness.container.textContent;
  // Không được vội kết luận là câu hỏi "Chưa được sinh thành công"
  assert.equal(text.includes('Chưa được sinh thành công'), false, 'Không được kết luận câu thiếu khi dữ liệu đang chờ đồng bộ');
  assert.ok(text.includes('Đang tải nội dung các mã đề'), 'Phải hiển thị thẻ thông báo đang đồng bộ');

  await harness.unmount();
});

test('Stage3ReviewPage đối với phiên partial_generated nhưng API chưa nạp mảng variants: hiển thị trạng thái chờ đồng bộ, không kết luận câu đã lưu là chưa sinh', async () => {
  const mockLoadSession = async (sId) => ({
    id: sId,
    title: 'Đề thi sinh dở chờ API chi tiết',
    status: 'partial_generated',
    subject: 'Toán',
    grade: 12,
    config: { n_versions: 2 },
    source_questions: [{ id: 'q1', question_no: 1 }, { id: 'q2', question_no: 2 }],
    exam_versions: [
      // Backend chỉ trả exam_versions metadata, chưa trả version_questions
      { id: 'v1', version_code: '101' },
      { id: 'v2', version_code: '102' },
    ],
  });

  const harness = renderStage3Page('sess-partial-syncing', {
    loadSession: mockLoadSession,
  });

  await harness.render();

  const text = harness.container.textContent;
  // Không được kết luận bừa các câu là "Chưa được sinh thành công"
  assert.equal(text.includes('Chưa được sinh thành công'), false, 'Không được kết luận câu thiếu khi API chưa nạp mảng variants');
  assert.ok(text.includes('Đang tải nội dung các mã đề'), 'Phải hiển thị thẻ thông báo đang đồng bộ');

  await harness.unmount();
});

test('Stage3ReviewPage nút Phê duyệt & Xuất bản đề bị khóa khi phiên hoàn tất, hiển thị rõ đang chờ tích hợp Stage 3', async () => {
  const mockLoadSession = async (sId) => ({
    id: sId,
    title: 'Đề thi hoàn tất',
    status: 'generated',
    subject: 'Toán',
    grade: 12,
    config: { n_versions: 1 },
    source_questions: [{ id: 'q1', question_no: 1 }],
    exam_versions: [
      {
        version_index: 1,
        questions: [{ question_no: 1, content: 'Toán 1', options: { A: '1' }, correct_key: 'A' }],
      },
    ],
  });

  const harness = renderStage3Page('sess-completed-btn', {
    loadSession: mockLoadSession,
  });

  await harness.render();

  const approveBtn = Array.from(harness.container.querySelectorAll('button')).find(
    (b) => b.textContent.includes('Phê duyệt & Xuất bản đề'),
  );
  assert.equal(approveBtn, undefined, 'Không hiện nút chưa triển khai');
  assert.ok(harness.container.querySelector('[data-review-finalize]'), 'Có nút xem trước thực tế');
  assert.notEqual(harness.container.querySelector('[data-review-finalize]').getAttribute('disabled'), null, 'Chưa duyệt đủ câu thì chưa thể xem trước');

  await harness.unmount();
});

test('Stage3ReviewPage chuyển phiên A -> B: phản hồi A về muộn không được ghi đè phiên B', async () => {
  let resolveSessionA;
  let resolveSessionB;

  const mockLoadSession = (sId) => {
    if (sId === 'session-A') {
      return new Promise((resolve) => {
        resolveSessionA = () =>
          resolve({
            id: 'session-A',
            title: 'Đề thi A (Phiên cũ)',
            status: 'generated',
            subject: 'Toán',
            grade: 12,
            exam_versions: [
              {
                version_index: 1,
                questions: [{ question_no: 1, content: 'Đề A câu 1', options: { A: '1' }, correct_key: 'A' }],
              },
            ],
          });
      });
    }
    if (sId === 'session-B') {
      return new Promise((resolve) => {
        resolveSessionB = () =>
          resolve({
            id: 'session-B',
            title: 'Đề thi B (Phiên mới)',
            status: 'generated',
            subject: 'Toán',
            grade: 12,
            exam_versions: [
              {
                version_index: 1,
                questions: [{ question_no: 1, content: 'Đề B câu 1', options: { A: '2' }, correct_key: 'A' }],
              },
            ],
          });
      });
    }
    return Promise.reject(new Error('Unknown session'));
  };

  const harness = renderStage3Page('session-A', {
    loadSession: mockLoadSession,
  });

  // 1. Mở phiên A (đang tải)
  await harness.render();

  // 2. Chuyển sang phiên B trong khi A vẫn đang chờ mạng
  await harness.navigate('session-B');

  // 3. Phiên B hoàn thành tải trước
  await act(async () => {
    resolveSessionB();
  });

  // Màn hình hiển thị đề thi B
  assert.ok(harness.container.textContent.includes('Đề thi B (Phiên mới)'));
  assert.equal(harness.container.textContent.includes('Đề thi A (Phiên cũ)'), false);

  // 4. Phản hồi của A về muộn
  await act(async () => {
    resolveSessionA();
  });

  // Phản hồi của A phải bị bỏ qua, màn hình vẫn giữ nguyên đề thi B
  assert.ok(harness.container.textContent.includes('Đề thi B (Phiên mới)'));
  assert.equal(
    harness.container.textContent.includes('Đề thi A (Phiên cũ)'),
    false,
    'Phản hồi đến muộn của phiên A không được ghi đè phiên B',
  );

  await harness.unmount();
});

test('Stage3ReviewPage hủy bỏ phản hồi khi unmount trong lúc tải', async () => {
  let resolveSession;
  const mockLoadSession = () =>
    new Promise((resolve) => {
      resolveSession = () =>
        resolve({
          id: 'session-unmount',
          title: 'Đề thi unmount',
          status: 'generated',
        });
    });

  const harness = renderStage3Page('session-unmount', {
    loadSession: mockLoadSession,
  });

  await harness.render();

  // Rời trang khi chưa tải xong
  await harness.unmount();

  // Phản hồi về sau khi đã unmount
  await act(async () => {
    resolveSession();
  });
});

test('Stage3ReviewPage: retry A thành công rồi chuyển B trước khi hết timer 1.2s phải giữ nguyên B, không kéo về A/stage2', async () => {
  const mockLoadSession = async (sId) => ({
    id: sId,
    title: `Đề thi ${sId}`,
    status: 'partial_generated',
    subject: 'Toán',
    grade: 12,
    config: { n_versions: 2 },
    source_questions: [{ id: 'q1', question_no: 1 }],
    exam_versions: [{ version_index: 1, questions: [{question_no: 1, content: 'Đã tạo'}] }],
  });

  const retryCalls = [];
  const mockRetryGen = async (sId) => {
    retryCalls.push(sId);
    return { ok: true };
  };

  const harness = renderStage3Page('session-A', {
    loadSession: mockLoadSession,
    retryGen: mockRetryGen,
  });

  await harness.render();
  assert.equal(harness.getLocation(), '/session/session-A/stage3');

  // 1. Bấm nút "Sinh bù tất cả câu thiếu" ở phiên A
  const retryAllBtn = Array.from(harness.container.querySelectorAll('button')).find((b) =>
    b.textContent.includes('Sinh bù tất cả câu thiếu'),
  );
  assert.ok(retryAllBtn);
  await act(async () => {
    retryAllBtn.click();
  });
  assert.equal(retryCalls.length, 1);
  assert.equal(retryCalls[0], 'session-A');

  // 2. Chuyển sang phiên B trước khi timer 1.2s hết hạn (sau 50ms)
  await new Promise((r) => setTimeout(r, 50));
  await harness.navigate('session-B');
  assert.equal(harness.getLocation(), '/session/session-B/stage3');

  // 3. Chờ thêm 1.4s (đã vượt quá mốc 1.2s của timer phiên A)
  await new Promise((r) => setTimeout(r, 1400));

  // Timer của A phải bị hủy: URL bắt buộc phải giữ nguyên ở phiên B!
  assert.equal(
    harness.getLocation(),
    '/session/session-B/stage3',
    'Timer điều hướng của phiên A không được kéo URL về /session/session-A/stage2',
  );

  await harness.unmount();
});

test('Stage3ReviewPage: retry A thành công rồi chuyển A -> B -> A trước khi timer chạy, thao tác cũ của A không được điều hướng', async () => {
  const mockLoadSession = async (sId) => ({
    id: sId,
    title: `Đề thi ${sId}`,
    status: 'partial_generated',
    subject: 'Toán',
    grade: 12,
    config: { n_versions: 2 },
    source_questions: [{ id: 'q1', question_no: 1 }],
    exam_versions: [{ version_index: 1, questions: [{question_no: 1, content: 'Đã tạo'}] }],
  });

  const retryCalls = [];
  const mockRetryGen = async (sId) => {
    retryCalls.push(sId);
    return { ok: true };
  };

  const harness = renderStage3Page('session-A', {
    loadSession: mockLoadSession,
    retryGen: mockRetryGen,
  });

  await harness.render();

  // Bấm sinh bù tất cả ở phiên A
  const retryAllBtn = Array.from(harness.container.querySelectorAll('button')).find((b) =>
    b.textContent.includes('Sinh bù tất cả câu thiếu'),
  );
  await act(async () => {
    retryAllBtn.click();
  });

  // Nhanh chóng chuyển sang B rồi quay lại A
  await new Promise((r) => setTimeout(r, 50));
  await harness.navigate('session-B');
  await new Promise((r) => setTimeout(r, 50));
  await harness.navigate('session-A');

  // Chờ vượt quá thời gian 1.2s của timer từ thao tác đầu tiên
  await new Promise((r) => setTimeout(r, 1400));

  // Vẫn phải ở lại Stage 3 của A (vì thao tác cũ đã bị vô hiệu hóa bởi bộ đếm lượt và hủy timer)
  assert.equal(
    harness.getLocation(),
    '/session/session-A/stage3',
    'Thao tác cũ không được kích hoạt điều hướng nhầm khi chuyển A -> B -> A',
  );

  await harness.unmount();
});

test('Stage3ReviewPage: retry A thành công rồi unmount trước khi timer chạy không gây lỗi và không điều hướng', async () => {
  const mockLoadSession = async (sId) => ({
    id: sId,
    title: `Đề thi ${sId}`,
    status: 'partial_generated',
    subject: 'Toán',
    grade: 12,
    config: { n_versions: 2 },
    source_questions: [{ id: 'q1', question_no: 1 }],
    exam_versions: [{ version_index: 1, questions: [{question_no: 1, content: 'Đã tạo'}] }],
  });

  const mockRetryGen = async () => ({ ok: true });

  const harness = renderStage3Page('session-unmount-timer', {
    loadSession: mockLoadSession,
    retryGen: mockRetryGen,
  });

  await harness.render();

  const retryAllBtn = Array.from(harness.container.querySelectorAll('button')).find((b) =>
    b.textContent.includes('Sinh bù tất cả câu thiếu'),
  );
  await act(async () => {
    retryAllBtn.click();
  });

  // Unmount ngay lập tức khi timer đang chờ
  await harness.unmount();

  // Chờ timer hết hạn
  await new Promise((r) => setTimeout(r, 1400));
});

test('Stage3ReviewPage: retry thông thường ở A không đổi phiên sẽ tự động điều hướng về /session/A/stage2 sau 1.2s', async () => {
  const mockLoadSession = async (sId) => ({
    id: sId,
    title: `Đề thi ${sId}`,
    status: 'partial_generated',
    subject: 'Toán',
    grade: 12,
    config: { n_versions: 2 },
    source_questions: [{ id: 'q1', question_no: 1 }],
    exam_versions: [{ version_index: 1, questions: [{question_no: 1, content: 'Đã tạo'}] }],
  });

  const mockRetryGen = async () => ({ ok: true });

  const harness = renderStage3Page('session-normal-retry', {
    loadSession: mockLoadSession,
    retryGen: mockRetryGen,
  });

  await harness.render();
  assert.equal(harness.getLocation(), '/session/session-normal-retry/stage3');

  const retryAllBtn = Array.from(harness.container.querySelectorAll('button')).find((b) =>
    b.textContent.includes('Sinh bù tất cả câu thiếu'),
  );
  await act(async () => {
    retryAllBtn.click();
  });

  // Chờ timer 1.2s hoàn tất
  await new Promise((r) => setTimeout(r, 1400));

  // Phải điều hướng thành công về Stage 2 của phiên hiện tại
  assert.equal(
    harness.getLocation(),
    '/session/session-normal-retry/stage2',
    'Phải tự động điều hướng về Stage 2 khi người dùng ở lại phiên',
  );

  await harness.unmount();
});

test('BUG-14: đáp án và lời giải hiển thị trực tiếp, dialog dùng chung vẫn giữ nội dung qua thao tác Tạo lại', async () => {
  const sampleVariant = {
    id: 'var-q1-v1',
    question_no: 1,
    content: 'Tính tích phân $\\int_0^2 2x dx$',
    options: { A: '2', B: '4', C: '6', D: '8' },
    correct_key: 'B',
    solution_md: 'Ta có $\\int_0^2 2x dx = x^2\\Big|_0^2 = 4$.',
    status: 'pending_review',
  };

  const mockLoadSession = async (sId) => ({
    id: sId,
    title: 'Đề thi Giải tích',
    status: 'generated',
    subject: 'Toán',
    grade: 12,
    config: { n_versions: 1 },
    source_questions: [{ id: 'sq1', question_no: 1, raw_content: 'Tính tích phân $\\int_0^1 x dx$' }],
    exam_versions: [{ version_index: 1, questions: [sampleVariant] }],
  });

  const harness = renderStage3Page('session-review-dialog', {
    loadSession: mockLoadSession,
  });

  await harness.render();

  // Nút chỉ xem đáp án đã bỏ; thao tác Tạo lại vẫn dùng dialog chung.
  const inspectBtn = reviewActionOpener(harness);
  assert.ok(inspectBtn, 'Phải giữ nút Tạo lại');

  // Mở xác nhận Tạo lại rồi hủy để kiểm tra nội dung dialog dùng chung.
  await openReviewActions(harness);

  // 3. Kiểm tra modal SolutionDialog mở ra
  const dialog = harness.container.querySelector('[role="dialog"]');
  assert.ok(dialog, 'Modal SolutionDialog phải mở');



  // 4. Kiểm tra hiển thị đáp án đúng và lời giải chi tiết
  const text = harness.container.textContent;
  assert.ok(text.includes('Đáp án đúng: B'), 'Phải làm nổi bật đáp án đúng B');
  assert.ok(text.includes('Ta có'), 'Phải chứa nội dung lời giải chi tiết');

  // 5. Kiểm tra đúng 2 nút hành động: "Tạo lại" và "Duyệt biến thể" (KHÔNG có nút Revert, KHÔNG có modal lý do)
  const regenerateBtn = dialog.querySelector('[data-review-regenerate="true"]');
  const approveBtn = dialog.querySelector('[data-review-approve="true"]');

  assert.ok(regenerateBtn, 'Phải có nút Tạo lại');
  assert.equal(regenerateBtn.textContent.trim(), 'Tạo lại');
  assert.ok(approveBtn, 'Phải có nút Duyệt biến thể');
  assert.equal(approveBtn.textContent.trim(), 'Duyệt biến thể');

  assert.equal(text.includes('Hoàn nguyên'), false, 'KHÔNG có nút Hoàn nguyên (Revert)');
  assert.equal(text.includes('Lý do từ chối'), false, 'KHÔNG có modal hỏi lý do từ chối');

  await harness.unmount();
});

test('Stage3ReviewPage: Bấm "Duyệt biến thể" gọi accept API, chuyển sang "Đã duyệt" và tăng tiến độ ở thanh dưới cùng', async () => {
  const sampleVariant = {
    id: 'var-q1-v1',
    question_no: 1,
    content: 'Tính tích phân $\\int_0^2 2x dx$',
    options: { A: '2', B: '4', C: '6', D: '8' },
    correct_key: 'B',
    solution_md: 'Ta có $\\int_0^2 2x dx = 4$.',
    status: 'pending_review',
  };

  const mockLoadSession = async (sId) => ({
    id: sId,
    title: 'Đề thi Giải tích',
    status: sampleVariant.status === 'approved' ? 'reviewed' : 'generated',
    progress: { ready: sampleVariant.status === 'approved' },
    subject: 'Toán',
    grade: 12,
    config: { n_versions: 1 },
    source_questions: [{ id: 'sq1', question_no: 1 }],
    exam_versions: [{ version_index: 1, questions: [sampleVariant] }],
  });

  const acceptCalls = [];
  const mockAcceptQuestion = async (sId, qId) => {
    sampleVariant.status = 'approved';
    acceptCalls.push({ sId, qId });
    return { session_id: sId, question_id: qId, status: 'approved', is_current: true };
  };

  const harness = renderStage3Page('session-review-approve', {
    loadSession: mockLoadSession,
    acceptQuestionFn: mockAcceptQuestion,
  });

  await harness.render();

  // Ban đầu: chưa duyệt câu nào (0/1 câu), nút "Xem trước bộ đề" bị disable
  let bottomBarText = harness.container.textContent;
  assert.ok(bottomBarText.includes('Đã duyệt 0/1 câu'), 'Ban đầu là Đã duyệt 0/1 câu');
  const finalizeBtn = harness.container.querySelector('[data-review-finalize="true"]');
  assert.ok(finalizeBtn, 'Phải có nút Xem trước bộ đề');
  assert.equal(
    finalizeBtn.getAttribute('disabled') !== null,
    true,
    'Nút Xem trước bộ đề phải bị disable khi chưa duyệt đủ 100%',
  );

  const approveBtn = harness.container.querySelector('[data-review-inline-approve]');
  // Bấm nút "Duyệt biến thể"
  await act(async () => {
    approveBtn.click();
  });

  // Kiểm tra gọi accept API
  assert.equal(acceptCalls.length, 1);
  assert.equal(acceptCalls[0].sId, 'session-review-approve');
  assert.equal(acceptCalls[0].qId, 'var-q1-v1');

  // Accept được đối soát thành công: đóng popup, không giữ CTA của candidate cũ.
  assert.equal(harness.container.querySelector('[role="dialog"]'), null);

  // Tiến độ ở thanh dưới cùng cập nhật thành 1/1 câu
  bottomBarText = harness.container.textContent;
  assert.ok(bottomBarText.includes('Đã duyệt 1/1 câu'), 'Tiến độ phải cập nhật thành Đã duyệt 1/1 câu');

  // Nút "Xem trước bộ đề" được mở khóa (enabled) khi đủ 100%
  assert.equal(
    finalizeBtn.getAttribute('disabled'),
    null,
    'Nút Xem trước bộ đề phải được kích hoạt khi duyệt đủ 100%',
  );

  await harness.unmount();
});

test('Stage3ReviewPage: Bấm "Tạo lại" gọi reject API, đóng xác nhận và hiển thị nội dung câu mới tạo', async () => {
  const sampleVariant = {
    id: 'var-q1-old',
    question_no: 1,
    content: 'Câu hỏi cũ: Cho tham số m',
    options: { A: '1', B: '2', C: '3', D: '4' },
    correct_key: 'A',
    solution_md: 'Lời giải cũ',
    status: 'pending_review',
  };

  const mockLoadSession = async (sId) => ({
    id: sId,
    title: 'Đề thi Giải tích',
    status: 'generated',
    subject: 'Toán',
    grade: 12,
    config: { n_versions: 1 },
    source_questions: [{ id: 'sq1', question_no: 1 }],
    exam_versions: [{ version_index: 1, questions: [sampleVariant] }],
  });

  const regenCalls = [];
  const mockRegenerateQuestion = async (sId, qId) => {
    regenCalls.push({ sId, qId });
    const replacement = {
      question_id: 'var-q1-new',
      regenerated_from_id: qId,
      status: 'pending_review',
      content: 'Câu hỏi mới: Cho tham số k',
      options: ['10', '20', '30', '99'],
      correct_key: 'D',
      solution_md: 'Lời giải mới chi tiết cho k = 99.',
    };
    Object.assign(sampleVariant, replacement, { id: replacement.question_id });
    return replacement;
  };

  const harness = renderStage3Page('session-review-regen', {
    loadSession: mockLoadSession,
    regenerateQuestionFn: mockRegenerateQuestion,
  });

  await harness.render();

  // Mở dialog dùng chung qua thao tác Tạo lại và hủy xác nhận

  await openReviewActions(harness);

  const dialog = harness.container.querySelector('[role="dialog"]');
  assert.ok(harness.container.textContent.includes('Câu hỏi cũ: Cho tham số m'));

  // Bấm nút "Tạo lại"
  const regenerateBtn = dialog.querySelector('[data-review-regenerate="true"]');
  await act(async () => {
    regenerateBtn.click();
  });
    await confirmInspection(harness);

  // 1. Kiểm tra API reject/regenerate được gọi
  assert.equal(regenCalls.length, 1);
  assert.equal(regenCalls[0].sId, 'session-review-regen');
  assert.equal(regenCalls[0].qId, 'var-q1-old');

  // 2. Modal vẫn mở và nội dung được cập nhật sang câu mới tạo!
  const dialogAfter = harness.container.querySelector('[role="dialog"]');
  assert.equal(dialogAfter, null, 'Xác nhận Tạo lại đóng sau khi snapshot đã xác nhận');
  assert.ok(harness.container.textContent.includes('Câu hỏi mới: Cho tham số k'), 'Hiển thị đề bài mới');
  assert.ok(harness.container.querySelector('[data-review-variant]').textContent.includes('Đáp án'));
  assert.ok(harness.container.textContent.includes('Lời giải mới chi tiết cho k = 99.'), 'Hiển thị lời giải mới');

  // Nút duyệt biến thể sẵn sàng cho câu mới
  const approveBtn = harness.container.querySelector('[data-review-inline-approve]');
  assert.equal(approveBtn.getAttribute('disabled'), null);
  assert.equal(approveBtn.textContent.trim(), 'Duyệt biến thể');

  await harness.unmount();
});

test('Stage3ReviewPage: Hiển thị đúng badge fallback "Không tạo được biến thể hợp lệ; đã giữ nguyên câu hỏi gốc"', async () => {
  const fallbackVariant = {
    id: 'var-q1-fallback',
    question_no: 1,
    content: 'Câu hỏi gốc dùng tạm do AI lỗi',
    options: { A: '1', B: '2', C: '3', D: '4' },
    correct_key: 'A',
    solution_md: 'Lời giải gốc',
    status: 'pending_review',
    is_fallback: true,
    attempts: 4,
  };

  const mockLoadSession = async (sId) => ({
    id: sId,
    title: 'Đề thi Có Fallback',
    status: 'generated',
    subject: 'Toán',
    grade: 12,
    config: { n_versions: 1 },
    source_questions: [{ id: 'sq1', question_no: 1 }],
    exam_versions: [{ version_index: 1, questions: [fallbackVariant] }],
  });

  const harness = renderStage3Page('session-fallback-badge', {
    loadSession: mockLoadSession,
  });

  await harness.render();

  const text = harness.container.textContent;
  assert.ok(
    text.includes('Không tạo được biến thể hợp lệ; đã giữ nguyên câu hỏi gốc'),
    'Phải hiển thị đúng chuỗi badge fallback trên thẻ câu hỏi',
  );

  // Mở modal kiểm tra đáp án cũng phải chứa thông báo này

  await openReviewActions(harness);

  assert.ok(
    harness.container.textContent.includes('Không tạo được biến thể hợp lệ; đã giữ nguyên câu hỏi gốc'),
    'Modal cũng phải hiển thị đúng chuỗi badge fallback',
  );

  await harness.unmount();
});

test('Stage3ReviewPage: Bấm "Xem trước bộ đề" khi duyệt đủ 100% điều hướng tới /session/:id/stage3/preview', async () => {
  const approvedVariant = {
    id: 'var-q1-appr',
    question_no: 1,
    content: 'Câu hỏi đã duyệt',
    options: { A: '1', B: '2', C: '3', D: '4' },
    correct_key: 'A',
    status: 'approved',
  };

  const mockLoadSession = async (sId) => ({
    id: sId,
    title: 'Đề thi đã duyệt toàn bộ',
    status: 'reviewed', progress: { ready: true },
    subject: 'Toán',
    grade: 12,
    config: { n_versions: 1 },
    source_questions: [{ id: 'sq1', question_no: 1 }],
    exam_versions: [{ version_index: 1, questions: [approvedVariant] }],
  });

  const harness = renderStage3Page('session-finalize-nav', {
    loadSession: mockLoadSession,
  });

  await harness.render();

  const finalizeBtn = harness.container.querySelector('[data-review-finalize="true"]');
  assert.ok(finalizeBtn);
  assert.equal(finalizeBtn.getAttribute('disabled'), null, 'Duyệt 1/1 câu thì nút Xem trước bộ đề phải enabled');

  await act(async () => {
    finalizeBtn.click();
  });

  assert.equal(
    harness.getLocation(),
    '/session/session-finalize-nav/stage3/preview',
    'Phải điều hướng tới màn hình Xem trước bộ đề (/stage3/preview)',
  );

  await harness.unmount();
});

test('Stage3ReviewPage: Candidate bị fallback sau khi tạo lại thành công không còn hiển thị badge fallback', async () => {
  const fallbackVariant = {
    id: 'var-q1-fallback',
    question_no: 1,
    content: 'Câu gốc dùng tạm',
    options: { A: '1', B: '2', C: '3', D: '4' },
    correct_key: 'A',
    solution_md: 'Lời giải gốc',
    status: 'pending_review',
    is_fallback: true,
    attempts: 4,
  };

  const mockLoadSession = async (sId) => ({
    id: sId,
    title: 'Đề thi fallback',
    status: 'generated',
    subject: 'Toán',
    grade: 12,
    config: { n_versions: 1 },
    source_questions: [{ id: 'sq1', question_no: 1 }],
    exam_versions: [{ version_index: 1, questions: [fallbackVariant] }],
  });

  const mockRegenerate = async () => {
    const replacement = {
    question_id: 'var-q1-fresh',
    regenerated_from_id: 'var-q1-fallback',
    status: 'pending_review',
    content: 'Biến thể sinh lại thành công hợp lệ',
    options: ['10', '20', '30', '40'],
    correct_key: 'B',
    solution_md: 'Lời giải mới không fallback.',
    };
    Object.assign(fallbackVariant, replacement, { id: replacement.question_id, is_fallback: false });
    return replacement;
  };

  const harness = renderStage3Page('session-fallback-reset', {
    loadSession: mockLoadSession,
    regenerateQuestionFn: mockRegenerate,
  });

  await harness.render();

  // Ban đầu có badge fallback
  assert.ok(harness.container.textContent.includes('Không tạo được biến thể hợp lệ; đã giữ nguyên câu hỏi gốc'));

  // Mở modal và bấm "Tạo lại"

  await openReviewActions(harness);

  const dialog = harness.container.querySelector('[role="dialog"]');
  const regenBtn = dialog.querySelector('[data-review-regenerate="true"]');
  await act(async () => {
    regenBtn.click();
  });
    await confirmInspection(harness);

  // Sau khi tạo lại thành công: badge fallback không còn tồn tại trên modal
  assert.equal(
    harness.container.textContent.includes('Không tạo được biến thể hợp lệ; đã giữ nguyên câu hỏi gốc'),
    false,
    'Modal không được còn badge fallback khi biến thể mới đã sinh thành công',
  );

  // Đóng modal để kiểm tra trực tiếp question card ngoài giao diện chính

  assert.equal(harness.container.querySelector('[role="dialog"]'), null, 'Modal đã được đóng');

  // Question card ngoài giao diện chính cũng phải xóa sạch badge fallback
  assert.equal(
    harness.container.textContent.includes('Không tạo được biến thể hợp lệ; đã giữ nguyên câu hỏi gốc'),
    false,
    'Question card trên trang cũng không được còn badge fallback sau khi tạo lại thành công',
  );

  await harness.unmount();
});

test('Stage3ReviewPage: Idempotency-Key được sinh và giữ nguyên khi retry accept/reject', async () => {
  const sampleVariant = {
    id: 'var-idem-1',
    question_no: 1,
    content: 'Câu hỏi idempotency',
    options: { A: '1', B: '2', C: '3', D: '4' },
    correct_key: 'A',
    solution_md: 'Lời giải',
    status: 'pending_review',
  };

  const mockLoadSession = async (sId) => ({
    id: sId,
    title: 'Đề thi test idempotency',
    status: 'generated',
    subject: 'Toán',
    grade: 12,
    config: { n_versions: 1 },
    source_questions: [{ id: 'sq1', question_no: 1 }],
    exam_versions: [{ version_index: 1, questions: [sampleVariant] }],
  });

  let acceptAttempts = 0;
  const capturedKeys = [];
  const mockAccept = async (sId, qId, key) => {
    capturedKeys.push(key);
    acceptAttempts += 1;
    if (acceptAttempts === 1) {
      throw new Error('Mạng bị chập chờn timeout');
    }
    return { question_id: qId, status: 'approved' };
  };

  const harness = renderStage3Page('session-idem-test', {
    loadSession: mockLoadSession,
    acceptQuestionFn: mockAccept,
  });

  await harness.render();



  const approveBtn = harness.container.querySelector('[data-review-inline-approve]');

  // Lần 1: Lỗi mạng (unknown)
  await act(async () => {
    approveBtn.click();
  });

  assert.equal(capturedKeys.length, 2);
  assert.equal(capturedKeys[0], capturedKeys[1], 'Recovery replays the same operation key');
  const firstKey = capturedKeys[0];
  assert.ok(firstKey, 'Idempotency-Key phải được sinh ra');

  // Lần 2: Bấm lại khi candidate đang unknown -> chặn duplicate POST
  await act(async () => {
    approveBtn.click();
  });

  assert.equal(capturedKeys.length, 2, 'User cannot create another operation while recovery remains unresolved');

  await harness.unmount();
});

test('Stage3ReviewPage: Chặn stale response của phiên cũ khi chuyển sang phiên mới', async () => {
  let resolveRegenA = null;
  const mockRegenerateA = () =>
    new Promise((resolve) => {
      resolveRegenA = resolve;
    });

  const sessionA = {
    id: 'session-A',
    title: 'Đề thi A',
    status: 'generated',
    subject: 'Toán',
    grade: 12,
    config: { n_versions: 1 },
    source_questions: [{ id: 'sq1', question_no: 1 }],
    exam_versions: [
      {
        version_index: 1,
        questions: [{ id: 'var-A1', question_no: 1, content: 'Đề câu A1', options: { A: '1' }, status: 'pending_review' }],
      },
    ],
  };

  const sessionB = {
    id: 'session-B',
    title: 'Đề thi B',
    status: 'generated',
    subject: 'Toán',
    grade: 12,
    config: { n_versions: 1 },
    source_questions: [{ id: 'sq1', question_no: 1 }],
    exam_versions: [
      {
        version_index: 1,
        questions: [{ id: 'var-B1', question_no: 1, content: 'Đề câu B1', options: { A: '9' }, status: 'pending_review' }],
      },
    ],
  };

  const mockLoadSession = async (sId) => (sId === 'session-A' ? sessionA : sessionB);

  const harness = renderStage3Page('session-A', {
    loadSession: mockLoadSession,
    regenerateQuestionFn: mockRegenerateA,
  });

  await harness.render();

  // Mở modal trên session A và bấm Tạo lại

  await openReviewActions(harness);

  const dialog = harness.container.querySelector('[role="dialog"]');
  const regenBtn = dialog.querySelector('[data-review-regenerate="true"]');
  await act(async () => {
    regenBtn.click();
  });
    await confirmInspection(harness);

  // Chuyển sang session B trong lúc request của A chưa xong
  await harness.navigate('session-B');

  // Bây giờ response của A mới trả về
  await act(async () => {
    resolveRegenA({
      question_id: 'var-A-new',
      status: 'pending_review',
      content: 'NỘI DUNG MỚI CỦA PHIÊN A',
      options: ['1', '2'],
    });
  });

  // Đảm bảo dữ liệu session B không bị ghi đè bởi response của A
  assert.equal(
    harness.container.textContent.includes('NỘI DUNG MỚI CỦA PHIÊN A'),
    false,
    'Response của phiên cũ không được cập nhật vào phiên mới',
  );

  await harness.unmount();
});

test('F01: Stage3ReviewPage tự động reset activeVersionTab về 1 khi chuyển sang phiên có ít mã đề hơn', async () => {
  const sessionA = {
    id: 'session-multi-version',
    status: 'generated',
    config: { n_versions: 3 },
    source_questions: [{ id: 'sq1', question_no: 1 }],
    exam_versions: [
      {
        version_index: 1,
        code: '101',
        questions: [{ id: 'var-1-1', question_no: 1, content: 'Biến thể v1 câu 1', options: { A: '1' }, status: 'pending_review' }],
      },
      {
        version_index: 2,
        code: '102',
        questions: [{ id: 'var-2-1', question_no: 1, content: 'Biến thể v2 câu 1', options: { A: '2' }, status: 'pending_review' }],
      },
      {
        version_index: 3,
        code: '103',
        questions: [{ id: 'var-3-1', question_no: 1, content: 'Biến thể v3 câu 1', options: { A: '3' }, status: 'pending_review' }],
      },
    ],
  };

  const sessionB = {
    id: 'session-single-version',
    status: 'generated',
    config: { n_versions: 1 },
    source_questions: [{ id: 'sq1', question_no: 1 }],
    exam_versions: [
      {
        version_index: 1,
        code: '101',
        questions: [{ id: 'var-b-1', question_no: 1, content: 'Biến thể duy nhất của B', options: { A: '9' }, status: 'pending_review' }],
      },
    ],
  };

  const mockLoad = async (id) => {
    return id === 'session-multi-version' ? sessionA : sessionB;
  };

  const harness = renderStage3Page('session-multi-version', { loadSession: mockLoad });
  await harness.render();

  // Bấm chọn tab mã đề 3
  const tabButtons = Array.from(harness.container.querySelectorAll('button')).filter((b) =>
    b.textContent.includes('Đề 3'),
  );
  assert.ok(tabButtons.length > 0, 'Phải có tab Mã đề #103');
  await act(async () => {
    tabButtons[0].click();
  });

  assert.ok(harness.container.textContent.includes('Biến thể v3 câu 1'));

  // Điều hướng sang session B (chỉ có 1 mã đề)
  await harness.navigate('session-single-version');

  // activeVersionTab phải tự động đưa về 1, hiển thị biến thể của B mà không báo missing
  assert.ok(harness.container.textContent.includes('Biến thể duy nhất của B'));
  assert.equal(harness.container.textContent.includes('Chưa tạo câu hỏi cho mã đề này'), false);

  await harness.unmount();
});

test('F02: Khi API rejectAndRegenerate trả solution_md null, biến thể mới không được kế thừa solution_md của câu cũ bị từ chối', async () => {
  const initialSession = {
    id: 'session-solution-fallback',
    status: 'generated',
    config: { n_versions: 1 },
    source_questions: [{ id: 'sq1', question_no: 1 }],
    exam_versions: [
      {
        version_index: 1,
        code: '101',
        questions: [
          {
            id: 'var-old',
            question_no: 1,
            content: 'Nội dung câu cũ',
            solution_md: 'LỜI GIẢI CÂU CŨ BỊ TỪ CHỐI',
            options: { A: 'A', B: 'B' },
            correct_key: 'A',
            status: 'pending_review',
          },
        ],
      },
    ],
  };

  const mockRegen = async () => {
    const replacement = {
    question_id: 'var-new-no-solution',
    status: 'pending_review',
    content: 'Nội dung câu mới sinh lại',
    options: ['X', 'Y'],
    correct_key: 'X',
    solution_md: null,
    solution: null,
    };
    Object.assign(initialSession.exam_versions[0].questions[0], replacement, { id: replacement.question_id, is_fallback: false });
    return replacement;
  };

  const harness = renderStage3Page('session-solution-fallback', {
    loadSession: async () => initialSession,
    regenerateQuestionFn: mockRegen,
  });
  await harness.render();

  // Mở dialog dùng chung qua thao tác Tạo lại và hủy xác nhận

  await openReviewActions(harness);

  const dialog = harness.container.querySelector('[role="dialog"]');
  assert.ok(harness.container.textContent.includes('LỜI GIẢI CÂU CŨ BỊ TỪ CHỐI'));

  // Bấm Tạo lại
  const regenBtn = dialog.querySelector('[data-review-regenerate="true"]');
  await act(async () => {
    regenBtn.click();
  });
    await confirmInspection(harness);

  // Sau khi tạo lại thành công với solution_md = null:
  // Modal phải hiển thị nội dung câu mới, và KHÔNG ĐƯỢC chứa lời giải cũ!
  assert.ok(harness.container.textContent.includes('Nội dung câu mới sinh lại'));
  assert.equal(
    harness.container.textContent.includes('LỜI GIẢI CÂU CŨ BỊ TỪ CHỐI'),
    false,
    'Tuyệt đối không được lấy lại solution_md của câu cũ khi API trả null',
  );

  await harness.unmount();
});

test('PR #54 Contract: Initial load dựng đúng ma trận câu hỏi và ứng viên từ GET /review/snapshot', async () => {
  const pr54Snapshot = {
    session_id: 'sess-snap-contract-1',
    session_status: 'generated',
    read_only: false,
    confirmation_id: 'conf-uuid-1',
    job_snapshot_id: 'job-uuid-1',
    confirmed_source_hash: 'hash-abc',
    freshness_token: 'token-xyz-1',
    progress: {
      expected_slots: 4,
      current_slots: 4,
      approved_slots: 0,
      missing_slots: 0,
      ready: false,
    },
    sources: [
      {
        source_question_id: 'src-q-1',
        question_no: 1,
        source_revision_id: 'rev-1',
        content: 'Nguồn 1: Tìm đạo hàm $y = x^3$',
        options: ['3x^2', 'x^2', '3x', '0'],
        correct_key: 'A',
        solution_md: 'Đạo hàm là $3x^2$.',
      },
      {
        source_question_id: 'src-q-2',
        question_no: 2,
        source_revision_id: 'rev-2',
        content: 'Nguồn 2: Tính tích phân $\\int_0^1 x dx$',
        options: ['1/2', '1', '2', '0'],
        correct_key: 'A',
        solution_md: 'Tích phân là $1/2$.',
      },
    ],
    versions: [
      {
        version_index: 1,
        version_code: '101',
        version_id: 'v-101',
        slots: [
          {
            source_question_id: 'src-q-1',
            question_no: 1,
            candidate: {
              candidate_id: 'cand-101-q1',
              status: 'pending_review',
              content: 'Biến thể 101-1: Tìm đạo hàm $y = 4x^3$',
              options: ['12x^2', '4x^2', '12x', '0'],
              correct_key: 'A',
              solution_md: 'Đạo hàm là $12x^2$.',
              has_warning: false,
              validation_report: { is_valid: true },
              validation_source: 'version_question',
              origin: 'ai_generated',
              is_reverted: false,
              updated_at: '2026-11-14T10:00:00Z',
            },
          },
          {
            source_question_id: 'src-q-2',
            question_no: 2,
            candidate: {
              candidate_id: 'cand-101-q2',
              status: 'pending_review',
              content: 'Biến thể 101-2: Tính tích phân $\\int_0^2 x dx$',
              options: ['1', '2', '3', '4'],
              correct_key: 'B',
              solution_md: 'Tích phân bằng 2.',
              has_warning: false,
              validation_report: { is_valid: true },
              validation_source: 'version_question',
              origin: 'ai_generated',
              is_reverted: false,
              updated_at: '2026-11-14T10:00:00Z',
            },
          },
        ],
      },
      {
        version_index: 2,
        version_code: '102',
        version_id: 'v-102',
        slots: [
          {
            source_question_id: 'src-q-1',
            question_no: 1,
            candidate: {
              candidate_id: 'cand-102-q1',
              status: 'pending_review',
              content: 'Biến thể 102-1: Tìm đạo hàm $y = 5x^3$',
              options: ['15x^2', '5x^2', '15x', '0'],
              correct_key: 'A',
              solution_md: 'Đạo hàm là $15x^2$.',
              has_warning: false,
              validation_report: { is_valid: true },
              validation_source: 'version_question',
              origin: 'ai_generated',
              is_reverted: false,
              updated_at: '2026-11-14T10:00:00Z',
            },
          },
          {
            source_question_id: 'src-q-2',
            question_no: 2,
            candidate: {
              candidate_id: 'cand-102-q2',
              status: 'pending_review',
              content: 'Biến thể 102-2: Tính tích phân $\\int_0^3 x dx$',
              options: ['9/2', '9', '3', '1'],
              correct_key: 'A',
              solution_md: 'Tích phân bằng $9/2$.',
              has_warning: false,
              validation_report: { is_valid: true },
              validation_source: 'version_question',
              origin: 'ai_generated',
              is_reverted: false,
              updated_at: '2026-11-14T10:00:00Z',
            },
          },
        ],
      },
    ],
  };

  const harness = renderStage3Page('sess-snap-contract-1', {
    loadSession: async () => pr54Snapshot,
  });
  await harness.render();

  const text = harness.container.textContent;
  // Tab mã đề
  assert.ok(text.includes('Mã đề #101'));
  assert.ok(text.includes('Mã đề #102'));

  // Nội dung ứng viên của Mã đề #101
  assert.ok(text.includes('Biến thể 101-1: Tìm đạo hàm'));
  assert.equal(text.includes('Biến thể 101-2: Tính tích phân'), false, 'Chỉ hiện biến thể đang chọn');
  assert.ok(text.includes('12x^2'));
  assert.equal(harness.container.querySelector('[data-review-inspect]'), null);
  assert.ok(harness.container.querySelector('[data-review-variant]').textContent.includes('Đạo hàm là'));
  await act(async () => harness.container.querySelector('[data-review-nav-q="2"]').click());
  assert.ok(harness.container.textContent.includes('Biến thể 101-2: Tính tích phân'));

  // Tiến độ ban đầu
  assert.ok(text.includes('Đã duyệt 0/4 câu'));

  await harness.unmount();
});

test('PR #54 Contract: Approved state hiển thị đúng trạng thái đã duyệt và gọi acceptQuestion với candidate.candidate_id', async () => {
  const pr54SnapshotWithApproved = {
    session_id: 'sess-snap-contract-2',
    session_status: 'generated',
    read_only: false,
    sources: [
      {
        source_question_id: 'src-q-1',
        question_no: 1,
        content: 'Nguồn 1',
        options: ['A', 'B', 'C', 'D'],
        correct_key: 'A',
      },
      {
        source_question_id: 'src-q-2',
        question_no: 2,
        content: 'Nguồn 2',
        options: ['A', 'B', 'C', 'D'],
        correct_key: 'B',
      },
    ],
    versions: [
      {
        version_index: 1,
        version_code: '101',
        slots: [
          {
            source_question_id: 'src-q-1',
            question_no: 1,
            candidate: {
              candidate_id: 'cand-uuid-approved-1',
              status: 'approved',
              content: 'Biến thể 1 đã duyệt',
              options: ['A1', 'B1', 'C1', 'D1'],
              correct_key: 'A',
              solution_md: 'Lời giải 1',
              has_warning: false,
            },
          },
          {
            source_question_id: 'src-q-2',
            question_no: 2,
            candidate: {
              candidate_id: 'cand-uuid-pending-2',
              status: 'pending_review',
              content: 'Biến thể 2 chưa duyệt',
              options: ['A2', 'B2', 'C2', 'D2'],
              correct_key: 'B',
              solution_md: 'Lời giải 2',
              has_warning: false,
            },
          },
        ],
      },
    ],
  };

  const acceptCalls = [];
  const mockAccept = async (sId, qId, idempotencyKey) => {
    pr54SnapshotWithApproved.versions[0].slots[1].candidate.status = 'approved';
    acceptCalls.push({ sId, qId, idempotencyKey });
    return { session_id: sId, question_id: qId, status: 'approved', is_current: true };
  };

  const harness = renderStage3Page('sess-snap-contract-2', {
    loadSession: async () => pr54SnapshotWithApproved,
    acceptQuestionFn: mockAccept,
  });
  await harness.render();

  // Slot 1 đã duyệt sẵn -> progress là 1/2 câu
  assert.ok(harness.container.textContent.includes('Đã duyệt 1/2 câu'));

  // Mở modal kiểm tra đáp án của câu 2
  await act(async () => harness.container.querySelector('[data-review-nav-q="2"]').click());
  const inspectButtons = harness.container.querySelectorAll('[data-review-card-regenerate]');
  assert.equal(inspectButtons.length, 1);
  await openReviewActions(harness);

  const dialog = harness.container.querySelector('[role="dialog"]');
  assert.ok(harness.container.textContent.includes('Biến thể 2 chưa duyệt'));

  // Bấm "Duyệt biến thể"
  const approveBtn = dialog.querySelector('[data-review-approve="true"]');
  await act(async () => {
    approveBtn.click();
  });

  // Xác nhận gọi accept với đúng candidate.candidate_id
  assert.equal(acceptCalls.length, 1);
  assert.equal(acceptCalls[0].sId, 'sess-snap-contract-2');
  assert.equal(acceptCalls[0].qId, 'cand-uuid-pending-2');
  assert.ok(acceptCalls[0].idempotencyKey);

  // Tiến độ cập nhật lên 2/2 câu
  assert.ok(harness.container.textContent.includes('Đã duyệt 2/2 câu'));

  await harness.unmount();
});

test('PR #54 Contract: Replacement sau khi regenerate gọi reject với candidate.candidate_id và refetch snapshot', async () => {
  let loadCallCount = 0;
  const initialSnapshot = {
    session_id: 'sess-snap-contract-3',
    session_status: 'generated',
    sources: [
      {
        source_question_id: 'src-q-1',
        question_no: 1,
        content: 'Nguồn 1',
        options: ['A', 'B', 'C', 'D'],
        correct_key: 'A',
      },
    ],
    versions: [
      {
        version_index: 1,
        version_code: '101',
        slots: [
          {
            source_question_id: 'src-q-1',
            question_no: 1,
            candidate: {
              candidate_id: 'cand-uuid-original',
              status: 'pending_review',
              content: 'Nội dung ban đầu của ứng viên',
              options: ['A1', 'B1', 'C1', 'D1'],
              correct_key: 'A',
              solution_md: 'Lời giải ban đầu',
              has_warning: false,
            },
          },
        ],
      },
    ],
  };

  const refreshedSnapshot = {
    ...initialSnapshot,
    freshness_token: 'token-after-regen',
    versions: [
      {
        version_index: 1,
        version_code: '101',
        slots: [
          {
            source_question_id: 'src-q-1',
            question_no: 1,
            candidate: {
              candidate_id: 'cand-uuid-replacement',
              status: 'pending_review',
              content: 'Nội dung ứng viên thay thế từ snapshot sau regenerate',
              options: ['X', 'Y', 'Z', 'T'],
              correct_key: 'C',
              solution_md: 'Lời giải ứng viên thay thế',
              has_warning: false,
              origin: 'regenerated',
            },
          },
        ],
      },
    ],
  };

  const mockLoadSession = async () => {
    loadCallCount++;
    return loadCallCount === 1 ? initialSnapshot : refreshedSnapshot;
  };

  const rejectCalls = [];
  const mockReject = async (sId, qId, idempotencyKey) => {
    rejectCalls.push({ sId, qId, idempotencyKey });
    return {
      question_id: 'cand-uuid-replacement',
      regenerated_from_id: qId,
      status: 'pending_review',
      content: 'Nội dung ứng viên thay thế từ snapshot sau regenerate',
      options: ['X', 'Y', 'Z', 'T'],
      correct_key: 'C',
      solution_md: 'Lời giải ứng viên thay thế',
    };
  };

  const harness = renderStage3Page('sess-snap-contract-3', {
    loadSession: mockLoadSession,
    regenerateQuestionFn: mockReject,
  });
  await harness.render();

  assert.ok(harness.container.textContent.includes('Nội dung ban đầu của ứng viên'));

  // Mở modal

  await openReviewActions(harness);

  // Bấm Tạo lại
  const dialog = harness.container.querySelector('[role="dialog"]');
  const regenBtn = dialog.querySelector('[data-review-regenerate="true"]');
  await act(async () => {
    regenBtn.click();
  });
    await confirmInspection(harness);

  // Xác nhận gọi reject với đúng candidate.candidate_id ('cand-uuid-original')
  assert.equal(rejectCalls.length, 1);
  assert.equal(rejectCalls[0].sId, 'sess-snap-contract-3');
  assert.equal(rejectCalls[0].qId, 'cand-uuid-original');

  // Xác nhận loadSession được refetch
  assert.ok(loadCallCount >= 2, 'Phải tự động refetch snapshot sau khi regenerate');

  // Modal và màn hình hiển thị ứng viên thay thế
  assert.ok(harness.container.textContent.includes('Nội dung ứng viên thay thế từ snapshot sau regenerate'));
  assert.ok(harness.container.querySelector('[data-review-variant]').textContent.includes('Đáp án'));

  await harness.unmount();
});

test('PR #54 Contract: Missing slot (candidate: null) hiển thị trạng thái chưa sinh, không tính vào approvedCount', async () => {
  const pr54PartialSnapshot = {
    session_id: 'sess-snap-contract-4',
    session_status: 'partial_generated',
    read_only: true,
    progress: {
      expected_slots: 2,
      current_slots: 1,
      approved_slots: 1,
      missing_slots: 1,
      ready: false,
    },
    sources: [
      {
        source_question_id: 'src-q-1',
        question_no: 1,
        content: 'Nguồn 1: Phương trình bậc 2',
        options: ['1', '2', '3', '4'],
        correct_key: 'A',
      },
      {
        source_question_id: 'src-q-2',
        question_no: 2,
        content: 'Nguồn 2: Hình không gian Oxyz',
        options: ['A', 'B', 'C', 'D'],
        correct_key: 'B',
      },
    ],
    versions: [
      {
        version_index: 1,
        version_code: '101',
        slots: [
          {
            source_question_id: 'src-q-1',
            question_no: 1,
            candidate: {
              candidate_id: 'cand-uuid-slot-1',
              status: 'approved',
              content: 'Biến thể câu 1 đã sinh xong và được duyệt',
              options: ['1', '2', '3', '4'],
              correct_key: 'A',
              solution_md: 'Lời giải câu 1',
              has_warning: false,
            },
          },
          {
            source_question_id: 'src-q-2',
            question_no: 2,
            candidate: null, // missing slot! Chưa sinh thành công
          },
        ],
      },
    ],
  };

  const harness = renderStage3Page('sess-snap-contract-4', {
    loadSession: async () => pr54PartialSnapshot,
  });
  await harness.render();

  const text = harness.container.textContent;

  // 1. Câu 1 hiển thị bình thường với badge Đã duyệt
  assert.ok(text.includes('Biến thể câu 1 đã sinh xong và được duyệt'));

  // 2. Chọn Câu 2 (candidate: null), vẫn giữ nguồn và đường phục hồi cấp phiên.
  await act(async () => harness.container.querySelector('[data-review-nav-q="2"]').click());
  assert.ok(
    harness.container.textContent.includes('Câu 2 (Mã đề #101) — Chưa được sinh thành công'),
    'candidate: null phải hiển thị trạng thái Chưa được sinh thành công'
  );
  const retryBtn = Array.from(harness.container.querySelectorAll('button')).find(
    (b) => b.textContent.includes('Sinh bổ sung các câu còn thiếu')
  );
  assert.ok(retryBtn, 'Missing slot phải có đường sinh bổ sung');

  // 3. Approved count: chỉ tính 1/2 câu (slot missing KHÔNG ĐƯỢC tính vào approvedCount)
  assert.ok(text.includes('Đã duyệt 1/2 câu'), 'Missing slot tuyệt đối không được tính là approved');

  // 4. Nút Xem trước bộ đề bị disabled
  const finalizeBtn = harness.container.querySelector('[data-review-finalize="true"]');
  assert.equal(
    finalizeBtn.getAttribute('disabled') !== null,
    true,
    'Nút Xem trước bộ đề phải bị vô hiệu hóa khi còn missing slot'
  );

  await harness.unmount();
});

test('W4-MVP-10: Deep-link Stage 3 khi phiên ở trạng thái approved/exported khóa thao tác duyệt/tạo lại và điều hướng tới Export', async () => {
  for (const status of ['approved', 'exported']) {
    let acceptCalls = 0;
    let regenerateCalls = 0;
    let retryCalls = 0;

    const harness = renderStage3Page('sess-locked-s3', {
      loadSession: async () => ({
        session_id: 'sess-locked-s3',
        session_status: status,
        title: 'Đề đã phê duyệt',
        sources: [{ source_question_id: 'src-1', question_no: 1, content: 'Câu nguồn 1', options: ['1', '2', '3', '4'], correct_key: 'A' }],
        versions: [
          {
            version_index: 1,
            version_code: '101',
            slots: [
              {
                source_question_id: 'src-1',
                question_no: 1,
                candidate: {
                  candidate_id: 'cand-1',
                  content: 'Câu 1 đã khóa',
                  options: ['1', '2', '3', '4'],
                  correct_key: 'A',
                  solution_md: 'Lời giải',
                  status: 'pending_review',
                },
              },
            ],
          },
        ],
      }),
      acceptQuestionFn: async () => { acceptCalls += 1; },
      regenerateQuestionFn: async () => { regenerateCalls += 1; },
      retryGen: async () => { retryCalls += 1; },
    });

    await harness.render();
    assert.ok(harness.container.querySelector('[data-testid="stage3-banner-locked"]'));
    assert.doesNotMatch(harness.container.textContent, /Về Tổng quan/);
    assert.match(harness.container.textContent, /khóa nội dung vĩnh viễn/);

    assert.equal(harness.container.querySelector('[data-review-inspect]'), null);
    assert.equal(reviewActionOpener(harness), null);
    const regenBtn = harness.container.querySelector('[data-review-regenerate="true"]');
    const approveBtn = harness.container.querySelector('[data-review-approve="true"]');
    assert.equal(regenBtn, null, 'Ẩn tạo lại khi đã khóa');
    assert.equal(approveBtn, null, 'Ẩn duyệt khi đã khóa');
    assert.equal(regenerateCalls, 0);
    assert.equal(acceptCalls, 0);
    assert.equal(retryCalls, 0);

    const exportBtn = harness.container.querySelector('[data-testid="stage3-btn-goto-export"]');
    assert.ok(exportBtn);
    await act(async () => {
      exportBtn.click();
    });
    assert.equal(harness.getLocation(), '/session/sess-locked-s3/export');

    await harness.unmount();
  }
});

test('F01: Deep-link Stage 3 nhận HTTP 423 ERR_SESSION_LOCKED xác nhận qua getSessionDetail và mở đường tới Export cho approved/exported', async () => {
  for (const status of ['approved', 'exported']) {
    let detailCalls = 0;
    const err423 = Object.assign(new Error('Request failed with status code 423'), {
      response: {
        status: 423,
        data: {
          error_code: 'ERR_SESSION_LOCKED',
          detail: 'Phiên đề đã được phê duyệt và khóa bất biến vĩnh viễn',
        },
      },
    });

    const harness = renderStage3Page('sess-locked-423', {
      loadSession: async () => {
        throw err423;
      },
      loadSessionDetail: async (id) => {
        detailCalls += 1;
        return {
          id,
          status,
          title: `Đề đã khóa (${status})`,
          subject: 'Toán',
          grade: 12,
          source_questions: [],
          exam_versions: [],
        };
      },
    });

    await harness.render();
    assert.equal(detailCalls, 1);
    assert.equal(harness.container.textContent.includes('Không thể tải đề thi'), false);
    assert.ok(harness.container.querySelector('[data-testid="stage3-banner-locked"]'));
    assert.doesNotMatch(harness.container.textContent, /Về Tổng quan/);
    assert.match(harness.container.textContent, /khóa nội dung vĩnh viễn/);
    assert.match(harness.container.textContent, new RegExp(`Đề đã khóa \\(${status}\\)`));
    assert.equal(reviewActionOpener(harness), null);

    const exportBtn = harness.container.querySelector('[data-testid="stage3-btn-goto-export"]');
    assert.ok(exportBtn);
    await act(async () => {
      exportBtn.click();
    });
    assert.equal(harness.getLocation(), '/session/sess-locked-423/export');

    await harness.unmount();
  }
});

test('F01: Khi review/snapshot trả 423 nhưng getSessionDetail lỗi hoặc không phải approved/exported thì fallback về màn lỗi an toàn', async () => {
  const err423 = {
    response: {
      status: 423,
      data: {
        error_code: 'ERR_SESSION_LOCKED',
        detail: 'Phiên đề đã được phê duyệt và khóa bất biến vĩnh viễn',
      },
    },
  };

  for (const loadSessionDetail of [
    async () => {
      throw new Error('Không thể đọc chi tiết phiên');
    },
    async (id) => ({
      id,
      status: 'generated',
      title: 'Trạng thái lệch',
      source_questions: [],
      exam_versions: [],
    }),
  ]) {
    const harness = renderStage3Page('sess-423-fallback', {
      loadSession: async () => {
        throw err423;
      },
      loadSessionDetail,
    });

    await harness.render();
    assert.equal(harness.container.querySelector('[data-testid="stage3-banner-locked"]'), null);
    assert.equal(harness.container.querySelector('[data-testid="stage3-btn-goto-export"]'), null);
    assert.match(harness.container.textContent, /Không thể tải đề thi/);

    await harness.unmount();
  }
});

test('F01: Response 423/getSessionDetail chậm của phiên A không ghi đè trạng thái khóa lên phiên B', async () => {
  let resolveDetailA;
  const detailAPromise = new Promise((resolve) => {
    resolveDetailA = resolve;
  });

  const harness = renderStage3Page('sess-A-423', {
    loadSession: async (id) => {
      if (id === 'sess-A-423') {
        throw {
          response: {
            status: 423,
            data: { error_code: 'ERR_SESSION_LOCKED', detail: 'Locked' },
          },
        };
      }
      return {
        session_id: 'sess-B-active',
        session_status: 'generated',
        title: 'Phiên B đang duyệt',
        sources: [{ source_question_id: 'src-b1', question_no: 1, content: 'Câu nguồn B', options: ['1', '2', '3', '4'], correct_key: 'A' }],
        versions: [
          {
            version_index: 1,
            version_code: '101',
            slots: [
              {
                source_question_id: 'src-b1',
                question_no: 1,
                candidate: {
                  candidate_id: 'cand-b1',
                  content: 'Biến thể phiên B',
                  options: ['1', '2', '3', '4'],
                  correct_key: 'A',
                  solution_md: 'Lời giải B',
                  status: 'pending_review',
                },
              },
            ],
          },
        ],
      };
    },
    loadSessionDetail: async (id) => {
      if (id === 'sess-A-423') {
        return await detailAPromise;
      }
      return { id, status: 'generated' };
    },
  });

  await harness.render();
  await harness.navigate('sess-B-active');

  await act(async () => {
    resolveDetailA({
      id: 'sess-A-423',
      status: 'approved',
      title: 'Phiên A đã khóa',
      source_questions: [],
      exam_versions: [],
    });
    await detailAPromise;
  });

  assert.equal(harness.container.querySelector('[data-testid="stage3-banner-locked"]'), null);
  assert.match(harness.container.textContent, /Biến thể phiên B/);

  await harness.unmount();
});

test('R78-02: warning indicators and all question positions stay reachable across versions', async () => {
  const flags = [
    { has_warning: true }, { status: 'needs_review' }, { status: 'warning' },
    { validation_report: { is_valid: false } }, { is_fallback: true },
    { source_fallback: true }, { warning_flag: 'fallback' }, { attempts: 4 },
    { warning_flag: 'validation_warning' }, { warning_message: 'Check answer' },
    {}, { attempts: 4, is_fallback: false },
  ];
  const session = {
    id: 'warning-rules', status: 'generated', config: { n_versions: 2 },
    source_questions: Array.from({ length: 13 }, (_, i) => ({ question_no: i + 1 })),
    exam_versions: [
      { version_index: 1, questions: flags.map((flag, i) => ({
        id: `variant-${i}`, question_no: i + 1, content: `Content ${i + 1}`,
        options: { A: '1' }, correct_key: 'A', ...flag,
      })) },
      { version_index: 2, questions: [{ question_no: 1, content: 'Second version warning', has_warning: true }] },
    ],
  };
  const harness = renderStage3Page(session.id, { loadSession: async () => session });
  const buttons = () => Array.from(harness.container.querySelectorAll('button'));
  const cards = () => Array.from(harness.container.querySelectorAll('div')).filter(el => el.id?.startsWith('review-1-'));
  try {
    await harness.render();
    assert.equal(cards().length, 1, 'Workspace chỉ hiển thị một cặp');
    assert.equal(buttons().filter(b => b.getAttribute('data-review-nav-q')).length, 13);
    for (let i = 1; i <= 13; i++) {
      const nav = harness.container.querySelector(`[data-review-nav-q="${i}"]`);
      const status = i <= 10 ? 'Có cảnh báo' : i === 13 ? 'Thiếu câu' : 'Chờ duyệt';
      assert.equal(nav.getAttribute('aria-label'), `Câu ${i}: ${status}`);
      await act(async () => nav.click());
      assert.ok(harness.container.querySelector(`#review-1-${i}`));
      assert.equal(cards().length, 1);
    }
    await act(async () => harness.container.querySelector('[data-review-nav-q="9"]').click());
    assert.match(harness.container.querySelector('#review-1-9').textContent, /Có cảnh báo/);
    await act(async () => { buttons().find(b => b.textContent.startsWith('Đề 2')).click(); });
    assert.equal(Array.from(harness.container.querySelectorAll('div')).filter(el => el.id?.startsWith('review-2-')).length, 1);
    assert.match(harness.container.querySelector('#review-2-9').textContent, /Chưa được sinh thành công/);
    await act(async () => harness.container.querySelector('[data-review-nav-q="1"]').click());
    assert.match(harness.container.querySelector('#review-2-1').textContent, /Second version warning/);
    assert.equal(harness.container.querySelector('[data-review-nav-q="1"]').getAttribute('aria-label'), 'Câu 1: Có cảnh báo');
  } finally { await harness.unmount(); }
});

test('R78-02: accept reconciled closes inspection and keeps the approved pair readable', async () => {
  let approved = false;
  const harness = renderStage3Page('pinned-filter', {
    loadSession: async () => ({ id: 'pinned-filter', status: approved ? 'reviewed' : 'generated', progress: { ready: approved }, config: { n_versions: 1 },
      source_questions: [{ question_no: 1 }], exam_versions: [{ version_index: 1,
        questions: [{ id: 'pinned-candidate', status: approved ? 'approved' : 'pending_review', question_no: 1, content: 'Pinned content',
          options: { A: '1' }, correct_key: 'A', solution_md: 'Solution' }],
      }],
    }),
    acceptQuestionFn: async () => { approved = true; return { question_id: 'pinned-candidate', status: 'approved', is_current: true }; },
  });
  try {
    await harness.render();
    await openReviewActions(harness);
    await act(async () => { harness.container.querySelector('[data-review-approve="true"]').click(); });
    assert.equal(harness.container.querySelector('[role="dialog"]'), null);
    assert.ok(harness.container.querySelector('#review-1-1'), 'Cặp cuối vẫn đọc được sau khi duyệt đủ');
    assert.equal(harness.container.querySelector('[data-review-nav-q="1"]').getAttribute('aria-label'), 'Câu 1: Đã duyệt');
    assert.equal(harness.container.querySelector('[data-review-finalize]').getAttribute('disabled'), null);
  } finally { await harness.unmount(); }
});

test('UX-08 & Identity: Revert button requires confirmation_id and job_snapshot_id, and mutation is blocked without authoritative ID', async () => {
  const revertCalls = [];
  const mockRevertFn = async (sid, qid, key) => {
    revertCalls.push({ sid, qid, key });
    return { question_id: 'cand-rev-1', status: 'pending_review', is_reverted: true, is_current: true };
  };

  // 1. Session WITH confirmation_id and job_snapshot_id
  const harness = renderStage3Page('sess-revert-test', {
    loadSession: async () => ({
      id: 'sess-revert-test',
      status: 'generated',
      confirmation_id: 'conf-uuid-1',
      job_snapshot_id: 'job-uuid-1',
      config: { n_versions: 1 },
      source_questions: [{ source_question_id: 'sq-1', question_no: 1, raw_content: 'Đề gốc' }],
      exam_versions: [{
        version_index: 1,
        questions: [{
          id: 'cand-1',
          candidate_id: revertCalls.length ? 'cand-rev-1' : 'cand-1',
          is_reverted: Boolean(revertCalls.length),
          source_question_id: 'sq-1',
          question_no: 1,
          content: 'Biến thể 1',
          options: { A: '1', B: '2' },
          correct_key: 'A',
          status: 'pending_review',
        }],
      }],
    }),
    revertQuestionFn: mockRevertFn,
  });

  const originalConfirm = window.confirm;
  window.confirm = () => true;

  try {
    await harness.render();
    // Mở card câu 1
    await openReviewActions(harness);

    const revertBtn = harness.container.querySelector('[data-review-revert="true"]');
    assert.ok(revertBtn, 'Nút Khôi phục đề gốc phải xuất hiện khi có W4 snapshot metadata');

    await act(async () => {
      revertBtn.click();
    });
    await confirmInspection(harness);

    assert.equal(revertCalls.length, 1);
    assert.equal(revertCalls[0].qid, 'cand-1');

    // Sau khi revert thành công, badge phải hiển thị "Đã khôi phục đề gốc — cần duyệt lại"
    const text = harness.container.textContent;
    assert.match(text, /Đã khôi phục đề gốc — cần duyệt lại/);
  } finally {
    window.confirm = originalConfirm;
    await harness.unmount();
  }
});

test('UX-10: Deep link Stage 3 nhận HTTP 409 ERR_SHUFFLE_REQUIRED hiển thị nút chuyển sang Xem trước & Phê duyệt', async () => {
  const err409 = new Error('Shuffle required');
  err409.response = { status: 409, data: { error_code: 'ERR_SHUFFLE_REQUIRED' } };

  const harness = renderStage3Page('sess-409-test', {
    loadSession: async () => { throw err409; },
  });

  try {
    await harness.render();
    const btn = harness.container.querySelector('[data-testid="stage3-btn-goto-preview-409"]');
    assert.ok(btn, 'Phải có nút Chuyển tới Xem trước & Phê duyệt khi nhận 409');
    assert.match(btn.textContent, /Chuyển tới Xem trước & Phê duyệt/);

    await act(async () => {
      btn.click();
    });

    assert.equal(harness.getLocation(), '/session/sess-409-test/stage3/preview');
  } finally {
    await harness.unmount();
  }
});

test('F84-01-A: partial_generated with read_only: true permits retry, blocks mutations, disables finalize, and hides export CTA', async () => {
  const retryCalls = [];
  const mockLoadSession = async (sId) => ({
    id: sId,
    title: 'Đề thi Toán 12 — Sinh thiếu một phần',
    status: 'partial_generated',
    read_only: true,
    subject: 'Toán',
    grade: 12,
    config: { n_versions: 1 },
    source_questions: [
      { id: 'q1', question_no: 1, raw_content: 'Câu 1 gốc' },
      { id: 'q2', question_no: 2, raw_content: 'Câu 2 gốc' },
    ],
    exam_versions: [
      {
        version_index: 1,
        questions: [
          {
            id: 'cand-1',
            candidate_id: 'cand-1',
            question_no: 1,
            content: 'Biến thể câu 1',
            options: { A: '1', B: '2' },
            correct_key: 'A',
            status: 'approved',
            solution_md: 'Lời giải 1',
          },
        ],
      },
    ],
  });

  const mockRetryGen = async (sId) => {
    retryCalls.push(sId);
    return { ok: true };
  };

  const harness = renderStage3Page('sess-partial-f84-01', {
    loadSession: mockLoadSession,
    retryGen: mockRetryGen,
  });

  try {
    await harness.render();

    // 1. Nút sinh bổ sung tồn tại và không bị disabled
    const retryBtn = Array.from(harness.container.querySelectorAll('button')).find(
      (b) => b.textContent.includes('Sinh bổ sung các câu còn thiếu') || b.textContent.includes('Sinh bù câu này'),
    );
    assert.ok(retryBtn, 'Nút sinh bổ sung phải tồn tại trong phiên partial_generated');
    assert.equal(retryBtn.getAttribute('disabled'), null, 'Nút sinh bổ sung không được bị disabled');

    // 2. Click gọi retryGen(sessionId) đúng một lần
    await act(async () => {
      retryBtn.click();
    });
    assert.equal(retryCalls.length, 1);
    assert.equal(retryCalls[0], 'sess-partial-f84-01');

    // 3. Không có CTA Export dành cho phiên đã khóa
    assert.equal(
      harness.container.querySelector('[data-testid="stage3-btn-goto-export"]'),
      null,
      'Không được hiển thị CTA Export trong phiên partial',
    );
    assert.equal(
      harness.container.querySelector('[data-testid="stage3-banner-locked"]'),
      null,
      'Không được hiển thị banner đã khóa vĩnh viễn',
    );

    // 4. Accept/Reject/Revert bị chặn khi read_only: true
    await act(async () => {
      reviewActionOpener(harness)?.click();
    });
    assert.equal(
      harness.container.querySelector('.review-popup-actions'),
      null,
      'Không xuất hiện các nút mutation (Accept/Reject/Revert) khi read_only: true',
    );

    // 5. Finalize bị disabled
    const finalizeBtn = harness.container.querySelector('[data-review-finalize="true"]');
    assert.ok(finalizeBtn);
    assert.notEqual(finalizeBtn.getAttribute('disabled'), null, 'Nút xem trước bộ đề (finalize) phải bị disabled');
  } finally {
    await harness.unmount();
  }
});

test('F84-01-B: failed session with read_only: true is view-only, does not show export CTA or locked banner, and blocks mutations', async () => {
  const mockLoadSession = async (sId) => ({
    id: sId,
    title: 'Đề thi thất bại',
    status: 'failed',
    read_only: true,
    subject: 'Toán',
    grade: 12,
    config: { n_versions: 1 },
    source_questions: [
      { id: 'q1', question_no: 1, raw_content: 'Câu 1 gốc' },
    ],
    exam_versions: [
      {
        version_index: 1,
        questions: [
          {
            id: 'cand-f',
            candidate_id: 'cand-f',
            question_no: 1,
            content: 'Biến thể câu 1',
            options: { A: '1' },
            correct_key: 'A',
            status: 'pending_review',
          },
        ],
      },
    ],
  });

  const harness = renderStage3Page('sess-failed-f84-01', {
    loadSession: mockLoadSession,
  });

  try {
    await harness.render();

    assert.equal(harness.container.querySelector('[data-testid="stage3-banner-locked"]'), null);
    assert.equal(harness.container.querySelector('[data-testid="stage3-btn-goto-export"]'), null);

    // Mở chi tiết câu hỏi
    await act(async () => {
      reviewActionOpener(harness)?.click();
    });
    assert.equal(harness.container.querySelector('.review-popup-actions'), null);

    const finalizeBtn = harness.container.querySelector('[data-review-finalize="true"]');
    assert.ok(finalizeBtn);
    assert.notEqual(finalizeBtn.getAttribute('disabled'), null);
  } finally {
    await harness.unmount();
  }
});

test('F84-01-C: permanent lock for approved/exported sessions blocks all mutations and shows export CTA', async () => {
  const mockLoadSession = async (sId) => ({
    id: sId,
    title: 'Đề thi đã duyệt',
    status: 'approved',
    read_only: true,
    subject: 'Toán',
    grade: 12,
    config: { n_versions: 1 },
    source_questions: [{ id: 'q1', question_no: 1, raw_content: 'Câu 1 gốc' }],
    exam_versions: [{
      version_index: 1,
      questions: [{
        id: 'cand-app',
        candidate_id: 'cand-app',
        question_no: 1,
        content: 'Biến thể câu 1',
        options: { A: '1' },
        correct_key: 'A',
        status: 'approved',
      }],
    }],
  });

  const harness = renderStage3Page('sess-approved-f84-01', {
    loadSession: mockLoadSession,
  });

  try {
    await harness.render();

    const exportBtn = harness.container.querySelector('[data-testid="stage3-btn-goto-export"]');
    assert.ok(exportBtn, 'Phải có CTA Export');
    const lockedBanner = harness.container.querySelector('[data-testid="stage3-banner-locked"]');
    assert.ok(lockedBanner, 'Phải có locked banner');

    await act(async () => {
      reviewActionOpener(harness)?.click();
    });
    assert.equal(harness.container.querySelector('.review-popup-actions'), null);

    await act(async () => {
      exportBtn.click();
    });
    assert.equal(harness.getLocation(), '/session/sess-approved-f84-01/export');
  } finally {
    await harness.unmount();
  }
});

test('F84-03-B: 409 ERR_REVIEW_STATE_CONFLICT does NOT show Final Preview button with shuffled message', async () => {
  const errConflict = new Error('Review state conflict');
  errConflict.response = {
    status: 409,
    data: {
      error_code: 'ERR_REVIEW_STATE_CONFLICT',
      message: 'Phiên chưa sẵn sàng cho Stage 3',
    },
  };

  const harness = renderStage3Page('sess-409-conflict', {
    loadSession: async () => { throw errConflict; },
  });

  try {
    await harness.render();
    assert.equal(
      harness.container.querySelector('[data-testid="stage3-btn-goto-preview-409"]'),
      null,
      'Không được hiển thị nút chuyển tới preview 409 khi mã lỗi là ERR_REVIEW_STATE_CONFLICT',
    );
    const text = harness.container.textContent;
    assert.ok(!text.includes('đã chốt thứ tự đề thi'), 'Không được báo là đã chốt thứ tự');
    assert.ok(text.includes('Phiên chưa sẵn sàng cho Stage 3') || text.includes('Không thể tải chi tiết'));
  } finally {
    await harness.unmount();
  }
});

test('F84-03-C: HTTP 409 with unknown error code is handled safely as general conflict', async () => {
  const errUnknown409 = new Error('Unknown conflict');
  errUnknown409.response = {
    status: 409,
    data: {
      error_code: 'ERR_UNKNOWN_CONFLICT',
      message: 'Conflict chung',
    },
  };

  const harness = renderStage3Page('sess-409-unknown', {
    loadSession: async () => { throw errUnknown409; },
  });

  try {
    await harness.render();
    assert.equal(
      harness.container.querySelector('[data-testid="stage3-btn-goto-preview-409"]'),
      null,
      'Không được kết luận đã shuffle khi error_code không xác định',
    );
    const retryBtn = Array.from(harness.container.querySelectorAll('button')).find(
      (b) => b.textContent.includes('Thử lại'),
    );
    assert.ok(retryBtn, 'Phải có nút Thử lại');
    assert.doesNotMatch(harness.container.textContent, /Về Tổng quan/);
  } finally {
    await harness.unmount();
  }
});

test('F84-03-D: HTTP 423 with approved/exported status routes to export', async () => {
  const err423 = new Error('Session locked');
  err423.response = { status: 423, data: { error_code: 'ERR_SESSION_LOCKED' } };

  const mockLoadSessionDetail = async (sId) => ({
    id: sId,
    title: 'Đề thi đã khóa 423',
    status: 'approved',
  });

  const harness = renderStage3Page('sess-423-locked', {
    loadSession: async () => { throw err423; },
    loadSessionDetail: mockLoadSessionDetail,
  });

  try {
    await harness.render();
    const exportBtn = harness.container.querySelector('[data-testid="stage3-btn-goto-export"]');
    assert.ok(exportBtn, 'Phải có nút Đi đến xuất đề');

    await act(async () => {
      exportBtn.click();
    });
    assert.equal(harness.getLocation(), '/session/sess-423-locked/export');
  } finally {
    await harness.unmount();
  }
});

test('Issue #85: accept candidate A succeeds but refetch returns replacement candidate B pending => B remains pending, not approved', async () => {
  let loadCount = 0;
  const sessionWithCandidateA = {
    id: 'sess-issue-85',
    title: 'Đề thi kiểm tra stale accept',
    status: 'generated',
    config: { n_versions: 1 },
    source_questions: [{ source_question_id: 'sq-1', question_no: 1, raw_content: 'Đề nguồn câu 1' }],
    exam_versions: [
      {
        version_index: 1,
        questions: [
          {
            id: 'cand-old-A',
            candidate_id: 'cand-old-A',
            question_id: 'cand-old-A',
            source_question_id: 'sq-1',
            question_no: 1,
            number: 1,
            status: 'pending_review',
            content: 'Nội dung biến thể A',
            options: { A: '1', B: '2', C: '3', D: '4' },
            correct_key: 'A',
            solution_md: 'Lời giải A',
          },
        ],
      },
    ],
  };

  const sessionWithCandidateB = {
    id: 'sess-issue-85',
    title: 'Đề thi kiểm tra stale accept',
    status: 'generated',
    config: { n_versions: 1 },
    source_questions: [{ source_question_id: 'sq-1', question_no: 1, raw_content: 'Đề nguồn câu 1' }],
    exam_versions: [
      {
        version_index: 1,
        questions: [
          {
            id: 'cand-new-B',
            candidate_id: 'cand-new-B',
            question_id: 'cand-new-B',
            source_question_id: 'sq-1',
            question_no: 1,
            number: 1,
            status: 'pending_review',
            content: 'Nội dung biến thể mới B (đã regenerate ở Tab B)',
            options: { A: '10', B: '20', C: '30', D: '40' },
            correct_key: 'B',
            solution_md: 'Lời giải B',
          },
        ],
      },
    ],
  };

  const mockLoadSession = async () => {
    loadCount++;
    if (loadCount === 1) {
      return sessionWithCandidateA;
    }
    // Lần tải thứ hai (sau khi accept): server trả về candidate B đang pending_review
    return sessionWithCandidateB;
  };

  const mockAcceptQuestion = async (sId, qId) => {
    assert.equal(qId, 'cand-old-A');
    return {
      question_id: 'cand-old-A',
      session_id: sId,
      status: 'approved',
      is_current: true,
      is_reverted: false,
      updated_at: '2026-12-11T00:00:00Z',
    };
  };

  const harness = renderStage3Page('sess-issue-85', {
    loadSession: mockLoadSession,
    acceptQuestionFn: mockAcceptQuestion,
  });

  try {
    await harness.render();

    // Mở xem chi tiết câu 1
    const inspectBtn = reviewActionOpener(harness);
    assert.ok(inspectBtn, 'Phải có nút xem chi tiết câu hỏi');
    await openReviewActions(harness);

    // Bấm nút Duyệt câu này
    const approveBtn = harness.container.querySelector('[data-review-approve="true"]');
    assert.ok(approveBtn, 'Phải có nút Duyệt câu này');
    await act(async () => {
      approveBtn.click();
    });

    // Sau khi accept A thành công và refetch nhận được B (đang pending_review):
    // 1. Candidate B PHẢI ở trạng thái pending_review, KHÔNG được bị ép thành approved
    const text = harness.container.textContent;
    assert.ok(
      text.includes('0/1 câu'),
      `Số lượng duyệt không được tính là 1/1 khi candidate B đang pending. Text: ${text}`,
    );
    assert.ok(!text.includes('Đã duyệt 1/1 câu'), 'Không được báo đã duyệt 1/1 câu');

    assert.equal(harness.container.querySelector('[data-review-inline-approve]').getAttribute('disabled'), null, 'Authoritative replacement resolves A; B remains editable and unapproved');
    assert.notEqual(harness.container.querySelector('[data-review-finalize]').getAttribute('disabled'), null);
    assert.doesNotMatch(text, /Chưa lưu được thao tác duyệt/);
    assert.match(text, /đã được thay thế/);
  } finally {
    await harness.unmount();
  }
});

test('Task T3 / Issue #85: Canonical review snapshot (versions[].slots[].candidate) tracks candidate identity accurately on refetch', async () => {
  const makeCanonicalSnapshot = (candidateId, status, approvedSlots = 0) => ({
    session_id: 'sess-canon-85',
    title: 'Đề thi kiểm tra canonical snapshot',
    session_status: approvedSlots ? 'reviewed' : 'generated',
    read_only: false,
    progress: {
      expected_slots: 1,
      current_slots: 1,
      approved_slots: approvedSlots, ready: approvedSlots === 1,
      missing_slots: 0,
      has_warnings: false,
    },
    sources: [
      {
        source_question_id: 'sq-1',
        question_no: 1,
        content: 'Nội dung câu nguồn 1',
        options: { A: '1', B: '2', C: '3', D: '4' },
        correct_key: 'A',
        solution_md: 'Lời giải',
      },
    ],
    versions: [
      {
        version_index: 1,
        version_code: '101',
        slots: [
          {
            question_no: 1,
            source_question_id: 'sq-1',
            candidate: {
              candidate_id: candidateId,
              status,
              content: `Nội dung biến thể ${candidateId}`,
              options: { A: '1', B: '2', C: '3', D: '4' },
              correct_key: 'A',
              solution_md: `Lời giải ${candidateId}`,
              has_warning: false,
              origin: 'ai_generated',
            },
          },
        ],
      },
    ],
  });

  // Scenario 1: Accept candidate A -> refetch returns candidate B (pending)
  {
    let loadCount = 0;
    const harness1 = renderStage3Page('sess-canon-85', {
      loadSession: async () => {
        loadCount++;
        return loadCount === 1
          ? makeCanonicalSnapshot('cand-canon-A', 'pending_review', 0)
          : makeCanonicalSnapshot('cand-canon-B', 'pending_review', 0);
      },
      acceptQuestionFn: async (sId, qId) => {
        assert.equal(qId, 'cand-canon-A');
        return { question_id: 'cand-canon-A', status: 'approved', is_current: true };
      },
    });

    try {
      await harness1.render();
      const inspectBtn = reviewActionOpener(harness1);
      assert.ok(inspectBtn);
      await openReviewActions(harness1);

      const approveBtn = harness1.container.querySelector('[data-review-approve="true"]');
      assert.ok(approveBtn);
      await act(async () => approveBtn.click());

      const text = harness1.container.textContent;
      assert.ok(
        text.includes('0/1 câu'),
        `Candidate B đang pending không được tính là approved. Text: ${text}`,
      );
      assert.ok(!text.includes('Đã duyệt 1/1 câu'));

      const finalizeBtn = harness1.container.querySelector('[data-review-finalize="true"]');
      assert.ok(finalizeBtn);
      assert.notEqual(finalizeBtn.getAttribute('disabled'), null, 'Finalize phải bị disable khi candidate B chưa duyệt');
    } finally {
      await harness1.unmount();
    }
  }

  // Scenario 2: Accept candidate A -> refetch returns candidate A (approved)
  {
    let loadCount = 0;
    const harness2 = renderStage3Page('sess-canon-85', {
      loadSession: async () => {
        loadCount++;
        return loadCount === 1
          ? makeCanonicalSnapshot('cand-canon-A', 'pending_review', 0)
          : makeCanonicalSnapshot('cand-canon-A', 'approved', 1);
      },
      acceptQuestionFn: async (sId, qId) => {
        assert.equal(qId, 'cand-canon-A');
        return { question_id: 'cand-canon-A', status: 'approved', is_current: true };
      },
    });

    try {
      await harness2.render();
      const inspectBtn = reviewActionOpener(harness2);
      assert.ok(inspectBtn);
      await openReviewActions(harness2);

      const approveBtn = harness2.container.querySelector('[data-review-approve="true"]');
      assert.ok(approveBtn);
      await act(async () => approveBtn.click());

      const text = harness2.container.textContent;
      assert.ok(
        text.includes('1/1 câu'),
        `Candidate A đã approved phải được tính 1/1. Text: ${text}`,
      );

      const finalizeBtn = harness2.container.querySelector('[data-review-finalize="true"]');
      assert.ok(finalizeBtn);
      assert.equal(finalizeBtn.getAttribute('disabled'), null, 'Finalize phải được enable khi 1/1 câu đã duyệt');
    } finally {
      await harness2.unmount();
    }
  }
});

test('ISSUE-95 Review UX: chọn câu trên navigator giữ trạng thái rõ và không tự mở lời giải', async () => {
  const harness = renderStage3Page('sess-95-nav', {
    loadSession: async () => ({
      id: 'sess-95-nav',
      status: 'partial_generated',
      config: { n_versions: 1 },
      source_questions: [
        { id: 'sq-1', question_no: 1, content: 'Câu gốc 1', correct_key: 'A', options: ['1', '2', '3', '4'] },
        { id: 'sq-2', question_no: 2, content: 'Câu gốc 2', correct_key: 'B', options: ['1', '2', '3', '4'] },
        { id: 'sq-3', question_no: 3, content: 'Câu gốc 3', correct_key: 'C', options: ['1', '2', '3', '4'] },
        { id: 'sq-4', question_no: 4, content: 'Câu gốc 4', correct_key: 'D', options: ['1', '2', '3', '4'] },
      ],
      exam_versions: [
        {
          version_index: 1,
          version_code: '101',
          questions: [
            { id: 'cand-1', question_no: 1, status: 'approved', content: 'Biến thể 1', correct_key: 'A', options: ['1', '2', '3', '4'] },
            { id: 'cand-2', question_no: 2, status: 'pending_review', has_warning: true, warning_message: 'Cần đối chiếu nghiệm', content: 'Biến thể 2', correct_key: 'B', options: ['1', '2', '3', '4'] },
            { id: 'cand-3', question_no: 3, status: 'pending_review', content: 'Biến thể 3', correct_key: 'C', options: ['1', '2', '3', '4'] },
          ],
        },
      ],
    }),
  });

  try {
    await harness.render();
    assert.match(harness.container.querySelector('[aria-current="step"]').textContent, /03Kiểm duyệt/);

    const nav1 = harness.container.querySelector('[data-review-nav-q="1"]');
    const nav2 = harness.container.querySelector('[data-review-nav-q="2"]');
    const nav3 = harness.container.querySelector('[data-review-nav-q="3"]');
    const nav4 = harness.container.querySelector('[data-review-nav-q="4"]');
    assert.ok(nav1 && nav2 && nav3 && nav4, 'Phải hiển thị đủ 4 nút điều hướng câu');
    assert.equal(nav1.getAttribute('aria-label'), 'Câu 1: Đã duyệt');
    assert.equal(nav2.getAttribute('aria-label'), 'Câu 2: Có cảnh báo');
    assert.equal(nav3.getAttribute('aria-label'), 'Câu 3: Chờ duyệt');
    assert.equal(nav4.getAttribute('aria-label'), 'Câu 4: Thiếu câu');

    // Navigator luôn tới được câu pending, approved và missing, không tự mở inspection.
    await act(async () => nav3.click());
    assert.equal(nav3.getAttribute('aria-current'), 'true');
    assert.ok(harness.container.querySelector('#review-1-3'), 'Card Câu 3 phải hiển thị sau khi chọn từ navigator');
    assert.equal(harness.container.querySelector('#solution-1-3'), null, 'Chọn câu không tự mở lời giải');

    await act(async () => nav1.click());
    assert.ok(harness.container.querySelector('#review-1-1'));
    await act(async () => nav4.click());
    assert.match(harness.container.querySelector('#review-1-4').textContent, /Chưa được sinh thành công/);
    assert.ok(harness.container.querySelector('[aria-label="Lọc câu hỏi"]') === null);
  } finally {
    await harness.unmount();
  }
});

function comparisonSession(id) {
  return {
    id, status: 'generated', config: { n_versions: 2 },
    source_questions: [1, 2].map((number) => ({
      id: `source-${number}`, question_no: number, content: `Nguồn riêng ${number}`,
      options: ['Một', 'Hai', 'Ba', 'Bốn'], correct_key: 'B',
    })),
    exam_versions: [1, 2].map((version) => ({
      version_index: version, version_code: String(100 + version),
      questions: [1, 2].map((number) => ({
        id: `candidate-${version}-${number}`, source_question_id: `source-${number}`,
        question_no: number, status: 'pending_review', content: `Biến thể riêng ${number}/${version}`,
        options: ['Một', 'Hai', 'Ba', 'Bốn'], correct_key: 'C', solution_md: 'Lời giải riêng',
      })),
    })),
  };
}

test('C2: nguồn luôn hiện, đổi mã giữ câu và chỉ render một biến thể, chọn câu không mở inspection', async () => {
  const harness = renderStage3Page('comparison-pair', { loadSession: async () => comparisonSession('comparison-pair') });
  try {
    await harness.render();
    const source = harness.container.querySelector('[data-review-source]');
    const variant = harness.container.querySelector('[data-review-variant]');
    assert.ok(source, 'Phải đọc được nguồn trước khi mở lời giải');
    assert.match(source.textContent, /Nguồn riêng 1/);
    assert.match(variant.textContent, /Biến thể riêng 1\/1/);
    assert.equal(harness.container.textContent.includes('Biến thể riêng 2/1'), false);
    assert.equal(harness.container.querySelector('[aria-label="Lời giải và thao tác duyệt"]'), null);
    assert.equal(variant.querySelector('[role="tabpanel"]').querySelector('[data-review-inspect]'), null, 'CTA ở ngoài vùng đọc cuộn');
    assert.equal(variant.querySelector('.stage3-mirror-actions').querySelector('[data-review-inspect]'), null, 'Không còn CTA chỉ xem đáp án');
    assert.ok(variant.querySelector('.stage3-mirror-actions').querySelector('[data-review-inline-approve]'));

    await act(async () => harness.container.querySelector('[data-review-version="2"]').click());
    assert.match(source.textContent, /Nguồn riêng 1/);
    assert.match(variant.textContent, /Biến thể riêng 1\/2/);
    await act(async () => harness.container.querySelector('[data-review-nav-q="2"]').click());
    assert.match(source.textContent, /Nguồn riêng 2/);
    assert.match(variant.textContent, /Biến thể riêng 2\/2/);
    assert.equal(harness.container.querySelector('[aria-label="Lời giải và thao tác duyệt"]'), null);
    await openReviewActions(harness);
    assert.ok(harness.container.querySelector('#solution-2-2'));
    await act(async () => harness.container.querySelector('[data-review-version="1"]').click());
    assert.match(source.textContent, /Nguồn riêng 2/);
    assert.match(variant.textContent, /Biến thể riêng 2\/1/);
    assert.equal(harness.container.querySelector('#solution-2-2'), null);
  } finally { await harness.unmount(); }
});

test('C2: đổi mã giữ câu nguồn khi trạng thái cảnh báo khác nhau, không còn bộ lọc và note phụ', async () => {
  const data = comparisonSession('comparison-filter');
  data.exam_versions[0].questions[1].has_warning = true;
  const harness = renderStage3Page(data.id, { loadSession: async () => data });
  try {
    await harness.render();
    assert.ok(harness.container.querySelector('[aria-label="Lọc câu hỏi"]') === null);
    assert.doesNotMatch(harness.container.textContent, /câu\/mã|Xanh lá:|Điều hướng nhanh theo câu/);
    await act(async () => harness.container.querySelector('[data-review-nav-q="2"]').click());
    assert.match(harness.container.querySelector('[data-review-source]').textContent, /Nguồn riêng 2/);
    await act(async () => harness.container.querySelector('[data-review-version="2"]').click());
    assert.match(harness.container.querySelector('[data-review-source]').textContent, /Nguồn riêng 2/);
    assert.match(harness.container.querySelector('[data-review-variant]').textContent, /Biến thể riêng 2\/2/);
    assert.equal(harness.container.querySelector('[data-review-nav-q="2"]').getAttribute('aria-current'), 'true');
  } finally { await harness.unmount(); }
});

test('C2: tabs mã điều hướng bằng phím và giữ câu, không mở lời giải', async () => {
  const harness = renderStage3Page('comparison-keyboard', { loadSession: async () => comparisonSession('comparison-keyboard') });
  try {
    await harness.render();
    await act(async () => harness.container.querySelector('[data-review-nav-q="2"]').click());
    for (const [key, from, to] of [['ArrowRight', 1, 2], ['Home', 2, 1], ['End', 1, 2], ['ArrowLeft', 2, 1]]) {
      await act(async () => harness.container.querySelector(`[data-review-version="${from}"]`).dispatchEvent({
        type: 'keydown', key, bubbles: true, preventDefault() {},
      }));
      const selected = harness.container.querySelector(`[data-review-version="${to}"]`);
      assert.equal(selected.getAttribute('aria-selected'), 'true');
      assert.equal(document.activeElement, selected);
      assert.match(harness.container.querySelector('[data-review-source]').textContent, /Nguồn riêng 2/);
      assert.match(harness.container.querySelector('[data-review-variant]').textContent, new RegExp(`Biến thể riêng 2/${to}`));
      assert.equal(harness.container.querySelector('[aria-label="Lời giải và thao tác duyệt"]'), null);
    }
  } finally { await harness.unmount(); }
});

test('UI109: khôi phục câu và mã đã chọn, bỏ qua filter lưu từ phiên bản cũ', async () => {
  const data = comparisonSession('legacy-filter-view');
  const storageKey = `review-view:${data.id}`;
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  const values = new Map([[storageKey, JSON.stringify({ version: 2, question: 2, filter: 'approved' })]]);
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  } });
  const harness = renderStage3Page(data.id, { loadSession: async () => data });
  try {
    await harness.render();
    assert.match(harness.container.querySelector('[data-review-source]').textContent, /Nguồn riêng 2/);
    assert.match(harness.container.querySelector('[data-review-variant]').textContent, /Biến thể riêng 2\/2/);
    assert.equal(harness.container.querySelector('[data-review-version="2"]').getAttribute('aria-selected'), 'true');
    assert.ok(harness.container.querySelector('[aria-label="Lọc câu hỏi"]') === null);
    const saved = JSON.parse(values.get(storageKey));
    assert.deepEqual(saved, { version: 2, question: 2 });
  } finally {
    await harness.unmount();
    if (previousStorage) Object.defineProperty(globalThis, 'sessionStorage', previousStorage);
    else delete globalThis.sessionStorage;
  }
});

test('lazy review restores the server focus even if saved browser state is unavailable', async t => {
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  for (const [name, getItem] of [
    ['storage read blocked', () => { throw new Error('storage blocked'); }],
    ['invalid saved JSON', () => '{'],
  ]) {
    await t.test(name, async () => {
      const data = comparisonSession('lazy-server-focus');
      data.status = 'generating';
      data.generation_focus = {
        snapshot_id: 'generation-snapshot', source_position: 2, revision: 4, window_end: 2, lease_active: true,
      };
      Object.defineProperty(globalThis, 'sessionStorage', {
        configurable: true, value: { getItem, setItem() {} },
      });
      const harness = renderStage3Page(data.id, { loadSession: async () => data });
      try {
        await harness.render();
        assert.equal(harness.container.querySelector('[data-review-nav-q="2"]').getAttribute('aria-current'), 'true');
      } finally {
        await harness.unmount();
        if (storage) Object.defineProperty(globalThis, 'sessionStorage', storage);
        else delete globalThis.sessionStorage;
      }
    });
  }
});

test('lazy review restores fresh server focus when returning to A before B loads', async () => {
  const data = comparisonSession('lazy-view-a');
  data.status = 'generating';
  data.generation_focus = {
    snapshot_id: 'generation-snapshot', source_position: 1, revision: 1, window_end: 2, lease_active: true,
  };
  let finishB;
  const pendingB = new Promise(resolve => { finishB = resolve; });
  const harness = renderStage3Page(data.id, {
    loadSession: async id => id === data.id ? structuredClone(data) : pendingB,
  });
  try {
    await harness.render();
    await harness.navigate('lazy-view-b');
    data.generation_focus.source_position = 2;
    data.generation_focus.revision = 2;
    await harness.navigate(data.id);
    await act(async () => finishB(comparisonSession('lazy-view-b')));
    assert.equal(harness.container.querySelector('[data-review-nav-q="2"]').getAttribute('aria-current'), 'true');
  } finally {
    await harness.unmount();
  }
});

test('C2: thao tác đến cặp chưa duyệt tiếp theo ưu tiên slot cùng câu qua các mã kể cả ô thiếu', async () => {
  const data = comparisonSession('comparison-next');
  data.exam_versions[0].questions[0].status = 'approved';
  // Ô kế tiếp trong thứ tự đúng là Câu 1/Mã 2, dù chưa có candidate.
  data.exam_versions[1].questions.shift();
  const harness = renderStage3Page(data.id, { loadSession: async () => data });
  try {
    await harness.render();
    await openReviewActions(harness);
    const next = Array.from(harness.container.querySelectorAll('button')).find(b => b.textContent.includes('Đến câu chưa duyệt tiếp theo'));
    await act(async () => next.click());
    assert.match(harness.container.querySelector('[data-review-source]').textContent, /Nguồn riêng 1/);
    assert.equal(harness.container.querySelector('[data-review-version="2"]').getAttribute('aria-selected'), 'true');
    assert.match(harness.container.querySelector('[data-review-variant]').textContent, /Chưa sinh|Thiếu câu|Chưa được sinh thành công/);
    assert.equal(harness.container.querySelector('[aria-label="Lời giải và thao tác duyệt"]'), null);
    assert.equal(harness.getLocation(), '/session/comparison-next/stage3');
  } finally { await harness.unmount(); }
});

test('C3: xác nhận tạo lại không gọi API khi hủy, busy khóa đóng, kết quả mới chưa duyệt', async () => {
  const data = comparisonSession('dialog-regenerate');
  let calls = 0, finish;
  const harness = renderStage3Page(data.id, { loadSession: async () => structuredClone(data),
    regenerateQuestionFn: async () => { calls++; return new Promise(resolve => { finish = resolve; }); },
  });
  try {
    await harness.render();
    const opener = reviewActionOpener(harness); opener.focus();
    await openReviewActions(harness);
    await act(async () => harness.container.querySelector('[data-review-regenerate]').click());
    assert.equal(calls, 0);
    assert.equal(harness.container.querySelectorAll('[role="dialog"]').length, 1);
    await act(async () => Array.from(harness.container.querySelectorAll('button')).find(b => b.textContent === 'Hủy tạo lại').click());
    assert.equal(calls, 0);
    await act(async () => harness.container.querySelector('[data-review-regenerate]').click());
    await confirmInspection(harness);
    assert.equal(calls, 1);
    const modal = harness.container.querySelector('[role="dialog"]');
    assert.notEqual(modal.querySelector('[aria-label="Đóng kiểm tra đáp án"]').getAttribute('disabled'), null);
    await act(async () => modal.dispatchEvent({ type: 'keydown', key: 'Escape', bubbles: true, preventDefault() {} }));
    assert.ok(harness.container.querySelector('[role="dialog"]'));
    Object.assign(data.exam_versions[0].questions[0], { id: 'fresh-dialog-candidate', content: 'Nội dung thay thế chưa duyệt' });
    await act(async () => finish({ regenerated_from_id: 'candidate-1-1', question_id: 'fresh-dialog-candidate', content: 'Nội dung thay thế chưa duyệt', options: ['5','6','7','8'], correct_key: 'B', solution_md: 'Lời giải mới' }));
    assert.equal(harness.container.querySelector('[role="dialog"]'), null);
    assert.match(harness.container.querySelector('[data-review-variant]').textContent, /Nội dung thay thế chưa duyệt/);
    assert.equal(harness.container.querySelector('[data-review-inline-approve]').getAttribute('disabled'), null);
    assert.match(harness.container.textContent, /Đã duyệt 0\/4 câu/);
  } finally { await harness.unmount(); }
});

test('C3: accept đúng candidate đóng popup, duyệt hết các mã của từng câu trước khi sang câu kế và không tự chuyển S07', async t => {
  mockIndexWidth(t, 260);
  const data = comparisonSession('dialog-next');
  data.source_questions.push({ id: 'source-3', question_no: 3, content: 'Nguồn riêng 3' });
  for (const version of data.exam_versions) version.questions.push({
    id: `candidate-${version.version_index}-3`, source_question_id: 'source-3',
    question_no: 3, content: 'Biến thể 3', status: 'pending_review',
  });
  const calls = [];
  const harness = renderStage3Page(data.id, { loadSession: async () => structuredClone(data),
    acceptQuestionFn: async (_session, id) => {
      calls.push(id);
      for (const v of data.exam_versions) for (const q of v.questions) if (q.id === id) q.status = 'approved';
      if (calls.length === 6) Object.assign(data, { status: 'reviewed', progress: { ready: true } });
      return { question_id: id, status: 'approved', is_current: true };
    },
  });
  try {
    await harness.render();
    for (const [question, version] of [[1,1],[1,2],[2,1],[2,2],[3,1],[3,2]]) {
      assert.equal(harness.container.querySelector(`[data-review-nav-q="${question}"]`).getAttribute('aria-current'), 'true');
      assert.equal(harness.container.querySelector(`[data-review-version="${version}"]`).getAttribute('aria-selected'), 'true');
      assert.equal(harness.container.querySelector('[aria-current="true"]').getAttribute('tabindex'), '0');
      await openReviewActions(harness);
      await act(async () => harness.container.querySelector('[data-review-approve]').click());
      assert.ok(harness.container.querySelector('[role="dialog"]') === null, 'Duyệt đúng candidate phải đóng popup');
    }
    assert.deepEqual(calls, ['candidate-1-1','candidate-2-1','candidate-1-2','candidate-2-2','candidate-1-3','candidate-2-3']);
    assert.equal(harness.getLocation(), '/session/dialog-next/stage3');
    assert.equal(harness.container.querySelector('[data-review-finalize]').getAttribute('disabled'), null);
  } finally { await harness.unmount(); }
});

test('S06: source navigation moves real focus through 40 questions and retains the selected code', async t => {
  mockIndexWidth(t, 720);
  const data = comparisonSession('s06-long-nav');
  data.source_questions = Array.from({ length: 40 }, (_, i) => ({ id: `source-${i + 1}`, question_no: i + 1, content: `Nguồn ${i + 1}` }));
  data.exam_versions[1].version_code = 'ALG-B';
  const harness = renderStage3Page(data.id, { loadSession: async () => data });
  try {
    await harness.render();
    await act(async () => harness.container.querySelector('[data-review-version="2"]').click());
    const first = harness.container.querySelector('[data-review-nav-q="1"]');
    await act(async () => first.dispatchEvent({ type: 'keydown', key: 'End', bubbles: true, preventDefault() {} }));
    const last = harness.container.querySelector('[data-review-nav-q="40"]');
    assert.ok(document.activeElement === last);
    assert.equal(last.getAttribute('tabindex'), '0');
    assert.equal(first.getAttribute('tabindex'), '-1');
    assert.equal(last.getAttribute('aria-current'), 'true');
    assert.match(harness.container.querySelector('[data-review-source]').textContent, /Nguồn 40/);
    assert.equal(harness.container.querySelector('[data-review-version="2"]').getAttribute('aria-selected'), 'true');
    assert.match(harness.container.querySelector('[data-review-version="2"]').textContent, /ALG-B/);
    assert.equal(harness.container.querySelector('[role="dialog"]'), null);
    await act(async () => last.dispatchEvent({ type: 'keydown', key: 'ArrowRight', bubbles: true, preventDefault() {} }));
    assert.ok(document.activeElement === first);
    assert.equal(first.getAttribute('aria-current'), 'true');
    assert.equal(harness.container.querySelectorAll('main').length, 1);
  } finally { await harness.unmount(); }
});

test('S06: mirror actions confirm regeneration with reasons and expose revert without bypassing confirmation', async () => {
  const data = comparisonSession('s06-direct-actions');
  data.confirmation_id = 'confirmed'; data.job_snapshot_id = 'job';
  const calls = [];
  const harness = renderStage3Page(data.id, { loadSession: async () => structuredClone(data),
    regenerateQuestionFn: async (session, candidate, key, options) => {
      calls.push({ session, candidate, key, options });
      data.exam_versions[0].questions[0].id = 'replacement';
      return { question_id: 'replacement', regenerated_from_id: candidate };
    }, revertQuestionFn: async () => { throw new Error('Cancel must not write'); },
  });
  try {
    await harness.render();
    await act(async () => harness.container.querySelector('[data-review-card-revert]').click());
    assert.match(harness.container.querySelector('[role="dialog"]').textContent, /Xác nhận khôi phục đề gốc/);
    await act(async () => Array.from(harness.container.querySelector('[role="dialog"]').querySelectorAll('button')).find(b => b.textContent === 'Hủy khôi phục').click());
    await act(async () => harness.container.querySelector('[aria-label="Đóng kiểm tra đáp án"]').click());
    await act(async () => harness.container.querySelector('[data-review-card-regenerate]').click());
    assert.match(harness.container.querySelector('[role="dialog"]').textContent, /Xác nhận tạo lại/);
    assert.equal(calls.length, 0);
    await act(async () => harness.container.querySelector('[role="dialog"]').querySelector('input').click());
    await confirmInspection(harness);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].candidate, 'candidate-1-1');
    assert.deepEqual(calls[0].options.reasons, ['INCORRECT_ANSWER']);
    assert.ok(calls[0].key);
    assert.equal(harness.container.querySelector('[data-review-inline-approve]').getAttribute('disabled'), null);
    assert.equal(harness.container.querySelector('[data-review-source]').querySelectorAll('[data-answer-key]').length, 1);
  } finally { await harness.unmount(); }
});

test('C3: focus giữ trong popup, Escape trả focus về nút mở', async () => {
  const harness = renderStage3Page('dialog-focus', { loadSession: async () => comparisonSession('dialog-focus') });
  try {
    await harness.render();
    const opener = reviewActionOpener(harness); opener.focus();
    await openReviewActions(harness);
    const modal = harness.container.querySelector('[role="dialog"]');
    const buttons = Array.from(modal.querySelectorAll('button')).filter(b => !b.disabled);
    buttons[buttons.length - 1].focus();
    await act(async () => modal.dispatchEvent({type:'keydown', key:'Tab', bubbles:true, preventDefault() {}}));
    assert.ok(document.activeElement === buttons[0], 'Tab từ nút cuối về nút đầu');
    await act(async () => modal.dispatchEvent({type:'keydown', key:'Tab', shiftKey:true, bubbles:true, preventDefault() {}}));
    assert.ok(document.activeElement === buttons[buttons.length - 1], 'Shift+Tab về nút cuối');
    await act(async () => modal.dispatchEvent({type:'keydown', key:'Escape', bubbles:true, preventDefault() {}}));
    assert.equal(harness.container.querySelector('[role="dialog"]'), null);
    assert.ok(document.activeElement === opener, 'Đóng popup trả focus về nút mở');
  } finally { await harness.unmount(); }
});

test('C5: popup chỉ xem giữ liên kết Markdown trong thứ tự Tab', async () => {
  const data = comparisonSession('dialog-readonly-link');
  data.read_only = true;
  data.exam_versions[0].questions[0].solution_md = '[Tham khảo](https://example.test/solution)';
  const { default: InspectionDialog } = await import('./Stage3InspectionDialog.jsx');
  const container = document.createElement('div');
  const root = createRoot(container);
  const opener = document.createElement('button');
  opener.focus();
  const harness = {
    container,
    render: () => act(async () => root.render(React.createElement(InspectionDialog, {
      selection: { variant: data.exam_versions[0].questions[0], qNo: 1, versionIndex: 1 },
      readOnly: true, versionLabel: 'Mã đề #101',
      onClose: () => root.render(null),
    }))),
    unmount: () => act(async () => { root.unmount(); }),
  };
  try {
    await harness.render();
    const modal = harness.container.querySelector('[role="dialog"]');
    const close = modal.querySelector('button');
    const link = modal.querySelector('a[href]');
    assert.ok(link, 'Lời giải Markdown có liên kết thật');
    assert.ok(modal.querySelector('[data-review-approve]') === null, 'Chỉ xem không có mutation');
    let prevented = false;
    close.focus();
    await act(async () => close.dispatchEvent({ type: 'keydown', key: 'Tab', bubbles: true,
      preventDefault() { prevented = true; } }));
    assert.equal(prevented, false, 'Tab từ nút đóng phải cho phép browser đi tiếp đến link');
    link.focus();
    await act(async () => link.dispatchEvent({ type: 'keydown', key: 'Tab', bubbles: true,
      preventDefault() {} }));
    assert.ok(document.activeElement === close, 'Tab từ link cuối quay về nút đóng');
    await act(async () => close.dispatchEvent({ type: 'keydown', key: 'Tab', shiftKey: true,
      bubbles: true, preventDefault() {} }));
    assert.ok(document.activeElement === link, 'Shift+Tab từ nút đóng quay về link cuối');
    await act(async () => modal.dispatchEvent({ type: 'keydown', key: 'Escape', bubbles: true,
      preventDefault() {} }));
    assert.ok(document.activeElement === opener, 'Escape trả focus về nút mở');
  } finally { await harness.unmount(); }
});

for (const mixed of [false, true]) {
test('Regenerated relations show the uniqueness warning before teacher approval, mixed=' + mixed, async () => {
  const data = comparisonSession('review-relation-warning');
  Object.assign(data.exam_versions[0].questions[0], {
    origin: 'regenerated', has_warning: false,
    validation_report: {
      is_valid: true, math_verified: false, requires_teacher_review: true,
      checks: [{ check_name: 'no_duplicates', passed: false, status: 'inconclusive' }],
      warnings: mixed ? ['Các phương án dùng cả khoảng và bất phương trình.'] : [],
    },
  });
  const harness = renderStage3Page(data.id, { loadSession: async () => structuredClone(data) });
  try {
    await harness.render();
    assert.equal(getVariantWarningFlags(data.exam_versions[0].questions[0]).hasWarning, true);
    await openReviewActions(harness);
    const modal = harness.container.querySelector('[role="dialog"]');
    assert.match(modal.textContent, mixed ? /miền xét và các đầu mút/ : /kiểm tra từng phương án trước khi duyệt/);
    assert.equal(modal.querySelector('[data-review-approve]').getAttribute('disabled'), null);
  } finally { await harness.unmount(); }
});

}

test('R1: evidence và provenance không tự cấm Accept, warning vẫn hiển thị', async () => {
  const reports = [
    ['ai_generated', null],
    ['regenerated', { is_valid: false, message: 'Báo cáo cần giáo viên kiểm tra' }],
    ['reverted', { validation_status: 'not_validated' }],
    ['original_clone', { math_verified: false }],
    ['confirmed_source_fallback', { checks: [{ status: 'unknown', passed: false }] }],
  ];
  for (const [origin, report] of reports) {
    const data = comparisonSession(`review-evidence-${origin}`);
    const candidate = data.exam_versions[0].questions[0];
    Object.assign(candidate, { origin, has_warning: true, validation_report: report });
    let calls = 0;
    const harness = renderStage3Page(data.id, { loadSession: async () => structuredClone(data),
      acceptQuestionFn: async () => {
        calls++;
        candidate.status = 'approved';
        return { question_id: candidate.id, status: 'approved', is_current: true };
      },
    });
    try {
      await harness.render();
      await openReviewActions(harness);
      const modal = harness.container.querySelector('[role="dialog"]');
      assert.match(modal.textContent, /kiểm tra|kiểm định/);
      const approve = modal.querySelector('[data-review-approve]');
      assert.equal(approve.getAttribute('disabled'), null, origin);
      await act(async () => approve.click());
      assert.equal(calls, 1, 'Accept phải được gửi tới BE theo guard hiện hành');
      assert.equal(harness.container.querySelector('[data-review-version="2"]').getAttribute('aria-selected'), 'true');
      assert.equal(harness.container.querySelector('[data-review-nav-q="1"]').getAttribute('aria-current'), 'true');
      await act(async () => harness.container.querySelector('[data-review-version="1"]').click());
      assert.equal(harness.container.querySelector('[data-review-nav-q="1"]').getAttribute('aria-label'), 'Câu 1: Đã duyệt');
    } finally { await harness.unmount(); }
  }
});

test('R1: đủ approval và snapshot editable thì warning/report không khóa Rà bộ đề', async () => {
  const data = comparisonSession('review-warning-ready');
  Object.assign(data, { status: 'reviewed', progress: { ready: true } });
  for (const version of data.exam_versions) for (const candidate of version.questions) {
    Object.assign(candidate, { status: 'approved', has_warning: true, validation_report: { is_valid: false } });
  }
  const harness = renderStage3Page(data.id, { loadSession: async () => data });
  try {
    await harness.render();
    const finalize = harness.container.querySelector('[data-review-finalize]');
    assert.equal(finalize.getAttribute('disabled'), null);
    await act(async () => finalize.click());
    assert.match(harness.getLocation(), /stage3\/preview$/);
  } finally { await harness.unmount(); }
});

test('BUG-15: snapshot thất lạc giữ lựa chọn mới và khóa ghi đến khi đọc lại', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const data = comparisonSession('review-sync');
  let loads = 0;
  let acceptCalls = 0;
  const harness = renderStage3Page(data.id, {
    loadSession: async () => {
      if (++loads >= 2 && loads <= 4) throw new Error('Network failure');
      return structuredClone(data);
    },
    acceptQuestionFn: async (sid, id) => {
      acceptCalls++;
      return {
        question_id: id,
        session_id: sid,
        status: 'approved',
        is_current: true,
        is_reverted: false,
        updated_at: '2026-12-11T00:00:00Z',
      };
    },
  });
  try {
    await harness.render();
    await act(async () => harness.container.querySelector('[data-review-inline-approve]').click());
    assert.equal(harness.container.querySelector('[role="dialog"]'), null);
    assert.equal(harness.container.querySelector('[data-review-version="2"]').getAttribute('aria-selected'), 'true');
    assert.doesNotMatch(harness.container.textContent, /Đọc lại trạng thái/);

    await act(async () => { t.mock.timers.tick(500); await Promise.resolve(); });
    assert.doesNotMatch(harness.container.textContent, /Đọc lại trạng thái/);

    await act(async () => { t.mock.timers.tick(1500); await Promise.resolve(); });
    assert.match(harness.container.textContent, /Chưa xác định được kết quả thao tác|Thao tác đã được lưu/);
    assert.notEqual(harness.container.querySelector('[data-review-finalize]').getAttribute('disabled'), null);

    data.exam_versions[0].questions[0].status = 'approved';
    const reload = Array.from(harness.container.querySelectorAll('button')).find(b => b.textContent === 'Đọc lại trạng thái');
    assert.ok(reload);
    await act(async () => reload.click());
    assert.equal(loads, 5);
    assert.equal(acceptCalls, 1);
    assert.equal(harness.container.querySelector('[data-review-version="2"]').getAttribute('aria-selected'), 'true');
    assert.equal(harness.container.querySelector('[data-review-inline-approve]').getAttribute('disabled'), null);
    assert.doesNotMatch(harness.container.textContent, /Chưa xác định được kết quả thao tác|Thao tác đã được lưu/);
  } finally { await harness.unmount(); t.mock.timers.reset(); }
});

test('C4a: toast giới hạn hai, chống trùng, dismiss và tự ẩn sau 5s', async (t) => {
  const { default: Notifications } = await import('./Stage3ReviewNotifications.jsx');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const container = document.createElement('div'), root = createRoot(container);
  const render = async text => act(async () => root.render(React.createElement(React.StrictMode, null,
    React.createElement(Notifications, { message: { type: 'error', text } }))));
  try {
    await render('A'); await render('B'); await render('B'); await render('C');
    assert.equal(container.querySelectorAll('[data-review-toast]').length, 2);
    assert.equal(container.textContent.includes('A'), false);
    await act(async () => container.querySelector('[aria-label="Đóng thông báo"]').click());
    assert.equal(container.querySelectorAll('[data-review-toast]').length, 1);
    await act(async () => t.mock.timers.tick(4999));
    assert.equal(container.querySelectorAll('[data-review-toast]').length, 1);
    await act(async () => t.mock.timers.tick(1));
    assert.equal(container.querySelectorAll('[data-review-toast]').length, 0);
  } finally { await act(async () => root.unmount()); t.mock.timers.reset(); }
});

test('C2: chọn ô thiếu vẫn đọc được nguồn, key marker tách biệt với approval', async () => {
  const data = comparisonSession('comparison-missing');
  data.status = 'partial_generated';
  data.exam_versions[1].questions.pop();
  const harness = renderStage3Page(data.id, { loadSession: async () => data });
  try {
    await harness.render();
    const sourceKey = harness.container.querySelector('[data-review-source]').querySelector('[data-answer-key="B"]');
    const variantKey = harness.container.querySelector('[data-review-variant]').querySelector('[data-answer-key="C"]');
    assert.ok(sourceKey && variantKey);
    assert.match(sourceKey.textContent, /Đáp án/);
    assert.match(variantKey.textContent, /Đáp án/);
    assert.equal(variantKey.getAttribute('class').includes('approved'), false);
    await act(async () => harness.container.querySelector('[data-review-version="2"]').click());
    await act(async () => harness.container.querySelector('[data-review-nav-q="2"]').click());
    assert.match(harness.container.querySelector('[data-review-source]').textContent, /Nguồn riêng 2/);
    assert.match(harness.container.querySelector('[data-review-variant]').textContent, /Chưa được sinh thành công/);
    assert.equal(harness.container.querySelector('[data-review-approve]'), null);
    assert.notEqual(harness.container.querySelector('[data-review-finalize]').getAttribute('disabled'), null);
  } finally { await harness.unmount(); }
});

for (const returnToStart of [false, true]) {
  test(`Pending inline accept respects manual navigation, return=${returnToStart}`, async () => {
    const data = comparisonSession('pending-accept');
    let finish;
    const harness = renderStage3Page(data.id, {
      loadSession: async () => structuredClone(data),
      acceptQuestionFn: () => new Promise(resolve => { finish = resolve; }),
    });
    try {
      await harness.render();
      await act(async () => harness.container.querySelector('[data-review-inline-approve]').click());
      await act(async () => harness.container.querySelector('[data-review-version="2"]').click());
      if (returnToStart) await act(async () => harness.container.querySelector('[data-review-version="1"]').click());
      data.exam_versions[0].questions[0].status = 'approved';
      await act(async () => finish({ question_id: 'candidate-1-1' }));
      const version = returnToStart ? 1 : 2;
      assert.equal(harness.container.querySelector(`[data-review-version="${version}"]`).getAttribute('aria-selected'), 'true');
      assert.equal(harness.container.querySelector('[data-review-nav-q="1"]').getAttribute('aria-current'), 'true');
    } finally { await harness.unmount(); }
  });
}

test('Reload reconciles regenerating once and rechecks on demand', async () => {
  const data = comparisonSession('recover');
  data.exam_versions[0].questions[0].status = 'regenerating';
  let calls = 0;
  const harness = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
    recoverSession: async () => {
      calls++;
      if (calls === 2) data.exam_versions[0].questions[0].status = 'pending_review';
      return { recovered_count: calls - 1, has_active_operation: calls === 1, snapshot: structuredClone(data) };
    },
  });
  try {
    await harness.render();
    assert.equal(calls, 1);
    await act(async () => Array.from(harness.container.querySelectorAll('button')).find(b => b.textContent === 'Kiểm tra lại').click());
    assert.equal(calls, 2);
    assert.equal(harness.container.querySelector('[data-review-inline-approve]').getAttribute('disabled'), null);
  } finally { await harness.unmount(); }
});

test('BUG-19 never wraps to an earlier source after the final slot at 4 × 20', async () => {
  const data = comparisonSession('large-review');
  data.config.n_versions = 4;
  data.source_questions = Array.from({ length: 20 }, (_, i) => ({ question_no: i + 1, content: String(i) }));
  data.exam_versions = Array.from({ length: 4 }, (_, i) => ({
    version_index: i + 1,
    questions: Array.from({ length: 20 }, (_, j) => ({
      id: `c-${i}-${j}`, question_no: j + 1, status: 'approved',
    })),
  }));
  const questions = data.exam_versions[3].questions;
  questions[0].status = questions[19].status = 'pending_review';
  questions.splice(1, 1);
  const harness = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
    acceptQuestionFn: async () => { questions.at(-1).status = 'approved'; },
  });
  try {
    await harness.render();
    await act(async () => harness.container.querySelector('[data-review-version="4"]').click());
    await act(async () => harness.container.querySelector('[data-review-nav-q="20"]').click());
    await act(async () => harness.container.querySelector('[data-review-inline-approve]').click());
    assert.equal(harness.container.querySelector('[data-review-version="4"]').getAttribute('aria-selected'), 'true');
    assert.equal(harness.container.querySelector('[data-review-nav-q="20"]').getAttribute('aria-current'), 'true');
  } finally { await harness.unmount(); }
});

test('A01-14 lost accept response confirms committed state without a second navigation', async () => {
  const data = comparisonSession('lost-accept');
  const harness = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
    acceptQuestionFn: async () => {
      data.exam_versions[0].questions[0].status = 'approved';
      throw new Error('Lost response');
    },
  });
  try {
    await harness.render();
    await act(async () => harness.container.querySelector('[data-review-inline-approve]').click());
    const question = harness.container.querySelector('[data-review-nav-q="1"]');
    assert.equal(question.getAttribute('aria-current'), 'true');
    assert.match(harness.container.textContent, /Đã duyệt 1\/4 câu/);
    assert.equal(harness.container.querySelector('[data-review-version="2"]').getAttribute('aria-selected'), 'true');
    assert.equal(harness.container.querySelector('[data-review-toast]'), null);
  } finally { await harness.unmount(); }
});

test('F02 allows editing reasons and uses a new key after a pre-reservation failure', async () => {
  const data = comparisonSession('reject-before-reservation');
  const calls = [];
  let reads = 0;
  const harness = renderStage3Page(data.id, {
    loadSession: async () => {
      reads++;
      return structuredClone(data);
    },
    regenerateQuestionFn: async (_sid, _id, key, { reasons }) => {
      calls.push({ key, reasons });
      throw { response: { status: 503, data: { error_code: 'ERR_AI_SERVICE_UNAVAILABLE' } } };
    },
  });
  try {
    await harness.render();
    await openReviewActions(harness);
    await act(async () => harness.container.querySelector('[data-review-regenerate]').click());
    await act(async () => harness.container.querySelector('fieldset').querySelector('input').click());
    await confirmInspection(harness);
    assert.equal(reads, 2);
    assert.deepEqual(calls[0].reasons, ['INCORRECT_ANSWER']);

    await act(async () => harness.container.querySelector('[aria-label="Đóng kiểm tra đáp án"]').click());
    await openReviewActions(harness);
    await act(async () => harness.container.querySelector('[data-review-regenerate]').click());
    const fieldset = harness.container.querySelector('fieldset');
    assert.equal(fieldset.getAttribute('disabled'), null);
    const [, multipleCorrectAnswers] = fieldset.querySelectorAll('input');
    await act(async () => multipleCorrectAnswers.click());
    await confirmInspection(harness);

    assert.deepEqual(calls[1].reasons, ['MULTIPLE_CORRECT_ANSWERS']);
    assert.notEqual(calls[1].key, calls[0].key);
  } finally { await harness.unmount(); }
});

test('F05 keeps the original binding after a timeout and a pre-reservation retry failure', async () => {
  const data = comparisonSession('reject-timeout-then-unavailable');
  const calls = [];
  const harness = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
    regenerateQuestionFn: async (_sid, _id, key, { reasons }) => {
      calls.push({ key, reasons });
      if (calls.length === 1) throw Object.assign(new Error('Request timed out'), { code: 'ECONNABORTED' });
      if (calls.length === 2) throw { response: { status: 503, data: { error_code: 'ERR_AI_SERVICE_UNAVAILABLE' } } };
      throw { response: { status: 409, data: { error_code: 'ERR_OPERATION_FINISHED' } } };
    },
  });
  const openRegenerate = () => act(async () => harness.container.querySelector('[data-review-regenerate]').click());
  try {
    await harness.render();
    await openReviewActions(harness);
    await openRegenerate();
    await act(async () => harness.container.querySelector('fieldset').querySelector('input').click());
    await confirmInspection(harness);
    assert.deepEqual(calls[0].reasons, ['INCORRECT_ANSWER']);

    await openRegenerate();
    await confirmInspection(harness);
    assert.equal(calls.length, 3, 'Recovery and explicit retry reuse the original operation');
    assert.equal(calls[0].key, calls[2].key);
    assert.equal(calls[0].key, calls[1].key);
    assert.deepEqual(calls[0].reasons, calls[1].reasons);
    const boundFieldset = harness.container.querySelector('fieldset');
    if (boundFieldset) {
      assert.equal(boundFieldset.querySelector('input').checked, true);
    }
  } finally { await harness.unmount(); }
});

for (const [failure, error] of [
  ['timeout', Object.assign(new Error('Request timed out'), { code: 'ECONNABORTED' })],
  ['lost response', Object.assign(new Error('Network Error'), { isAxiosError: true })],
  ['reservation uncertain', { response: { status: 503, data: { error_code: 'ERR_RESERVATION_UNCERTAIN' } } }],
  ['active operation', { response: { status: 409, data: { error_code: 'ERR_QUESTION_BUSY' } } }],
]) {
  test(`A02-13 reject keeps key and reasons after ${failure} without duplicate POST`, async () => {
    const data = comparisonSession('reject-key');
    const calls = [];
    const harness = renderStage3Page(data.id, {
      loadSession: async () => structuredClone(data),
      regenerateQuestionFn: async (_sid, _id, key, { reasons }) => {
        calls.push({ key, reasons });
        throw error;
      },
    });
    try {
      await harness.render();
      await openReviewActions(harness);
      await act(async () => harness.container.querySelector('[data-review-regenerate]').click());
      await act(async () => harness.container.querySelector('fieldset').querySelector('input').click());
      await confirmInspection(harness);
      assert.deepEqual(calls[0].reasons, ['INCORRECT_ANSWER']);

      await act(async () => harness.container.querySelector('[data-review-regenerate]').click());
      await confirmInspection(harness);
      assert.equal(calls.length, 2, 'Only original request and safe replay are sent');
      assert.equal(calls[0].key, calls[1].key);
      assert.deepEqual(calls[0].reasons, calls[1].reasons);
    } finally { await harness.unmount(); }
  });
}

test('A01-13 older same-session read cannot undo a later confirmed accept', async () => {
  const data = comparisonSession('read-order');
  let reads = 0, finishOldRead;
  const harness = renderStage3Page(data.id, {
    loadSession: async () => {
      const snapshot = structuredClone(data);
      if (++reads === 2) return new Promise(resolve => { finishOldRead = () => resolve(snapshot); });
      return snapshot;
    },
    acceptQuestionFn: async (_sid, id) => {
      data.exam_versions.flatMap(v => v.questions).find(q => q.id === id).status = 'approved';
      return { question_id: id, status: 'approved', is_current: true };
    },
  });
  try {
    await harness.render();
    await act(async () => harness.container.querySelector('[data-review-inline-approve]').click());
    await act(async () => harness.container.querySelector('[data-review-nav-q="2"]').click());
    const approve = harness.container.querySelector('[data-review-inline-approve]');
    assert.equal(approve.getAttribute('disabled'), null);
    await act(async () => approve.click());
    assert.equal(reads, 2, 'Single-flight không mở GET reconciliation đồng thời khi GET #2 đang pending');
    await act(async () => finishOldRead());
    assert.equal(reads, 3, 'Sau khi GET #2 hoàn tất phải chạy GET #3 đối soát mutation còn lại');
    assert.match(harness.container.textContent, /Đã duyệt 2\/4 câu/);
  } finally { await harness.unmount(); }
});

test('A01-08 all slots approved still requires server readiness', async () => {
  const data = comparisonSession('not-ready');
  data.status = 'reviewed';
  data.progress = { ready: false };
  for (const version of data.exam_versions) for (const question of version.questions) question.status = 'approved';
  const harness = renderStage3Page(data.id, { loadSession: async () => data });
  try {
    await harness.render();
    assert.match(harness.container.textContent, /Đã duyệt 4\/4 câu/);
    assert.notEqual(harness.container.querySelector('[data-review-finalize]').getAttribute('disabled'), null);
  } finally { await harness.unmount(); }
});

test('A01-07 refresh reads the current accepted, regenerated or reverted slot', async () => {
  const url = new URL('../../../../backend/tests/fixtures/ext01_review_transitions.json', import.meta.url);
  const { snapshots } = JSON.parse(readFileSync(url, 'utf8'));
  for (const name of ['accepted', 'regenerated', 'reverted', 'reverted_accepted']) {
    const snapshot = snapshots[name];
    const candidate = snapshot.versions[0].slots[0].candidate;
    const harness = renderStage3Page(snapshot.session_id, { loadSession: async () => structuredClone(snapshot) });
    try {
      await harness.render();
      const panel = harness.container.querySelector('[data-review-variant]');
      assert.ok(panel.textContent.includes(candidate.content));
      assert.equal(panel.querySelector('[data-answer-key]').getAttribute('data-answer-key'), candidate.correct_key);
      const inlineApprove = panel.querySelector('[data-review-inline-approve]');
      assert.equal(inlineApprove.getAttribute('disabled'), null, 'Đã duyệt vẫn bấm được để bỏ duyệt');
      assert.equal(inlineApprove.getAttribute('aria-pressed'), String(candidate.status === 'approved'));
      if (candidate.is_reverted) assert.match(panel.textContent, /Chưa có lời giải/);
    } finally { await harness.unmount(); }
  }
});

test('A01-13 first visit cannot overwrite a new read after A to B to A', async () => {
  let finishFirst, reads = 0;
  const harness = renderStage3Page('A', {
    loadSession: async id => {
      const data = comparisonSession(id);
      data.title = reads++ === 0 ? 'First visit' : 'Latest visit';
      if (reads === 1) return new Promise(resolve => { finishFirst = () => resolve(data); });
      return data;
    },
  });
  try {
    await harness.render();
    await harness.navigate('B');
    await harness.navigate('A');
    await act(async () => finishFirst());
    assert.equal(harness.container.querySelector('h1').textContent, 'Latest visit');
  } finally { await harness.unmount(); }
});


test('Q04 shuffle-only Review is read-only and keeps server-ready Preview available', async () => {
  const url = new URL('../../../../backend/tests/fixtures/ext01_review_transitions.json', import.meta.url);
  const { snapshots } = JSON.parse(readFileSync(url, 'utf8'));
  const snapshot = structuredClone(snapshots.accepted);
  snapshot.generation_mode = 'shuffle_only';
  snapshot.versions[0].slots[0].result_kind = 'ORIGINAL_CLONE';
  const harness = renderStage3Page(snapshot.session_id, { loadSession: async () => snapshot });
  try {
    await harness.render();
    assert.equal(harness.container.querySelector('[data-review-inline-approve]'), null);
    assert.equal(reviewActionOpener(harness), null);
    assert.equal(harness.container.querySelector('[role="dialog"]'), null);
    for (const action of ['approve', 'regenerate', 'revert']) {
      assert.equal(harness.container.querySelector(`[data-review-${action}]`), null);
    }
    assert.equal(harness.container.querySelector('[data-review-finalize]').getAttribute('disabled'), null);
  } finally { await harness.unmount(); }
});

test('Q04 AI-mode clone slot permits Accept and Revert without offering Reject', async () => {
  const url = new URL('../../../../backend/tests/fixtures/ext01_review_transitions.json', import.meta.url);
  const { snapshots } = JSON.parse(readFileSync(url, 'utf8'));
  const snapshot = structuredClone(snapshots.clone);
  snapshot.generation_mode = 'ai_generation';
  snapshot.versions[0].slots[0].result_kind = 'ORIGINAL_CLONE';
  const harness = renderStage3Page(snapshot.session_id, { loadSession: async () => snapshot });
  try {
    await harness.render();
    assert.equal(harness.container.querySelector('[data-review-inline-approve]').getAttribute('disabled'), null);
    await openReviewActions(harness);
    assert.ok(harness.container.querySelector('[data-review-revert]'));
    assert.equal(harness.container.querySelector('[data-review-regenerate]'), null);
  } finally { await harness.unmount(); }
});


test('S06 không hiển thị badge Chỉ đọc trên card nguồn và nút Xem thông tin lần sinh ở footer', async () => {
  const url = new URL('../../../../backend/tests/fixtures/ext01_review_transitions.json', import.meta.url);
  const { snapshots } = JSON.parse(readFileSync(url, 'utf8'));
  const snapshot = structuredClone(snapshots.clone);
  snapshot.generation_mode = 'ai_generation';
  const harness = renderStage3Page(snapshot.session_id, { loadSession: async () => snapshot });
  try {
    await harness.render();
    assert.equal(harness.container.querySelector('.stage3-readonly-badge'), null);
    assert.doesNotMatch(harness.container.textContent, /Chỉ đọc/);
    assert.doesNotMatch(harness.container.textContent, /Xem thông tin lần sinh/);
    assert.equal(harness.container.querySelector('a[href="/dashboard"]'), null);
  } finally { await harness.unmount(); }
});

test('S06 hiển thị thanh tiến độ đồng bộ với Stage 1 và Stage 2', async () => {
  const url = new URL('../../../../backend/tests/fixtures/ext01_review_transitions.json', import.meta.url);
  const { snapshots } = JSON.parse(readFileSync(url, 'utf8'));
  const snapshot = structuredClone(snapshots.clone);
  snapshot.generation_mode = 'ai_generation';
  const harness = renderStage3Page(snapshot.session_id, { loadSession: async () => snapshot });
  try {
    await harness.render();
    const header = harness.container.querySelector('.stage3-session-header');
    assert.ok(header);
    assert.equal(header.tagName.toLowerCase(), 'header');
    assert.equal(header.querySelector('.stage3-brand'), null);
    assert.equal(header.querySelector('[aria-label="EXAM MIRROR"]'), null);
    assert.doesNotMatch(header.textContent, /EXAM MIRROR/i);
    const stepper = harness.container.querySelector('.exam-flow-stepper');
    assert.ok(stepper);
    assert.equal(stepper.tagName.toLowerCase(), 'ol');
    assert.equal(stepper.getAttribute('aria-label'), 'Tiến trình tạo đề');
    const items = [...stepper.querySelectorAll('li')];
    assert.equal(items.length, 4);
    assert.match(items[0].textContent, /Nhập đề gốc/);
    assert.match(items[1].textContent, /Cấu hình và sinh đề/);
    assert.match(items[2].textContent, /03Kiểm duyệt/);
    assert.match(items[3].textContent, /04\s*Rà soát và phê duyệt/);
    assert.equal(items[0].getAttribute('aria-current'), null);
    assert.equal(items[1].getAttribute('aria-current'), null);
    assert.equal(items[2].getAttribute('aria-current'), 'step');
    assert.equal(items[3].getAttribute('aria-current'), null);
    assert.ok(items[0].querySelector('.exam-flow-check'));
    assert.ok(items[1].querySelector('.exam-flow-check'));
    assert.ok(items[2].querySelector('.exam-flow-pill'));
    assert.equal(items[2].querySelector('.exam-flow-pill-num')?.textContent, '03');
  } finally { await harness.unmount(); }
});

test('F144-08: khi kiểm duyệt sớm song song với generating, bước 02 hiển thị đang xử lý thay vì đã hoàn tất', async () => {
  const data = comparisonSession('early-stepper');
  data.status = 'generating';
  data.generation_focus = { snapshot_id: 'snap', source_position: 1, revision: 0, window_end: 2, lease_active: true };
  const harness = renderStage3Page(data.id, { loadSession: async () => data });
  try {
    await harness.render();
    const stepper = harness.container.querySelector('.exam-flow-stepper');
    assert.ok(stepper);
    const items = [...stepper.querySelectorAll('li')];
    assert.equal(items.length, 4);
    assert.ok(items[0].getAttribute('class').includes('is-completed'));
    assert.ok(items[1].getAttribute('class').includes('is-processing'));
    assert.equal(items[1].querySelector('.exam-flow-check'), null);
    assert.match(items[1].textContent, /đang sinh song song/);
    assert.equal(items[2].getAttribute('aria-current'), 'step');
  } finally { await harness.unmount(); }
});

test('F144-10 / F166-G2-01: restore giữ focus câu 1 chưa xong, vẫn cho chọn và duyệt câu 2 đã lưu', async () => {
  const acceptCalls = [];
  const snapshot = {
    id: 'early-q2',
    status: 'generating',
    generation_mode: 'ai_generation',
    generation_focus: { snapshot_id: 'snap-1', source_position: 1, revision: 1, window_end: 2, lease_active: true },
    progress: { expected_slots: 2, current_slots: 1, approved_slots: 0, missing_slots: 1, ready: false },
    source_questions: [
      { id: 'src-1', question_no: 1, raw_content: 'Câu nguồn 1' },
      { id: 'src-2', question_no: 2, raw_content: 'Câu nguồn 2' },
    ],
    exam_versions: [{
      version_index: 1,
      version_code: '101',
      questions: [{
        id: 'cand-2-1', question_no: 2, status: 'pending_review', content: 'Biến thể câu 2 sẵn sàng',
        correct_key: 'A', options: { A: '1', B: '2', C: '3', D: '4' }, solution_md: 'Lời giải 2',
      }],
      slots: [
        { question_no: 1, generation_state: 'generating' },
        { question_no: 2, generation_state: 'done' },
      ],
    }],
  };
  const harness = renderStage3Page('early-q2', {
    loadSession: async () => structuredClone(snapshot),
    acceptQuestionFn: async (_sid, qId) => {
      acceptCalls.push(qId);
      snapshot.exam_versions[0].questions[0].status = 'approved';
      snapshot.progress.approved_slots = 1;
      return { question_id: qId, status: 'approved', is_current: true };
    },
  });
  try {
    await harness.render();
    // Canonical restore remains on the missing source; ready siblings stay navigable.
    assert.equal(harness.container.querySelector('[data-review-nav-q="1"]').getAttribute('aria-current'), 'true');
    assert.notEqual(harness.container.querySelector('[data-review-inline-approve]').getAttribute('disabled'), null);
    await act(async () => harness.container.querySelector('[data-review-nav-q="2"]').click());
    assert.equal(harness.container.querySelector('[data-review-nav-q="2"]').getAttribute('aria-current'), 'true');
    assert.match(harness.container.textContent, /Biến thể câu 2 sẵn sàng/);
    assert.notEqual(harness.container.querySelector('[data-review-finalize]').getAttribute('disabled'), null);

    // Duyệt được biến thể câu 2 trong lúc session đang generating
    const approveBtn = harness.container.querySelector('[data-review-inline-approve]');
    assert.equal(approveBtn.getAttribute('disabled'), null);
    await act(async () => approveBtn.click());
    assert.deepEqual(acceptCalls, ['cand-2-1']);
    assert.match(harness.container.querySelector('[data-review-inline-approve]').textContent, /Đã duyệt/);

    // Chuyển sang câu 1 đang sinh: không cho phép duyệt biến thể chưa tồn tại
    await act(async () => harness.container.querySelector('[data-review-nav-q="1"]').click());
    assert.match(harness.container.textContent, /Đang sinh/);
    assert.notEqual(harness.container.querySelector('[data-review-inline-approve]').getAttribute('disabled'), null);
    assert.notEqual(harness.container.querySelector('[data-review-finalize]').getAttribute('disabled'), null);
  } finally {
    await harness.unmount();
  }
});

test('F144-10: polling trong generating cập nhật câu mới, bảo toàn kết quả duyệt cũ và chặn callback khi đổi tài khoản', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const originalAuth = useAuthStore.getState();
  let resolvePoll;
  let loadCalls = 0;
  const base = {
    id: 'early-poll',
    status: 'generating',
    generation_mode: 'ai_generation',
    generation_focus: { snapshot_id: 'snap-poll', source_position: 1, revision: 0, window_end: 2, lease_active: true },
    progress: { expected_slots: 2, current_slots: 1, approved_slots: 1, missing_slots: 1, ready: false },
    source_questions: [
      { id: 'src-1', question_no: 1, raw_content: 'Nguồn 1' },
      { id: 'src-2', question_no: 2, raw_content: 'Nguồn 2' },
    ],
    exam_versions: [{
      version_index: 1,
      version_code: '101',
      questions: [{
        id: 'cand-1', question_no: 1, status: 'approved', content: 'Biến thể 1 đã duyệt',
        correct_key: 'A', options: { A: '1', B: '2', C: '3', D: '4' }, solution_md: 'Lời giải 1',
      }],
      slots: [
        { question_no: 1, generation_state: 'done' },
        { question_no: 2, generation_state: 'generating' },
      ],
    }],
  };
  const harness = renderStage3Page('early-poll', {
    updateGenerationFocusFn: async (_sid, focus, position) => ({ ...focus, source_position: position, revision: focus.revision + 1 }),
    loadSession: async () => {
      loadCalls += 1;
      if (loadCalls === 1) return structuredClone(base);
      if (loadCalls === 2) {
        return {
          ...structuredClone(base),
          progress: { expected_slots: 2, current_slots: 2, approved_slots: 1, missing_slots: 0, ready: false },
          exam_versions: [{
            version_index: 1,
            version_code: '101',
            questions: [
              base.exam_versions[0].questions[0],
              {
                id: 'cand-2', question_no: 2, status: 'pending_review', content: 'Biến thể 2 mới xuất hiện',
                correct_key: 'B', options: { A: '1', B: '2', C: '3', D: '4' }, solution_md: 'Lời giải 2',
              },
            ],
            slots: [
              { question_no: 1, generation_state: 'done' },
              { question_no: 2, generation_state: 'done' },
            ],
          }],
        };
      }
      if (loadCalls === 3) {
        return new Promise((resolve) => { resolvePoll = resolve; });
      }
      return { ...structuredClone(base), title: 'NEW_ACCOUNT_TITLE' };
    },
  });
  try {
    await harness.render();
    assert.match(harness.container.textContent, /Biến thể 1 đã duyệt/);
    assert.match(harness.container.textContent, /Đã duyệt 1\/2 câu/);

    // Đợi poll lần 2 (timer 0ms / 2000ms) cập nhật câu 2 mới xuất hiện nhưng giữ câu 1 đã duyệt
    await act(async () => t.mock.timers.tick(0));
    assert.match(harness.container.textContent, /Đã sinh 2\/2 biến thể/);
    assert.match(harness.container.textContent, /Đã duyệt 1\/2 câu/);
    await act(async () => harness.container.querySelector('[data-review-nav-q="2"]').click());
    assert.match(harness.container.textContent, /Biến thể 2 mới xuất hiện/);

    await act(async () => t.mock.timers.tick(0));
    assert.ok(resolvePoll, 'An old-account polling response is held before switching');

    // Đổi tài khoản -> hủy tác động của response tài khoản cũ
    await act(async () => useAuthStore.setState({
      user: { id: 'another-review-teacher' },
      sessionVersion: originalAuth.sessionVersion + 1,
    }));
    if (resolvePoll) {
      await act(async () => resolvePoll({
        ...structuredClone(base),
        title: 'LEAKED_OLD_ACCOUNT_TITLE',
      }));
    }
    assert.equal(harness.container.textContent.includes('LEAKED_OLD_ACCOUNT_TITLE'), false);
    assert.match(harness.container.textContent, /NEW_ACCOUNT_TITLE/);
  } finally {
    await harness.unmount();
    useAuthStore.setState(originalAuth);
    t.mock.timers.reset();
  }
});

test('S06 question index renders compact prefix/num wrappers and switches aria-current cleanly on click and keyboard', async () => {
  const data = comparisonSession('s06-compact-index');
  data.source_questions = Array.from({ length: 5 }, (_, i) => ({
    id: `src-${i + 1}`, question_no: i + 1, content: `Nguồn ${i + 1}`,
  }));
  const harness = renderStage3Page(data.id, { loadSession: async () => data });
  try {
    await harness.render();
    const navButtons = Array.from(harness.container.querySelectorAll('[data-review-nav-q]'));
    assert.equal(navButtons.length, 5);
    navButtons.forEach((btn, idx) => {
      const qNo = String(idx + 1);
      assert.ok(btn.querySelector('.stage3-nav-prefix'), `Câu ${qNo} thiếu .stage3-nav-prefix`);
      assert.equal(btn.querySelector('.stage3-nav-num')?.textContent, qNo);
      assert.match(btn.getAttribute('aria-label'), new RegExp(`^Câu ${qNo}: `));
    });
    assert.deepEqual(
      navButtons.map((btn) => btn.getAttribute('aria-current') === 'true'),
      [true, false, false, false, false],
    );

    await act(async () => harness.container.querySelector('[data-review-nav-q="3"]').click());
    assert.deepEqual(
      navButtons.map((btn) => btn.getAttribute('aria-current') === 'true'),
      [false, false, true, false, false],
    );

    const third = harness.container.querySelector('[data-review-nav-q="3"]');
    await act(async () => third.dispatchEvent({ type: 'keydown', key: 'ArrowRight', bubbles: true, preventDefault() {} }));
    assert.deepEqual(
      navButtons.map((btn) => btn.getAttribute('aria-current') === 'true'),
      [false, false, false, true, false],
    );
  } finally {
    await harness.unmount();
  }
});

test('S06 inline accept auto-advances across all codes per question (101 -> 102 -> 103 -> Q2 101) and focuses finalize when done', async () => {
  const data = {
    id: 's06-question-first-queue',
    status: 'generated',
    generation_focus: { snapshot_id: 'snap-queue', source_position: 1, revision: 0, window_end: 2, lease_active: false },
    config: { n_versions: 3 },
    progress: { ready: false, expected_slots: 6, approved_slots: 0 },
    source_questions: [1, 2].map((number) => ({
      id: `source-${number}`, question_no: number, content: `Nguồn ${number}`,
      options: ['Một', 'Hai', 'Ba', 'Bốn'], correct_key: 'A',
    })),
    exam_versions: [1, 2, 3].map((version) => ({
      version_index: version,
      version_code: String(100 + version),
      questions: [1, 2].map((number) => ({
        id: `candidate-${version}-${number}`,
        source_question_id: `source-${number}`,
        question_no: number,
        status: 'pending_review',
        content: `Biến thể câu ${number} mã ${100 + version}`,
        options: ['Một', 'Hai', 'Ba', 'Bốn'],
        correct_key: 'B',
        solution_md: 'Lời giải',
      })),
    })),
  };
  const approvedCalls = [];
  const harness = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
    acceptQuestionFn: async (_sid, id) => {
      approvedCalls.push(id);
      for (const version of data.exam_versions) {
        for (const q of version.questions) {
          if (q.id === id) q.status = 'approved';
        }
      }
      data.progress.approved_slots = approvedCalls.length;
      if (approvedCalls.length === 6) {
        data.status = 'reviewed';
        data.progress.ready = true;
      }
      return { question_id: id, status: 'approved', is_current: true };
    },
  });
  try {
    await harness.render();
    const expectedSteps = [
      [1, 1],
      [1, 2],
      [1, 3],
      [2, 1],
      [2, 2],
      [2, 3],
    ];
    for (const [qNo, vIdx] of expectedSteps) {
      assert.equal(harness.container.querySelector(`[data-review-nav-q="${qNo}"]`).getAttribute('aria-current'), 'true');
      assert.equal(harness.container.querySelector(`[data-review-version="${vIdx}"]`).getAttribute('aria-selected'), 'true');
      assert.match(harness.container.querySelector('[data-review-variant]').textContent, new RegExp(`Biến thể câu ${qNo} mã ${100 + vIdx}`));
      await act(async () => harness.container.querySelector('[data-review-inline-approve]').click());
    }
    assert.deepEqual(approvedCalls, [
      'candidate-1-1',
      'candidate-2-1',
      'candidate-3-1',
      'candidate-1-2',
      'candidate-2-2',
      'candidate-3-2',
    ]);
    const finalizeBtn = harness.container.querySelector('[data-review-finalize]');
    assert.equal(finalizeBtn.getAttribute('disabled'), null);
    assert.ok(document.activeElement === finalizeBtn);
  } finally {
    await harness.unmount();
  }
});

test('S06 inspection dialog sets data-dialog-mode for inspect vs confirm and renders Paper Atelier reason cards', async () => {
  const data = comparisonSession('dialog-paper-atelier-ui');
  const harness = renderStage3Page(data.id, { loadSession: async () => data });
  try {
    await harness.render();
    await openReviewActions(harness);
    const dialog = harness.container.querySelector('[role="dialog"]');
    assert.equal(dialog.getAttribute('data-dialog-mode'), 'inspect');
    assert.ok(dialog.querySelector('.stage3-answer-pill')?.textContent.includes('Đáp án đúng: C'));
    assert.equal(dialog.querySelectorAll('.stage3-inspection-card').length, 2);

    await act(async () => dialog.querySelector('[data-review-regenerate]').click());
    assert.equal(dialog.getAttribute('data-dialog-mode'), 'confirm');
    assert.ok(dialog.querySelector('.stage3-confirm-scope'));
    const grid = dialog.querySelector('.stage3-reason-grid');
    assert.ok(grid);
    const options = Array.from(grid.querySelectorAll('.stage3-reason-option'));
    assert.equal(options.length, 6);
    assert.equal(options[0].getAttribute('data-checked'), 'false');

    await act(async () => options[0].querySelector('input').click());
    assert.equal(options[0].getAttribute('data-checked'), 'true');
    assert.match(dialog.querySelector('.stage3-reason-hint').textContent, /đã chọn 1/);

    await act(async () => Array.from(dialog.querySelectorAll('button')).find((b) => b.textContent === 'Hủy tạo lại').click());
    assert.equal(dialog.getAttribute('data-dialog-mode'), 'inspect');
  } finally {
    await harness.unmount();
  }
});

test('S06 direct card regenerate closes modal after confirmed snapshot and prevents duplicate confirm click', async () => {
  const data = comparisonSession('s06-card-regen-close');
  let resolveRegen;
  const calls = [];
  const harness = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
    regenerateQuestionFn: async (session, candidate, key, options) => {
      calls.push({ session, candidate, key, options });
      return new Promise((resolve) => {
        resolveRegen = () => {
          data.exam_versions[0].questions[0].id = 'candidate-1-1-regen';
          data.exam_versions[0].questions[0].content = 'Biến thể mới đã xác nhận';
          resolve({ question_id: 'candidate-1-1-regen', regenerated_from_id: candidate });
        };
      });
    },
  });
  try {
    await harness.render();
    await act(async () => harness.container.querySelector('[data-review-card-regenerate]').click());
    const modal = harness.container.querySelector('[role="dialog"]');
    assert.equal(modal.getAttribute('data-dialog-mode'), 'confirm');
    const confirmBtn = modal.querySelector('[data-review-confirm]');
    await act(async () => {
      confirmBtn.click();
      confirmBtn.click();
    });
    assert.equal(calls.length, 1);
    assert.notEqual(confirmBtn.getAttribute('disabled'), null);
    await act(async () => resolveRegen());
    assert.equal(harness.container.querySelector('[role="dialog"]'), null);
    assert.match(harness.container.textContent, /Biến thể mới đã xác nhận/);
  } finally {
    await harness.unmount();
  }
});

test('S06 direct card revert closes modal after confirmed snapshot and updates reverted badge', async () => {
  const data = comparisonSession('s06-card-revert-close');
  data.confirmation_id = 'confirmed';
  data.job_snapshot_id = 'job';
  const calls = [];
  const harness = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
    revertQuestionFn: async (session, candidate, key) => {
      calls.push({ session, candidate, key });
      Object.assign(data.exam_versions[0].questions[0], {
        id: 'candidate-1-1-reverted',
        content: 'Câu đã khôi phục đề gốc',
        is_reverted: true,
        origin: 'reverted',
      });
      return { question_id: 'candidate-1-1-reverted', status: 'pending_review', is_current: true, is_reverted: true };
    },
  });
  try {
    await harness.render();
    await act(async () => harness.container.querySelector('[data-review-card-revert]').click());
    const modal = harness.container.querySelector('[role="dialog"]');
    assert.equal(modal.getAttribute('data-dialog-mode'), 'confirm');
    await confirmInspection(harness);
    assert.equal(calls.length, 1);
    assert.equal(harness.container.querySelector('[role="dialog"]'), null);
    assert.match(harness.container.textContent, /Đã khôi phục đề gốc — cần duyệt lại/);
  } finally {
    await harness.unmount();
  }
});

test('S06 direct card confirmation keeps modal open with alert when mutation fails', async () => {
  const data = comparisonSession('s06-card-confirm-error');
  data.confirmation_id = 'confirmed';
  data.job_snapshot_id = 'job';
  const harness = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
    revertQuestionFn: async () => {
      throw { response: { status: 409, data: { error_code: 'ERR_QUESTION_NOT_CURRENT', error_message: 'Không thể khôi phục lúc này' } } };
    },
  });
  try {
    await harness.render();
    await act(async () => harness.container.querySelector('[data-review-card-revert]').click());
    await confirmInspection(harness);
    const modal = harness.container.querySelector('[role="dialog"]');
    assert.ok(modal, 'Modal phải giữ mở khi thao tác thất bại');
    assert.match(modal.querySelector('[role="alert"]')?.textContent || '', /Không thể khôi phục lúc này/);
  } finally {
    await harness.unmount();
  }
});

test('S06 optimistic approval updates button and progress immediately before server confirms', async () => {
  const data = comparisonSession('s06-optimistic-ok');
  data.config = { n_versions: 1 };
  data.source_questions = [data.source_questions[0]];
  data.exam_versions = [
    { ...data.exam_versions[0], questions: [data.exam_versions[0].questions[0]] },
  ];
  let resolveAccept;
  const harness = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
    acceptQuestionFn: async () => new Promise((resolve) => {
      resolveAccept = () => {
        data.exam_versions[0].questions[0].status = 'approved';
        data.status = 'reviewed';
        data.progress = { ready: true };
        resolve({ question_id: data.exam_versions[0].questions[0].id, status: 'approved', is_current: true });
      };
    }),
  });
  try {
    await harness.render();
    const approveBtn = harness.container.querySelector('[data-review-inline-approve]');
    const finalizeBtn = harness.container.querySelector('[data-review-finalize]');
    assert.equal(approveBtn.textContent.trim(), 'Duyệt biến thể');
    assert.match(harness.container.textContent, /Đã duyệt 0\/1 câu/);

    await act(async () => {
      approveBtn.click();
    });

    // While accept request is still in flight, UI shows approved state optimistically
    assert.equal(approveBtn.textContent.trim(), 'Đã duyệt');
    assert.equal(approveBtn.getAttribute('data-optimistic-approved'), 'true');
    assert.ok((approveBtn.getAttribute('class') || '').includes('is-approved'));
    assert.notEqual(approveBtn.getAttribute('disabled'), null);
    assert.match(harness.container.textContent, /Đã duyệt 1\/1 câu/);
    // Finalize stays locked until server confirms
    assert.notEqual(finalizeBtn.getAttribute('disabled'), null);

    await act(async () => resolveAccept());
    assert.equal(approveBtn.getAttribute('data-optimistic-approved'), null);
    assert.equal(finalizeBtn.getAttribute('disabled'), null);
  } finally {
    await harness.unmount();
  }
});

test('S06 optimistic approval rolls back and pops top-right toast on failure and repeat retry', async () => {
  const data = comparisonSession('s06-optimistic-rollback');
  data.config = { n_versions: 1 };
  data.source_questions = [data.source_questions[0]];
  data.exam_versions = [
    { ...data.exam_versions[0], questions: [data.exam_versions[0].questions[0]] },
  ];
  let rejectAccept;
  let acceptCalls = 0;
  const harness = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
    acceptQuestionFn: async () => {
      acceptCalls += 1;
      return new Promise((_, reject) => {
        rejectAccept = () => reject({
          response: { status: 409, data: { error_code: 'ERR_QUESTION_NOT_CURRENT', error_message: 'Lỗi kết nối máy chủ' } },
        });
      });
    },
  });
  try {
    await harness.render();
    const approveBtn = harness.container.querySelector('[data-review-inline-approve]');

    // First attempt -> optimistic -> server rejects -> rollback + toast
    await act(async () => {
      approveBtn.click();
    });
    assert.equal(approveBtn.textContent.trim(), 'Đã duyệt');
    assert.match(harness.container.textContent, /Đã duyệt 1\/1 câu/);

    await act(async () => rejectAccept());

    assert.equal(approveBtn.textContent.trim(), 'Duyệt biến thể');
    assert.equal(approveBtn.getAttribute('disabled'), null);
    assert.equal(approveBtn.getAttribute('data-optimistic-approved'), null);
    assert.match(harness.container.textContent, /Đã duyệt 0\/1 câu/);

    let toasts = harness.container.querySelectorAll('[data-review-toast]');
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0].getAttribute('role'), 'alert');
    assert.match(toasts[0].textContent, /Chưa lưu được thao tác duyệt/);
    assert.match(toasts[0].textContent, /Lỗi kết nối máy chủ/);

    // Dismiss toast and retry with the same server error -> toast must appear again
    await act(async () => toasts[0].querySelector('[aria-label="Đóng thông báo"]').click());
    assert.equal(harness.container.querySelectorAll('[data-review-toast]').length, 0);

    await act(async () => {
      approveBtn.click();
    });
    assert.equal(acceptCalls, 2);
    await act(async () => rejectAccept());

    toasts = harness.container.querySelectorAll('[data-review-toast]');
    assert.equal(toasts.length, 1);
    assert.match(toasts[0].textContent, /hoàn tác/i);
  } finally {
    await harness.unmount();
  }
});

test('getVariantWarningFlags suppresses only non-actionable validation warnings and keeps real/fallback warnings', () => {
  // 1. Valid question
  assert.deepEqual(
    getVariantWarningFlags({
      has_warning: false,
      validation_report: {
        checks: [{ check_name: 'answer_verified', passed: true, status: 'verified' }],
      },
    }),
    { isFallback: false, hasWarning: false }
  );

  // 2. Only listed unknown checks
  assert.deepEqual(
    getVariantWarningFlags({
      has_warning: true,
      validation_report: {
        checks: [
          { check_name: 'solution_reasoning', passed: false, status: 'unknown' },
          { check_name: 'blueprint_equivalence', passed: false, status: 'unknown' },
          { check_name: 'parameter_coverage', passed: false, status: 'unknown' },
          { check_name: 'validation_confidence', passed: false, status: 'unknown' },
        ],
      },
    }),
    { isFallback: false, hasWarning: false }
  );

  // 3. answer_verified = unsupported
  assert.deepEqual(
    getVariantWarningFlags({
      has_warning: true,
      validation_report: {
        checks: [{ check_name: 'answer_verified', passed: false, status: 'unsupported' }],
      },
    }),
    { isFallback: false, hasWarning: false }
  );

  // 4. answer_verified = timeout
  assert.deepEqual(
    getVariantWarningFlags({
      has_warning: true,
      validation_report: {
        checks: [{ check_name: 'answer_verified', passed: false, status: 'timeout' }],
      },
    }),
    { isFallback: false, hasWarning: false }
  );

  // 5. Legacy report with all 6 ignorable check pairs
  assert.deepEqual(
    getVariantWarningFlags({
      has_warning: true,
      validation_report: {
        checks: [
          { check_name: 'solution_consistency', passed: true, status: 'verified' },
          { check_name: 'solution_reasoning', passed: false, status: 'unknown' },
          { check_name: 'blueprint_equivalence', passed: false, status: 'unknown' },
          { check_name: 'parameter_coverage', passed: false, status: 'unknown' },
          { check_name: 'validation_confidence', passed: false, status: 'unknown' },
          { check_name: 'answer_verified', passed: false, status: 'unsupported' },
          { check_name: 'answer_verified', passed: false, status: 'timeout' },
        ],
      },
    }),
    { isFallback: false, hasWarning: false }
  );

  // 6. answer_verified = failed
  assert.deepEqual(
    getVariantWarningFlags({
      has_warning: true,
      validation_report: {
        checks: [{ check_name: 'answer_verified', passed: false, status: 'failed' }],
      },
    }),
    { isFallback: false, hasWarning: true }
  );

  // 7. Real failure mixed with ignorable warnings
  assert.deepEqual(
    getVariantWarningFlags({
      has_warning: true,
      validation_report: {
        checks: [
          { check_name: 'solution_reasoning', passed: false, status: 'unknown' },
          { check_name: 'answer_verified', passed: false, status: 'unsupported' },
          { check_name: 'parameter_bounds', passed: false, status: 'failed' },
        ],
      },
    }),
    { isFallback: false, hasWarning: true }
  );

  // 8. Unclassified failed check (including unknown/timeout for other check names)
  assert.deepEqual(
    getVariantWarningFlags({
      has_warning: true,
      validation_report: {
        checks: [{ check_name: 'other_check', passed: false, status: 'unknown' }],
      },
    }),
    { isFallback: false, hasWarning: true }
  );
  assert.deepEqual(
    getVariantWarningFlags({
      has_warning: true,
      validation_report: {
        checks: [{ check_name: 'other_check', passed: false, status: 'timeout' }],
      },
    }),
    { isFallback: false, hasWarning: true }
  );

  // 9. has_warning=true but missing, empty, or malformed validation_report
  assert.equal(getVariantWarningFlags({ has_warning: true }).hasWarning, true);
  assert.equal(getVariantWarningFlags({ has_warning: true, validation_report: { checks: [] } }).hasWarning, true);
  assert.equal(getVariantWarningFlags({ has_warning: true, validation_report: { checks: ['bad'] } }).hasWarning, true);

  // 10. Fallback to source question preserves warning even with ignorable checks
  assert.deepEqual(
    getVariantWarningFlags({
      origin: 'confirmed_source_fallback',
      has_warning: true,
      validation_report: {
        checks: [{ check_name: 'answer_verified', passed: false, status: 'unsupported' }],
      },
    }),
    { isFallback: true, hasWarning: true }
  );

  // 11. Independent warning signals stay active
  assert.equal(
    getVariantWarningFlags({
      has_warning: true,
      warning_message: 'Cần kiểm tra nghiệm',
      validation_report: {
        checks: [{ check_name: 'answer_verified', passed: false, status: 'unsupported' }],
      },
    }).hasWarning,
    true
  );
  assert.equal(
    getVariantWarningFlags({
      has_warning: true,
      warning_flag: 'manual_check',
      validation_report: {
        checks: [{ check_name: 'answer_verified', passed: false, status: 'unsupported' }],
      },
    }).hasWarning,
    true
  );

  // T01: All checks passed but backend still reports has_warning=true
  assert.equal(
    getVariantWarningFlags({
      has_warning: true,
      validation_report: {
        checks: [{ check_name: 'answer_verified', passed: true, status: 'verified' }],
      },
    }).hasWarning,
    true
  );

  // T02: Report contains malformed check (missing check_name)
  assert.equal(
    getVariantWarningFlags({
      has_warning: true,
      validation_report: {
        checks: [
          { passed: true },
          { check_name: 'answer_verified', passed: false, status: 'unsupported' },
        ],
      },
    }).hasWarning,
    true
  );

  // T03: Independent warning in validation_report.message
  assert.equal(
    getVariantWarningFlags({
      has_warning: true,
      validation_report: {
        message: 'Cần kiểm tra điều kiện xác định',
        checks: [{ check_name: 'answer_verified', passed: false, status: 'unsupported' }],
      },
    }).hasWarning,
    true
  );

  // T04: Independent warning in validation_report.warning
  assert.equal(
    getVariantWarningFlags({
      has_warning: true,
      validation_report: {
        warning: 'Cần kiểm tra nghiệm',
        checks: [{ check_name: 'answer_verified', passed: false, status: 'unsupported' }],
      },
    }).hasWarning,
    true
  );

  // T05: Whitespace-only warning/message in validation_report
  assert.equal(
    getVariantWarningFlags({
      has_warning: true,
      validation_report: {
        warning: '   ',
        message: '   ',
        checks: [{ check_name: 'answer_verified', passed: false, status: 'unsupported' }],
      },
    }).hasWarning,
    false
  );

  // T06: Valid check with status=null alongside ignorable failure
  assert.equal(
    getVariantWarningFlags({
      has_warning: true,
      validation_report: {
        checks: [
          { check_name: 'syntax_valid', passed: true, status: null },
          { check_name: 'answer_verified', passed: false, status: 'unsupported' },
        ],
      },
    }).hasWarning,
    false
  );
});

test('Stage3ReviewPage đồng bộ ẩn cảnh báo dư thừa và giữ cảnh báo thật trên badge, thanh điều hướng và hộp thoại kiểm tra', async () => {
  const data = comparisonSession('review-warning-sync');
  data.exam_versions[0].questions[0] = {
    ...data.exam_versions[0].questions[0],
    has_warning: true,
    validation_report: {
      checks: [
        { check_name: 'solution_consistency', passed: true, status: 'verified' },
        { check_name: 'solution_reasoning', passed: false, status: 'unknown' },
        { check_name: 'blueprint_equivalence', passed: false, status: 'unknown' },
        { check_name: 'parameter_coverage', passed: false, status: 'unknown' },
        { check_name: 'validation_confidence', passed: false, status: 'unknown' },
        { check_name: 'answer_verified', passed: false, status: 'unsupported' },
      ],
    },
  };
  data.exam_versions[0].questions[1] = {
    ...data.exam_versions[0].questions[1],
    has_warning: true,
    validation_report: {
      checks: [
        { check_name: 'solution_reasoning', passed: false, status: 'unknown' },
        { check_name: 'answer_verified', passed: false, status: 'failed' },
      ],
    },
  };

  const harness = renderStage3Page(data.id, { loadSession: async () => structuredClone(data) });
  try {
    await harness.render();

    // Q1: suppressed on badge, nav bar, and inspection dialog
    const nav1 = harness.container.querySelector('[data-review-nav-q="1"]');
    assert.equal(nav1.getAttribute('aria-label'), 'Câu 1: Chờ duyệt');
    assert.equal(harness.container.textContent.includes('Cần thẩm định (Có cảnh báo)'), false);
    assert.equal(harness.container.textContent.includes('Câu hỏi có cảnh báo nghiệm hoặc ràng buộc cần lưu ý.'), false);

    await openReviewActions(harness);
    let dialog = harness.container.querySelector('[role="dialog"]');
    assert.ok(dialog);
    assert.equal(dialog.querySelector('.stage3-dialog-callout-warn'), null);
    await act(async () => dialog.querySelector('[aria-label="Đóng kiểm tra đáp án"]').click());

    // Q2: real failure shown on nav bar, badge, and inspection dialog
    const nav2 = harness.container.querySelector('[data-review-nav-q="2"]');
    assert.equal(nav2.getAttribute('aria-label'), 'Câu 2: Có cảnh báo');
    await act(async () => nav2.click());
    assert.equal(harness.container.textContent.includes('Cần thẩm định (Có cảnh báo)'), true);

    await openReviewActions(harness);
    dialog = harness.container.querySelector('[role="dialog"]');
    assert.ok(dialog);
    assert.ok(dialog.querySelector('.stage3-dialog-callout-warn'));
  } finally {
    await harness.unmount();
  }
});


test('BUG-15/19: rapid accepts advance and update source focus before reversed responses settle', async () => {
  const data = comparisonSession('accept-reversed');
  data.status = 'generating';
  data.generation_focus = { snapshot_id: 'rapid-snapshot', source_position: 1, revision: 0, window_end: 2, lease_active: true };
  const finish = new Map(), calls = [], focuses = [];
  const harness = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
    acceptQuestionFn: (_sid, id) => {
      calls.push(id);
      return new Promise(resolve => finish.set(id, () => {
        data.exam_versions.flatMap(v => v.questions).find(q => q.id === id).status = 'approved';
        resolve({ question_id: id, status: 'approved', is_current: true });
      }));
    },
    updateGenerationFocusFn: async (_sid, focus, position) => {
      focuses.push(position);
      data.generation_focus = { ...focus, source_position: position, revision: focus.revision + 1 };
      return data.generation_focus;
    },
  });
  try {
    await harness.render();
    assert.equal(harness.container.querySelector('[data-review-inspect]'), null);
    await act(async () => harness.container.querySelector('[data-review-inline-approve]').click());
    assert.equal(harness.container.querySelector('[data-review-version="2"]').getAttribute('aria-selected'), 'true');
    assert.deepEqual(focuses, [], 'A different code of the same source does not move generation focus');
    await act(async () => harness.container.querySelector('[data-review-version="1"]').click());
    const pendingApprove = harness.container.querySelector('[data-review-inline-approve]');
    assert.notEqual(pendingApprove.getAttribute('disabled'), null);
    await act(async () => pendingApprove.click());
    assert.equal(calls.length, 1, 'A pending candidate cannot submit a duplicate Accept');
    await act(async () => harness.container.querySelector('[data-review-version="2"]').click());
    await act(async () => harness.container.querySelector('[data-review-inline-approve]').click());
    assert.deepEqual(calls, ['candidate-1-1', 'candidate-2-1']);
    assert.equal(harness.container.querySelector('[data-review-nav-q="2"]').getAttribute('aria-current'), 'true');
    assert.equal(harness.container.querySelector('[data-review-version="1"]').getAttribute('aria-selected'), 'true');
    assert.deepEqual(focuses, [2], 'Focus is sent while both Accept requests are pending');
    assert.match(harness.container.textContent, /Đã duyệt 2\/4 câu/);
    assert.notEqual(harness.container.querySelector('[data-review-finalize]').getAttribute('disabled'), null);

    await act(async () => finish.get('candidate-2-1')());
    assert.match(harness.container.textContent, /Đã duyệt 2\/4 câu/, 'The snapshot cannot erase the older pending approval');
    await act(async () => finish.get('candidate-1-1')());
    assert.match(harness.container.textContent, /Đã duyệt 2\/4 câu/);
    assert.equal(harness.container.querySelector('[data-review-nav-q="2"]').getAttribute('aria-current'), 'true');
    assert.equal(harness.container.querySelector('[data-review-version="1"]').getAttribute('aria-selected'), 'true');
    assert.equal(harness.container.querySelector('[data-review-toast]'), null);
  } finally { await harness.unmount(); }
});

test('BUG-15: one failed Accept rolls back only its candidate and keeps the current destination', async () => {
  const data = comparisonSession('accept-one-fails');
  const finish = new Map(), calls = [];
  const harness = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
    acceptQuestionFn: (_sid, id) => {
      calls.push(id);
      return new Promise((resolve, reject) => finish.set(id, { resolve: () => {
        data.exam_versions.flatMap(v => v.questions).find(q => q.id === id).status = 'approved';
        resolve({ question_id: id, status: 'approved', is_current: true });
      }, reject: () => reject({
        response: { status: 409, data: { error_code: 'ERR_QUESTION_NOT_CURRENT', error_message: 'Accept could not be saved' } },
      }) }));
    },
  });
  try {
    await harness.render();
    await act(async () => harness.container.querySelector('[data-review-inline-approve]').click());
    await act(async () => harness.container.querySelector('[data-review-inline-approve]').click());
    await act(async () => finish.get('candidate-2-1').resolve());
    await act(async () => finish.get('candidate-1-1').reject());
    assert.match(harness.container.textContent, /Đã duyệt 1\/4 câu/);
    assert.equal(harness.container.querySelector('[data-review-nav-q="2"]').getAttribute('aria-current'), 'true');
    assert.equal(harness.container.querySelector('[data-review-version="1"]').getAttribute('aria-selected'), 'true');
    const toast = harness.container.querySelector('[data-review-toast]');
    assert.match(toast.textContent, /câu 1/);
    assert.match(toast.textContent, /101/);
    await act(async () => harness.container.querySelector('[data-review-nav-q="1"]').click());
    assert.equal(harness.container.querySelector('[data-review-inline-approve]').getAttribute('disabled'), null);
    await act(async () => harness.container.querySelector('[data-review-version="2"]').click());
    assert.match(harness.container.querySelector('[data-review-inline-approve]').textContent, /Đã duyệt/);
    assert.deepEqual(calls, ['candidate-1-1', 'candidate-2-1']);
  } finally { await harness.unmount(); }
});

test('BUG-19: Accept enters a missing same-source slot immediately and cannot approve it', async () => {
  const data = comparisonSession('accept-missing-next');
  data.status = 'generating';
  data.generation_focus = { snapshot_id: 'missing-next', source_position: 1, revision: 0, window_end: 2, lease_active: true };
  data.exam_versions[1].questions.shift();
  data.exam_versions[1].slots = [{ question_no: 1, generation_state: 'waiting' }, { question_no: 2, generation_state: 'done' }];
  let finish, calls = 0;
  const focuses = [];
  const harness = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
    acceptQuestionFn: () => { calls++; return new Promise(resolve => { finish = resolve; }); },
    updateGenerationFocusFn: async (_sid, focus, position) => { focuses.push(position); return focus; },
  });
  try {
    await harness.render();
    await act(async () => harness.container.querySelector('[data-review-inline-approve]').click());
    assert.equal(harness.container.querySelector('[data-review-nav-q="1"]').getAttribute('aria-current'), 'true');
    assert.equal(harness.container.querySelector('[data-review-version="2"]').getAttribute('aria-selected'), 'true');
    assert.match(harness.container.querySelector('[data-review-variant]').textContent, /Chưa sinh/);
    const approve = harness.container.querySelector('[data-review-inline-approve]');
    assert.notEqual(approve.getAttribute('disabled'), null);
    await act(async () => approve.click());
    assert.equal(calls, 1);
    assert.deepEqual(focuses, []);
    data.exam_versions[0].questions[0].status = 'approved';
    await act(async () => finish({ question_id: 'candidate-1-1' }));
    assert.equal(harness.container.querySelector('[data-review-version="2"]').getAttribute('aria-selected'), 'true');
  } finally { await harness.unmount(); }
});


test('BUG-15: a superseded reconciliation still confirms its own Accept without repainting newer approvals', async () => {
  const data = comparisonSession('accept-superseded-read');
  const finish = new Map();
  let reads = 0, finishOldRead;
  const harness = renderStage3Page(data.id, {
    loadSession: async () => {
      const snapshot = structuredClone(data);
      if (++reads === 2) return new Promise(resolve => { finishOldRead = () => resolve(snapshot); });
      return snapshot;
    },
    acceptQuestionFn: (_sid, id) => new Promise(resolve => finish.set(id, () => {
      data.exam_versions.flatMap(v => v.questions).find(q => q.id === id).status = 'approved';
      resolve({ question_id: id, status: 'approved', is_current: true });
    })),
  });
  try {
    await harness.render();
    await act(async () => harness.container.querySelector('[data-review-inline-approve]').click());
    await act(async () => harness.container.querySelector('[data-review-inline-approve]').click());
    await act(async () => finish.get('candidate-1-1')());
    assert.ok(finishOldRead);
    await act(async () => finish.get('candidate-2-1')());
    await act(async () => finishOldRead());
    assert.match(harness.container.textContent, /Đã duyệt 2\/4 câu/);
    assert.equal(harness.container.querySelector('[data-review-toast]'), null);
    assert.doesNotMatch(harness.container.textContent, /Chưa xác định được kết quả thao tác|Thao tác đã được lưu/);
    assert.equal(harness.container.querySelector('[data-review-nav-q="2"]').getAttribute('aria-current'), 'true');
  } finally { await harness.unmount(); }
});

test('BUG-19: focus conflict exposes explicit resync and retries the selected source using the latest revision', async () => {
  const data = comparisonSession('focus-resync');
  data.status = 'generating';
  data.generation_focus = { snapshot_id: 'focus-resync-snapshot', source_position: 1, revision: 0, window_end: 2, lease_active: true };
  const calls = [];
  const harness = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
    updateGenerationFocusFn: async (_sid, focus, position) => {
      calls.push({ position, revision: focus.revision });
      if (calls.length === 1) {
        throw { response: { status: 409, data: { detail: { focus: { ...focus, revision: 7 } } } } };
      }
      data.generation_focus = { ...focus, source_position: position, revision: 8 };
      return data.generation_focus;
    },
  });
  try {
    await harness.render();
    await act(async () => harness.container.querySelector('[data-review-nav-q="2"]').click());
    assert.equal(harness.container.querySelector('[data-review-nav-q="2"]').getAttribute('aria-current'), 'true');
    assert.deepEqual(calls, [{ position: 2, revision: 0 }]);
    assert.match(harness.container.textContent, /Chưa đồng bộ được vị trí sinh câu đang xem/);
    const resync = [...harness.container.querySelectorAll('button')].find(button => button.textContent === 'Đồng bộ vị trí sinh câu');
    assert.ok(resync);
    await act(async () => resync.click());
    assert.deepEqual(calls, [{ position: 2, revision: 0 }, { position: 2, revision: 7 }]);
    assert.doesNotMatch(harness.container.textContent, /Chưa đồng bộ được vị trí sinh câu đang xem/);
    assert.equal(harness.container.querySelector('[data-review-nav-q="2"]').getAttribute('aria-current'), 'true');
  } finally { await harness.unmount(); }
});


// Non-contiguous question numbers deliberately differ from source positions.
function restoreFocusSession(versions, focusCandidateVersion = null) {
  const data = comparisonSession('g2-restore-focus');
  data.status = 'generating';
  data.config = { n_versions: versions };
  data.source_questions = Array.from({ length: 10 }, (_, i) => ({ id: `source-${i}`, question_no: 10 + i * 2, raw_content: `Nguồn ${i}` }));
  data.progress = { ready: false, expected_slots: versions * 10, current_slots: versions, approved_slots: 0 };
  data.generation_focus = { snapshot_id: 'restore-focus', source_position: 5, revision: 8, window_end: 8, lease_active: true };
  const template = data.exam_versions[0].questions[0];
  data.exam_versions = Array.from({ length: versions }, (_, i) => ({
    version_index: i + 1, version_code: String(101 + i),
    questions: [{ ...template, id: `first-${i}`, question_no: 10 },
      ...(focusCandidateVersion === i + 1 ? [{ ...template, id: `focus-${i}`, question_no: 18 }] : [])],
    slots: data.source_questions.map(source => ({ question_no: source.question_no, generation_state: source.question_no === 10 ? 'done' : 'waiting' })),
  }));
  return data;
}

test('F166-G2-01: restore keeps canonical source with missing candidates, maps numbers, and wakes only expired leases', async t => {
  for (const versions of [1, 4]) for (const candidateVersion of [null, versions]) {
    await t.test(`${versions} versions / focus candidate ${candidateVersion}`, async t => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      const data = restoreFocusSession(versions, candidateVersion);
      const storage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
      Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
        getItem: () => JSON.stringify({ question: 10, version: 1 }), setItem() {},
      } });
      const calls = [];
      const h = renderStage3Page(data.id, {
        loadSession: async () => structuredClone(data),
        updateGenerationFocusFn: async (_sid, focus, position) => { calls.push(position); return { ...focus, source_position: position }; },
      });
      try {
        await h.render();
        assert.equal(h.container.querySelector('[aria-current="true"]').getAttribute('data-review-nav-q'), '18');
        assert.equal(h.container.querySelector(`[data-review-version="${candidateVersion ?? 1}"]`).getAttribute('aria-selected'), 'true');
        await act(async () => t.mock.timers.tick(0));
        assert.deepEqual(calls, [], 'Restoring current focus and active lease does not send focus updates');
        data.generation_focus.lease_active = false;
        await act(async () => t.mock.timers.tick(2000));
        assert.deepEqual(calls, [5], 'Expired waiting window wakes canonical source position');
        await act(async () => h.container.querySelector('[data-review-nav-q="10"]').click());
        assert.equal(h.container.querySelector('[aria-current="true"]').getAttribute('data-review-nav-q'), '10');
        await act(async () => t.mock.timers.tick(2000));
        assert.equal(h.container.querySelector('[aria-current="true"]').getAttribute('data-review-nav-q'), '10', 'Polling must not repeat restore');
      } finally {
        await h.unmount(); t.mock.timers.reset();
        if (storage) Object.defineProperty(globalThis, 'sessionStorage', storage);
        else delete globalThis.sessionStorage;
      }
    });
  }
});


test('UI-02: short question index has no paging or single-question arrows', async () => {
  const data = comparisonSession('ui-02-arrows');
  const h = renderStage3Page(data.id, { loadSession: async () => structuredClone(data) });
  try {
    await h.render();
    assert.equal(h.container.querySelector('[data-review-next-unreviewed]'), null);
    assert.equal(h.container.querySelector('[aria-label="Câu trước"]'), null);
    assert.equal(h.container.querySelector('[aria-label="Câu tiếp theo"]'), null);
    assert.equal(h.container.querySelector('.stage3-page-arrow'), null);
    await act(async () => h.container.querySelector('[data-review-nav-q="2"]').click());
    assert.equal(h.container.querySelector('[data-review-nav-q="2"]').getAttribute('aria-current'), 'true');
  } finally { await h.unmount(); }
});

test('UI-03: approved variant card shows Đã duyệt on footer button without duplicate header badge', async () => {
  const data = comparisonSession('ui-03-no-dup-badge');
  data.exam_versions[0].questions[0].status = 'approved';
  const h = renderStage3Page(data.id, { loadSession: async () => structuredClone(data) });
  try {
    await h.render();
    const card = h.container.querySelector('.stage3-variant-card');
    assert.ok(card);
    const header = card.childNodes[0];
    assert.ok(header);
    assert.equal(header.textContent.includes('Đã duyệt'), false);
    const footerBtn = h.container.querySelector('[data-review-inline-approve]');
    assert.ok(footerBtn);
    assert.match(footerBtn.textContent, /Đã duyệt/);
  } finally { await h.unmount(); }
});

test('F166-G2-03: stale reconciliation snapshot cannot restore old approval or trigger finalize after replacement', async () => {
  const data = restoreFocusSession(1);
  data.status = 'reviewed';
  data.generation_focus = null;
  data.config = { n_versions: 1 };
  data.source_questions = [data.source_questions[0]];
  data.exam_versions = [{
    version_index: 1,
    code: '101',
    questions: [{ id: 'cand-a', question_no: 10, status: 'pending', content_md: 'A' }],
  }];
  let loadCount = 0;
  let resolveS1;
  const s1Promise = new Promise(r => { resolveS1 = r; });
  const s2Replacement = structuredClone(data);
  s2Replacement.exam_versions[0].questions[0] = { id: 'cand-b', question_no: 10, status: 'pending', content_md: 'B' };
  const h = renderStage3Page(data.id, {
    loadSession: async () => {
      loadCount += 1;
      if (loadCount === 1) return structuredClone(data);
      if (loadCount === 2) return s1Promise;
      return structuredClone(s2Replacement);
    },
    acceptQuestionFn: async () => ({ question_id: 'cand-a', status: 'approved' }),
  });
  try {
    await h.render();
    const acceptBtn = [...h.container.querySelectorAll('button')].find(b => b.textContent.includes('Duyệt biến thể'));
    await act(async () => acceptBtn.click());
    // Trigger a newer load (S2) while S1 reconciliation is still in flight.
    await act(async () => h.navigate('temporary'));
    await act(async () => h.navigate(data.id));
    const s1 = structuredClone(data);
    s1.exam_versions[0].questions[0].status = 'approved';
    s1.progress = { ready: true, approved: 1, total: 1 };
    await act(async () => { resolveS1(s1); });
    // Canonical state must remain S2 (cand-b pending), not cand-a approved, and finalize must stay disabled.
    const acceptAfter = [...h.container.querySelectorAll('button')].find(b => b.textContent.includes('Duyệt'));
    assert.match(acceptAfter.textContent, /Duyệt biến thể/);
    assert.doesNotMatch(acceptAfter.textContent, /Đã duyệt/);
    assert.notEqual(h.container.querySelector('[data-review-finalize]').getAttribute('disabled'), null);
  } finally { await h.unmount(); }
});


function deferredReview() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function rereadReview(h) {
  const button = [...h.container.querySelectorAll('button')].find(b => b.textContent === 'Đọc lại trạng thái');
  assert.ok(button, 'Unresolved mutations expose canonical reread');
  return button.click();
}

for (const outcome of ['approved', 'replacement']) test(`F166-03: superseded positive and failed reads retain per-candidate overlay until ${outcome}`, async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const data = comparisonSession(`watermark-${outcome}`);
  const staleData = structuredClone(data);
  const replies = new Map();
  const stale = deferredReview();
  let reads = 0;
  const calls = [];
  const h = renderStage3Page(data.id, {
    loadSession: async () => {
      reads++;
      if (reads === 2) return stale.promise;
      if (reads === 3) throw new Error('GET unavailable');
      return structuredClone(data);
    },
    acceptQuestionFn: (_sid, id, key) => {
      calls.push([id, key]);
      const reply = deferredReview(); replies.set(id, reply); return reply.promise;
    },
  });
  try {
    await h.render();
    await act(async () => h.container.querySelector('[data-review-inline-approve]').click());
    await act(async () => h.container.querySelector('[data-review-inline-approve]').click());
    data.exam_versions[0].questions[0].status = 'approved';
    await act(async () => replies.get('candidate-1-1').resolve({
      question_id: 'candidate-1-1',
      session_id: data.id,
      status: 'approved',
      is_current: true,
      is_reverted: false,
    }));
    data.exam_versions[1].questions[0].status = 'approved';
    await act(async () => replies.get('candidate-2-1').resolve({
      question_id: 'candidate-2-1',
      session_id: data.id,
      status: 'approved',
      is_current: true,
      is_reverted: false,
    }));
    // Stale read (both pending_review) cannot roll back optimistic overlays; follow-up GET #3 fails transiently
    await act(async () => stale.resolve(staleData));
    assert.match(h.container.textContent, /Đã duyệt 2\/4 câu/);
    await act(async () => h.container.querySelector('[data-review-nav-q="1"]').click());
    await act(async () => h.container.querySelector('[data-review-version="1"]').click());
    assert.equal(h.container.querySelector('[data-review-inline-approve]').getAttribute('data-optimistic-approved'), 'true');
    assert.notEqual(h.container.querySelector('[data-review-finalize]').getAttribute('disabled'), null);
    await act(async () => h.container.querySelector('[data-review-inline-approve]').click());
    assert.equal(calls.length, 2, 'Unresolved candidate cannot send duplicate Accept');
    assert.doesNotMatch(h.container.textContent, /Đọc lại trạng thái/);

    if (outcome === 'replacement') Object.assign(data.exam_versions[0].questions[0], {
      id: 'replacement-a', status: 'pending_review', content: 'Replacement stays unapproved',
    });
    // Automatic bounded retry GET #4 returns authoritative state and settles without manual recovery
    await act(async () => { t.mock.timers.tick(500); await Promise.resolve(); });
    assert.equal(h.container.querySelector('[data-review-inline-approve]').getAttribute('data-optimistic-approved'), null);
    assert.match(h.container.textContent, outcome === 'approved' ? /Đã duyệt 2\/4 câu/ : /Đã duyệt 1\/4 câu/);
    assert.doesNotMatch(h.container.textContent, /Chưa xác định được kết quả thao tác|Thao tác đã được lưu/);
    assert.equal(h.container.querySelector('[data-review-nav-q="1"]').getAttribute('aria-current'), 'true');
    if (outcome === 'replacement') assert.match(h.container.querySelector('[data-review-inline-approve]').textContent, /Duyệt biến thể/);
  } finally { await h.unmount(); t.mock.timers.reset(); }
});

test('F166-03: a GET started before mutation settles cannot roll it back after its own GET fails', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const data = comparisonSession('watermark-precompletion');
  const replies = new Map(), early = deferredReview();
  let reads = 0, beforeA;
  const h = renderStage3Page(data.id, {
    loadSession: async () => {
      reads++;
      if (reads === 2) { beforeA = structuredClone(data); return early.promise; }
      if (reads >= 3 && reads <= 5) throw new Error('A reconciliation failed');
      return structuredClone(data);
    },
    acceptQuestionFn: (_sid, id) => { const reply = deferredReview(); replies.set(id, reply); return reply.promise; },
  });
  try {
    await h.render();
    await act(async () => h.container.querySelector('[data-review-inline-approve]').click());
    await act(async () => h.container.querySelector('[data-review-inline-approve]').click());
    data.exam_versions[1].questions[0].status = 'approved';
    await act(async () => replies.get('candidate-2-1').resolve({ question_id: 'candidate-2-1', status: 'approved', is_current: true }));
    data.exam_versions[0].questions[0].status = 'approved';
    await act(async () => replies.get('candidate-1-1').resolve({ question_id: 'candidate-1-1', status: 'approved', is_current: true }));
    await act(async () => early.resolve(beforeA));
    await act(async () => h.container.querySelector('[data-review-nav-q="1"]').click());
    await act(async () => h.container.querySelector('[data-review-version="1"]').click());
    assert.equal(h.container.querySelector('[data-review-inline-approve]').getAttribute('data-optimistic-approved'), 'true');
    assert.notEqual(h.container.querySelector('[data-review-finalize]').getAttribute('disabled'), null);
    await act(async () => { t.mock.timers.tick(500); await Promise.resolve(); });
    await act(async () => { t.mock.timers.tick(1500); await Promise.resolve(); });
    await act(async () => rereadReview(h));
    assert.equal(h.container.querySelector('[data-review-inline-approve]').getAttribute('data-optimistic-approved'), null);
    assert.match(h.container.textContent, /Đã duyệt 2\/4 câu/);
    assert.doesNotMatch(h.container.textContent, /Đã hoàn tác biến thể này/);
  } finally { await h.unmount(); t.mock.timers.reset(); }
});


test('F166-03: quiet polling failure before HTTP completion keeps parallel Accept available', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const data = comparisonSession('watermark-quiet-pending');
  data.status = 'generating';
  data.generation_focus = { snapshot_id: 'quiet-pending', source_position: 1, revision: 0, window_end: 2, lease_active: true };
  let reads = 0, calls = 0;
  const replies = [];
  const h = renderStage3Page(data.id, {
    loadSession: async () => { if (++reads > 1) throw new Error('Polling unavailable'); return structuredClone(data); },
    acceptQuestionFn: () => { calls++; const reply = deferredReview(); replies.push(reply); return reply.promise; },
  });
  try {
    await h.render();
    await act(async () => h.container.querySelector('[data-review-inline-approve]').click());
    await act(async () => t.mock.timers.tick(0));
    assert.doesNotMatch(h.container.textContent, /Chưa xác định được kết quả thao tác|Thao tác đã được lưu/);
    assert.equal(h.container.querySelector('[data-review-inline-approve]').getAttribute('disabled'), null);
    await act(async () => h.container.querySelector('[data-review-inline-approve]').click());
    assert.equal(calls, 2);
  } finally { await h.unmount(); t.mock.timers.reset(); }
});

test('A02/A18: POST 200 valid identity with GET failure keeps optimistic overlay and does not report failure', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const data = comparisonSession('a02-get-fail');
  let reads = 0;
  const h = renderStage3Page(data.id, {
    loadSession: async () => {
      if (++reads === 1) return structuredClone(data);
      throw new Error('GET snapshot failed');
    },
    acceptQuestionFn: async () => ({ question_id: 'candidate-1-1', status: 'approved', is_current: true }),
  });
  try {
    await h.render();
    await act(async () => h.container.querySelector('[data-review-inline-approve]').click());
    assert.doesNotMatch(h.container.textContent, /Đã hoàn tác biến thể này/);
    assert.match(h.container.textContent, /Đã duyệt 1\/4 câu/);
  } finally { await h.unmount(); t.mock.timers.reset(); }
});

test('A17: HTTP 503 ERR_RESULT_UNAVAILABLE does not rollback and reconciles on subsequent GET', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const data = comparisonSession('a17-503');
  let reads = 0;
  const h = renderStage3Page(data.id, {
    loadSession: async () => {
      reads++;
      const snap = structuredClone(data);
      if (reads >= 3) snap.exam_versions[0].questions[0].status = 'approved';
      return snap;
    },
    acceptQuestionFn: async () => {
      const err = new Error('Result unavailable');
      err.response = { status: 503, data: { detail: { code: 'ERR_RESULT_UNAVAILABLE' } } };
      throw err;
    },
  });
  try {
    await h.render();
    await act(async () => h.container.querySelector('[data-review-inline-approve]').click());
    assert.doesNotMatch(h.container.textContent, /Đã hoàn tác biến thể này/);
    await act(async () => t.mock.timers.tick(500));
    assert.match(h.container.textContent, /Đã duyệt 1\/4 câu/);
    assert.doesNotMatch(h.container.textContent, /Chưa xác định được kết quả thao tác|Thao tác đã được lưu/);
  } finally { await h.unmount(); t.mock.timers.reset(); }
});

test('F01/F02: PUT Network Error does not show raw Axios Network Error and auto-recovers when backend updated', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const data = comparisonSession('f01-f02-focus');
  data.status = 'generating';
  data.generation_focus = { snapshot_id: 'snap-1', source_position: 1, revision: 1, window_end: 4, lease_active: true };
  let putCalls = 0;
  const h = renderStage3Page(data.id, {
    loadSession: async () => {
      const snap = structuredClone(data);
      if (putCalls > 0) snap.generation_focus = { snapshot_id: 'snap-1', source_position: 2, revision: 2, window_end: 5, lease_active: true };
      return snap;
    },
    updateGenerationFocusFn: async () => {
      putCalls++;
      const err = new Error('Network Error');
      err.isAxiosError = true;
      throw err;
    },
  });
  try {
    await h.render();
    await act(async () => h.container.querySelector('[data-review-nav-q="2"]').click());
    assert.doesNotMatch(h.container.textContent, /Network Error/);
    assert.equal(putCalls, 1);
  } finally { await h.unmount(); t.mock.timers.reset(); }
});

test('F05: 409 ERR_CONFIG_CONFLICT stops retrying blindly', async () => {
  const data = comparisonSession('f05-config-conflict');
  data.status = 'generating';
  data.generation_focus = { snapshot_id: 'snap-1', source_position: 1, revision: 1, window_end: 4, lease_active: true };
  let putCalls = 0;
  const h = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
    updateGenerationFocusFn: async () => {
      putCalls++;
      const err = new Error('Config conflict');
      err.response = { status: 409, data: { detail: { code: 'ERR_CONFIG_CONFLICT' } } };
      throw err;
    },
  });
  try {
    await h.render();
    await act(async () => h.container.querySelector('[data-review-nav-q="2"]').click());
    assert.equal(putCalls, 1);
  } finally { await h.unmount(); }
});

test('R07/R08: GET lỗi lần đầu không khóa candidate độc lập; hết retry budget hiện manual recovery', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const data = comparisonSession('r07-r08-reconcile');
  let reads = 0;
  const h = renderStage3Page(data.id, {
    loadSession: async () => {
      if (++reads === 1) return structuredClone(data);
      throw new Error('GET failed');
    },
    acceptQuestionFn: async () => ({ question_id: 'candidate-1-1', status: 'approved', is_current: true }),
  });
  try {
    await h.render();
    await act(async () => h.container.querySelector('[data-review-inline-approve]').click());
    // Candidate độc lập vẫn có thể duyệt ngay khi GET lần đầu lỗi
    assert.equal(h.container.querySelector('[data-review-inline-approve]').getAttribute('disabled'), null);
    await act(async () => t.mock.timers.tick(500));
    await act(async () => t.mock.timers.tick(1500));
    assert.match(h.container.textContent, /Đọc lại trạng thái/);
  } finally { await h.unmount(); t.mock.timers.reset(); }
});

test('F02-retry: retry=true timeout không tự gửi lại PUT lặp', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const data = comparisonSession('f02-retry-true');
  data.status = 'generating';
  data.generation_focus = { snapshot_id: 'snap-1', source_position: 1, revision: 1, window_end: 4, lease_active: true };
  for (const v of data.exam_versions) {
    if (v.variants) v.variants = v.variants.filter(q => q.question_no !== 1);
    if (v.questions) v.questions = v.questions.filter(q => q.question_no !== 1);
    v.slots = [
      { question_no: 1, generation_state: 'failed' },
      { question_no: 2, generation_state: 'generated' },
    ];
  }
  let putCalls = 0;
  const h = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
    updateGenerationFocusFn: async (_sid, _focus, _pos, retry) => {
      if (retry) {
        putCalls++;
        const err = new Error('timeout');
        err.code = 'ECONNABORTED';
        throw err;
      }
      return data.generation_focus;
    },
  });
  try {
    await h.render();
    const retryBtn = h.container.querySelector('[data-testid="stage3-retry-generation"]');
    assert.ok(retryBtn, 'Nút retry phải xuất hiện trong fixture');
    await act(async () => retryBtn.click());
    await act(async () => t.mock.timers.tick(3000));
    assert.equal(putCalls, 1);
  } finally { await h.unmount(); t.mock.timers.reset(); }
});

test('F02-retry-409: retry=true nhận HTTP 409 ERR_GENERATION_FOCUS_CONFLICT chỉ gửi một PUT', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const data = comparisonSession('f02-retry-409');
  data.status = 'generating';
  data.generation_focus = { snapshot_id: 'snap-1', source_position: 1, revision: 1, window_end: 4, lease_active: true };
  for (const v of data.exam_versions) {
    if (v.variants) v.variants = v.variants.filter(q => q.question_no !== 1);
    if (v.questions) v.questions = v.questions.filter(q => q.question_no !== 1);
    v.slots = [
      { question_no: 1, generation_state: 'failed' },
      { question_no: 2, generation_state: 'generated' },
    ];
  }
  let putCalls = 0;
  const h = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
    updateGenerationFocusFn: async (_sid, _focus, _pos, retry) => {
      if (retry) {
        putCalls++;
        const err = new Error('Focus conflict');
        err.response = {
          status: 409,
          data: {
            detail: {
              code: 'ERR_GENERATION_FOCUS_CONFLICT',
              focus: { snapshot_id: 'snap-1', source_position: 2, revision: 2, window_end: 5, lease_active: true },
            },
          },
        };
        throw err;
      }
      return data.generation_focus;
    },
  });
  try {
    await h.render();
    const retryBtn = h.container.querySelector('[data-testid="stage3-retry-generation"]');
    assert.ok(retryBtn, 'Nút retry phải xuất hiện trong fixture');
    await act(async () => retryBtn.click());
    await act(async () => t.mock.timers.tick(3000));
    assert.equal(putCalls, 1);
  } finally { await h.unmount(); t.mock.timers.reset(); }
});

test('R-SUPERSEDED-A: single-flight reconciliation queue với hai Accept liên tiếp không mở GET trùng', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const data = comparisonSession('r-single-flight');
  let reads = 0;
  let acceptCalls = 0;
  const firstReconcile = deferredReview();
  const h = renderStage3Page(data.id, {
    loadSession: async () => {
      reads++;
      if (reads === 1) return structuredClone(data);
      if (reads === 2) return firstReconcile.promise;
      return structuredClone(data);
    },
    acceptQuestionFn: async (sid, id) => {
      acceptCalls++;
      data.exam_versions.flatMap(v => v.questions).find(q => q.id === id).status = 'approved';
      return {
        question_id: id,
        session_id: sid,
        status: 'approved',
        is_current: true,
        is_reverted: false,
      };
    },
  });
  try {
    await h.render();
    await act(async () => h.container.querySelector('[data-review-inline-approve]').click());
    assert.equal(reads, 2, 'Accept A mở GET đối soát đầu tiên');
    await act(async () => h.container.querySelector('[data-review-inline-approve]').click());
    assert.equal(reads, 2, 'Accept B không được mở GET đối soát đồng thời');
    assert.equal(acceptCalls, 2);

    await act(async () => firstReconcile.resolve(structuredClone(data)));
    assert.equal(reads, 3, 'Sau khi GET A xong phải chạy lượt đối soát kế tiếp cho B');
    assert.match(h.container.textContent, /Đã duyệt 2\/4 câu/);
    assert.doesNotMatch(h.container.textContent, /Chưa xác định được kết quả thao tác|Thao tác đã được lưu/);
  } finally { await h.unmount(); t.mock.timers.reset(); }
});

test('R-SUPERSEDED-B: GET reconciliation thực sự bị superseded tuân thủ giới hạn MAX_SUPERSEDED_RETRIES', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const data = comparisonSession('r-superseded-budget');
  data.status = 'generating';
  data.generation_focus = { snapshot_id: 'snap-sup', source_position: 1, revision: 1, window_end: 4, lease_active: true };
  let reads = 0;
  const pendingGets = [];
  const h = renderStage3Page(data.id, {
    loadSession: async () => {
      reads++;
      if (reads === 1) return structuredClone(data);
      const d = deferredReview();
      pendingGets.push(d);
      return d.promise;
    },
    acceptQuestionFn: async (sid, id) => ({
      question_id: id,
      session_id: sid,
      status: 'approved',
      is_current: true,
      is_reverted: false,
    }),
    updateGenerationFocusFn: async () => {
      const err = new Error('Config conflict');
      err.response = { status: 409, data: { detail: { code: 'ERR_CONFIG_CONFLICT' } } };
      throw err;
    },
  });
  try {
    await h.render();
    await act(async () => h.container.querySelector('[data-review-inline-approve]').click());
    // Mỗi lần 409 ERR_CONFIG_CONFLICT trên focus kích hoạt một loadData() độc lập làm supersede GET đối soát đang pending
    for (let i = 0; i < 4; i++) {
      const reconcileGet = pendingGets[pendingGets.length - 1];
      await act(async () => h.container.querySelector('[data-review-nav-q="2"]').click());
      const focusReloadGet = pendingGets[pendingGets.length - 1];
      await act(async () => reconcileGet.resolve(structuredClone(data)));
      await act(async () => focusReloadGet.resolve(structuredClone(data)));
      if (i < 3) {
        assert.doesNotMatch(h.container.textContent, /Chưa xác định được kết quả thao tác|Thao tác đã được lưu/);
        await act(async () => { t.mock.timers.tick(500); await Promise.resolve(); });
      }
    }
    assert.match(h.container.textContent, /Chưa xác định được kết quả thao tác|Thao tác đã được lưu/);
    const readsAfterBudget = reads;
    await act(async () => { t.mock.timers.tick(5000); await Promise.resolve(); });
    assert.equal(reads, readsAfterBudget, 'Không retry vô hạn sau khi vượt MAX_SUPERSEDED_RETRIES');
  } finally { await h.unmount(); t.mock.timers.reset(); }
});

test('BUG-15-unknown: generic Error không có HTTP status giữ unknown và không rollback ngay', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const data = comparisonSession('bug15-generic-unknown');
  let acceptCalls = 0;
  const h = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
    acceptQuestionFn: async () => {
      acceptCalls++;
      throw new Error('Unexpected transport failure');
    },
  });
  try {
    await h.render();
    await act(async () => h.container.querySelector('[data-review-inline-approve]').click());
    assert.match(h.container.textContent, /Đã duyệt 1\/4 câu/);
    assert.doesNotMatch(h.container.textContent, /Đã hoàn tác biến thể này/);
    assert.notEqual(h.container.querySelector('[data-review-finalize]').getAttribute('disabled'), null);
    await act(async () => h.container.querySelector('[data-review-nav-q="1"]').click());
    await act(async () => h.container.querySelector('[data-review-version="1"]').click());
    await act(async () => h.container.querySelector('[data-review-inline-approve]').click());
    assert.equal(acceptCalls, 2, 'Only original POST and same-key recovery are sent');
  } finally { await h.unmount(); t.mock.timers.reset(); }
});

test('receipt recovery replays lost Reject response with identical key and reasons', async () => {
  const data = comparisonSession('receipt-lost-reject');
  const calls = [];
  const h = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
    regenerateQuestionFn: async (sid, id, key, body) => {
      calls.push({ key, body: structuredClone(body) });
      if (calls.length === 1) {
        data.exam_versions[0].questions[0].id = 'receipt-new-candidate';
        throw new Error('Lost committed response');
      }
      return { question_id: 'receipt-new-candidate', regenerated_from_id: id };
    },
  });
  try {
    await h.render(); await openReviewActions(h);
    await act(async () => h.container.querySelector('[data-review-regenerate]').click());
    await confirmInspection(h);
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[0], calls[1]);
    assert.equal(h.container.querySelector('[role="dialog"]'), null);
    assert.equal(h.container.querySelector('[data-review-inline-approve]').getAttribute('disabled'), null);
  } finally { await h.unmount(); }
});

test('confirmed Accept retains success across repeated GET failures without replay', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const data = comparisonSession('receipt-confirmed-get-error');
  let saved = false; let posts = 0;
  const h = renderStage3Page(data.id, {
    loadSession: async () => { if (saved) throw new Error('GET unavailable'); return structuredClone(data); },
    acceptQuestionFn: async (sid, id) => { saved = true; posts++; return { session_id: sid, question_id: id, status: 'approved', is_current: true }; },
  });
  try {
    await h.render();
    await act(async () => h.container.querySelector('[data-review-inline-approve]').click());
    await act(async () => t.mock.timers.tick(500));
    await act(async () => t.mock.timers.tick(1500));
    assert.equal(posts, 1);
    assert.match(h.container.textContent, /Thao tác đã được lưu/);
    assert.doesNotMatch(h.container.textContent, /Đã hoàn tác/);
  } finally { await h.unmount(); t.mock.timers.reset(); }
});

test('reload restores uncertain operation only for authenticated account and replays original key', async () => {
  const { reviewOperationStore } = await import('./reviewOperationStore.js');
  const originalAuth = useAuthStore.getState();
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  const values = new Map();
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key), get length() { return values.size; }, key: index => [...values.keys()][index] };
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: storage });
  useAuthStore.setState({ user: { id: 'reload-account' } });
  const data = comparisonSession('reload-receipt');
  const key = '00000000-0000-4000-8000-000000000001';
  reviewOperationStore('reload-account', data.id).write([['candidate-1-1', {
    action: 'accept', status: 'pending', qNo: 1, versionIndex: 1,
    attempt: { key, reasons: [] }, binding: JSON.stringify(['accept', 'candidate-1-1']),
  }]]);
  const calls = [];
  const h = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
    acceptQuestionFn: async (sid, id, operationKey) => {
      calls.push(operationKey); data.exam_versions[0].questions[0].status = 'approved';
      return { session_id: sid, question_id: id, status: 'approved', is_current: true };
    },
  });
  try {
    await h.render();
    assert.deepEqual(calls, [key]);
    assert.deepEqual(reviewOperationStore('reload-account', data.id).read(), []);
  } finally {
    await h.unmount(); useAuthStore.setState(originalAuth);
    if (originalStorage) Object.defineProperty(globalThis, 'sessionStorage', originalStorage);
    else delete globalThis.sessionStorage;
  }
});

for (const failure of ['malformed JSON', 'invalid schema', 'read exception', 'write exception']) {
  test(`F176-02 persistence failure ${failure} survives successful snapshot and blocks mutations/finalize`, async () => {
    const originalAuth = useAuthStore.getState();
    const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
    const userId = 'persistence-account';
    const data = { ...comparisonSession(`persistence-${failure}`), confirmation_id: 'conf-persist', job_snapshot_id: 'job-persist' };
    const storageKey = `review:operations:v1:${userId}:${data.id}`;
    const raw = failure === 'malformed JSON' ? '{broken' : failure === 'invalid schema' ? '[{}]' : null;
    const values = new Map(raw ? [[storageKey, raw]] : []);
    let broken = true, getCalls = 0, posts = 0, writes = 0, removed = 0;
    const storage = {
      getItem(key) { if (broken && failure === 'read exception') throw new Error('read denied'); return values.get(key); },
      setItem(key, value) { writes++; if (broken && failure === 'write exception') throw new Error('write denied'); values.set(key, value); },
      removeItem(key) { removed++; values.delete(key); },
      get length() { return values.size; }, key: index => [...values.keys()][index],
    };
    Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: storage });
    useAuthStore.setState({ user: { id: userId } });
    const h = renderStage3Page(data.id, {
      loadSession: async () => { getCalls++; return structuredClone(data); },
      acceptQuestionFn: async (sid, id) => { posts++; data.exam_versions[0].questions[0].status = 'approved'; return { session_id: sid, question_id: id, status: 'approved', is_current: true }; },
    });
    const approveBtn = () => h.container.querySelector('[data-review-inline-approve]');
    const regenBtn = () => h.container.querySelector('[data-review-card-regenerate]');
    const revertBtn = () => h.container.querySelector('[data-review-card-revert]');
    const assertActionsDisabled = () => {
      assert.notEqual(approveBtn().getAttribute('disabled'), null);
      assert.notEqual(regenBtn().getAttribute('disabled'), null);
      assert.notEqual(revertBtn().getAttribute('disabled'), null);
      assert.notEqual(h.container.querySelector('[data-review-finalize]').getAttribute('disabled'), null);
    };
    try {
      await h.render();
      assert.ok(getCalls >= 1);
      if (failure === 'write exception') await act(async () => approveBtn().click());
      const retry = () => [...h.container.querySelectorAll('button')].find(button => button.textContent === 'Thử lại bộ nhớ phục hồi');
      assert.ok(retry(), 'Storage failure must remain visible after successful GET');
      assertActionsDisabled();
      await act(async () => { approveBtn().click(); regenBtn().click(); revertBtn().click(); });
      assert.equal(posts, 0);
      assert.equal(h.container.querySelector('[role="dialog"]'), null);
      const priorWrites = writes, priorRemoves = removed;
      await act(async () => retry().click());
      assert.ok(retry(), 'Unsuccessful reread cannot clear persistence failure');
      assertActionsDisabled();
      if (raw) { assert.equal(values.get(storageKey), raw); assert.equal(writes, priorWrites); assert.equal(removed, priorRemoves); }
      // Once storage is repaired, explicitly reread before allowing further actions.
      broken = false; values.set(storageKey, '[]');
      await act(async () => retry().click());
      assert.equal(retry(), undefined);
      assert.equal(regenBtn().getAttribute('disabled'), null);
      assert.equal(revertBtn().getAttribute('disabled'), null);
      if (failure === 'write exception') {
        assert.equal(posts, 1, 'Retained operation must replay once without duplicate mutation');
        // The replayed accept settled: the button now reads as approved instead of offering accept again.
        assert.equal(approveBtn().getAttribute('aria-pressed'), 'true');
        assert.match(approveBtn().textContent, /Đã duyệt/);
      } else {
        assert.equal(approveBtn().getAttribute('disabled'), null);
        await act(async () => approveBtn().click());
        assert.equal(posts, 1);
      }
    } finally {
      await h.unmount(); useAuthStore.setState(originalAuth);
      if (originalStorage) Object.defineProperty(globalThis, 'sessionStorage', originalStorage); else delete globalThis.sessionStorage;
    }
  });
}

function largeNavigationSession(id, count) {
  return {
    id,
    status: 'generated',
    generation_mode: 'ai_generation',
    config: { n_versions: 1 },
    progress: { ready: false, expected_slots: count, approved_slots: 0 },
    source_questions: Array.from({ length: count }, (_, idx) => ({
      id: `src-${idx + 1}`,
      question_no: idx + 1,
      content: `Nguồn ${idx + 1}`,
      options: ['A', 'B', 'C', 'D'],
      correct_key: 'A',
    })),
    exam_versions: [{
      version_index: 1,
      version_code: '101',
      questions: Array.from({ length: count }, (_, idx) => ({
        id: `cand-${idx + 1}`,
        question_no: idx + 1,
        status: 'pending_review',
        content: `Biến thể ${idx + 1}`,
        options: ['1', '2', '3', '4'],
        correct_key: 'A',
        solution_md: 'Lời giải',
      })),
    }],
  };
}

function mockResizableIndexWidth(t, initialWidth) {
  const previous = globalThis.ResizeObserver;
  const instances = [];
  globalThis.ResizeObserver = class {
    constructor(callback) {
      this.callback = callback;
      this.element = null;
      instances.push(this);
    }
    observe(element) {
      if (element.getAttribute('class') !== 'stage3-controls') return;
      this.element = element;
      Object.defineProperty(element, 'clientWidth', { configurable: true, writable: true, value: initialWidth });
      this.callback();
    }
    disconnect() {}
  };
  t.after(() => {
    if (previous) globalThis.ResizeObserver = previous;
    else delete globalThis.ResizeObserver;
  });
  return {
    resizeTo(nextWidth) {
      for (const instance of instances) {
        if (!instance.element) continue;
        Object.defineProperty(instance.element, 'clientWidth', { configurable: true, writable: true, value: nextWidth });
        instance.callback();
      }
    },
  };
}

test('S06 question index: 5 items hide arrows when wide enough; 6, 40, and 100 items paginate by 5 on desktop', async (t) => {
  mockIndexWidth(t, 1366);
  // 5 questions: single group, no arrows
  const h5 = renderStage3Page('nav-5', { loadSession: async () => largeNavigationSession('nav-5', 5) });
  try {
    await h5.render();
    assert.equal(h5.container.querySelectorAll('.stage3-page-arrow').length, 0);
    assert.equal(h5.container.querySelectorAll('.stage3-question-group').length, 1);
    assert.equal(h5.container.querySelector('.stage3-question-group').querySelectorAll('button').length, 5);
  } finally { await h5.unmount(); }

  // 6 questions: split 5 + 1 with arrows
  const h6 = renderStage3Page('nav-6', { loadSession: async () => largeNavigationSession('nav-6', 6) });
  try {
    await h6.render();
    assert.equal(h6.container.querySelectorAll('.stage3-page-arrow').length, 2);
    const groups6 = [...h6.container.querySelectorAll('.stage3-question-group')];
    assert.deepEqual(groups6.map(g => g.querySelectorAll('button').length), [5, 1]);
    assert.match(h6.container.textContent, /Nhóm câu 1 trên 2/);
    const prev = h6.container.querySelector('[aria-label="Nhóm câu trước"]');
    const next = h6.container.querySelector('[aria-label="Nhóm câu tiếp theo"]');
    assert.equal(prev.getAttribute('aria-disabled'), 'true');
    assert.equal(next.getAttribute('aria-disabled'), 'false');
    await act(async () => next.click());
    assert.match(h6.container.textContent, /Nhóm câu 2 trên 2/);
    assert.equal(groups6[0].getAttribute('inert'), '');
    assert.equal(groups6[1].getAttribute('inert'), null);
    assert.equal(next.getAttribute('aria-disabled'), 'true');
  } finally { await h6.unmount(); }

  // 40 questions -> 8 groups
  const h40 = renderStage3Page('nav-40', { loadSession: async () => largeNavigationSession('nav-40', 40) });
  try {
    await h40.render();
    const groups40 = [...h40.container.querySelectorAll('.stage3-question-group')];
    assert.equal(groups40.length, 8);
    assert.ok(groups40.every(g => g.querySelectorAll('button').length === 5));
    assert.match(h40.container.textContent, /Nhóm câu 1 trên 8/);
  } finally { await h40.unmount(); }

  // 100 questions -> 20 groups
  const h100 = renderStage3Page('nav-100', { loadSession: async () => largeNavigationSession('nav-100', 100) });
  try {
    await h100.render();
    const groups100 = [...h100.container.querySelectorAll('.stage3-question-group')];
    assert.equal(groups100.length, 20);
    assert.ok(groups100.every(g => g.querySelectorAll('button').length === 5));
    assert.match(h100.container.textContent, /Nhóm câu 1 trên 20/);
  } finally { await h100.unmount(); }
});

test('S06 question index: supports Arrow/Home/End keys, auto-next across group boundary (Q5 -> Q6), and keeps focus on resize', async (t) => {
  const resizer = mockResizableIndexWidth(t, 480);
  const data = largeNavigationSession('nav-flow', 6);
  const harness = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
    acceptQuestionFn: async (_sid, id) => {
      const target = data.exam_versions[0].questions.find(q => q.id === id);
      if (target) target.status = 'approved';
      data.progress.approved_slots += 1;
      return { question_id: id, status: 'approved', is_current: true };
    },
  });
  try {
    await harness.render();
    const q1 = harness.container.querySelector('[data-review-nav-q="1"]');
    q1.focus();
    await act(async () => q1.dispatchEvent({ type: 'keydown', key: 'End', bubbles: true, preventDefault() {} }));
    assert.equal(harness.container.querySelector('[aria-current="true"]').getAttribute('data-review-nav-q'), '6');
    assert.match(harness.container.textContent, /Nhóm câu 2 trên 2/);

    const q6 = harness.container.querySelector('[data-review-nav-q="6"]');
    await act(async () => q6.dispatchEvent({ type: 'keydown', key: 'ArrowLeft', bubbles: true, preventDefault() {} }));
    assert.equal(harness.container.querySelector('[aria-current="true"]').getAttribute('data-review-nav-q'), '5');
    assert.match(harness.container.textContent, /Nhóm câu 1 trên 2/);

    // Approve question 5 -> auto-next selects question 6 and slides to group 2
    await act(async () => harness.container.querySelector('[data-review-inline-approve]').click());
    assert.equal(harness.container.querySelector('[aria-current="true"]').getAttribute('data-review-nav-q'), '6');
    assert.match(harness.container.textContent, /Nhóm câu 2 trên 2/);

    // Home returns to question 1 in group 1
    const q6After = harness.container.querySelector('[data-review-nav-q="6"]');
    q6After.focus();
    await act(async () => q6After.dispatchEvent({ type: 'keydown', key: 'Home', bubbles: true, preventDefault() {} }));
    assert.equal(harness.container.querySelector('[aria-current="true"]').getAttribute('data-review-nav-q'), '1');
    assert.match(harness.container.textContent, /Nhóm câu 1 trên 2/);

    // Move to Q5 with ArrowRight, keep focus on resize shrinking capacity (< 480)
    const q1Now = harness.container.querySelector('[data-review-nav-q="1"]');
    q1Now.focus();
    for (const qNo of [1, 2, 3, 4]) {
      const btn = harness.container.querySelector(`[data-review-nav-q="${qNo}"]`);
      await act(async () => btn.dispatchEvent({ type: 'keydown', key: 'ArrowRight', bubbles: true, preventDefault() {} }));
    }
    const q5 = harness.container.querySelector('[data-review-nav-q="5"]');
    assert.equal(q5.getAttribute('aria-current'), 'true');
    assert.equal(document.activeElement, q5);

    await act(async () => resizer.resizeTo(360));
    assert.equal(document.activeElement, harness.container.querySelector('[data-review-nav-q="5"]'));
    assert.equal(harness.container.querySelector('.stage3-question-group[inert]')?.contains?.(document.activeElement) ?? false, false);
  } finally {
    await harness.unmount();
  }
});

test('S06 top bar groups header stepper and question navigation inside stage3-top-bar-inner while notices stay separate', async () => {
  const data = largeNavigationSession('nav-top-bar', 6);
  data.status = 'partial_generated';
  const harness = renderStage3Page(data.id, { loadSession: async () => structuredClone(data) });
  try {
    await harness.render();
    const shell = harness.container.querySelector('.stage3-shell');
    const topBar = shell.querySelector('.stage3-top-bar');
    assert.ok(topBar);
    const inner = topBar.querySelector('.stage3-top-bar-inner');
    assert.ok(inner);
    const header = inner.querySelector('.stage3-session-header');
    const controls = inner.querySelector('.stage3-controls');
    assert.ok(header);
    assert.ok(controls);
    assert.equal(header.getAttribute('data-review-chrome'), 'header');
    assert.equal(controls.getAttribute('data-review-chrome'), 'index');
    const innerChildren = inner.childNodes;
    assert.deepEqual(innerChildren, [header, controls]);
    const partialNotice = shell.querySelector('[role="alert"]');
    assert.ok(partialNotice);
    assert.equal(topBar.contains(partialNotice), false);
    const footer = shell.querySelector('.stage3-footer');
    assert.equal(footer?.getAttribute('data-review-chrome'), 'bottom');
  } finally {
    await harness.unmount();
  }
});


function unapproveSession(calls) {
  let approved = true;
  return {
    loadSession: async () => ({ id: 'unapprove-me', status: approved ? 'reviewed' : 'generated', progress: { ready: approved }, config: { n_versions: 1 },
      source_questions: [{ question_no: 1 }], exam_versions: [{ version_index: 1,
        questions: [{ id: 'cand-u', status: approved ? 'approved' : 'pending_review', question_no: 1, content: 'Nội dung',
          options: { A: '1' }, correct_key: 'A', solution_md: 'Lời giải' }],
      }],
    }),
    unapproveQuestionFn: async (sid, qid, key) => {
      calls.push({ sid, qid, key });
      approved = false;
      return { question_id: 'cand-u', status: 'pending_review', is_current: true, is_reverted: false };
    },
  };
}

test('Bấm lại "Đã duyệt" trên thẻ câu thì bỏ duyệt và câu quay về chờ duyệt', async () => {
  const calls = [];
  const harness = renderStage3Page('unapprove-me', unapproveSession(calls));
  try {
    await harness.render();
    const button = harness.container.querySelector('[data-review-inline-approve]');
    assert.match(button.textContent, /Đã duyệt/);
    assert.equal(button.getAttribute('disabled'), null, 'Nút Đã duyệt vẫn bấm được');
    assert.equal(button.getAttribute('aria-pressed'), 'true');
    assert.equal(harness.container.querySelector('[data-review-finalize]').getAttribute('disabled'), null);

    await act(async () => { button.click(); });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].sid, 'unapprove-me');
    assert.equal(calls[0].qid, 'cand-u');
    assert.match(calls[0].key, /^[0-9a-f-]{36}$/i);
    const after = harness.container.querySelector('[data-review-inline-approve]');
    assert.match(after.textContent, /Duyệt biến thể/);
    assert.equal(after.getAttribute('aria-pressed'), 'false');
    assert.equal(harness.container.querySelector('[data-review-nav-q="1"]').getAttribute('aria-label'), 'Câu 1: Chờ duyệt');
    assert.notEqual(harness.container.querySelector('[data-review-finalize]').getAttribute('disabled'), null,
      'Còn câu chưa duyệt thì chưa sang bước 4');
  } finally { await harness.unmount(); }
});

test('Bấm lại "Đã duyệt" trong hộp kiểm tra cũng bỏ duyệt', async () => {
  const calls = [];
  const harness = renderStage3Page('unapprove-me', unapproveSession(calls));
  try {
    await harness.render();
    const dialog = await openReviewActions(harness);
    const button = dialog.querySelector('[data-review-approve="true"]');
    assert.match(button.textContent, /Đã duyệt/);
    assert.equal(button.getAttribute('disabled'), null);

    await act(async () => { button.click(); });

    assert.equal(calls.length, 1);
    assert.equal(harness.container.querySelector('[data-review-nav-q="1"]').getAttribute('aria-label'), 'Câu 1: Chờ duyệt');
  } finally { await harness.unmount(); }
});

test('S06 Approve giữ trạng thái Đã duyệt 380ms cho optimistic UI rồi mới slide sang câu/mã đề tiếp theo', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const prevMatchMedia = window.matchMedia;
  window.matchMedia = () => ({ matches: false });
  const data = comparisonSession('s06-approve-380ms');
  const h = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
    acceptQuestionFn: async (sid, id) => ({ session_id: sid, question_id: id, status: 'approved', is_current: true }),
    autoAdvanceDelayMs: undefined,
  });
  try {
    await h.render();
    const paperContent = () => h.container.querySelector('[data-review-source]')?.querySelector('.stage3-reading-content');
    const mirrorContent = () => h.container.querySelector('[data-review-variant]')?.querySelector('.stage3-reading-content');

    assert.equal(paperContent().getAttribute('data-slide-dir'), null);
    assert.equal(mirrorContent().getAttribute('data-slide-dir'), null);

    // Approve (q=1, v=1): optimistic feedback ngay lập tức ở 0ms, chưa nhảy trang
    await act(async () => {
      h.container.querySelector('[data-review-inline-approve]').click();
    });
    const inlineBtn = h.container.querySelector('[data-review-inline-approve]');
    assert.equal(inlineBtn.getAttribute('data-optimistic-approved'), 'true');
    assert.match(inlineBtn.textContent, /Đã duyệt/);
    assert.equal(h.container.querySelector('[data-review-nav-q="1"]').getAttribute('aria-current'), 'true');
    assert.equal(h.container.querySelector('[data-review-version="1"]').getAttribute('aria-selected'), 'true');
    assert.match(h.container.textContent, /Đã duyệt 1\/4 câu/);

    // Trước 380ms vẫn giữ tại (q=1, v=1)
    await act(async () => {
      t.mock.timers.tick(379);
    });
    assert.equal(h.container.querySelector('[data-review-version="1"]').getAttribute('aria-selected'), 'true');

    // Đúng 380ms: chuyển sang Mã đề #102 của Câu 1 (chỉ thẻ biến thể trượt ngang, đề gốc đứng yên)
    await act(async () => {
      t.mock.timers.tick(1);
    });
    assert.equal(h.container.querySelector('[data-review-nav-q="1"]').getAttribute('aria-current'), 'true');
    assert.equal(h.container.querySelector('[data-review-version="2"]').getAttribute('aria-selected'), 'true');
    assert.equal(paperContent().getAttribute('data-slide-dir'), null);
    assert.equal(mirrorContent().getAttribute('data-slide-dir'), 'forward');
    assert.equal(mirrorContent().getAttribute('data-slide-kind'), 'version');

    // Approve (q=1, v=2) -> sau 380ms nhảy sang Câu 2 (cả 2 thẻ trượt forward)
    await act(async () => {
      h.container.querySelector('[data-review-inline-approve]').click();
    });
    assert.equal(h.container.querySelector('[data-review-inline-approve]').getAttribute('data-optimistic-approved'), 'true');
    await act(async () => {
      t.mock.timers.tick(380);
    });
    assert.equal(h.container.querySelector('[data-review-nav-q="2"]').getAttribute('aria-current'), 'true');
    assert.equal(h.container.querySelector('[data-review-version="1"]').getAttribute('aria-selected'), 'true');
    assert.equal(paperContent().getAttribute('data-slide-dir'), 'forward');
    assert.equal(mirrorContent().getAttribute('data-slide-dir'), 'forward');
    assert.equal(mirrorContent().getAttribute('data-slide-kind'), 'question');
  } finally {
    await h.unmount();
    window.matchMedia = prevMatchMedia;
    t.mock.timers.reset();
  }
});

test('S06 tự hủy hẹn giờ chuyển câu nếu người dùng chọn thủ công trong lúc chờ 380ms', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const prevMatchMedia = window.matchMedia;
  window.matchMedia = () => ({ matches: false });
  const data = comparisonSession('s06-cancel-auto-advance');
  const h = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
    acceptQuestionFn: async (sid, id) => ({ session_id: sid, question_id: id, status: 'approved', is_current: true }),
    autoAdvanceDelayMs: undefined,
  });
  try {
    await h.render();
    await act(async () => {
      h.container.querySelector('[data-review-inline-approve]').click();
    });
    await act(async () => {
      t.mock.timers.tick(200);
      h.container.querySelector('[data-review-nav-q="2"]').click();
    });
    assert.equal(h.container.querySelector('[data-review-nav-q="2"]').getAttribute('aria-current'), 'true');
    assert.equal(h.container.querySelector('[data-review-version="1"]').getAttribute('aria-selected'), 'true');

    await act(async () => {
      t.mock.timers.tick(300);
    });
    assert.equal(h.container.querySelector('[data-review-nav-q="2"]').getAttribute('aria-current'), 'true');
    assert.equal(h.container.querySelector('[data-review-version="1"]').getAttribute('aria-selected'), 'true');
  } finally {
    await h.unmount();
    window.matchMedia = prevMatchMedia;
    t.mock.timers.reset();
  }
});

test('S06 hủy auto-advance và hoàn tác tại chỗ nếu Accept lỗi xác định trước 380ms', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const prevMatchMedia = window.matchMedia;
  window.matchMedia = () => ({ matches: false });
  const data = comparisonSession('s06-cancel-on-error');
  const h = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
    acceptQuestionFn: async () => {
      const err = new Error('Không hợp lệ');
      err.response = { status: 400, data: { detail: 'Không thể duyệt câu này.' } };
      throw err;
    },
    autoAdvanceDelayMs: undefined,
  });
  try {
    await h.render();
    await act(async () => {
      h.container.querySelector('[data-review-inline-approve]').click();
    });
    await act(async () => {
      t.mock.timers.tick(500);
    });
    assert.equal(h.container.querySelector('[data-review-nav-q="1"]').getAttribute('aria-current'), 'true');
    assert.equal(h.container.querySelector('[data-review-version="1"]').getAttribute('aria-selected'), 'true');
    assert.equal(h.container.querySelector('[data-review-inline-approve]').getAttribute('data-optimistic-approved'), null);
    assert.match(h.container.textContent, /Chưa lưu được thao tác duyệt câu 1/);
  } finally {
    await h.unmount();
    window.matchMedia = prevMatchMedia;
    t.mock.timers.reset();
  }
});

test('S06 reduced-motion chuyển câu ngay tức thì (0ms) và tắt hướng slide khi đổi câu/mã đề', async () => {
  const prevMatchMedia = window.matchMedia;
  window.matchMedia = () => ({ matches: true });
  const data = comparisonSession('s06-reduced-motion');
  const h = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
    acceptQuestionFn: async (sid, id) => ({ session_id: sid, question_id: id, status: 'approved', is_current: true }),
    autoAdvanceDelayMs: undefined,
  });
  try {
    await h.render();
    await act(async () => {
      h.container.querySelector('[data-review-inline-approve]').click();
    });
    assert.equal(h.container.querySelector('[data-review-version="2"]').getAttribute('aria-selected'), 'true');
    const paperContent = h.container.querySelector('[data-review-source]')?.querySelector('.stage3-reading-content');
    const mirrorContent = h.container.querySelector('[data-review-variant]')?.querySelector('.stage3-reading-content');
    assert.equal(paperContent.getAttribute('data-slide-dir'), null);
    assert.equal(mirrorContent.getAttribute('data-slide-dir'), null);
  } finally {
    await h.unmount();
    window.matchMedia = prevMatchMedia;
  }
});

test('S06 chuyển câu/mã đề thủ công gắn đúng hướng slide forward và backward', async () => {
  const prevMatchMedia = window.matchMedia;
  window.matchMedia = () => ({ matches: false });
  const data = comparisonSession('s06-manual-slide-dir');
  const h = renderStage3Page(data.id, {
    loadSession: async () => structuredClone(data),
  });
  try {
    await h.render();
    const paperContent = () => h.container.querySelector('[data-review-source]')?.querySelector('.stage3-reading-content');
    const mirrorContent = () => h.container.querySelector('[data-review-variant]')?.querySelector('.stage3-reading-content');

    await act(async () => {
      h.container.querySelector('[data-review-nav-q="2"]').click();
    });
    assert.equal(paperContent().getAttribute('data-slide-dir'), 'forward');
    assert.equal(mirrorContent().getAttribute('data-slide-dir'), 'forward');
    assert.equal(mirrorContent().getAttribute('data-slide-kind'), 'question');

    await act(async () => {
      h.container.querySelector('[data-review-nav-q="1"]').click();
    });
    assert.equal(paperContent().getAttribute('data-slide-dir'), 'backward');
    assert.equal(mirrorContent().getAttribute('data-slide-dir'), 'backward');
    assert.equal(mirrorContent().getAttribute('data-slide-kind'), 'question');

    await act(async () => {
      h.container.querySelector('[data-review-version="2"]').click();
    });
    assert.equal(mirrorContent().getAttribute('data-slide-dir'), 'forward');
    assert.equal(mirrorContent().getAttribute('data-slide-kind'), 'version');

    await act(async () => {
      h.container.querySelector('[data-review-version="1"]').click();
    });
    assert.equal(mirrorContent().getAttribute('data-slide-dir'), 'backward');
    assert.equal(mirrorContent().getAttribute('data-slide-kind'), 'version');
  } finally {
    await h.unmount();
    window.matchMedia = prevMatchMedia;
  }
});

test('Stage 3 missing slot offers jump-to-first-ready button and navigates to the ready question', async () => {
  const snapshot = comparisonSession('s06-missing-jump');
  snapshot.status = 'partial_generated';
  snapshot.exam_versions[0].questions = snapshot.exam_versions[0].questions.filter((q) => q.question_no !== 1);
  const harness = renderStage3Page(snapshot.id, { loadSession: async () => structuredClone(snapshot) });
  try {
    await harness.render();
    const jumpBtn = harness.container.querySelector('[data-testid="stage3-jump-first-ready"]');
    assert.ok(jumpBtn);
    assert.ok(jumpBtn.textContent.includes('Câu 2'));
    await act(async () => jumpBtn.click());
    assert.equal(harness.container.querySelector('[data-testid="stage3-jump-first-ready"]'), null);
    assert.equal(harness.container.querySelector('[data-review-nav-q="2"]')?.getAttribute('aria-current'), 'true');
  } finally {
    await harness.unmount();
  }
});
