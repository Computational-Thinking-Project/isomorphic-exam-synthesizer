import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { register } from 'node:module';
import axios from 'axios';
import React, { act } from 'react';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';
import { useAuthStore } from '../auth/authStore.js';
import { auth } from '../../services/test-support/supabase.stub.js';
import { installDialogLifecycleStub } from './test-support/dialog.stub.js';

ensureDomEnvironment();
after(installDialogLifecycleStub());
// Expose the standard input-event surface before ReactDOM detects DOM support.
document.oninput = null;
const { createRoot } = await import('react-dom/client');
const { renderToStaticMarkup } = await import('react-dom/server');
const { MemoryRouter, Route, Routes, useNavigate, useParams } = await import('react-router-dom');
register('../../test-loader.mjs', import.meta.url);
register('../../services/test-support/auth-loader.js', import.meta.url);
const { api } = await import('../../services/api.js');
const { default: Stage1Route } = await import('./Stage1Route.jsx');
const { default: ProtectedRoute } = await import('../auth/ProtectedRoute.jsx');
const { default: SourceQuestionPreview } = await import('./SourceQuestionPreview.jsx');
const questionIds = new Map();
const questionId = (label) => {
  if (!questionIds.has(label)) questionIds.set(label, `40000000-0000-4000-8000-${String(questionIds.size + 1).padStart(12, '0')}`);
  return questionIds.get(label);
};
const question = (id = 'qa', sessionId = '10000000-0000-4000-8000-00000000000a') => ({
  id: questionId(id), session_id: sessionId, question_no: 1, raw_content: `Nguồn ${id}: rút gọn $\\frac{x^2-9}{x-3}$, với $x\\ne3$.`,
  options: { A: '$x-3$', B: '$x+3$', C: '$x$', D: '$3$' }, correct_key: 'B',
  solution_md: null, has_missing_answer: false, has_security_warning: false,
  question_blueprints: { internal: 'PRIVATE_BLUEPRINT' },
});
const detail = (id = '10000000-0000-4000-8000-00000000000a', questions = [question('qa', id)], status = 'draft') => ({
  id, user_id: 'account-a', title: `Phiên ${id}`, subject: 'Toán', grade: 12, status,
  source_revision: '20000000-0000-4000-8000-000000000001',
  created_at: '2026-11-02T00:00:00Z', updated_at: '2026-11-02T00:00:00Z',
  source_questions: questions, exam_versions: [],
});
const response = (config, data) => ({ status: 200, data, headers: {}, config });
let calls;
beforeEach(() => {
  calls = [];
  const storage = new Map();
  window.sessionStorage = { getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value), removeItem: (key) => storage.delete(key) };
  useAuthStore.getState().setSession({ user: { id: 'account-a' }, access_token: 'fixture-token-a' });
  useAuthStore.getState().setProfile({ id: 'account-a', email: 'teacher@example.test' }, useAuthStore.getState().sessionVersion);
  auth.getSession = async () => ({ data: { session: useAuthStore.getState().session }, error: null });
  api.defaults.adapter = async (config) => {
    calls.push(config.method);
    assert.equal(config.method, 'get');
    return response(config, detail(config.url.split('/').at(-1)));
  };
});
function mount(id = '10000000-0000-4000-8000-00000000000a', navigationState = null) {
  const container = document.createElement('div');
  const root = createRoot(container);
  let navigate;
  let stage2Entries = 0;
  function Navigation() { navigate = useNavigate(); return null; }
  function Stage2Fixture() {
    React.useEffect(() => { stage2Entries++; }, []);
    return React.createElement('h1', null, `Stage 2 · ${useParams().sessionId}`);
  }
  return {
    container,
    stage2Entries: () => stage2Entries,
    render: () => act(async () => root.render(React.createElement(MemoryRouter,
      { initialEntries: ['/dashboard', { pathname: `/session/${id}/stage1`, state: navigationState }], initialIndex: 1 }, React.createElement(Navigation),
      React.createElement(Routes, null,
        React.createElement(Route, { element: React.createElement(ProtectedRoute) },
          React.createElement(Route, { path: '/session/:sessionId/stage1', element: React.createElement(Stage1Route) }),
          React.createElement(Route, { path: '/session/:sessionId/stage2', element: React.createElement(Stage2Fixture) })),
        React.createElement(Route, { path: '/dashboard', element: React.createElement('h1', null, 'Dashboard fixture') }),
        React.createElement(Route, { path: '/login', element: React.createElement('p', null, 'Đăng nhập') }))))),
    navigate: (next) => act(async () => navigate(`/session/${next}/stage1`)),
    back: () => act(async () => navigate(-1)),
    unmount: () => act(async () => root.unmount()),
  };
}
const button = (container, text) => container.querySelectorAll('button').find((el) => el.textContent === text);
const openReplace = (container) => button(container, 'Đổi nguồn')?.click();
function assertPreparationStep(container, expectedStep = 1) {
  const progress = container.querySelector('ol[aria-label="Tiến trình tạo đề"]');
  assert.ok(progress, 'source reader has a preparation progress indicator');
  const steps = [...progress.querySelectorAll('li')];
  assert.equal(steps.length, 4);
  const expectedLabels = expectedStep === 2
    ? ['01 Nhập đề gốc', '02Cấu hình và sinh đề', '03Kiểm duyệt', '04Rà soát và phê duyệt']
    : ['01Nhập đề gốc', '02Cấu hình và sinh đề', '03Kiểm duyệt', '04Rà soát và phê duyệt'];
  assert.deepEqual(steps.map(step => step.textContent), expectedLabels);
  assert.equal(progress.querySelectorAll('[aria-current="step"]').length, 1);
  assert.equal(steps[expectedStep - 1].getAttribute('aria-current'), 'step');
  assert.equal(progress.querySelectorAll('a, button, [tabindex]').length, 0,
    'progress cannot bypass source confirmation or add a Tab stop');
  const reader = container.querySelector('.source-reader');
  assert.equal(reader.contains(progress), false, 'progress is outside the reader card');
  assert.ok(container.querySelector('.s03-topbar').contains(progress), 'progress sits inside the shared topbar');
}
const input = (container, text) => {
  const textarea = container.querySelector('textarea');
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(textarea), 'value').set.call(textarea, text);
  textarea.dispatchEvent({ type: 'input', bubbles: true });
};
const submit = (container) => container.querySelector('form').dispatchEvent({
  type: 'submit', bubbles: true, cancelable: true, preventDefault() {},
});
const selectFile = (container, files) => {
  const picker = container.querySelector('input[type="file"]');
  picker.files = files;
  picker.value = files.length ? `C:\\fakepath\\${files[0].name}` : '';
  picker.dispatchEvent({ type: 'change', bubbles: true });
  return picker;
};
const dropFiles = (container, files) => container.querySelector('input[type="file"]').parentNode.dispatchEvent({
  type: 'drop', bubbles: true, dataTransfer: { files }, preventDefault() {},
});

test('file picker: chỉ chọn/đổi cách nhập không POST; reset chọn lại cùng file, submit gửi đúng multipart', async () => {
  const app = mount();
  await app.render();
  await act(async () => openReplace(app.container));
  await act(async () => button(app.container, 'Nhập trực tiếp').click());
  await act(async () => input(app.container, 'Text chưa gửi'));
  await act(async () => button(app.container, 'Tải tệp').click());
  const file = new File(['### Câu 1: Giải $3x-5=10$.'], 'đại số.MD');
  let picker;
  await act(async () => { picker = selectFile(app.container, [file]); });
  assert.equal(picker.value, '');
  assert.equal(picker.getAttribute('accept'), '.docx,.tex,.md,.pdf');
  assert(app.container.textContent.includes('đại số.MD'));
  assert.doesNotMatch(app.container.textContent, /Đã chọn:|byte/);
  await act(async () => selectFile(app.container, [file]));
  await act(async () => button(app.container, 'Nhập trực tiếp').click());
  assert.equal(app.container.querySelector('textarea').value, 'Text chưa gửi');
  await act(async () => button(app.container, 'Tải tệp').click());
  assert(app.container.textContent.includes('đại số.MD'));
  assert.deepEqual(calls, ['get']);
  api.defaults.adapter = async (config) => {
    calls.push(config.method);
    if (config.method === 'get') return response(config, detail('10000000-0000-4000-8000-00000000000a', [question('qb')]));
    assert(config.url.endsWith('/ingest-file'));
    assert(config.data instanceof FormData);
    assert.deepEqual([...config.data.keys()], ['file', 'source_revision']);
    assert.equal(config.data.get('file').name, file.name);
    assert.equal(await config.data.get('file').text(), await file.text());
    return response(config, { session_id: '10000000-0000-4000-8000-00000000000a', source_revision: '20000000-0000-4000-8000-000000000001', total_questions: 1, questions: [question('qb')] });
  };
  await act(async () => submit(app.container));
  assert(app.container.textContent.includes('Nguồn qb'));
  assert(!app.container.textContent.includes('Nguồn qa'));
  assert.deepEqual(calls, ['get', 'post', 'get']);
  await app.unmount();
});

test('drop/file validation:đuôi khác/0byte/quá10MiB/nhiều file chặn POST, sát giới hạn và bỏ chọn được', async () => {
  const app = mount();
  await app.render();
  await act(async () => openReplace(app.container));
  await act(async () => button(app.container, 'Tải tệp').click());
  for (const files of [[], [new File(['x'], 'de.txt')],
    [new File([], 'de.md')], [new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'de.md')],
    [new File(['x'], 'a.md'), new File(['y'], 'b.tex')]]) {
    await act(async () => dropFiles(app.container, files));
    assert(app.container.querySelector('[role="alert"]'));
    assert.equal(app.container.textContent.includes('Bỏ chọn tệp'), false);
    await act(async () => submit(app.container));
    assert.deepEqual(calls, ['get']);
    assert(app.container.textContent.includes('Nguồn qa'));
  }
  for (const file of [new File([new Uint8Array(10 * 1024 * 1024)], 'giới hạn.DOCX'), new File(['x'], 'đề.TeX'), new File(['x'], 'de.PDF')]) {
    await act(async () => dropFiles(app.container, [file]));
    assert.equal(app.container.querySelector('[role="alert"]'), null);
    assert(app.container.textContent.includes(file.name));
  }
  await act(async () => button(app.container, 'Bỏ chọn tệp').click());
  assert.equal(app.container.textContent.includes('Bỏ chọn tệp'), false);
  assert.deepEqual(calls, ['get']);
  await app.unmount();
});

test('file progress: không total không phần trăm;100% chỉ đang xử lý,422 giữ nguồn/file để chọn lại', async () => {
  const app = mount();
  await app.render();
  await act(async () => openReplace(app.container));
  await act(async () => button(app.container, 'Tải tệp').click());
  const file = new File(['Nguồn sai định dạng'], 'đề.md');
  await act(async () => selectFile(app.container, [file]));
  let progress;
  let rejectPost;
  api.defaults.adapter = (config) => {
    calls.push(config.method);
    progress = config.onUploadProgress;
    return new Promise((resolve, reject) => { rejectPost = () => reject({ config,
      response: { status: 422, data: { detail: { errors: [{ question_no: 1, error_type: 'MISSING_ANSWER' }] } } } }); });
  };
  await act(async () => submit(app.container));
  assert.equal(app.container.querySelector('progress').getAttribute('value'), null);
  await act(async () => progress({ loaded: 4 }));
  assert(app.container.textContent.includes('Đang tải tệp lên…'));
  assert.equal(app.container.querySelector('progress').getAttribute('value'), null);
  await act(async () => progress({ loaded: 5, total: 10 }));
  assert(app.container.textContent.includes('50%'));
  await act(async () => progress({ loaded: 10, total: 10 }));
  assert(app.container.textContent.includes('Đã tải tệp lên. Đang xử lý nguồn…'));
  assert(!app.container.textContent.includes('Đã nạp'));
  assert(app.container.textContent.includes('Nguồn qa'));
  assert.notEqual(button(app.container, 'Nạp nguồn').getAttribute('disabled'), null);
  assert.notEqual(button(app.container, 'Nhập trực tiếp').getAttribute('disabled'), null);
  await act(async () => submit(app.container));
  assert.deepEqual(calls, ['get', 'post']);
  await act(async () => rejectPost());
  assert(app.container.textContent.includes('Chưa đọc được đầy đủ'));
  assert(app.container.textContent.includes('Nguồn qa'));
  assert(app.container.textContent.includes('đề.md'));
  assert.equal(app.container.querySelector('progress'), null);
  await act(async () => selectFile(app.container, [file]));
  assert.equal(app.container.querySelector('input[type="file"]').value, '');
  await app.unmount();
});

test('file pending: đổi route hủy và bỏ progress/response cũ, không giữ file ở phiên mới', async () => {
  const app = mount();
  await app.render();
  await act(async () => openReplace(app.container));
  await act(async () => button(app.container, 'Tải tệp').click());
  await act(async () => selectFile(app.container, [new File(['nguồn A'], 'riêng-A.md')]));
  let configA;
  let resolvePost;
  api.defaults.adapter = (config) => {
    if (config.method === 'post') {
      configA = config;
      return new Promise((resolve) => { resolvePost = () => resolve(response(config, {
        session_id: '10000000-0000-4000-8000-00000000000a', source_revision: '20000000-0000-4000-8000-000000000001', total_questions: 1, questions: [question('late-A')],
      })); });
    }
    return Promise.resolve(response(config, detail('10000000-0000-4000-8000-00000000000b', [question('qb', '10000000-0000-4000-8000-00000000000b')])));
  };
  await act(async () => submit(app.container));
  await app.navigate('10000000-0000-4000-8000-00000000000b');
  assert(configA.signal.aborted);
  await act(async () => { configA.onUploadProgress({ loaded: 10, total: 10 }); resolvePost(); });
  assert(app.container.textContent.includes('Nguồn qb'));
  assert(!app.container.textContent.includes('late-A'));
  assert(!app.container.textContent.includes('riêng-A.md'));
  assert.equal(app.container.querySelector('progress'), null);
  await act(async () => button(app.container, 'Đổi nguồn').click());
  await act(async () => button(app.container, 'Tải tệp').click());
  assert.equal(app.container.textContent.includes('Bỏ chọn tệp'), false);
  await app.unmount();
});

test('sự kiện input/submit thật của React gọi service rồi đổi đồng thời nguồn/count;422 giữ nguồn cũ', async () => {
  const app = mount();
  await app.render();
  await act(async () => openReplace(app.container));
  await act(async () => button(app.container, 'Nhập trực tiếp').click());
  await act(async () => input(app.container, 'Nguồn B'));
  assert.equal(app.container.querySelector('textarea').value, 'Nguồn B');
  api.defaults.adapter = async (config) => {
    calls.push(config.method);
    const questions = [question('qb'), { ...question('qc'), question_no: 2 }];
    if (config.method === 'get') return response(config, detail('10000000-0000-4000-8000-00000000000a', questions));
    assert.equal(config.method, 'post');
    assert.deepEqual(JSON.parse(config.data), { raw_text: 'Nguồn B', source_revision: '20000000-0000-4000-8000-000000000001' });
    return response(config, { session_id: '10000000-0000-4000-8000-00000000000a', source_revision: '20000000-0000-4000-8000-000000000001', total_questions: 2, questions });
  };
  await act(async () => submit(app.container));
  assert(app.container.textContent.includes('2 câu'));
  assert(!app.container.textContent.includes('Nguồn qa'));
  assert(app.container.textContent.includes('Nguồn qb'));
  assert.deepEqual(calls, ['get', 'post', 'get']);
  await act(async () => openReplace(app.container));
  await act(async () => input(app.container, 'Nguồn lỗi C'));
  api.defaults.adapter = async (config) => {
    throw { config, response: { status: 422, data: { detail: { errors: [{ question_no: 0 }] } } } };
  };
  await act(async () => submit(app.container));
  assert(app.container.textContent.includes('Chưa đọc được đầy đủ'));
  assert(app.container.textContent.includes('Nguồn qb'));
  assert(app.container.textContent.includes('2 câu'));
  assert.equal(app.container.querySelector('textarea').value, 'Nguồn lỗi C');
  await app.unmount();
});

test('timeout keeps source write pending until explicit fence settles, without replaying ingestion', async () => {
  const app = mount();
  await app.render();
  await act(async () => openReplace(app.container));
  await act(async () => button(app.container, 'Nhập trực tiếp').click());
  await act(async () => input(app.container, 'Nguồn B'));
  const paths = [];
  api.defaults.adapter = async (config) => {
    calls.push(config.method);
    paths.push(config.url);
    if (config.url.endsWith('/source-writes/reconcile')) {
      assert.deepEqual(JSON.parse(config.data), { source_revision: '20000000-0000-4000-8000-000000000001' });
      return response(config, { session_id: '10000000-0000-4000-8000-00000000000a',
        source_revision: '20000000-0000-4000-8000-000000000002', status: 'draft', outcome: 'fenced',
        source_questions: [question('qa')] });
    }
    if (config.method === 'post') throw Object.assign(new Error('Fixture timeout'), { config, code: 'ECONNABORTED' });
    return response(config, detail());
  };
  await act(async () => submit(app.container));
  assert(app.container.textContent.includes('Chưa xác nhận được kết quả'));
  assert.notEqual(button(app.container, 'Nạp nguồn').getAttribute('disabled'), null);
  await act(async () => button(app.container, 'Thử lại').click());
  assert(app.container.textContent.includes('Đã đối soát nguồn đã lưu'));
  assert.equal(button(app.container, 'Nạp nguồn').getAttribute('disabled'), null);
  assert.equal(app.container.querySelector('textarea').value, 'Nguồn B');
  assert.notEqual(button(app.container, 'Xác nhận đề gốc và tiếp tục').getAttribute('disabled'), null);
  assert.deepEqual(calls, ['get', 'post', 'post']);
  assert.deepEqual(paths, [
    '/sessions/10000000-0000-4000-8000-00000000000a/ingest-text',
    '/sessions/10000000-0000-4000-8000-00000000000a/source-writes/reconcile',
  ]);
  await app.unmount();
});

test('route mount/F5 đọc nguồn qua GET, preview/count/key khớp và không có POST', async () => {
  for (let reload = 0; reload < 2; reload++) {
    const app = mount();
    await app.render();
    assert(app.container.textContent.includes('1 câu'));
    assert(app.container.textContent.includes('Nguồn qa'));
    assert(app.container.querySelector('[aria-label="Phương án B đúng"]'));
    assert(!app.container.textContent.includes('PRIVATE_BLUEPRINT'));
    assert.ok(button(app.container, 'Đổi nguồn'));
    assert.equal(app.container.querySelector('input[type="file"]'), null);
    assert.equal(app.container.querySelector('textarea'), null);
    await app.unmount();
  }
  assert.deepEqual(calls, ['get', 'get']);
});

test('đọc lại cập nhật preview nháp khi có lỗi nạp; lần đọc thấy confirmed bàn giao Stage 2', async () => {
  const validRevision = '20000000-0000-4000-8000-000000000002';
  api.defaults.adapter = async (config) => {
    calls.push(config.method);
    return response(config, { ...detail('10000000-0000-4000-8000-00000000000a', [question('qa', '10000000-0000-4000-8000-00000000000a')]), source_revision: validRevision });
  };
  const app = mount();
  await app.render();
  assert.equal(button(app.container, 'Đọc lại nguồn đã lưu'), undefined);
  assert.equal(button(app.container, 'Thử lại'), undefined);

  await act(async () => openReplace(app.container));
  await act(async () => button(app.container, 'Nhập trực tiếp').click());
  await act(async () => input(app.container, 'Nguồn B'));
  api.defaults.adapter = async (config) => {
    calls.push(config.method);
    if (config.method === 'post') return response(config, { session_id: '10000000-0000-4000-8000-00000000000a', source_revision: '20000000-0000-4000-8000-000000000003', total_questions: 2, questions: [question('qb'), { ...question('qc'), question_no: 2 }] });
    throw { config, response: { status: 500 } };
  };
  await act(async () => submit(app.container));
  const retryButton = button(app.container, 'Thử lại');
  assert.ok(retryButton, 'Hiện nút Thử lại khi đọc bản mới thất bại');
  assert.match(retryButton.getAttribute('class') || '', /bg-\[#b43c2e\]/);
  assert.ok(retryButton.querySelector('svg'), 'Nút Thử lại có biểu tượng xoay vòng');

  api.defaults.adapter = async (config) => {
    calls.push(config.method);
    return response(config, {
      ...detail('10000000-0000-4000-8000-00000000000a', [question('qb'), { ...question('qc'), question_no: 2 }]),
      source_revision: '20000000-0000-4000-8000-000000000003',
    });
  };
  await act(async () => button(app.container, 'Thử lại').click());
  assert(app.container.textContent.includes('2 câu'), JSON.stringify({ text: app.container.textContent, calls }));
  assert(!app.container.textContent.includes('Nguồn qa'));
  assert(app.container.textContent.includes('Nguồn qb'));
  assert.equal(button(app.container, 'Thử lại'), undefined, 'Ẩn nút Thử lại sau khi nạp thành công');

  await act(async () => openReplace(app.container));
  await act(async () => input(app.container, 'Nguồn C'));
  api.defaults.adapter = async (config) => {
    calls.push(config.method);
    if (config.method === 'post') return response(config, { session_id: '10000000-0000-4000-8000-00000000000a', source_revision: '20000000-0000-4000-8000-000000000001', total_questions: 1, questions: [question('qb')] });
    throw { config, response: { status: 500 } };
  };
  await act(async () => submit(app.container));
  assert.ok(button(app.container, 'Thử lại'));

  api.defaults.adapter = async (config) => {
    calls.push(config.method);
    return response(config, { ...detail('10000000-0000-4000-8000-00000000000a', [question('qb')], 'configured'), source_revision: validRevision });
  };
  await act(async () => button(app.container, 'Thử lại').click());
  assert.equal(app.container.textContent, 'Stage 2 · 10000000-0000-4000-8000-00000000000a');
  await app.unmount();
});
test('đổi route bỏ GET cũ trả muộn, không lộ nguồn phiên trước', async () => {
  let resolveA;
  api.defaults.adapter = (config) => config.url.endsWith('/10000000-0000-4000-8000-00000000000a')
    ? new Promise((resolve) => { resolveA = () => resolve(response(config, detail())); })
    : Promise.resolve(response(config, detail('10000000-0000-4000-8000-00000000000b', [question('qb', '10000000-0000-4000-8000-00000000000b')])));
  const app = mount();
  await app.render();
  await app.navigate('10000000-0000-4000-8000-00000000000b');
  await act(async () => resolveA());
  assert(app.container.textContent.includes('Nguồn qb'));
  assert(!app.container.textContent.includes('Nguồn qa'));
  await app.unmount();
});

test('logout chặn Outlet và xóa nguồn đang hiển thị', async () => {
  const app = mount();
  await app.render();
  await act(async () => useAuthStore.getState().setSession(null));
  assert(app.container.textContent.includes('Đăng nhập'));
  assert(!app.container.textContent.includes('Nguồn qa'));
  assert.equal(app.container.querySelector('textarea'), null);
  await app.unmount();
});

test('đổi tài khoản xóa input/nguồn A; B bị404 phiên A rồi mở được nguồn của B', async () => {
  const app = mount();
  await app.render();
  await act(async () => openReplace(app.container));
  await act(async () => button(app.container, 'Nhập trực tiếp').click());
  await act(async () => input(app.container, 'Bản nháp riêng của A'));
  api.defaults.adapter = async (config) => {
    assert.equal(config.headers.get('Authorization'), 'Bearer fixture-token-b');
    if (config.url.endsWith('/10000000-0000-4000-8000-00000000000a')) {
      throw new axios.AxiosError('Not found', 'ERR_BAD_RESPONSE', config, null, { status: 404, data: {}, config });
    }
    return response(config, { ...detail('10000000-0000-4000-8000-00000000000b', [question('qb', '10000000-0000-4000-8000-00000000000b')]), user_id: 'account-b' });
  };
  await act(async () => {
    useAuthStore.getState().setSession({ user: { id: 'account-b' }, access_token: 'fixture-token-b' });
    useAuthStore.getState().setProfile({ id: 'account-b', email: 'teacher-b@example.test' }, useAuthStore.getState().sessionVersion);
  });
  assert(app.container.textContent.includes('Không tìm thấy phiên'));
  assert(!app.container.textContent.includes('Nguồn qa'));
  assert.equal(app.container.querySelector('textarea'), null);
  await app.navigate('10000000-0000-4000-8000-00000000000b');
  assert(app.container.textContent.includes('Nguồn qb'));
  await act(async () => openReplace(app.container));
  await act(async () => button(app.container, 'Nhập trực tiếp').click());
  assert.equal(app.container.querySelector('textarea').value, '');
  await app.unmount();
});

test('POST đang chờ khi đổi route: hủy signal, input mới rỗng, response cũ không ghi đè nguồn B', async () => {
  const app = mount();
  await app.render();
  let resolvePost;
  let signal;
  api.defaults.adapter = (config) => {
    if (config.method === 'post') {
      signal = config.signal;
      return new Promise((resolve) => { resolvePost = () => resolve(response(config, {
        session_id: '10000000-0000-4000-8000-00000000000a', source_revision: '20000000-0000-4000-8000-000000000001', total_questions: 1, questions: [question('late-post-A')],
      })); });
    }
    return Promise.resolve(response(config, detail('10000000-0000-4000-8000-00000000000b', [question('qb', '10000000-0000-4000-8000-00000000000b')])));
  };
  await act(async () => openReplace(app.container));
  await act(async () => button(app.container, 'Nhập trực tiếp').click());
  await act(async () => input(app.container, 'Nguồn A đang gửi'));
  await act(async () => submit(app.container));
  assert.notEqual(button(app.container, 'Nạp nguồn').getAttribute('disabled'), null);
  await app.navigate('10000000-0000-4000-8000-00000000000b');
  assert(signal.aborted);
  await act(async () => resolvePost());
  assert(app.container.textContent.includes('Nguồn qb'));
  assert(!app.container.textContent.includes('late-post-A'));
  await act(async () => openReplace(app.container));
  await act(async () => button(app.container, 'Nhập trực tiếp').click());
  assert.equal(app.container.querySelector('textarea').value, '');
  await app.unmount();
});

test('new chỉ hiện metadata, không GET detail/POST hoặc mount input nguồn', async () => {
  const app = mount('new');
  await app.render();
  assert(app.container.textContent.includes('Tạo bộ đề mới'));
  assert.equal(app.container.querySelector('textarea'), null);
  assert.deepEqual(calls, []);
  await app.unmount();
});

test('direct creation uses the shared Mathematics fields and preserves the selected grade in its POST', async () => {
  let posted;
  api.defaults.adapter = async (config) => {
    if (config.method === 'post') {
      posted = JSON.parse(config.data);
      return response(config, { ...detail(), ...posted });
    }
    return response(config, detail());
  };
  const app = mount('new');
  await app.render();
  try {
    assert.equal(app.container.querySelectorAll('input').length, 1);
    const grade = app.container.querySelector('select');
    assert.equal(grade.options.length, 12);
    await act(async () => {
      const title = app.container.querySelector('input');
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(title), 'value').set;
      setter.call(title, 'Toán lớp 1');
      title.dispatchEvent({ type: 'input', bubbles: true });
      setter.call(grade, '1');
      grade.dispatchEvent({ type: 'change', bubbles: true });
    });
    await act(async () => submit(app.container));
    assert.deepEqual(posted, { title: 'Toán lớp 1', subject: 'Toán', grade: 1 });
    assert(app.container.textContent.includes('Nguồn qa'));
  } finally {
    await app.unmount();
  }
});

test('preview read-only dùng MathRenderer cho stem/options, giữ điều kiện/key và ẩn Blueprint', () => {
  const html = renderToStaticMarkup(React.createElement(SourceQuestionPreview, { questions: [question()] }));
  assert(html.includes('katex'));
  assert(html.includes('x\\ne3'));
  assert(html.includes('Phương án B đúng'));
  assert(html.includes('bg-approved-bg text-approved-ink'));
  assert.equal((html.match(/Đáp án:/g) ?? []).length, 0);
  assert(!html.includes('PRIVATE_BLUEPRINT'));
  assert(!html.includes('<textarea'));
  assert(!html.includes('<button'));
});

const incompleteResponse = (errors = [{ question_no: 1, error_type: 'MISSING_ANSWER' }]) => ({
  status: 422, data: { detail: { message: 'Exam incomplete', errors } },
});
const dialog = container => container.querySelector('[role="dialog"]');
const dialogButton = (container, text) => button(dialog(container), text);
const confirmSessionId = '10000000-0000-4000-8000-000000000001';
const confirmRevision = '20000000-0000-4000-8000-000000000001';
const confirmLabel = 'Xác nhận đề gốc và tiếp tục';
const confirmDetail = (status = 'draft', ready = false) => ({
  ...detail(confirmSessionId, [question('qa', confirmSessionId)], status),
  source_revision: confirmRevision,
  ...(status === 'blueprinted' ? { blueprint_summary: { is_ready: ready } } : {}),
});

test('204: 422 confirm không mở dialog incomplete và không làm mất nháp', async () => {
  api.defaults.adapter = async (config) => {
    calls.push(config.method);
    if (config.method === 'get') return response(config, confirmDetail());
    assert.equal(config.url, `/sessions/${confirmSessionId}/confirm-source`);
    assert.deepEqual(JSON.parse(config.data), { source_revision: confirmRevision });
    assert.match(config.headers.get('Idempotency-Key'), /^[0-9a-f-]{36}$/i);
    throw { config, response: incompleteResponse() };
  };
  const app = mount(confirmSessionId);
  await app.render();
  await act(async () => button(app.container, confirmLabel).click());
  assert.match(app.container.textContent, /Không thể xác nhận bản đề/);
  assert.match(app.container.textContent, /Nguồn qa/);
  await act(async () => openReplace(app.container));
  await act(async () => button(app.container, 'Nhập trực tiếp').click());
  await act(async () => input(app.container, 'Nháp chưa nạp'));
  assert.equal(app.container.querySelector('textarea').value, 'Nháp chưa nạp');
  assert.equal(dialog(app.container), null);
  assert.deepEqual(calls, ['get', 'post']);
  await app.unmount();
});

function confirmedResponse(config) {
  return response(config, { session_id: confirmSessionId, confirmation_id: config.headers.get('Idempotency-Key'),
    status: 'blueprinted', canonical_status: 'pending', total_blueprints: 0 });
}

test('BUG-09: progress alone cannot navigate; persisted Blueprint readiness automatically enters Stage 2 once', async () => {
  let artifact = { session_id: confirmSessionId, ready: false, canonical_status: 'pending', supported_modes: null,
    total_questions: 2, completed_count: 2 };
  let reads = 0;
  api.defaults.adapter = async (config) => {
    calls.push(config.method);
    if (config.url.endsWith('/source-artifacts')) { reads++; return response(config, artifact); }
    return config.method === 'get' ? response(config, confirmDetail()) : confirmedResponse(config);
  };
  const app = mount(confirmSessionId);
  try {
    await app.render();
    await act(async () => button(app.container, confirmLabel).click());
    assert.match(app.container.textContent, /Đang chờ phân tích đề/);
    assert.equal(button(app.container, 'Tiếp tục cấu hình'), undefined);
    assert.equal(app.stage2Entries(), 0, 'Even complete measured progress is not canonical readiness');
    artifact = { session_id: confirmSessionId, ready: true, canonical_status: 'ready', supported_modes: [] };
    await act(async () => new Promise(resolve => setTimeout(resolve, 2100)));
    assert.match(app.container.textContent, /Đã phân tích 1 câu/);
    assert.equal(app.stage2Entries(), 0, 'Ready stays in S03C until user clicks Tiếp tục cấu hình');
    const continueBtn = button(app.container, 'Tiếp tục cấu hình');
    assert.ok(continueBtn);
    await act(async () => continueBtn.click());
    assert.equal(app.container.textContent, `Stage 2 · ${confirmSessionId}`);
    assert.equal(app.stage2Entries(), 1);
    const completedReads = reads;
    await act(async () => new Promise(resolve => setTimeout(resolve, 2100)));
    assert.equal(reads, completedReads, 'Unmounted Blueprint polling stops after navigation');
    assert.equal(app.stage2Entries(), 1);
    await app.back();
    assert.equal(app.container.textContent, 'Dashboard fixture');
  } finally { await app.unmount(); }
});

test('204: F5 sau POST mất response đã commit, GET chuyển Stage 2 và dọn đúng key khi ready', async () => {
  let committed = false;
  let writes = 0;
  api.defaults.adapter = async (config) => {
    if (config.url.endsWith('/source-artifacts')) {
      return response(config, { session_id: confirmSessionId, ready: true, canonical_status: 'ready', supported_modes: [] });
    }
    if (config.method === 'get') return response(config, confirmDetail(committed ? 'blueprinted' : 'draft', true));
    writes++;
    committed = true;
    throw new Error('Response lost after commit');
  };
  const otherAccount = 'stage1-confirm:["account-b","other-session"]';
  window.sessionStorage.setItem(otherAccount, 'leave untouched');
  const first = mount(confirmSessionId);
  await first.render();
  await act(async () => button(first.container, confirmLabel).click());
  await first.unmount();
  const storageKey = `stage1-confirm:${JSON.stringify(['account-a', confirmSessionId])}`;
  assert(JSON.parse(window.sessionStorage.getItem(storageKey)).idempotencyKey);
  const refreshed = mount(confirmSessionId);
  await refreshed.render();
  assert.equal(refreshed.container.textContent, `Stage 2 · ${confirmSessionId}`);
  assert.equal(writes, 1);
  assert.equal(window.sessionStorage.getItem(storageKey), null);
  assert.equal(window.sessionStorage.getItem(otherAccount), 'leave untouched');
  await refreshed.unmount();
});

test('204: F5 còn nháp, chỉ thao tác retry mới POST với đúng key cũ', async () => {
  const keys = [];
  api.defaults.adapter = async (config) => {
    if (config.url.endsWith('/source-artifacts')) throw { config, response: { status: 404 } };
    if (config.method === 'get') return response(config, confirmDetail());
    keys.push(config.headers.get('Idempotency-Key'));
    if (keys.length === 1) throw new Error('Connection lost');
    return confirmedResponse(config);
  };
  const first = mount(confirmSessionId);
  await first.render();
  await act(async () => button(first.container, confirmLabel).click());
  await first.unmount();
  const refreshed = mount(confirmSessionId);
  await refreshed.render();
  assert.equal(keys.length, 1);
  await act(async () => button(refreshed.container, 'Thử xác nhận lại').click());
  assert.match(refreshed.container.textContent, /Đang chờ phân tích đề/);
  assert.deepEqual(keys, [keys[0], keys[0]]);
  await refreshed.unmount();
});

test('204: GET khi mở lại chỉ chuyển Stage 2 cho các trạng thái Dashboard đã hỗ trợ', async () => {
  for (const status of ['blueprinted', 'configured', 'generating', 'approved']) {
    let reads = 0;
    api.defaults.adapter = async (config) => {
      assert.equal(config.method, 'get');
      reads++;
      return response(config, confirmDetail(status, status === 'blueprinted'));
    };
    const app = mount(confirmSessionId);
    await app.render();
    if (status === 'approved') assert.match(app.container.textContent, /Phiên không còn ở trạng thái nháp/);
    else assert.equal(app.container.textContent, `Stage 2 · ${confirmSessionId}`);
    assert.equal(reads, 1);
    await app.unmount();
  }
});

test('Issue 44: F5 với session blueprinted chưa ready ở lại Stage 1 read-only', async () => {
  api.defaults.adapter = async (config) => {
    if (config.url.endsWith('/source-artifacts')) {
      return response(config, { session_id: confirmSessionId, ready: false, canonical_status: 'running', supported_modes: null });
    }
    return response(config, confirmDetail('blueprinted', false));
  };
  const app = mount(confirmSessionId);
  await app.render();
  assert.doesNotMatch(app.container.textContent, /Phiên không còn ở trạng thái nháp/);
  assert.match(app.container.textContent, /Đang phân tích đề/);
  assert.equal(app.container.querySelector('textarea'), null);
  assert.equal(app.container.querySelector('input[type="file"]'), null);
  assert.equal(button(app.container, 'Nạp nguồn'), undefined);
  assert.equal(button(app.container, confirmLabel), undefined);
  assert.equal(button(app.container, 'Tiếp tục cấu hình'), undefined);
  await app.unmount();
});

test('Issue 44: canonical failed hiển thị nút thử lại, bấm thử lại gọi POST retry rồi GET', async () => {
  let status = 'failed';
  const methods = [];
  api.defaults.adapter = async (config) => {
    methods.push(`${config.method.toUpperCase()} ${config.url}`);
    if (config.url.endsWith('/source-artifacts/retry')) {
      status = 'running';
      return response(config, { session_id: confirmSessionId, ready: false, canonical_status: 'running', supported_modes: null }, 202);
    }
    if (config.url.endsWith('/source-artifacts')) {
      return response(config, { session_id: confirmSessionId, ready: false, canonical_status: status, supported_modes: null });
    }
    return response(config, confirmDetail('blueprinted', false));
  };
  const app = mount(confirmSessionId);
  try {
    await app.render();
    assert.match(app.container.textContent, /Chưa phân tích được đề/);
    await act(async () => button(app.container, 'Thử lại').click());
    assert.match(app.container.textContent, /Đang chờ phân tích đề/);
    assert.match(app.container.textContent, /Đã tiếp nhận yêu cầu tạo lại/);
    assert(methods.some((m) => m.includes('POST') && m.includes('/source-artifacts/retry')));
  } finally {
    await app.unmount();
  }
});

test('F02: reload after another tab confirmed navigates without POST', async () => {
  let status = 'draft';
  let revision = null;
  api.defaults.adapter = async (config) => {
    assert.equal(config.method, 'get');
    return response(config, { ...confirmDetail(status), source_revision: revision });
  };
  const app = mount(confirmSessionId);
  await app.render();
  status = 'configured';
  revision = confirmRevision;
  await act(async () => button(app.container, 'Thử lại').click());
  assert.equal(app.container.textContent, `Stage 2 · ${confirmSessionId}`);
  await app.unmount();
});

test('F03: invalid JSON/UUID recovery is explicit and persists the replacement fence across F5', async () => {
  for (const invalid of ['{broken', JSON.stringify({ sourceRevision: 'bad', idempotencyKey: 'bad' })]) {
    const key = `stage1-confirm:${JSON.stringify(['account-a', confirmSessionId])}`;
    window.sessionStorage.setItem(key, invalid);
    api.defaults.adapter = async (config) => {
      assert.equal(config.method, 'get');
      return response(config, confirmDetail());
    };
    const app = mount(confirmSessionId);
    await app.render();
    await act(async () => openReplace(app.container));
    assert.notEqual(button(app.container, 'Nạp nguồn').getAttribute('disabled'), null);
    await act(async () => button(app.container, 'Khôi phục thông tin xác nhận').click());
    assert.equal(button(app.container, 'Nạp nguồn').getAttribute('disabled'), null);
    assert.notEqual(button(app.container, confirmLabel).getAttribute('disabled'), null);
    assert.equal(JSON.parse(window.sessionStorage.getItem(key)).kind, 'replace-required');
    await app.unmount();
    const refreshed = mount(confirmSessionId);
    await refreshed.render();
    assert.notEqual(button(refreshed.container, confirmLabel).getAttribute('disabled'), null);
    await act(async () => openReplace(refreshed.container));
    assert.equal(button(refreshed.container, 'Nạp nguồn').getAttribute('disabled'), null);
    await refreshed.unmount();
  }
});

test('203b: text422 mở lỗi toàn đề/câu; đóng/đổi mode không POST, sửa rồi nạp thay A đúng lúc', async () => {
  const app = mount();
  await app.render();
  await act(async () => openReplace(app.container));
  await act(async () => button(app.container, 'Nhập trực tiếp').click());
  await act(async () => input(app.container, 'Nguồn B thiếu key'));
  let attempts = 0;
  api.defaults.adapter = async config => {
    calls.push(config.method);
    if (config.method === 'get') return response(config, detail('10000000-0000-4000-8000-00000000000a', [question('qb')]));
    if (++attempts === 1) throw { config, response: incompleteResponse([
      { question_no: 0, error_type: 'INVALID_FORMAT' }, { question_no: 3, error_type: 'MISSING_ANSWER' },
    ]) };
    return response(config, { session_id: '10000000-0000-4000-8000-00000000000a', source_revision: '20000000-0000-4000-8000-000000000001', total_questions: 1, questions: [question('qb')] });
  };
  await act(async () => submit(app.container));
  assert(dialog(app.container).textContent.includes('Toàn đề'));
  assert(dialog(app.container).textContent.includes('Câu 3'));
  assert(!dialog(app.container).textContent.includes('Câu 0'));
  assert(app.container.textContent.includes('Nguồn qa'));
  assert.equal(app.container.querySelector('textarea').value, 'Nguồn B thiếu key');
  await act(async () => dialogButton(app.container, 'Đóng').click());
  await act(async () => button(app.container, 'Tải tệp').click());
  await act(async () => button(app.container, 'Nhập trực tiếp').click());
  assert.equal(dialog(app.container), null);
  assert.deepEqual(calls, ['get', 'post']);
  await act(async () => input(app.container, 'Nguồn B đã sửa'));
  await act(async () => submit(app.container));
  assert.equal(dialog(app.container), null);
  assert(app.container.textContent.includes('Nguồn qb'));
  assert(!app.container.textContent.includes('Nguồn qa'));
  assert.deepEqual(calls, ['get', 'post', 'post', 'get']);
  await app.unmount();
});

test('203b: lần nạp mới có thể mở lại cùng error object, không tự mở khi đóng hoặc rerender', async () => {
  const app = mount();
  await app.render();
  await act(async () => openReplace(app.container));
  await act(async () => button(app.container, 'Nhập trực tiếp').click());
  const sameError = { response: incompleteResponse() };
  api.defaults.adapter = async config => { calls.push(config.method); sameError.config = config; throw sameError; };
  await act(async () => input(app.container, 'Nguồn sai'));
  await act(async () => submit(app.container));
  assert(dialog(app.container));
  await act(async () => dialogButton(app.container, 'Đóng').click());
  await act(async () => input(app.container, 'Nguồn vẫn sai'));
  assert.equal(dialog(app.container), null);
  assert.deepEqual(calls, ['get', 'post']);
  await act(async () => submit(app.container));
  assert(dialog(app.container));
  assert.deepEqual(calls, ['get', 'post', 'post']);
  await app.unmount();
});

test('203b: chọn file từ dialog text dùng cùng picker trong click, giữ text và không tự POST', async () => {
  const app = mount();
  await app.render();
  await act(async () => openReplace(app.container));
  await act(async () => button(app.container, 'Nhập trực tiếp').click());
  const picker = app.container.querySelector('input[type="file"]');
  assert.equal(picker.parentNode.getAttribute('hidden'), '');
  let pickerClicks = 0;
  picker.addEventListener('click', () => {
    assert.equal(dialog(app.container).open, false); // Picker must no longer be inside inert background.
    pickerClicks++;
  });
  await act(async () => input(app.container, 'Text B chưa hoàn chỉnh'));
  api.defaults.adapter = async config => { calls.push(config.method); throw { config, response: incompleteResponse() }; };
  await act(async () => submit(app.container));
  await act(async () => dialogButton(app.container, 'Chọn tệp đã sửa').click());
  assert.equal(pickerClicks, 1);
  assert.equal(dialog(app.container), null);
  assert.equal(app.container.querySelector('input[type="file"]'), picker);
  assert.equal(picker.parentNode.getAttribute('hidden'), null);
  assert.equal(document.activeElement, picker);
  await act(async () => selectFile(app.container, [new File(['B đã sửa'], 'sua-lai.md')]));
  await act(async () => button(app.container, 'Nhập trực tiếp').click());
  assert.equal(app.container.querySelector('textarea').value, 'Text B chưa hoàn chỉnh');
  assert.deepEqual(calls, ['get', 'post']);
  await app.unmount();
});

test('203b: file422 → chuyển text đúng focus/giữ input; chọn lại cùng file chỉ gửi khi bấm Nạp', async () => {
  const app = mount();
  await app.render();
  await act(async () => openReplace(app.container));
  await act(async () => button(app.container, 'Nhập trực tiếp').click());
  await act(async () => input(app.container, 'Text dự phòng'));
  await act(async () => button(app.container, 'Tải tệp').click());
  const file = new File(['B thiếu key'], 'loi.md');
  await act(async () => selectFile(app.container, [file]));
  api.defaults.adapter = async config => { calls.push(config.method); throw { config, response: incompleteResponse() }; };
  await act(async () => submit(app.container));
  assert(app.container.textContent.includes('loi.md'));
  await act(async () => dialogButton(app.container, 'Chuyển sang Nhập trực tiếp').click());
  const textarea = app.container.querySelector('textarea');
  assert.equal(textarea.value, 'Text dự phòng');
  assert.equal(document.activeElement, textarea);
  await act(async () => button(app.container, 'Tải tệp').click());
  await act(async () => selectFile(app.container, [file]));
  assert.equal(app.container.querySelector('input[type="file"]').value, '');
  assert.equal(dialog(app.container), null);
  assert(app.container.textContent.includes('Nguồn qa'));
  assert.deepEqual(calls, ['get', 'post']);
  api.defaults.adapter = async config => {
    calls.push(config.method);
    if (config.method === 'get') return response(config, detail('10000000-0000-4000-8000-00000000000a', [question('qb')]));
    return response(config, { session_id: '10000000-0000-4000-8000-00000000000a', source_revision: '20000000-0000-4000-8000-000000000001', total_questions: 1, questions: [question('qb')] });
  };
  await act(async () => submit(app.container));
  assert.equal(dialog(app.container), null);
  assert(app.container.textContent.includes('Nguồn qb'));
  assert.deepEqual(calls, ['get', 'post', 'post', 'get']);
  await app.unmount();
});

test('F01: hủy picker từ dialog giữ file/text và nguồn, không tự POST hoặc mở lại dialog', async () => {
  const app = mount();
  await app.render();
  await act(async () => openReplace(app.container));
  await act(async () => button(app.container, 'Nhập trực tiếp').click());
  await act(async () => input(app.container, 'Nháp chưa gửi'));
  await act(async () => button(app.container, 'Tải tệp').click());
  await act(async () => selectFile(app.container, [new File(['Thiếu key'], 'loi.md')]));
  api.defaults.adapter = async config => { calls.push(config.method); throw { config, response: incompleteResponse() }; };
  await act(async () => submit(app.container));
  const modal = dialog(app.container);
  await act(async () => dialogButton(app.container, 'Chọn tệp đã sửa').click());
  assert.equal(modal.open, false);
  await act(async () => selectFile(app.container, []));
  assert.equal(dialog(app.container), null);
  assert(app.container.textContent.includes('loi.md'));
  assert(app.container.textContent.includes('Nguồn qa'));
  await act(async () => button(app.container, 'Nhập trực tiếp').click());
  assert.equal(app.container.querySelector('textarea').value, 'Nháp chưa gửi');
  assert.deepEqual(calls, ['get', 'post']);
  await app.unmount();
});

test('203b: các lỗi khác không mở dialog; timeout vẫn giữ uncertain/khóa gửi', async () => {
  for (const failure of [
    { response: { status: 422, data: { detail: [{ loc: ['body'], msg: 'required' }] } } },
    { response: { status: 422, data: { detail: 'No questions' } } },
    { response: incompleteResponse([]) }, { response: { status: 400 } },
    { response: { status: 409 } }, { response: { status: 429 } }, { code: 'ECONNABORTED' },
  ]) {
    calls = [];
    api.defaults.adapter = async config => { calls.push(config.method); return response(config, detail()); };
    const app = mount();
    await app.render();
    await act(async () => openReplace(app.container));
    await act(async () => button(app.container, 'Nhập trực tiếp').click());
    await act(async () => input(app.container, 'B'));
    api.defaults.adapter = async config => { calls.push(config.method); throw { ...failure, config }; };
    await act(async () => submit(app.container));
    assert.equal(dialog(app.container), null);
    assert(app.container.querySelector('[role="alert"]'));
    assert(app.container.textContent.includes('Nguồn qa'));
    if (failure.code === 'ECONNABORTED') {
      assert(app.container.textContent.includes('Chưa xác nhận được kết quả'));
      assert.notEqual(button(app.container, 'Nạp nguồn').getAttribute('disabled'), null);
    }
    assert.deepEqual(calls, ['get', 'post']);
    await app.unmount();
  }
});

test('203b: lỗi GET có envelope422 không mở nhầm dialog hoặc che cảnh báo đọc lại', async () => {
  const app = mount();
  await app.render();
  await act(async () => openReplace(app.container));
  await act(async () => button(app.container, 'Nhập trực tiếp').click());
  await act(async () => input(app.container, 'B'));
  api.defaults.adapter = async config => { calls.push(config.method); throw { config, response: incompleteResponse() }; };
  await act(async () => submit(app.container));
  await act(async () => dialogButton(app.container, 'Đóng').click());
  await act(async () => button(app.container, 'Thử lại').click());
  assert.equal(dialog(app.container), null);
  assert(app.container.textContent.includes('Chưa đọc lại được phiên'));
  assert.notEqual(button(app.container, 'Nạp nguồn').getAttribute('disabled'), null);
  assert.deepEqual(calls, ['get', 'post', 'get']);
  await app.unmount();
});

test('203b: đổi route bỏ incomplete trả muộn; logout khi dialog đang mở xóa cả lỗi và input', async () => {
  const app = mount();
  await app.render();
  await act(async () => openReplace(app.container));
  await act(async () => button(app.container, 'Nhập trực tiếp').click());
  await act(async () => input(app.container, 'Nguồn A đang gửi'));
  let rejectOld;
  api.defaults.adapter = config => {
    calls.push(config.method);
    if (config.method === 'post') return new Promise((resolve, reject) => { rejectOld = () => reject({ config, response: incompleteResponse() }); });
    return Promise.resolve(response(config, detail('10000000-0000-4000-8000-00000000000b', [question('qb', '10000000-0000-4000-8000-00000000000b')])));
  };
  await act(async () => submit(app.container));
  await app.navigate('10000000-0000-4000-8000-00000000000b');
  await act(async () => rejectOld());
  assert.equal(dialog(app.container), null);
  assert(app.container.textContent.includes('Nguồn qb'));
  await act(async () => openReplace(app.container));
  await act(async () => button(app.container, 'Nhập trực tiếp').click());
  assert.equal(app.container.querySelector('textarea').value, '');
  api.defaults.adapter = async config => { throw { config, response: incompleteResponse() }; };
  await act(async () => input(app.container, 'Nguồn B sai'));
  await act(async () => submit(app.container));
  assert(dialog(app.container));
  const openedModal = dialog(app.container);
  await act(async () => useAuthStore.getState().setSession(null));
  assert.equal(dialog(app.container), null);
  assert.equal(openedModal.open, false);
  assert.equal(openedModal.closeRequests, 1);
  assert(app.container.textContent.includes('Đăng nhập'));
  assert.equal(app.container.querySelector('textarea'), null);
  await app.unmount();
});

test('F91-R06: Stage 1 keeps polling stale failed status before restoring Retry', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'] });
  const artifact = { session_id: confirmSessionId, ready: false, canonical_status: 'failed', supported_modes: null };
  let retryCalls = 0;
  let artifactReads = 0;
  api.defaults.adapter = async (config) => {
    if (config.url.endsWith('/source-artifacts/retry')) {
      retryCalls++;
      return {
        status: 202,
        data: { session_id: confirmSessionId, canonical_status: 'failed', ready: false, supported_modes: null },
        headers: {},
        config,
      };
    }
    if (config.url.endsWith('/source-artifacts')) {
      artifactReads++;
      return response(config, artifact);
    }
    return config.method === 'get' ? response(config, confirmDetail('blueprinted')) : confirmedResponse(config);
  };
  const app = mount(confirmSessionId);
  try {
    await app.render();
    assert.match(app.container.textContent, /Chưa phân tích được đề/);
    assert.equal(artifactReads, 1);
    await act(async () => button(app.container, 'Thử lại').click());
    assert.equal(artifactReads, 2);
    assert.match(app.container.textContent, /Đã tiếp nhận yêu cầu tạo lại/);
    assert.equal(button(app.container, 'Thử lại'), undefined);
    assert.equal(button(app.container, 'Kiểm tra trạng thái'), undefined);

    for (let cycle = 1; cycle <= 14; cycle++) {
      await act(async () => t.mock.timers.tick(2000));
      assert.equal(artifactReads, 2 + cycle);
      assert.ok(!button(app.container, 'Thử lại'), `Hide Retry on poll ${cycle}`);
    }

    await act(async () => t.mock.timers.tick(2000));
    assert.equal(artifactReads, 17);
    assert.equal(button(app.container, 'Thử lại').getAttribute('disabled'), null);
    await act(async () => t.mock.timers.tick(2000));
    assert.equal(artifactReads, 18);
    assert.equal(retryCalls, 1);
    assert.doesNotMatch(app.container.textContent, /Chưa phân tích được đề|Đang kiểm tra tiến độ phân tích|Đã xác nhận đề nguồn/);
    assert.match(app.container.textContent, /Chưa xác định được kết quả tạo lại/);
  } finally {
    await app.unmount();
  }
});

test('W4-MVP-10: Deep-link Stage 1 khi phiên ở trạng thái reviewed/approved/exported khóa sửa và hiện link tới bước hiện tại', async () => {
  for (const [status, expectedHref, expectedText] of [
    ['reviewed', `/session/${confirmSessionId}/stage3/preview`, /Đi tới bước hiện tại/],
    ['approved', `/session/${confirmSessionId}/export`, /Mở màn hình Xuất bản/],
    ['exported', `/session/${confirmSessionId}/export`, /Mở màn hình Xuất bản/],
  ]) {
    api.defaults.adapter = async (config) => {
      assert.equal(config.method, 'get');
      return response(config, confirmDetail(status));
    };
    const app = mount(confirmSessionId);
    await app.render();
    assert.match(app.container.textContent, /Phiên không còn ở trạng thái nháp/);
    if (status === 'approved' || status === 'exported') {
      assert.match(app.container.textContent, /khóa chỉnh sửa đề nguồn/);
    }
    assert.equal(app.container.querySelector('textarea'), null);
    assert.equal(button(app.container, confirmLabel), undefined);
    const links = Array.from(app.container.querySelectorAll('a'));
    const nextLink = links.find((a) => expectedText.test(a.textContent));
    assert.ok(nextLink, `Phải có link điều hướng cho trạng thái ${status}`);
    assert.equal(nextLink.getAttribute('href'), expectedHref);
    await app.unmount();
  }
});

test('Stage 1 compact header preserves metadata, accessible input guidance, counter and create recovery', async () => {
  const app = mount();
  await app.render();
  assert.doesNotMatch(app.container.textContent, /Bước 1\/3|Bản nháp/);
  assertPreparationStep(app.container);
  assert.ok(app.container.querySelector('button[aria-label="Sửa tên bộ đề"]'));
  assert.equal(app.container.querySelector('select[aria-label="Khối lớp"]'), null);
  await act(async () => openReplace(app.container));
  await act(async () => button(app.container, 'Nhập trực tiếp').click());
  const textarea = app.container.querySelector('textarea');
  const guidance = app.container.querySelector(`[id="${textarea.getAttribute('aria-describedby')}"]`);
  assert.equal(guidance.getAttribute('class'), 'sr-only');
  assert.match(guidance.textContent, /Tối đa 100\.000 ký tự/);
  assert.match(app.container.textContent, /0 \/ 100\.000 ký tự/);
  assert.match(app.container.textContent, /Gợi ý định dạng đề nguồn chuẩn/);
  assert(app.container.textContent.includes('Đáp án:\n1. B'));
  assert(!app.container.textContent.includes('Đáp án: B'));
  assert.match(app.container.textContent, /cuối đề/);

  await act(async () => input(app.container, 'Câu 1 test'));
  assert.match(app.container.textContent, /10 \/ 100\.000 ký tự/);
  await app.unmount();

  // New session uncertain error renders inside top-right AtelierToastStack and provides dashboard recovery link.
  api.defaults.adapter = async (config) => {
    throw Object.assign(new Error('Network timeout'), { config, code: 'ECONNABORTED' });
  };
  const newApp = mount('new');
  await newApp.render();
  const titleInput = newApp.container.querySelector('input');
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(titleInput), 'value').set.call(titleInput, 'Đề toán kiểm tra');
    titleInput.dispatchEvent({ type: 'input', bubbles: true });
  });
  await act(async () => submit(newApp.container));
  const alertEl = newApp.container.querySelector('[data-atelier-toast-stack]')?.querySelector('[role="alert"]');
  assert.ok(alertEl, 'Alert must render inside the top-right AtelierToastStack');
  const dashboardLink = Array.from(alertEl.querySelectorAll('a')).find((a) => a.getAttribute('href') === '/dashboard');
  assert.ok(dashboardLink, 'Uncertain create error should include a Dashboard check link');
  await newApp.unmount();
});

test('Issue #93: SourceQuestionPreview empty checklist, missing key badge, long formula container, and BlueprintStatusCard 4 states', async () => {
  const emptyHtml = renderToStaticMarkup(React.createElement(SourceQuestionPreview, { questions: [] }));
  assert(emptyHtml.includes('Phiên chưa có câu nguồn đã lưu'));
  assert(!emptyHtml.includes('<button'));

  const missingKeyQ = {
    ...question('q-nokey'),
    correct_key: null,
    solution_md: 'Phân tích $x^2 - 9 = (x-3)(x+3)$.',
  };
  const missingHtml = renderToStaticMarkup(React.createElement(SourceQuestionPreview, { questions: [missingKeyQ] }));
  assert(missingHtml.includes('1 câu thiếu đáp án'));
  assert(missingHtml.includes('Chưa xác định đáp án'));
  assert(missingHtml.includes('overflow-x-auto'));
  assert(missingHtml.includes('Lời giải chi tiết:'));

  for (const [status, expectedHeading, expectRetry] of [
    ['pending', /Đang chờ phân tích đề/, true, true],
    ['running', /Đang phân tích đề/, false, true],
    ['failed', /Chưa phân tích được đề/, true, true],
    ['ready', /Đã phân tích 4 câu/, false, false],
  ]) {
    api.defaults.adapter = async (config) => {
      if (config.url.endsWith('/source-artifacts')) {
        return response(config, {
          session_id: confirmSessionId,
          ready: status === 'ready',
          canonical_status: status,
          supported_modes: status === 'ready' ? ['NUMERIC_CONSTANT'] : null,
          total_questions: 4,
          completed_count: status === 'ready' ? 4 : 2,
        });
      }
      // Initial detail stays unready so Stage1Route keeps Stage1SourcePanel mounted while artifact poll resolves ready.
      return response(config, confirmDetail('blueprinted', false));
    };
    const app = mount(confirmSessionId);
    await app.render();
    assert.ok(app.container.querySelector('section[aria-label="Trạng thái chuẩn bị cấu trúc đề"]'));
    assertPreparationStep(app.container, 2);
    assert.match(app.container.querySelector('[data-testid="canonical-status-text"]').textContent, expectedHeading);
    assert.equal(Boolean(button(app.container, 'Thử lại')), expectRetry, `Retry button state for ${status}`);
    assert.equal(Boolean(button(app.container, 'Tiếp tục cấu hình')), status === 'ready');
    assert.doesNotMatch(app.container.textContent, /Phiên không còn ở trạng thái nháp/);
    const card = app.container.querySelector('section[aria-label="Trạng thái chuẩn bị cấu trúc đề"]');
    const blueprintCanvas = card.querySelector('[data-testid="s03-blueprint-canvas-stage"]');
    assert.ok(blueprintCanvas, `S03 3D Blueprint canvas renders for ${status}`);
    assert.ok(blueprintCanvas.querySelector('canvas'), 'S03 Blueprint stage contains canvas element');
    assert.equal(blueprintCanvas.getAttribute('data-blueprint-state'), status);
    if (status === 'running') {
      assert.doesNotMatch(card.textContent, /Hệ thống đang phân tích cấu trúc đề từ các câu nguồn/);
      assert.match(card.textContent, /02 \/ 04 câu/);
      assert.match(card.textContent, /Bạn có thể chuẩn bị mã đề trong lúc chờ\./);
    } else if (status === 'ready') {
      assert.doesNotMatch(card.textContent, /Hoàn tất.*100%/);
      assert.equal(card.querySelector('progress').getAttribute('value'), '100');
      const announcement = card.querySelector('[role="status"]');
      assert.equal(announcement.getAttribute('class'), 'sr-only');
      assert.match(announcement.textContent, /Chuẩn bị cấu trúc đề hoàn tất/);
    } else if (status === 'pending') {
      assert.match(card.textContent, /02 \/ 04 câu/);
      assert.match(card.textContent, /Bạn có thể chuẩn bị mã đề trong lúc chờ\./);
    } else {
      assert.match(card.textContent, /Quá trình phân tích bị gián đoạn/);
    }
    assert(!app.container.textContent.includes('NUMERIC_CONSTANT'), 'Must never expose technical variation modes');
    assert(!app.container.textContent.includes('PRIVATE_BLUEPRINT'));
    await app.unmount();
  }
});

test('Issue #55 UI: recovery marker -> submit B with failed/stale GET -> manual reload unlocks confirm without duplicate ingest', async () => {
  const revB = '20000000-0000-4000-8000-000000000009';
  const key = `stage1-confirm:${JSON.stringify(['account-a', confirmSessionId])}`;
  window.sessionStorage.setItem(key, '{broken');
  let ingestCalls = 0;
  let confirmCalls = 0;
  let serverDetail = confirmDetail();
  let getStep = 0;

  api.defaults.adapter = async (config) => {
    if (config.url.endsWith('/ingest-text')) {
      ingestCalls++;
      serverDetail = {
        ...confirmDetail(),
        source_revision: revB,
        source_questions: [question('qb', confirmSessionId)],
      };
      getStep = 1;
      return response(config, { session_id: confirmSessionId, source_revision: revB, total_questions: 1, questions: [question('qb', confirmSessionId)] });
    }
    if (config.url.endsWith('/confirm-source')) {
      confirmCalls++;
      return confirmedResponse(config);
    }
    if (config.url.endsWith('/source-artifacts')) {
      return response(config, { session_id: confirmSessionId, ready: false, canonical_status: 'pending', supported_modes: null });
    }
    if (getStep === 1) {
      getStep = 2;
      throw { config, response: { status: 503, data: {} } };
    }
    if (getStep === 2) {
      getStep = 0;
      return response(config, confirmDetail());
    }
    return response(config, serverDetail);
  };

  const app = mount(confirmSessionId);
  try {
    await app.render();
    await act(async () => button(app.container, 'Khôi phục thông tin xác nhận').click());
    assert.notEqual(button(app.container, confirmLabel).getAttribute('disabled'), null);

    await act(async () => openReplace(app.container));
    await act(async () => button(app.container, 'Nhập trực tiếp').click());
    await act(async () => input(app.container, 'Nội dung nguồn B'));
    await act(async () => submit(app.container));
    assert.equal(ingestCalls, 1);
    assert.match(app.container.textContent, /Đã nạp đề nhưng chưa đọc được bản mới/);
    assert.notEqual(button(app.container, confirmLabel).getAttribute('disabled'), null);

    // First manual reload still reads stale revA -> keep fence & preserve receipt.
    await act(async () => button(app.container, 'Thử lại').click());
    assert.match(app.container.textContent, /Bản đọc chưa cập nhật\. Hãy đọc lại nguồn đã lưu\./);
    assert.deepEqual(JSON.parse(window.sessionStorage.getItem(key)), {
      kind: 'replace-required', sourceRevision: confirmRevision,
    });
    assert.notEqual(button(app.container, confirmLabel).getAttribute('disabled'), null);

    // Second manual reload observes revB -> clear recovery fence & confirm without another POST.
    await act(async () => button(app.container, 'Thử lại').click());
    assert.match(app.container.textContent, /Nguồn qb/);
    assert.equal(button(app.container, 'Thử lại'), undefined);
    assert.equal(button(app.container, confirmLabel).getAttribute('disabled'), null);

    await act(async () => button(app.container, confirmLabel).click());
    assert.equal(ingestCalls, 1, 'Must confirm revB without a duplicate ingest POST');
    assert.equal(confirmCalls, 1);
    assert.match(app.container.textContent, /Đang chờ phân tích đề/);
  } finally {
    await app.unmount();
  }
});

test('Issue #93: React StrictMode effect replay does not deadlock blueprinted status polling', async () => {
  api.defaults.adapter = async (config) => {
    if (config.url.endsWith('/source-artifacts')) {
      return response(config, {
        session_id: confirmSessionId,
        ready: true,
        canonical_status: 'ready',
        supported_modes: ['NUMERIC_CONSTANT'],
        total_questions: 2,
        completed_count: 2,
      });
    }
    return response(config, confirmDetail('blueprinted', false));
  };
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        React.createElement(
          React.StrictMode,
          null,
          React.createElement(
            MemoryRouter,
            { initialEntries: [`/session/${confirmSessionId}/stage1`] },
            React.createElement(
              Routes,
              null,
              React.createElement(Route, {
                path: '/session/:sessionId/stage1',
                element: React.createElement(Stage1Route),
              }),
              React.createElement(Route, { path: '/session/:sessionId/stage2',
                element: React.createElement('h1', null, 'StrictMode Stage 2') }),
            ),
          ),
        ),
      ),
    );
    assert.match(container.textContent, /Đã phân tích 2 câu/);
    const continueBtn = button(container, 'Tiếp tục cấu hình');
    assert.ok(continueBtn);
    await act(async () => continueBtn.click());
    assert.equal(container.textContent, 'StrictMode Stage 2');
  } finally {
    await act(async () => root.unmount());
  }
});

test('Issue #87: canonical status pending (expired lease) displays retry button and clicking it calls retry', async () => {
  const methods = [];
  let status = 'pending';
  api.defaults.adapter = async (config) => {
    methods.push(`${config.method.toUpperCase()} ${config.url}`);
    if (config.url.endsWith('/source-artifacts/retry')) {
      status = 'running';
      return response(config, { session_id: confirmSessionId, ready: false, canonical_status: 'running', supported_modes: null });
    }
    if (config.url.endsWith('/source-artifacts')) {
      return response(config, { session_id: confirmSessionId, ready: false, canonical_status: status, supported_modes: null });
    }
    return response(config, confirmDetail('blueprinted', false));
  };
  const app = mount(confirmSessionId);
  try {
    await app.render();
    assert.match(app.container.textContent, /Đang chờ phân tích đề/);
    const retryBtn = button(app.container, 'Thử lại');
    assert.ok(retryBtn, 'Phải có nút Thử lại khi trạng thái là pending sau khi hết hạn lease');
    await act(async () => retryBtn.click());
    assert.match(app.container.textContent, /Đang chờ phân tích đề/);
    assert.match(app.container.textContent, /Đã tiếp nhận yêu cầu tạo lại/);
    assert(methods.some((m) => m.includes('POST') && m.includes('/source-artifacts/retry')));
  } finally {
    await app.unmount();
  }
});

test('Issue #93 + PR #91: BlueprintStatusCard renders retryOutcomeUnknown status and hides Retry after timed-out retry', async () => {
  api.defaults.adapter = async (config) => {
    if (config.url.endsWith('/source-artifacts/retry')) {
      throw new Error('Retry network timeout');
    }
    if (config.url.endsWith('/source-artifacts')) {
      return response(config, { session_id: confirmSessionId, ready: false, canonical_status: 'failed', supported_modes: null });
    }
    return response(config, confirmDetail('blueprinted', false));
  };
  const app = mount(confirmSessionId);
  try {
    await app.render();
    await act(async () => button(app.container, 'Thử lại').click());
    assert.match(app.container.textContent, /Đang kiểm tra kết quả yêu cầu tạo lại\. Tiến độ sẽ tự cập nhật\./);
    assert(!app.container.textContent.includes('Hãy bấm Thử lại để yêu cầu xử lý lại'));
    assert.equal(button(app.container, 'Thử lại'), undefined);
  } finally {
    await app.unmount();
  }
});

test('Issue #93: CTA emphasis switches cleanly from Xác nhận to Nạp nguồn when input becomes dirty', async () => {
  api.defaults.adapter = async (config) => response(config, confirmDetail());
  const app = mount(confirmSessionId);
  try {
    await app.render();
    assert((button(app.container, confirmLabel).getAttribute('class') || '').includes('bg-highlight'));
    await act(async () => openReplace(app.container));
    assert(!(button(app.container, 'Nạp nguồn').getAttribute('class') || '').includes('bg-highlight'));

    await act(async () => button(app.container, 'Nhập trực tiếp').click());
    await act(async () => input(app.container, 'Sửa lại nội dung mới'));
    assert((button(app.container, 'Nạp nguồn').getAttribute('class') || '').includes('bg-highlight'));
    assert(!(button(app.container, confirmLabel).getAttribute('class') || '').includes('bg-highlight'));
  } finally {
    await app.unmount();
  }
});

test('BUG-06: Stage 1 hides subject/grade inputs while title PATCH and 423 lock remain', async () => {
  const patches = [];
  api.defaults.adapter = async (config) => {
    if (config.method === 'patch') {
      const body = JSON.parse(config.data);
      patches.push(body);
      if (body.title === 'Khóa') {
        throw new axios.AxiosError('Locked', 'ERR_BAD_RESPONSE', config, null, { status: 423, data: {} });
      }
      return response(config, { ...detail(), ...body });
    }
    return response(config, detail());
  };
  const app = mount();
  try {
    await app.render();
    const editBtn = app.container.querySelector('button[aria-label="Sửa tên bộ đề"]');
    assert.ok(editBtn);
    await act(async () => editBtn.click());
    const titleInput = app.container.querySelector('input[aria-label="Tên bộ đề"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(titleInput), 'value').set.call(titleInput, 'Đề thi thử THPT');
      titleInput.dispatchEvent({ type: 'input', bubbles: true });
    });
    await act(async () => submit(app.container));
    assert.equal(app.container.querySelector('h1').textContent, 'Đề thi thử THPT');

    assert.equal(app.container.querySelector('select[aria-label="Khối lớp"]'), null);
    assert.equal(app.container.querySelector('h1').parentNode.parentNode.textContent.includes('Toán'), false);
    assert.deepEqual(patches, [{ title: 'Đề thi thử THPT' }]);

    await act(async () => app.container.querySelector('button[aria-label="Sửa tên bộ đề"]').click());
    const lockedInput = app.container.querySelector('input[aria-label="Tên bộ đề"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(lockedInput), 'value').set.call(lockedInput, 'Khóa');
      lockedInput.dispatchEvent({ type: 'input', bubbles: true });
    });
    await act(async () => submit(app.container));
    assert.match(app.container.textContent, /Phiên đã khóa chỉnh sửa/);
  } finally {
    await app.unmount();
  }
});

const alphabeticSessionId = 'abcdefab-abcd-4abc-8abc-abcdefabcdef';
const confirmationIdCases = [
  { name: 'numeric ID', routeId: confirmSessionId, apiId: confirmSessionId },
  { name: 'lowercase ID', routeId: alphabeticSessionId, apiId: alphabeticSessionId },
  { name: 'uppercase route', routeId: alphabeticSessionId.toUpperCase(), apiId: alphabeticSessionId },
  { name: 'mixed-case route', routeId: 'AbCdEfAb-aBcD-4AbC-8aBc-AbCdEfAbCdEf', apiId: alphabeticSessionId },
  { name: 'uppercase API', routeId: alphabeticSessionId, apiId: alphabeticSessionId.toUpperCase() },
];
for (const { name, routeId, apiId } of confirmationIdCases) {
  for (const canonicalStatus of ['pending', 'ready']) {
    test(`Duy F128-02: ${name}, confirmation ${canonicalStatus} locks metadata and rejects stale controls and late PATCH status`, async () => {
      const sourceDetail = () => ({ ...confirmDetail(), id: apiId, source_questions: [question('qa', apiId)] });
      let resolvePatch;
      const patchResponse = new Promise(resolve => { resolvePatch = resolve; });
      const patches = [];
      api.defaults.adapter = async config => {
        if (config.method === 'patch') {
          patches.push(JSON.parse(config.data));
          await patchResponse;
          return response(config, { ...sourceDetail(), id: apiId.toUpperCase(), title: 'Late confirmed title' });
        }
        if (config.url.endsWith('/source-artifacts')) return response(config, {
          session_id: apiId, ready: canonicalStatus === 'ready', canonical_status: canonicalStatus,
          supported_modes: canonicalStatus === 'ready' ? [] : null,
        });
        if (config.method === 'post') return response(config, { session_id: apiId,
          confirmation_id: config.headers.get('Idempotency-Key'), status: 'blueprinted', canonical_status: canonicalStatus });
        assert.equal(config.url, `/sessions/${routeId}`, 'GET must retain the case in the route');
        return response(config, sourceDetail());
      };
      const app = mount(routeId);
      try {
        await app.render();
        await act(async () => app.container.querySelector('button[aria-label="Sửa tên bộ đề"]').click());
        const title = app.container.querySelector('input[aria-label="Tên bộ đề"]');
        await act(async () => {
          Object.getOwnPropertyDescriptor(Object.getPrototypeOf(title), 'value').set.call(title, 'Draft title edit');
          title.dispatchEvent({ type: 'input', bubbles: true });
        });
        const staleChange = title[Object.keys(title).find(key => key.startsWith('__reactProps$'))].onChange;
        const titleForm = title.parentNode;
        const staleSubmit = titleForm[Object.keys(titleForm).find(key => key.startsWith('__reactProps$'))].onSubmit;
        await act(async () => staleSubmit({ preventDefault() {} }));
        await act(async () => button(app.container, confirmLabel).click());
        assert.ok(app.container.querySelector('section[aria-label="Trạng thái chuẩn bị cấu trúc đề"]'));
        assertPreparationStep(app.container, 2);
        assert.doesNotMatch(app.container.textContent, /Bản nháp/);
        assert.equal(app.container.querySelector('button[aria-label="Sửa tên bộ đề"]'), null);
        assert.equal(app.container.querySelector('input[aria-label="Tên bộ đề"]'), null, 'confirmation closes an open title editor');
        assert.equal(app.container.querySelector('select[aria-label="Khối lớp"]'), null);
        await act(async () => staleChange({ target: { value: 'Stale title one' } }));
        await act(async () => resolvePatch());
        await act(async () => staleChange({ target: { value: 'Stale title two' } }));
        await act(async () => staleSubmit({ preventDefault() {} }));
        assert.equal(patches.length, 1, 'Only the draft PATCH started before confirmation is permitted');
        assert.equal(app.container.querySelector('h1').textContent, 'Late confirmed title', 'Late metadata can update the same session without undoing confirmation');
        assert.ok(app.container.querySelector('section[aria-label="Trạng thái chuẩn bị cấu trúc đề"]'));
        assert.equal(Boolean(button(app.container, 'Tiếp tục cấu hình')), canonicalStatus === 'ready');
        assert.equal(app.container.querySelector('button[aria-label="Sửa tên bộ đề"]'), null);
      } finally {
        resolvePatch();
        await app.unmount();
      }
    });
  }
}

for (const change of ['session', 'account']) {
  test(`Duy F128-02: ${change} change ignores a late metadata PATCH and stale handler from an uppercase route`, async () => {
    const nextId = 'abcdefab-abcd-4abc-8abc-abcdefabcdee';
    const patches = [];
    let resolvePatch;
    const pendingPatch = new Promise(resolve => { resolvePatch = resolve; });
    api.defaults.adapter = async config => {
      if (config.method === 'patch') {
        patches.push(config.url);
        await pendingPatch;
        return response(config, { ...detail(alphabeticSessionId), title: 'Late A metadata' });
      }
      const id = config.url.split('/').at(-1).toLowerCase();
      const userId = useAuthStore.getState().user.id;
      if (id === alphabeticSessionId && userId !== 'account-a') throw { config, response: { status: 404, data: {} } };
      return response(config, { ...detail(id), user_id: userId, title: id === nextId ? 'Current B title' : 'Original A title' });
    };
    const app = mount(alphabeticSessionId.toUpperCase());
    try {
      await app.render();
      await act(async () => app.container.querySelector('button[aria-label="Sửa tên bộ đề"]').click());
      const title = app.container.querySelector('input[aria-label="Tên bộ đề"]');
      const staleChange = title[Object.keys(title).find(key => key.startsWith('__reactProps$'))].onChange;
      await act(async () => {
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(title), 'value').set.call(title, 'Pending A title');
        title.dispatchEvent({ type: 'input', bubbles: true });
      });
      const titleForm = title.parentNode;
      const staleSubmit = titleForm[Object.keys(titleForm).find(key => key.startsWith('__reactProps$'))].onSubmit;
      await act(async () => staleSubmit({ preventDefault() {} }));
      assert.equal(patches.length, 1);
      if (change === 'account') await act(async () => {
        useAuthStore.getState().setSession({ user: { id: 'account-b' }, access_token: 'fixture-token-b' });
        useAuthStore.getState().setProfile({ id: 'account-b', email: 'teacher-b@example.test' }, useAuthStore.getState().sessionVersion);
      });
      await app.navigate(nextId.toUpperCase());
      await act(async () => resolvePatch());
      await act(async () => staleChange({ target: { value: 'Stale A title' } }));
      await act(async () => staleSubmit({ preventDefault() {} }));
      assert.equal(patches.length, 1, 'the previous route/account cannot PATCH again');
      assert.equal(app.container.querySelector('h1').textContent, 'Current B title');
      assert.doesNotMatch(app.container.textContent, /Late A metadata/);
      assert.equal(app.container.querySelector('select[aria-label="Khối lớp"]'), null);
    } finally {
      resolvePatch();
      await app.unmount();
    }
  });
}

test('S03 hides routine confirmation footer but preserves accessible help and actionable warnings', async () => {
  const emptyApp = mount();
  api.defaults.adapter = async (config) => response(config, detail('10000000-0000-4000-8000-00000000000a', []));
  try {
    await emptyApp.render();
    assert.doesNotMatch(
      emptyApp.container.textContent,
      /Xác nhận bản đề đang hiển thị\. Nếu đã sửa nội dung nhập, hãy nạp lại trước khi xác nhận\./,
    );
    assert.ok(emptyApp.container.querySelector('[data-testid="s03-upload-desk"]'));
    assert.equal(emptyApp.container.querySelector('.source-reader'), null);
    assert.equal(emptyApp.container.textContent.includes('0 câu nguồn'), false);
    assert.equal(emptyApp.container.querySelector('footer'), null);
  } finally {
    await emptyApp.unmount();
  }

  const loadedApp = mount();
  api.defaults.adapter = async (config) => response(config, {
    ...detail('10000000-0000-4000-8000-00000000000a'),
    source_revision: '11111111-1111-4111-8111-111111111111',
  });
  try {
    await loadedApp.render();
    const confirm = button(loadedApp.container, confirmLabel);
    const helpId = confirm.getAttribute('aria-describedby');
    const help = loadedApp.container.querySelector(`[id="${helpId}"]`);
    assert.equal(help.getAttribute('class'), 'sr-only');
    assert.match(help.textContent, /Xác nhận bản đề đang hiển thị/);
    const footer = loadedApp.container.querySelector('.source-reader').querySelector('footer');
    assert.ok(footer);
    assert.equal(confirm.getAttribute('disabled'), null);

    await act(async () => openReplace(loadedApp.container));
    await act(async () => button(loadedApp.container, 'Nhập trực tiếp').click());
    await act(async () => input(loadedApp.container, 'Nguồn đã chỉnh sửa'));
    const warning = loadedApp.container.querySelector('.source-reader').querySelector('footer');
    assert.match(warning.textContent, /Nội dung đã thay đổi\. Nạp lại để cập nhật bản đọc\./);
    assert.notEqual(confirm.getAttribute('disabled'), null);
    assert.doesNotMatch(warning.getAttribute('class'), /sr-only/);
  } finally {
    await loadedApp.unmount();
  }

  const missingRevisionApp = mount();
  api.defaults.adapter = async config => response(config, {
    ...detail('10000000-0000-4000-8000-00000000000a'), source_revision: undefined,
  });
  try {
    await missingRevisionApp.render();
    const footer = missingRevisionApp.container.querySelector('.source-reader').querySelector('footer');
    assert.match(footer.textContent, /Bản đề này chưa thể xác nhận\. Hãy đọc lại nguồn đã lưu\./);
    assert.notEqual(button(missingRevisionApp.container, confirmLabel).getAttribute('disabled'), null);
  } finally {
    await missingRevisionApp.unmount();
  }
});

test('S03 ẩn 4 nhãn phụ đã bỏ ở trạng thái sẵn sàng và khi đề nguồn chưa kèm lời giải', async () => {
  const readyApp = mount(confirmSessionId);
  const sourceWithoutSolution = {
    ...question('qa', confirmSessionId),
    solution_md: '',
  };
  let artifact = {
    session_id: confirmSessionId,
    ready: false,
    canonical_status: 'pending',
    supported_modes: null,
  };
  api.defaults.adapter = async (config) => {
    if (config.url.endsWith('/source-artifacts')) return response(config, artifact);
    if (config.method === 'post') return confirmedResponse(config);
    return response(config, {
      ...confirmDetail(),
      source_questions: [sourceWithoutSolution],
    });
  };
  try {
    await readyApp.render();
    await act(async () => button(readyApp.container, confirmLabel).click());
    artifact = {
      session_id: confirmSessionId,
      ready: true,
      canonical_status: 'ready',
      supported_modes: [],
    };
    await act(async () => new Promise((resolve) => setTimeout(resolve, 2100)));
    assert.match(readyApp.container.textContent, /Đã phân tích 1 câu/);
    assert.ok(button(readyApp.container, 'Tiếp tục cấu hình'));
    assert.doesNotMatch(readyApp.container.textContent, /Cấu trúc đề đã hoàn tất/);
    assert.doesNotMatch(readyApp.container.textContent, /Đề gốc chưa kèm lời giải/);
    assert.doesNotMatch(readyApp.container.textContent, /Chế độ chỉ đọc theo trạng thái phiên hiện tại/);
    const badgeLabels = [...readyApp.container.querySelectorAll('span')].map((el) => el.textContent.trim());
    assert.equal(badgeLabels.includes('Đề gốc'), false);
    await act(async () => button(readyApp.container, 'Tiếp tục cấu hình').click());
    assert.equal(readyApp.container.textContent, `Stage 2 · ${confirmSessionId}`);
  } finally {
    await readyApp.unmount();
  }
});

test('S03: chỉ hiện nút Thử lại màu đỏ kèm icon xoay vòng khi nạp thất bại, ẩn khi nạp thành công', async () => {
  let failPost = false;
  let savedRevision = confirmRevision;
  api.defaults.adapter = async (config) => {
    if (config.method === 'get') {
      return response(config, { ...confirmDetail('draft'), source_revision: savedRevision });
    }
    if (failPost) throw { config, response: { status: 422, data: { detail: { message: 'Nguồn chưa hợp lệ.' } } } };
    savedRevision = '20000000-0000-4000-8000-000000000009';
    return response(config, { session_id: confirmSessionId, source_revision: savedRevision, total_questions: 1, questions: [question('qb', confirmSessionId)] });
  };
  const app = mount(confirmSessionId);
  try {
    await app.render();
    assert.equal(button(app.container, 'Đọc lại nguồn đã lưu'), undefined);
    assert.equal(button(app.container, 'Thử lại'), undefined);

    await act(async () => openReplace(app.container));
    await act(async () => button(app.container, 'Nhập trực tiếp').click());
    await act(async () => input(app.container, 'Nguồn mới'));
    await act(async () => submit(app.container));
    assert.equal(button(app.container, 'Thử lại'), undefined, 'Nạp thành công không hiện nút Thử lại');

    failPost = true;
    await act(async () => openReplace(app.container));
    await act(async () => input(app.container, 'Nguồn bị lỗi'));
    await act(async () => submit(app.container));
    const retryBtn = button(app.container, 'Thử lại');
    assert.ok(retryBtn, 'Nạp thất bại phải hiện nút Thử lại');
    assert.match(retryBtn.getAttribute('class') || '', /bg-\[#b43c2e\]/);
    assert.ok(retryBtn.querySelector('svg'), 'Nút Thử lại phải kèm biểu tượng RefreshCw');

    await act(async () => retryBtn.click());
    assert.equal(button(app.container, 'Thử lại'), undefined, 'Đọc lại thành công phải ẩn nút Thử lại');
  } finally {
    await app.unmount();
  }
});

test('S03: ẩn nút Thử lại/Đối soát/Đọc lại trạng thái khi đang xử lý hoặc lỗi nhập cục bộ; chỉ hiện khi có lỗi thật và bấm được', async () => {
  let savedRevision = confirmRevision;
  let resolvePost;
  let resolveReload;
  let resolveConfirm;
  let holdReload = false;

  const waitUntil = async (predicate) => {
    for (let i = 0; i < 40; i += 1) {
      if (predicate()) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error('Timed out waiting for async test condition');
  };

  api.defaults.adapter = async (config) => {
    if (config.method === 'get' && !config.url.endsWith('/source-artifacts')) {
      if (holdReload) {
        return await new Promise((resolve) => {
          resolveReload = () => resolve(response(config, { ...confirmDetail('draft'), source_revision: savedRevision }));
        });
      }
      return response(config, { ...confirmDetail('draft'), source_revision: savedRevision });
    }
    if (config.url.endsWith('/confirm-source')) {
      return await new Promise((resolve, reject) => {
        resolveConfirm = { resolve: () => resolve(confirmedResponse(config)), reject };
      });
    }
    return await new Promise((resolve) => {
      resolvePost = () => {
        savedRevision = '20000000-0000-4000-8000-000000000010';
        resolve(response(config, {
          session_id: confirmSessionId,
          source_revision: savedRevision,
          total_questions: 1,
          questions: [question('qb', confirmSessionId)],
        }));
      };
    });
  };

  const app = mount(confirmSessionId);
  try {
    await app.render();

    // 1. Lỗi validation cục bộ (ERR_INGEST_INPUT): không hiện nút đỏ "Thử lại"
    await act(async () => openReplace(app.container));
    await act(async () => button(app.container, 'Nhập trực tiếp').click());
    await act(async () => input(app.container, '   '));
    await act(async () => submit(app.container));
    assert.equal(Boolean(button(app.container, 'Thử lại')), false, 'Lỗi nhập rỗng cục bộ không được hiện nút Thử lại');
    assert.equal(Boolean(button(app.container, 'Đọc lại trạng thái phiên')), false);

    // 2. Trong lúc submitting (và PDF submitting) lẫn post-ingest reloading: không hiện nút đỏ bị khóa
    await act(async () => button(app.container, 'Tải tệp').click());
    const pdfFile = new File(['%PDF-1.4'], 'de-thi.pdf', { type: 'application/pdf' });
    await act(async () => { selectFile(app.container, [pdfFile]); });
    holdReload = true;
    await act(async () => {
      submit(app.container);
      await waitUntil(() => Boolean(resolvePost));
    });
    assert.equal(Boolean(button(app.container, 'Đối soát lượt nạp PDF')), false, 'Không hiện nút đỏ Đối soát khi đang tải PDF');
    assert.equal(Boolean(button(app.container, 'Thử lại')), false, 'Không hiện nút đỏ Thử lại khi đang tải PDF');

    await act(async () => {
      resolvePost();
      await waitUntil(() => Boolean(resolveReload));
    });
    assert.equal(Boolean(button(app.container, 'Thử lại')), false, 'Không hiện nút đỏ Thử lại khi đang reloading sau khi nạp');
    assert.equal(Boolean(button(app.container, 'Đối soát lượt nạp PDF')), false);

    await act(async () => {
      resolveReload();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    holdReload = false;
    assert.equal(Boolean(button(app.container, 'Thử lại')), false);

    // 3. Trong lúc confirming: không hiện nút đỏ Đọc lại trạng thái phiên khi đang khóa; khi confirm lỗi mạng về idle thì hiện và bấm được
    await act(async () => {
      button(app.container, confirmLabel).click();
      await waitUntil(() => Boolean(resolveConfirm));
    });
    assert.equal(Boolean(button(app.container, 'Đọc lại trạng thái phiên')), false, 'Không hiện nút đỏ Đọc lại trạng thái phiên khi đang confirming');
    assert.equal(Boolean(button(app.container, 'Thử lại')), false);

    await act(async () => {
      resolveConfirm.reject(new Error('Network timeout during confirm'));
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    const statusRetryBtn = button(app.container, 'Đọc lại trạng thái phiên');
    assert.ok(statusRetryBtn, 'Phải hiện nút Đọc lại trạng thái phiên khi confirm lỗi thật');
    assert.equal(statusRetryBtn.getAttribute('disabled'), null, 'Nút Đọc lại trạng thái phiên khi hiện phải ở trạng thái bấm được');
  } finally {
    await app.unmount();
  }
});


test('FIX-03: automatic Blueprint polls preserve the confirmation toast without loading notifications', async t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  let resolvePoll;
  let polling = false;
  api.defaults.adapter = async config => {
    if (config.url.endsWith('/source-artifacts')) {
      if (polling) return new Promise(resolve => { resolvePoll = () => resolve(response(config,
        { session_id: confirmSessionId, canonical_status: 'running', ready: false, supported_modes: null, total_questions: 1, completed_count: 0 })); });
      return response(config, { session_id: confirmSessionId, canonical_status: 'pending', ready: false });
    }
    return config.method === 'get' ? response(config, confirmDetail()) : confirmedResponse(config);
  };
  const app = mount(confirmSessionId);
  try {
    await app.render();
    await act(async () => button(app.container, confirmLabel).click());
    const toast = app.container.querySelector('.atelier-toast--success');
    assert.match(toast.textContent, /Đã xác nhận đề nguồn/);
    polling = true;
    await act(async () => t.mock.timers.tick(2000));
    assert.equal(app.container.querySelector('.atelier-toast--success'), toast);
    assert.equal(app.container.querySelector('.atelier-toast--loading'), null);
    assert.doesNotMatch(app.container.textContent, /Đang kiểm tra cấu trúc đề…/);
    await act(async () => { resolvePoll(); await new Promise(resolve => globalThis.setImmediate(resolve)); });
    assert.equal(app.container.querySelector('.atelier-toast--success'), toast);
    assert.match(app.container.querySelector('[data-testid="canonical-status-text"]').textContent, /Đang phân tích đề/);
  } finally { await app.unmount(); }
});


test('503-exhausted card preserves its exact safe message and retry without a Continue step', async () => {
  const { default: BlueprintStatusCard } = await import('./BlueprintStatusCard.jsx');
  const message = 'Dịch vụ AI tạm thời không khả dụng. Vui lòng thử lại sau';
  const props = { status: 'failed', ready: false, failureCode: 'API_SERVICE_UNAVAILABLE',
    progress: { completed: 2, total: 3 }, onRetry: () => {}, onProceed: () => {} };
  const html = renderToStaticMarkup(React.createElement(BlueprintStatusCard, props));
  assert(html.includes(message));
  assert(!html.includes('Tiếp tục cấu hình'));
  assert(!html.includes('API_SERVICE_UNAVAILABLE'));
  const retrying = renderToStaticMarkup(React.createElement(BlueprintStatusCard, { ...props, retryAccepted: true }));
  assert(!retrying.includes(message));
  assert(retrying.includes('Đã gửi yêu cầu tạo lại'));
  const unknown = renderToStaticMarkup(React.createElement(BlueprintStatusCard, { ...props, failureCode: 'API_REQUEST' }));
  assert(!unknown.includes(message));
  assert(unknown.includes('Quá trình chuẩn bị bị gián đoạn'));
});


test('503 message yields to new retry sending/unresolved states while preserving the Canvas', async () => {
  const { default: BlueprintStatusCard } = await import('./BlueprintStatusCard.jsx');
  const props = { status: 'failed', ready: false, failureCode: 'API_SERVICE_UNAVAILABLE',
    progress: { completed: 2, total: 3 }, onRetry: () => {}, onProceed: () => {} };
  for (const extra of [{ retrySending: true }, { retryOutcomeUnresolved: true }]) {
    const html = renderToStaticMarkup(React.createElement(BlueprintStatusCard, { ...props, ...extra }));
    assert(!html.includes('Dịch vụ AI tạm thời không khả dụng'));
    assert(html.includes(extra.retrySending ? 'Đang gửi yêu cầu tạo lại cấu trúc đề.' : 'Chưa xác định được kết quả tạo lại.'));
    assert(html.includes('<canvas'));
    assert(!html.includes('Tiếp tục cấu hình'));
  }
});


for (const detailReady of [true, false]) {
  test(`F166-02 explicit source review stays on Stage 1 with detail readiness ${detailReady} and permits manual Continue`, async () => {
    api.defaults.adapter = async config => {
      if (config.url.endsWith('/source-artifacts')) return response(config, {
        session_id: confirmSessionId, ready: true, canonical_status: 'ready', supported_modes: [],
      });
      return response(config, confirmDetail('blueprinted', detailReady));
    };
    const app = mount(confirmSessionId, { viewSourceOnly: true });
    try {
      await app.render();
      assert.equal(app.stage2Entries(), 0, 'Neither readiness auto-navigation path may override explicit source review');
      assert.match(app.container.textContent, /Nguồn qa/);
      const continueButton = button(app.container, 'Tiếp tục cấu hình');
      assert.ok(continueButton, 'Ready canonical Blueprint exposes an explicit way back to configuration');
      assert.equal(continueButton.getAttribute('disabled'), null);
      await act(async () => continueButton.click());
      assert.equal(app.container.textContent, `Stage 2 · ${confirmSessionId}`);
      assert.equal(app.stage2Entries(), 1, 'Manual navigation remains available exactly once');
    } finally { await app.unmount(); }
  });
}

for (const canonicalStatus of ['pending', 'failed']) {
  test(`F166-02 explicit source review cannot Continue while Blueprint is ${canonicalStatus}`, async () => {
    api.defaults.adapter = async config => config.url.endsWith('/source-artifacts')
      ? response(config, { session_id: confirmSessionId, ready: false, canonical_status: canonicalStatus })
      : response(config, confirmDetail('blueprinted', false));
    const app = mount(confirmSessionId, { viewSourceOnly: true });
    try {
      await app.render();
      assert.equal(app.stage2Entries(), 0);
      assert.match(app.container.textContent, /Nguồn qa/);
      assert.equal(button(app.container, 'Tiếp tục cấu hình'), undefined);
    } finally { await app.unmount(); }
  });
}


test('F166-02 source-only intent does not leak into another session navigation', async () => {
  const otherSession = '10000000-0000-4000-8000-000000000002';
  api.defaults.adapter = async config => {
    const id = config.url.split('/')[2];
    if (config.url.endsWith('/source-artifacts')) return response(config, {
      session_id: id, ready: true, canonical_status: 'ready', supported_modes: [],
    });
    return response(config, { ...confirmDetail('blueprinted', true), id, source_questions: [question('qa', id)] });
  };
  const app = mount(confirmSessionId, { viewSourceOnly: true });
  try {
    await app.render();
    assert.equal(app.stage2Entries(), 0);
    await app.navigate(otherSession);
    assert.equal(app.container.textContent, `Stage 2 · ${otherSession}`);
    assert.equal(app.stage2Entries(), 1);
  } finally { await app.unmount(); }
});

test('đề mẫu: trạng thái trống có 3 file mẫu tải về, hướng dẫn nằm trong file mẫu', () => {
  const html = renderToStaticMarkup(React.createElement(SourceQuestionPreview, { questions: [] }));
  for (const href of ['/templates/de-mau.docx', '/templates/de-mau.tex', '/templates/de-mau.md']) {
    assert(html.includes(`href="${href}"`), href);
  }
  assert.equal((html.match(/ download=""/g) ?? []).length, 3);
  assert(html.includes('Soạn đề theo đề mẫu'));
  assert(!html.includes('Công thức viết trong'));
  assert(html.includes('Hoặc'));
});

test('đề mẫu: đã có câu nguồn thì không hiện khối tải mẫu', () => {
  const html = renderToStaticMarkup(React.createElement(SourceQuestionPreview, { questions: [question()] }));
  assert(!html.includes('source-template-downloads'));
});

test('PDF: chọn tệp PDF hiện cảnh báo AI có thể sai, tệp khác thì không; không nêu tên mô hình', async () => {
  const app = mount();
  await app.render();
  await act(async () => openReplace(app.container));
  await act(async () => { selectFile(app.container, [new File(['x'], 'de.md')]); });
  assert.equal(app.container.querySelector('[data-testid="pdf-ai-warning"]'), null);
  await act(async () => { selectFile(app.container, [new File(['%PDF-1.4'], 'de thi.PDF')]); });
  const warning = app.container.querySelector('[data-testid="pdf-ai-warning"]');
  assert(warning);
  assert.match(warning.textContent, /trích xuất bằng AI nên có thể sai sót/);
  assert.doesNotMatch(warning.textContent, /gemini/i);
  await act(async () => button(app.container, 'Bỏ chọn tệp').click());
  assert.equal(app.container.querySelector('[data-testid="pdf-ai-warning"]'), null);
});

test('PDF: danh sách câu trích từ PDF có dòng nhắc đối chiếu, nguồn thường thì không', () => {
  const fromPdf = renderToStaticMarkup(React.createElement(SourceQuestionPreview, { questions: [question()], fromPdf: true }));
  assert(fromPdf.includes('data-testid="pdf-source-reminder"'));
  assert(fromPdf.includes('do AI trích từ PDF'));
  assert(!/gemini/i.test(fromPdf));
  const plain = renderToStaticMarkup(React.createElement(SourceQuestionPreview, { questions: [question()] }));
  assert(!plain.includes('pdf-source-reminder'));
});

test('S03A Upload Desk: chọn/kéo thả tệp, nhập trực tiếp, lỗi inline và tải đề mẫu trên đề trống', async () => {
  const emptyApp = mount();
  api.defaults.adapter = async (config) => response(config, detail('10000000-0000-4000-8000-00000000000a', []));
  try {
    await emptyApp.render();
    const desk = emptyApp.container.querySelector('[data-testid="s03-upload-desk"]');
    assert.ok(desk);
    assert.match(desk.textContent, /Thêm đề gốc của bạn/);
    assert.match(desk.textContent, /Kéo thả tệp vào khu vực này/);
    assert.ok(button(emptyApp.container, 'Chọn tệp'));
    assert.ok(button(emptyApp.container, 'Nhập trực tiếp'));
    assert.ok(emptyApp.container.querySelector('[data-testid="source-template-downloads"]'));
    assert.match(emptyApp.container.querySelector('[data-testid="source-template-downloads"]').textContent, /Tải đề mẫu/);
    assert.equal(emptyApp.container.textContent.includes('\u00B7'), false);

    // Invalid file drop shows inline alert inside Upload Desk
    await act(async () => dropFiles(emptyApp.container, [new File(['x'], 'sai.txt')]));
    assert.ok(desk.querySelector('[role="alert"]'));

    // Valid file shows paper-slip preview with Đổi tệp, Bỏ chọn tệp and Nạp nguồn
    const validFile = new File(['Câu 1'], 'de-dai-so-rat-dai-ten-file-kiem-tra-layout-khong-vo-khung.docx');
    await act(async () => dropFiles(emptyApp.container, [validFile]));
    assert.equal(desk.querySelector('[role="alert"]'), null);
    assert.ok(desk.textContent.includes(validFile.name));
    assert.ok(button(emptyApp.container, 'Đổi tệp'));
    assert.ok(button(emptyApp.container, 'Bỏ chọn tệp'));
    assert.ok(button(emptyApp.container, 'Nạp nguồn'));

    // Switch to direct text mode cleanly
    await act(async () => button(emptyApp.container, 'Nhập trực tiếp').click());
    assert.ok(desk.querySelector('textarea'));
    assert.match(desk.textContent, /100\.000 ký tự/);
    await act(async () => button(emptyApp.container, 'Tải tệp').click());
    assert.equal(desk.querySelector('textarea'), null);
  } finally {
    await emptyApp.unmount();
  }
});

test('S03B Review Desk: Đổi nguồn thu gọn, lọc câu cần sửa, điều hướng câu và giữ vị trí cuộn khi sửa', async () => {
  const q1 = { ...question('q1'), id: questionId('rev-1'), question_no: 1, correct_key: 'B' };
  const q2 = { ...question('q2'), id: questionId('rev-2'), question_no: 2, correct_key: null, has_missing_answer: true };
  api.defaults.adapter = async (config) => response(config, detail('10000000-0000-4000-8000-00000000000a', [q1, q2]));
  const app = mount();
  try {
    await app.render();
    const sidebar = app.container.querySelector('[data-source-controls]');
    assert.ok(sidebar);
    assert.match(sidebar.textContent, /2 câu đã đọc/);
    assert.match(sidebar.textContent, /1 câu cần kiểm tra/);
    assert.equal(sidebar.querySelector('textarea'), null);

    // Filter to questions needing attention
    const filterBtn = button(app.container, 'Chỉ xem câu cần sửa1');
    assert.ok(filterBtn);
    await act(async () => filterBtn.click());
    assert.equal(app.container.querySelectorAll('[data-question-id]').length, 1);
    assert.ok(app.container.querySelector(`[data-question-id="${q2.id}"]`));

    // Reset filter by clicking navigator tile for Q1
    await act(async () => app.container.querySelector(`[data-nav-question-id="${q1.id}"]`).click());
    assert.equal(app.container.querySelectorAll('[data-question-id]').length, 2);

    // Preserve reader scrollTop across editor open/cancel
    const scrollBox = app.container.querySelector('[data-s03-reader-body]');
    scrollBox.scrollTop = 240;
    await act(async () => app.container.querySelector('button[aria-label="Chỉnh sửa câu 1"]').click());
    assert.equal(scrollBox.scrollTop, 240);
    await act(async () => button(app.container, 'Hủy').click());
    assert.equal(scrollBox.scrollTop, 240);
  } finally {
    await app.unmount();
  }
});

test('S03C Preparation Desk: cho phép chọn trước 1-4 mã đề, cập nhật tổng quan khối lượng và không gọi API sinh đề', async () => {
  const writes = [];
  api.defaults.adapter = async (config) => {
    if (config.method !== 'get') writes.push(`${config.method} ${config.url}`);
    if (config.url.endsWith('/source-artifacts')) {
      return response(config, {
        session_id: confirmSessionId,
        ready: false,
        canonical_status: 'running',
        supported_modes: null,
        total_questions: 4,
        completed_count: 1,
      });
    }
    return response(config, {
      ...confirmDetail('blueprinted', false),
      source_revision: 'rev-s03c-1',
    });
  };
  const app = mount(confirmSessionId);
  try {
    await app.render();
    assert.match(app.container.querySelector('[data-testid="prelim-summary"]').textContent, /2 mã đề, mỗi mã 4 câu/);
    const btn3 = button(app.container, '3');
    assert.ok(btn3);
    await act(async () => btn3.click());
    assert.equal(btn3.getAttribute('aria-pressed'), 'true');
    assert.match(app.container.querySelector('[data-testid="prelim-summary"]').textContent, /3 mã đề, mỗi mã 4 câu/);
    assert.equal(writes.length, 0, 'Preliminary selection must not write to backend');

    const { readPreliminaryVersions } = await import('./preliminaryConfigStore.js');
    assert.equal(readPreliminaryVersions('account-a', confirmSessionId, 'rev-s03c-1'), 3);
  } finally {
    await app.unmount();
  }
});

test('Edge cases S03B/S03C: đề 40 câu, tên đề/tệp/công thức dài, tạm dừng poll khi ẩn tab và giữ tiến độ khi mất mạng', async (t) => {
  // 1. 40-question Review Desk + long title + long LaTeX math
  const longTitle = 'Đề kiểm tra tổng hợp Đại số Giải tích học kỳ II năm học 2026-2027 lớp 12A1 nâng cao rất dài';
  const fortyQuestions = Array.from({ length: 40 }, (_, i) => ({
    ...question(`q-${i + 1}`),
    id: questionId(`q-${i + 1}`),
    question_no: i + 1,
    stem_md: i === 0
      ? 'Tìm giới hạn $L = \\lim_{x \\to 0} \\frac{\\sqrt{1+x+x^2+x^3+x^4}-\\sqrt{1-x+x^2-x^3+x^4}}{x^5+x^3+x}$'
      : `Câu số ${i + 1}: giải phương trình $x + ${i} = 0$.`,
  }));
  api.defaults.adapter = async (config) => response(config, {
    ...detail('10000000-0000-4000-8000-00000000000a', fortyQuestions),
    title: longTitle,
  });
  const reviewApp = mount();
  try {
    await reviewApp.render();
    assert.match(reviewApp.container.textContent, /40 câu đã đọc/);
    assert.equal(reviewApp.container.querySelectorAll('[data-nav-question-id]').length, 40);
    const tile40 = reviewApp.container.querySelector(`[data-nav-question-id="${fortyQuestions[39].id}"]`);
    assert.equal(tile40.textContent.trim(), '40');
    await act(async () => tile40.click());
    assert.equal(tile40.getAttribute('aria-current'), 'true');
  } finally {
    await reviewApp.unmount();
  }

  // 2. S03C visibility pause/resume + preserving measured progress on transient poll network error
  t.mock.timers.enable({ apis: ['setInterval'] });
  let artifactCalls = 0;
  let pollMode = 'progress';
  api.defaults.adapter = async (config) => {
    if (config.url.endsWith('/source-artifacts')) {
      artifactCalls += 1;
      if (pollMode === 'offline') throw new Error('Network offline');
      return response(config, {
        session_id: confirmSessionId,
        ready: false,
        canonical_status: 'running',
        supported_modes: null,
        total_questions: 20,
        completed_count: 6,
      });
    }
    return response(config, confirmDetail('blueprinted', false));
  };

  document.hidden = false;
  const prepApp = mount(confirmSessionId);
  t.after(() => { document.hidden = false; });
  try {
    await prepApp.render();
    assert.equal(artifactCalls, 1);
    assert.match(prepApp.container.textContent, /06 \/ 20 câu/);

    // Transient poll network failure preserves 06 / 20 câu instead of resetting to 0
    pollMode = 'offline';
    await act(async () => t.mock.timers.tick(2000));
    assert.equal(artifactCalls, 2);
    assert.match(prepApp.container.textContent, /06 \/ 20 câu/);

    // Hiding tab pauses interval polling
    document.hidden = true;
    await act(async () => document.dispatchEvent({ type: 'visibilitychange' }));
    await act(async () => t.mock.timers.tick(6000));
    assert.equal(artifactCalls, 2, 'Polling paused while document.hidden is true');

    // Showing tab resumes immediately without error
    pollMode = 'progress';
    document.hidden = false;
    await act(async () => document.dispatchEvent({ type: 'visibilitychange' }));
    assert.equal(artifactCalls, 3);
    assert.match(prepApp.container.textContent, /06 \/ 20 câu/);
  } finally {
    await prepApp.unmount();
  }
});
