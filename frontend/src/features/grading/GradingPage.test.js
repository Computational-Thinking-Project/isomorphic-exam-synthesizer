import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import React, { act } from 'react';
import { DOMElement, ensureDomEnvironment } from '../../test-support/domHarness.js';
import { useAuthStore } from '../auth/authStore.js';
import { auth } from '../../services/test-support/supabase.stub.js';
import { gradingCsv, parseGradingBatch, pdfPageIssues, supportsPdfGrading } from './gradingBatch.js';

ensureDomEnvironment();
document.oninput = null;
const { createRoot } = await import('react-dom/client');
const { createMemoryRouter, RouterProvider } = await import('react-router-dom');
register('../../test-loader.mjs', import.meta.url);
register('../../services/test-support/auth-loader.js', import.meta.url);
const { api } = await import('../../services/api.js');
const { default: GradingPage } = await import('./GradingPage.jsx');
const fixture = JSON.stringify({
  template_version: 'sample-v1',
  pages: [1, 2].map((page) => ({
    page,
    student_id: `00100${page}`,
    exam_code: page === 1 ? '102' : '101',
    answers: [
      { question_no: 1, status: 'SINGLE_MARK', choice: 'B' },
      { question_no: 2, status: 'BLANK' },
      { question_no: 3, status: 'MULTIPLE_MARKS' },
      { question_no: 4, status: 'SINGLE_MARK', choice: 'C' },
    ],
  })),
});

test('PDF eligibility matches sheet geometry and requires 101-999 exam codes', () => {
  const version = (code, question_count) => ({ code, question_count });
  assert.equal(supportsPdfGrading([version('101', 1)]), true);
  assert.equal(supportsPdfGrading([version('102', 20), version('999', 20)]), true);
  assert.equal(supportsPdfGrading([version('101', 21)]), false);
  assert.equal(supportsPdfGrading([version('101', 20), version('102', 19)]), false);
  assert.equal(supportsPdfGrading([version('7', 20)]), false);
  assert.equal(supportsPdfGrading([version('007', 20)]), false);
  assert.equal(supportsPdfGrading([version('100', 20)]), false);
  assert.equal(supportsPdfGrading([version('A01', 20)]), false);
  assert.equal(supportsPdfGrading([version('101', 20), version('101', 20)]), false);
});

test('grading CSV preserves leading zeroes, sorts SBDs and blocks incomplete batches', () => {
  const { pages } = parseGradingBatch(fixture);
  const result = { can_export: true, pages: [
    { page: 2, correct_count: 0 }, { page: 1, correct_count: 2 },
  ] };
  assert.equal(gradingCsv(pages.toReversed(), result), 'student_id,correct_count\r\n001001,2\r\n001002,0\r\n');
  assert.equal(gradingCsv(pages, { ...result, can_export: false }), null);
  assert.equal(gradingCsv(pages, { ...result, pages: result.pages.slice(1) }), null);
});

test('PDF pages report each field that prevents grading', () => {
  const page = parseGradingBatch(fixture).pages[0];
  const versions = [{ code: '101' }, { code: '102' }];
  for (const student_id of ['00100', '0010000', '00100A']) {
    assert.deepEqual(pdfPageIssues({ ...page, student_id }, versions), [
      'Số báo danh phải gồm đúng 6 chữ số.',
    ]);
  }
  assert.deepEqual(pdfPageIssues({ ...page, exam_code: '103' }, versions), [
    'Mã đề phải gồm 3 chữ số từ 101 đến 999 và thuộc lượt này.',
  ]);
  assert.deepEqual(pdfPageIssues({ ...page, exam_code: '007' }, versions), [
    'Mã đề phải gồm 3 chữ số từ 101 đến 999 và thuộc lượt này.',
  ]);
  assert.deepEqual(pdfPageIssues({
    ...page, student_id: null, exam_code: null, answers: [{ status: 'AMBIGUOUS' }],
  }, versions), [
    'Số báo danh phải gồm đúng 6 chữ số.',
    'Mã đề phải gồm 3 chữ số từ 101 đến 999 và thuộc lượt này.',
    'Đối chiếu ảnh để sửa ô chưa rõ hoặc scan lại.',
  ]);
  assert.deepEqual(pdfPageIssues(page, versions), []);
});

test('grading screen reviews duplicate SBDs, retries a correction and discards an old response', async () => {
  useAuthStore.getState().setSession({ user: { id: 'teacher' }, access_token: 'test-token' });
  auth.getSession = async () => ({ data: { session: useAuthStore.getState().session }, error: null });
  const previousAdapter = api.defaults.adapter;
  const submissions = [];
  let nextResponse;
  let revision = 'rev-a';
  const response = (config, data) => ({ status: 200, headers: {}, config, data });
  const clean = {
    revision: 'rev-a',
    can_export: true,
    pages: [
      { page: 1, correct_count: 3, issues: [] },
      { page: 2, correct_count: 0, issues: [] },
    ],
  };
  api.defaults.adapter = async (config) => {
    if (config.url === '/sessions/workspace-list') {
      assert.equal(config.params.view, 'round');
      assert.equal(config.params.session_id, 'session-a');
      return response(config, {
        items: [{
          session_id: 'session-a',
          display_name: 'Đề kiểm tra',
          round_number: 2,
          created_at: '2026-12-01T00:00:00Z',
          bank_item_id: null,
          status: 'approved',
          versions: [{ code: '101', question_count: 4 }, { code: '102', question_count: 4 }],
        }],
        total: 1,
        page: 1,
        page_size: 20,
      });
    }
    assert.equal(config.url, '/sessions/session-a/grading');
    if (config.method === 'get') {
      return response(config, {
        title: 'Đề kiểm tra', revision, versions: [{ code: '101', question_count: 4 }, { code: '102', question_count: 4 }],
      });
    }
    submissions.push(JSON.parse(config.data));
    return response(config, await nextResponse());
  };
  const container = document.createElement('div');
  const root = createRoot(container);
  const batch = parseGradingBatch(fixture);
  batch.pages[1].student_id = '001001';
  const router = createMemoryRouter([
    { path: '/session/:sessionId/grading', element: React.createElement(GradingPage, { readPdfBatch: async () => batch }) },
    { path: '/grading', element: React.createElement('h1', null, 'Danh sách lượt') },
  ], { initialEntries: ['/grading', '/session/session-a/grading'] });
  const button = (label) => container.querySelectorAll('button').find((el) => el.textContent === label);
  const click = (label) => act(async () => button(label).click());
  const select = (value) => act(async () => {
    const element = container.querySelectorAll('select')[1];
    element.value = value;
    element.dispatchEvent({ type: 'change', bubbles: true });
  });
  try {
    await act(async () => root.render(React.createElement(RouterProvider, { router })));
    assert.equal(container.querySelector('input[accept*=".json"]'), null);
    assert.doesNotMatch(container.textContent, /Tệp JSON phiếu/);
    await act(async () => {
      const file = container.querySelector('input[type="file"]');
      file.files = [{ name: 'omr.pdf', size: 1024 }];
      file.dispatchEvent({ type: 'change', bubbles: true });
    });
    await act(async () => {
      container.querySelector('input[type="checkbox"]').click();
    });
    nextResponse = () => ({
      revision: 'rev-a',
      can_export: false,
      pages: [1, 2].map((page) => ({
        page, correct_count: null, issues: [{ code: 'DUPLICATE_STUDENT_ID' }],
      })),
    });
    await click('Chấm đợt');
    assert.match(container.textContent, /Số báo danh trùng/);
    assert.notEqual(button('Xuất CSV').getAttribute('disabled'), null);
    await act(async () => {
      const input = container.querySelectorAll('input')[4];
      Object.getOwnPropertyDescriptor(DOMElement.prototype, 'value').set.call(input, '001002');
      input.dispatchEvent({ type: 'input', bubbles: true });
    });
    await select('D');
    nextResponse = () => { throw new Error('offline'); };
    await click('Chấm đợt');
    assert.match(container.textContent, /Chưa chấm được đợt/);
    assert.equal(submissions.at(-1).pages[1].student_id, '001002');
    assert.equal(submissions.at(-1).pages[0].exam_code, '102');
    assert.equal(submissions.at(-1).pages[0].answers[1].choice, 'D');
    assert.equal(submissions.at(-1).revision, 'rev-a');

    nextResponse = () => clean;
    await click('Chấm đợt');
    assert.equal(button('Xuất CSV').getAttribute('disabled'), null);
    assert.match(container.textContent, /3 câu đúng/);

    let complete;
    nextResponse = () => new Promise((resolve) => { complete = resolve; });
    await click('Chấm đợt');
    await select('BLANK');
    await act(async () => complete(clean));
    assert.notEqual(button('Xuất CSV').getAttribute('disabled'), null);
    assert.doesNotMatch(container.textContent, /3 câu đúng/);

    nextResponse = () => clean;
    await click('Chấm đợt');
    revision = 'rev-b';
    await click('Xuất CSV');
    assert.match(container.textContent, /Thông tin lượt đã đổi/);
    assert.equal(button('Xuất CSV'), undefined);
    assert.doesNotMatch(container.textContent, /3 câu đúng/);
    await click('Tải lại thông tin lượt');
    assert.notEqual(button('Xuất CSV').getAttribute('disabled'), null);

    await act(async () => router.navigate(-1));
    assert.equal(router.state.location.pathname, '/session/session-a/grading');
    assert.match(container.textContent, /Đợt chấm chưa được tải kết quả/);
    await click('Ở lại');
    assert.equal(container.querySelector('[role="alertdialog"]'), null);
    assert.match(container.textContent, /001002/);
    await act(async () => router.navigate('/grading'));
    await click('Rời đợt chấm');
    assert.equal(router.state.location.pathname, '/grading');
    await act(async () => router.navigate('/session/session-a/grading'));
    assert.doesNotMatch(container.textContent, /001002/);
    assert.notEqual(button('Xuất CSV').getAttribute('disabled'), null);
  } finally {
    await act(async () => root.unmount());
    router.dispose();
    api.defaults.adapter = previousAdapter;
  }
});

async function withGradingHarness(t, { initialPath = '/session/session-a/grading', adapter, readPdfBatch }) {
  useAuthStore.getState().setSession({ user: { id: 'teacher' }, access_token: 'test-token' });
  auth.getSession = async () => ({ data: { session: useAuthStore.getState().session }, error: null });
  const previousAdapter = api.defaults.adapter;
  api.defaults.adapter = adapter;
  const container = document.createElement('div');
  const root = createRoot(container);
  const router = createMemoryRouter([
    { path: '/session/:sessionId/grading', element: React.createElement(GradingPage, { readPdfBatch }) },
    { path: '/grading', element: React.createElement('h1', null, 'Danh sách lượt') },
  ], { initialEntries: [initialPath] });
  t.after(async () => {
    await act(async () => root.unmount());
    router.dispose();
    api.defaults.adapter = previousAdapter;
  });
  await act(async () => root.render(React.createElement(RouterProvider, { router })));
  return {
    container,
    router,
    button: (label) => container.querySelectorAll('button').find((el) => el.textContent === label),
    fileInput: () => container.querySelector('input[type="file"]'),
  };
}

test('F03: khóa thao tác chấm khi một API lỗi, trả danh sách rỗng, sai session_id hoặc đang tải', async (t) => {
  const scenarios = [
    {
      name: 'grading OK, round fails',
      grading: () => ({ title: 'Đề A', revision: 'rev-a', versions: [{ code: '101', question_count: 4 }] }),
      round: () => { throw new Error('round unavailable'); },
    },
    {
      name: 'grading fails, round OK',
      grading: () => { throw new Error('grading unavailable'); },
      round: () => ({
        items: [{ session_id: 'session-a', display_name: 'Đề A', round_number: 1, created_at: '2026-12-01T00:00:00Z', bank_item_id: null }],
        total: 1, page: 1, page_size: 20,
      }),
    },
    {
      name: 'round empty list',
      grading: () => ({ title: 'Đề A', revision: 'rev-a', versions: [{ code: '101', question_count: 4 }] }),
      round: () => ({ items: [], total: 0, page: 1, page_size: 20 }),
    },
    {
      name: 'round mismatched session_id',
      grading: () => ({ title: 'Đề A', revision: 'rev-a', versions: [{ code: '101', question_count: 4 }] }),
      round: () => ({
        items: [{ session_id: 'session-other', display_name: 'Đề khác', round_number: 1, created_at: '2026-12-01T00:00:00Z' }],
        total: 1, page: 1, page_size: 20,
      }),
    },
  ];

  for (const scenario of scenarios) {
    await t.test(scenario.name, async (sub) => {
      const harness = await withGradingHarness(sub, {
        adapter: async (config) => {
          if (config.url === '/sessions/workspace-list') {
            return { status: 200, headers: {}, config, data: await scenario.round() };
          }
          return { status: 200, headers: {}, config, data: await scenario.grading() };
        },
      });
      assert.equal(harness.fileInput(), null);
      assert.equal(harness.button('Chấm đợt'), undefined);
      assert.ok(harness.container.querySelector('[role="alert"]'));
      assert.ok(harness.button('Tải lại thông tin lượt'));
    });
  }

  let releaseRound;
  const pendingRound = new Promise((resolve) => { releaseRound = resolve; });
  const loadingHarness = await withGradingHarness(t, {
    adapter: async (config) => {
      if (config.url === '/sessions/workspace-list') {
        await pendingRound;
        return {
          status: 200, headers: {}, config,
          data: { items: [{ session_id: 'session-a', display_name: 'Đề A', round_number: null, bank_item_id: null, created_at: '2026-12-01T00:00:00Z' }], total: 1, page: 1, page_size: 20 },
        };
      }
      return { status: 200, headers: {}, config, data: { title: 'Đề A', revision: 'rev-a', versions: [{ code: '101', question_count: 4 }] } };
    },
  });
  assert.match(loadingHarness.container.textContent, /Đang tải thông tin lượt đề/);
  assert.equal(loadingHarness.fileInput(), null);
  assert.equal(loadingHarness.button('Chấm đợt'), undefined);
  await act(async () => releaseRound());
  assert.ok(loadingHarness.fileInput());
  assert.ok(loadingHarness.button('Chấm đợt'));
});

test('F03: thử lại không mở khóa bằng dữ liệu cũ và mở khóa sau khi cả hai API thành công (kể cả lượt legacy)', async (t) => {
  let failRound = true;
  let holdRetry;
  const retryGate = new Promise((resolve) => { holdRetry = resolve; });
  const batch = parseGradingBatch(fixture);
  batch.pages[0].exam_code = '101';

  const harness = await withGradingHarness(t, {
    readPdfBatch: async () => batch,
    adapter: async (config) => {
      if (config.url === '/sessions/workspace-list') {
        if (failRound) throw new Error('temporary round error');
        await retryGate;
        return {
          status: 200, headers: {}, config,
          data: {
            items: [{ session_id: 'session-a', display_name: 'Lượt legacy', round_number: null, bank_item_id: null, created_at: '2026-12-01T00:00:00Z' }],
            total: 1, page: 1, page_size: 20,
          },
        };
      }
      if (config.method === 'get') {
        return { status: 200, headers: {}, config, data: { title: 'Lượt legacy', revision: 'rev-legacy', versions: [{ code: '101', question_count: 4 }, { code: '102', question_count: 4 }] } };
      }
      return {
        status: 200, headers: {}, config,
        data: { revision: 'rev-legacy', can_export: true, pages: [{ page: 1, correct_count: 4, issues: [] }, { page: 2, correct_count: 2, issues: [] }] },
      };
    },
  });

  assert.equal(harness.fileInput(), null);
  failRound = false;
  await act(async () => harness.button('Tải lại thông tin lượt').click());
  assert.match(harness.container.textContent, /Đang tải thông tin lượt đề/);
  assert.equal(harness.fileInput(), null);
  assert.equal(harness.button('Chấm đợt'), undefined);

  await act(async () => holdRetry());
  assert.match(harness.container.textContent, /Lượt legacy/);
  assert.ok(harness.fileInput());

  await act(async () => {
    const file = harness.fileInput();
    file.files = [{ name: 'legacy.pdf', size: 512 }];
    file.dispatchEvent({ type: 'change', bubbles: true });
  });
  await act(async () => harness.container.querySelector('input[type="checkbox"]').click());
  await act(async () => harness.button('Chấm đợt').click());
  assert.match(harness.container.textContent, /4 câu đúng/);
});

test('F03: chuyển lượt hoặc tài khoản trong khi tải hủy request cũ và bỏ qua response cũ', async (t) => {
  let releaseOldRound;
  let oldSignal;
  const oldRoundGate = new Promise((resolve) => { releaseOldRound = resolve; });

  const harness = await withGradingHarness(t, {
    initialPath: '/session/session-a/grading',
    adapter: async (config) => {
      if (config.url === '/sessions/workspace-list') {
        if (config.params.session_id === 'session-a') {
          oldSignal = config.signal;
          await oldRoundGate;
          return {
            status: 200, headers: {}, config,
            data: { items: [{ session_id: 'session-a', display_name: 'Lượt A cũ', round_number: 1, created_at: '2026-12-01T00:00:00Z' }], total: 1, page: 1, page_size: 20 },
          };
        }
        return {
          status: 200, headers: {}, config,
          data: { items: [{ session_id: 'session-b', display_name: 'Lượt B mới', round_number: 2, created_at: '2026-12-02T00:00:00Z' }], total: 1, page: 1, page_size: 20 },
        };
      }
      const id = config.url.includes('session-a') ? 'A' : 'B';
      return { status: 200, headers: {}, config, data: { title: `Lượt ${id}`, revision: `rev-${id}`, versions: [{ code: '101', question_count: 4 }] } };
    },
  });

  assert.equal(harness.fileInput(), null);
  await act(async () => harness.router.navigate('/session/session-b/grading'));
  assert.equal(oldSignal.aborted, true);
  await act(async () => releaseOldRound());
  assert.match(harness.container.textContent, /Lượt B mới/);
  assert.doesNotMatch(harness.container.textContent, /Lượt A cũ/);

  await act(async () => {
    useAuthStore.getState().setSession({ user: { id: 'teacher-2' }, access_token: 'token-2' });
  });
  assert.match(harness.container.textContent, /Lượt B mới/);
});

test('F03: hai lượt cùng mã đề nhưng đáp án khác nhau chấm đúng theo snapshot của session đã chọn', async (t) => {
  const submissions = [];
  const batch = parseGradingBatch(fixture);
  batch.pages[0].exam_code = '101';
  batch.pages[1].exam_code = '101';

  const harness = await withGradingHarness(t, {
    initialPath: '/session/session-1/grading',
    readPdfBatch: async () => batch,
    adapter: async (config) => {
      if (config.url === '/sessions/workspace-list') {
        const sid = config.params.session_id;
        return {
          status: 200, headers: {}, config,
          data: {
            items: [{
              session_id: sid,
              display_name: sid === 'session-1' ? 'Đề giữa kỳ · Lượt 1' : 'Đề giữa kỳ · Lượt 2',
              round_number: sid === 'session-1' ? 1 : 2,
              created_at: '2026-12-01T00:00:00Z',
            }],
            total: 1, page: 1, page_size: 20,
          },
        };
      }
      if (config.method === 'get') {
        const rev = config.url.includes('session-1') ? 'rev-1' : 'rev-2';
        return {
          status: 200, headers: {}, config,
          data: { title: 'Đề giữa kỳ', revision: rev, versions: [{ code: '101', question_count: 4 }] },
        };
      }
      const body = JSON.parse(config.data);
      submissions.push({ url: config.url, revision: body.revision });
      const score = config.url.includes('session-1') ? 4 : 1;
      return {
        status: 200, headers: {}, config,
        data: { revision: body.revision, can_export: true, pages: [{ page: 1, correct_count: score, issues: [] }, { page: 2, correct_count: 0, issues: [] }] },
      };
    },
  });

  await act(async () => {
    const file = harness.fileInput();
    file.files = [{ name: 'round1.pdf', size: 512 }];
    file.dispatchEvent({ type: 'change', bubbles: true });
  });
  await act(async () => harness.container.querySelector('input[type="checkbox"]').click());
  await act(async () => harness.button('Chấm đợt').click());
  assert.match(harness.container.textContent, /4 câu đúng/);
  await act(async () => harness.button('Xuất CSV').click());

  await act(async () => harness.router.navigate('/session/session-2/grading'));
  assert.match(harness.container.textContent, /Lượt tạo đề 2/);
  await act(async () => {
    const file = harness.fileInput();
    file.files = [{ name: 'round2.pdf', size: 512 }];
    file.dispatchEvent({ type: 'change', bubbles: true });
  });
  await act(async () => harness.container.querySelector('input[type="checkbox"]').click());
  await act(async () => harness.button('Chấm đợt').click());
  assert.match(harness.container.textContent, /1 câu đúng/);
  assert.deepEqual(submissions, [
    { url: '/sessions/session-1/grading', revision: 'rev-1' },
    { url: '/sessions/session-2/grading', revision: 'rev-2' },
  ]);
});
