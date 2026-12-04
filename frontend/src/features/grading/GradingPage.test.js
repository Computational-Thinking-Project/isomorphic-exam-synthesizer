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

test('PDF eligibility matches sheet geometry and preserves three-digit legacy codes', () => {
  const version = (code, question_count) => ({ code, question_count });
  assert.equal(supportsPdfGrading([version('101', 1)]), true);
  assert.equal(supportsPdfGrading([version('007', 20), version('999', 20)]), true);
  assert.equal(supportsPdfGrading([version('101', 21)]), false);
  assert.equal(supportsPdfGrading([version('101', 20), version('102', 19)]), false);
  assert.equal(supportsPdfGrading([version('7', 20)]), false);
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
    'Mã đề phải thuộc lượt này.',
  ]);
  assert.deepEqual(pdfPageIssues({
    ...page, student_id: null, exam_code: null, answers: [{ status: 'AMBIGUOUS' }],
  }, versions), [
    'Số báo danh phải gồm đúng 6 chữ số.',
    'Mã đề phải thuộc lượt này.',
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
