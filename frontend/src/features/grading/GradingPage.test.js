import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import React, { act } from 'react';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';
import { useAuthStore } from '../auth/authStore.js';
import { auth } from '../../services/test-support/supabase.stub.js';
import { gradingCsv, parseGradingBatch, supportsPdfGrading } from './gradingBatch.js';
import { gradingQuestionName } from './gradingConfig.js';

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
    { page: 2, correct_count: 0, issues: [] }, { page: 1, correct_count: 2, issues: [] },
  ] };
  assert.equal(gradingCsv(pages.toReversed(), result), 'student_id,correct_count\r\n001001,2\r\n001002,0\r\n');
  assert.equal(gradingCsv(pages, { ...result, can_export: false }), null);
  assert.equal(gradingCsv(pages, { ...result, pages: result.pages.slice(1) }), null);
});

test('F144-17 automatically grades one mixed batch and reports excluded pages', async (t) => {
  const batch = parseGradingBatch(fixture);
  batch.pages[1].student_id = null;
  let writes = 0;
  let revision = 'revision-a';
  const harness = await withGradingHarness(t, {
    readPdfBatch: async () => batch,
    adapter: async (config) => {
      let data;
      if (config.url === '/sessions/workspace-list') {
        data = { items: [{ session_id: 'session-a', display_name: 'Lượt thử' }], total: 1, page: 1, page_size: 20 };
      } else if (config.method === 'get') {
        data = { revision, versions: [{ code: '101', question_count: 4 }, { code: '102', question_count: 4 }] };
      } else {
        writes++;
        assert.deepEqual(JSON.parse(config.data), { ...batch, revision: 'revision-a' });
        data = { revision: 'revision-a', can_export: true, pages: [
          { page: 1, correct_count: 0, issues: [] },
          { page: 2, correct_count: null, issues: [{ code: 'INVALID_STUDENT_ID' }] },
        ] };
      }
      return { data, status: 200, headers: {}, config };
    },
  });
  const file = harness.fileInput();
  await act(async () => {
    file.files = [{ name: 'mixed.pdf', size: 512 }];
    file.dispatchEvent({ type: 'change', bubbles: true });
  });
  assert.equal(writes, 1);
  assert.equal(harness.container.querySelector('input[type="checkbox"]'), null);
  assert.equal(harness.button('Chấm đợt'), undefined);
  assert.match(harness.container.textContent, /Tổng số phiếu: 2 — Chấm thành công: 1 — Phiếu lỗi: 1/);
  assert.match(harness.container.textContent, /CSV không bao gồm 1 phiếu lỗi/);
  assert.match(harness.container.textContent, /Trang 2.*Thiếu hoặc không đọc được số báo danh hợp lệ/s);
  assert.equal(harness.button('Xuất CSV').getAttribute('disabled'), null);
  revision = 'revision-b';
  await act(async () => harness.button('Xuất CSV').click());
  assert.equal(harness.button('Xuất CSV'), undefined);
  assert.match(harness.container.textContent, /Thông tin lượt đã đổi/);
  assert.equal(writes, 1);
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
  assert.ok(loadingHarness.fileInput());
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
  assert.match(harness.container.textContent, /Chấm thành công: 2/);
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
  assert.match(harness.container.textContent, /Chấm thành công: 2/);
  await act(async () => harness.button('Xuất CSV').click());

  await act(async () => harness.router.navigate('/session/session-2/grading'));
  assert.match(harness.container.textContent, /Lượt tạo đề 2/);
  await act(async () => {
    const file = harness.fileInput();
    file.files = [{ name: 'round2.pdf', size: 512 }];
    file.dispatchEvent({ type: 'change', bubbles: true });
  });
  assert.match(harness.container.textContent, /Chấm thành công: 2/);
  assert.deepEqual(submissions, [
    { url: '/sessions/session-1/grading', revision: 'rev-1' },
    { url: '/sessions/session-2/grading', revision: 'rev-2' },
  ]);
});

test('CSV exports 100 or 98 data rows and rejects all-invalid and misaligned results', () => {
  const pages = Array.from({ length: 100 }, (_, index) => ({
    page: index + 1, student_id: String(index + 1).padStart(6, '0'),
  }));
  for (const successful of [100, 98, 0]) {
    const graded = pages.map(({ page }) => ({ page, correct_count: page <= successful ? 0 : null, issues: [] }));
    const csv = gradingCsv(pages, { can_export: successful > 0, pages: graded.toReversed() });
    if (successful) assert.equal(csv.trimEnd().split('\r\n').length - 1, successful);
    else assert.equal(csv, null);
  }
  const mismatched = pages.map(({ page }) => ({ page: page + 1, correct_count: 1, issues: [] }));
  assert.equal(gradingCsv(pages, { can_export: true, pages: mismatched }), null);
});

test('F144-25: failed sign-out during grading preserves recognized batch and retries without rescanning', async (t) => {
  let reads = 0;
  let posts = 0;
  let currentRevision = 'rev-a';
  let abortSeen = false;
  const batch = parseGradingBatch(fixture);
  batch.pages[0].exam_code = '101';
  batch.pages[1].exam_code = '101';

  const harness = await withGradingHarness(t, {
    initialPath: '/session/session-1/grading',
    readPdfBatch: async () => {
      reads += 1;
      return batch;
    },
    adapter: async (config) => {
      if (config.url === '/sessions/workspace-list') {
        return {
          status: 200, headers: {}, config,
          data: { items: [{ session_id: 'session-1', display_name: 'Đề A', round_number: 1, created_at: '2026-12-01T00:00:00Z' }], total: 1, page: 1, page_size: 20 },
        };
      }
      if (config.method === 'get') {
        return {
          status: 200, headers: {}, config,
          data: { title: 'Đề A', revision: currentRevision, versions: [{ code: '101', question_count: 4 }] },
        };
      }
      posts += 1;
      if (posts === 1) {
        return new Promise((_resolve, reject) => {
          config.signal?.addEventListener('abort', () => {
            abortSeen = true;
            reject(new DOMException('Aborted', 'AbortError'));
          }, { once: true });
        });
      }
      return {
        status: 200, headers: {}, config,
        data: { revision: currentRevision, can_export: true, pages: [{ page: 1, correct_count: 4, issues: [] }, { page: 2, correct_count: 2, issues: [] }] },
      };
    },
  });

  await act(async () => {
    const file = harness.fileInput();
    file.files = [{ name: 'sheets.pdf', size: 256 }];
    file.dispatchEvent({ type: 'change', bubbles: true });
  });
  assert.equal(reads, 1);
  assert.equal(posts, 1);

  await act(async () => {
    await useAuthStore.getState().signOut(async () => {
      throw new Error('network error');
    });
  });
  assert.equal(abortSeen, true);
  assert.equal(useAuthStore.getState().signOutStatus, 'error');
  assert.match(harness.container.textContent, /Đợt chấm bị gián đoạn\. Bạn có thể thử chấm lại mà không cần nạp lại PDF\./);
  const retryButton = harness.button('Thử chấm lại');
  assert.ok(retryButton);

  await act(async () => {
    retryButton.click();
    retryButton.click();
  });
  assert.equal(reads, 1, 'Retry reuses the recognized batch without rerunning OpenCV');
  assert.equal(posts, 2, 'Duplicate clicks do not send duplicate POST requests');
  assert.match(harness.container.textContent, /Chấm thành công: 2/);
  assert.equal(harness.button('Thử chấm lại'), undefined);
});

test('F144-25: retry rejects stale batch when revision changed and successful sign-out clears state', async (t) => {
  let reads = 0;
  let posts = 0;
  let currentRevision = 'rev-a';
  const batch = parseGradingBatch(fixture);
  batch.pages[0].exam_code = '101';
  batch.pages[1].exam_code = '101';

  const harness = await withGradingHarness(t, {
    initialPath: '/session/session-1/grading',
    readPdfBatch: async () => {
      reads += 1;
      return batch;
    },
    adapter: async (config) => {
      if (config.url === '/sessions/workspace-list') {
        return {
          status: 200, headers: {}, config,
          data: { items: [{ session_id: 'session-1', display_name: 'Đề A', round_number: 1, created_at: '2026-12-01T00:00:00Z' }], total: 1, page: 1, page_size: 20 },
        };
      }
      if (config.method === 'get') {
        return {
          status: 200, headers: {}, config,
          data: { title: 'Đề A', revision: currentRevision, versions: [{ code: '101', question_count: 4 }] },
        };
      }
      posts += 1;
      return new Promise((_resolve, reject) => {
        config.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        }, { once: true });
      });
    },
  });

  await act(async () => {
    const file = harness.fileInput();
    file.files = [{ name: 'sheets.pdf', size: 256 }];
    file.dispatchEvent({ type: 'change', bubbles: true });
  });
  await act(async () => {
    await useAuthStore.getState().signOut(async () => {
      throw new Error('signout failed');
    });
  });

  currentRevision = 'rev-b';
  await act(async () => harness.button('Thử chấm lại').click());
  assert.equal(posts, 1, 'Revision change blocks resending stale batch');
  assert.match(harness.container.textContent, /Thông tin lượt đã đổi/);
  assert.ok(harness.button('Tải lại thông tin lượt'));
  assert.equal(harness.button('Thử chấm lại'), undefined);

  await act(async () => {
    useAuthStore.getState().setSession(null);
  });
  assert.equal(harness.button('Đợt mới'), undefined);
  assert.equal(reads, 1);
});

test('GradingPage supports drag-and-drop PDF upload and rejects non-PDF drops inline', async (t) => {
  let reads = 0;
  let posts = 0;
  const batch = parseGradingBatch(fixture);
  batch.pages[0].exam_code = '101';
  batch.pages[1].exam_code = '101';

  const harness = await withGradingHarness(t, {
    initialPath: '/session/session-1/grading',
    readPdfBatch: async () => {
      reads += 1;
      return batch;
    },
    adapter: async (config) => {
      if (config.url === '/sessions/workspace-list') {
        return {
          status: 200, headers: {}, config,
          data: { items: [{ session_id: 'session-1', display_name: 'Đề A', round_number: 1, created_at: '2026-12-01T00:00:00Z' }], total: 1, page: 1, page_size: 20 },
        };
      }
      if (config.method === 'get') {
        return {
          status: 200, headers: {}, config,
          data: { title: 'Đề A', revision: 'rev-a', versions: [{ code: '101', question_count: 4 }] },
        };
      }
      posts += 1;
      return {
        status: 200, headers: {}, config,
        data: { revision: 'rev-a', can_export: true, pages: [{ page: 1, correct_count: 3, issues: [] }, { page: 2, correct_count: 1, issues: [] }] },
      };
    },
  });

  assert.ok(harness.container.querySelector('.grading-route'));
  const dropzone = harness.container.querySelector('[data-testid="grading-pdf-dropzone"]');
  assert.ok(dropzone);

  await act(async () => {
    dropzone.dispatchEvent({
      type: 'drop',
      bubbles: true,
      cancelable: true,
      preventDefault() {},
      dataTransfer: { files: [{ name: 'notes.txt', type: 'text/plain', size: 128 }] },
    });
  });
  assert.equal(reads, 0);
  assert.equal(posts, 0);
  assert.match(harness.container.querySelector('[role="alert"]')?.textContent ?? '', /Chỉ hỗ trợ tệp PDF/);

  await act(async () => {
    dropzone.dispatchEvent({
      type: 'drop',
      bubbles: true,
      cancelable: true,
      preventDefault() {},
      dataTransfer: { files: [{ name: 'scan.pdf', type: 'application/pdf', size: 2048 }] },
    });
  });
  assert.equal(reads, 1);
  assert.equal(posts, 1);
  assert.match(harness.container.textContent, /Tổng số phiếu: 2 — Chấm thành công: 2 — Phiếu lỗi: 0/);
  assert.equal(harness.button('Bảng điểm (2)').getAttribute('aria-selected'), 'true');
  assert.match(harness.container.textContent, /001001/);
  assert.match(harness.container.textContent, /3\/4/);
  assert.match(harness.container.textContent, /001002/);
  assert.match(harness.container.textContent, /1\/4/);
});

test('GradingPage hides Export CSV in Upload Desk state and supports switching to score table tab', async (t) => {
  const batch = parseGradingBatch(fixture);
  batch.pages[0].exam_code = '102';
  batch.pages[1].exam_code = '101';

  const harness = await withGradingHarness(t, {
    initialPath: '/session/session-tabs/grading',
    readPdfBatch: async () => batch,
    adapter: async (config) => {
      if (config.url === '/sessions/workspace-list') {
        return {
          status: 200, headers: {}, config,
          data: { items: [{ session_id: 'session-tabs', display_name: 'Đề kiểm tra OMR', round_number: 1, bank_item_id: 'bank-9', created_at: '2026-12-01T00:00:00Z' }], total: 1, page: 1, page_size: 20 },
        };
      }
      if (config.method === 'get') {
        return {
          status: 200, headers: {}, config,
          data: { title: 'Đề kiểm tra OMR', revision: 'rev-tabs', versions: [{ code: '101', question_count: 4 }, { code: '102', question_count: 4 }] },
        };
      }
      return {
        status: 200, headers: {}, config,
        data: { revision: 'rev-tabs', can_export: true, pages: [{ page: 1, correct_count: 4, issues: [] }, { page: 2, correct_count: null, issues: [{ code: 'UNRESOLVED_MARK', question_no: 2 }] }] },
      };
    },
  });

  assert.equal(harness.button('Xuất CSV'), undefined);
  assert.ok(harness.container.querySelector('a[href="/bank/bank-9"]'));

  await act(async () => {
    const file = harness.fileInput();
    file.files = [{ name: 'tabs.pdf', size: 1024 }];
    file.dispatchEvent({ type: 'change', bubbles: true });
  });

  assert.equal(harness.button('Phiếu lỗi (1)').getAttribute('aria-selected'), 'true');
  assert.match(harness.container.textContent, /Trang 2/);
  await act(async () => harness.button('Bảng điểm (1)').click());
  assert.equal(harness.button('Bảng điểm (1)').getAttribute('aria-selected'), 'true');
  assert.match(harness.container.textContent, /001001/);
  assert.match(harness.container.textContent, /102/);
  assert.match(harness.container.textContent, /4\/4/);
});

test('multi-part exams add score columns after the original CSV columns', () => {
  const pages = [{ page: 1, student_id: '000123' }];
  const result = { can_export: true, pages: [
    { page: 1, correct_count: 20, issues: [], part_scores: [3, 3.5, 2.5], score: 9, max_score: 10 },
  ] };
  assert.equal(gradingCsv(pages, result),
    'student_id,correct_count,part1_score,part2_score,part3_score,score,max_score\r\n000123,20,3,3.5,2.5,9,10\r\n');
  const versions = (parts) => [{ code: '101', question_count: 22, parts }];
  assert.equal(supportsPdfGrading(versions({ single_choice: 12, true_false: 4, short_answer: 6 })), true);
  assert.equal(supportsPdfGrading(versions({ single_choice: 11, true_false: 4, short_answer: 7 })), false);
  assert.equal(supportsPdfGrading(versions(undefined)), false);
  const parts = { single_choice: 12, true_false: 4, short_answer: 6 };
  assert.deepEqual([12, 13, 22].map((n) => gradingQuestionName(parts, n)), ['Phần I, câu 12', 'Phần II, câu 1', 'Phần III, câu 6']);
  assert.equal(gradingQuestionName(null, 15), 'câu 15');
});
