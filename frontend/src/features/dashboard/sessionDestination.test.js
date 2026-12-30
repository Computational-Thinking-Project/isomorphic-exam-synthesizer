import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSessionOpener, sessionDestination } from './sessionDestination.js';
import {
  exportPath,
  stage1Path,
  stage2Path,
  stage3Path,
  stage3PreviewPath,
} from '../../sessionPaths.js';

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function setup(overrides = {}) {
  const calls = [];
  const destinations = [];
  const opener = createSessionOpener({
    load: async (id, config) => { calls.push({ id, config }); return { id, status: 'draft' }; },
    navigate: (path) => destinations.push(path),
    isCurrent: () => true,
    ...overrides,
  });
  return { opener, calls, destinations };
}

test('sessionPaths encode sessionId đúng một lần cho tất cả route Stage 1-3, Preview và Export', () => {
  assert.equal(stage1Path('new'), '/session/new/stage1');
  assert.equal(stage1Path('a/b?c#d'), '/session/a%2Fb%3Fc%23d/stage1');
  assert.equal(stage2Path('a/b'), '/session/a%2Fb/stage2');
  assert.equal(stage3Path('a/b'), '/session/a%2Fb/stage3');
  assert.equal(stage3PreviewPath('a/b'), '/session/a%2Fb/stage3/preview');
  assert.equal(exportPath('a/b'), '/session/a%2Fb/export');
});

test('resolver nối đủ 10 trạng thái phiên tới đúng màn và chỉ chặn trạng thái chưa hỗ trợ', () => {
  assert.deepEqual(sessionDestination({ id: 'a/b', status: 'draft' }), { path: '/session/a%2Fb/stage1', notice: '' });
  assert.deepEqual(sessionDestination({ id: 'saved', status: 'blueprinted' }), { path: '/session/saved/stage2', notice: '' });
  assert.deepEqual(sessionDestination({ id: 'saved', status: 'blueprinted', blueprint_summary: { is_ready: false } }), { path: '/session/saved/stage2', notice: '' });
  assert.deepEqual(sessionDestination({ id: 'saved', status: 'blueprinted', blueprint_summary: { is_ready: null } }), { path: '/session/saved/stage2', notice: '' });
  assert.deepEqual(sessionDestination({ id: 'saved', status: 'blueprinted', blueprint_summary: { is_ready: 'true' } }), { path: '/session/saved/stage2', notice: '' });
  assert.deepEqual(sessionDestination({ id: 'saved', status: 'blueprinted', blueprint_summary: { is_ready: 1 } }), { path: '/session/saved/stage2', notice: '' });
  assert.deepEqual(sessionDestination({ id: 'saved', status: 'blueprinted', blueprint_summary: { is_ready: true } }), { path: '/session/saved/stage2', notice: '' });
  for (const status of ['configured', 'generating', 'failed']) {
    assert.deepEqual(sessionDestination({ id: 'saved', status }), { path: '/session/saved/stage2', notice: '' });
  }
  for (const status of ['partial_generated', 'generated']) {
    assert.deepEqual(sessionDestination({ id: 'a/b', status }), { path: '/session/a%2Fb/stage3', notice: '' });
  }
  assert.deepEqual(sessionDestination({ id: 'saved', status: 'reviewed' }), { path: '/session/saved/stage3/preview', notice: '' });
  for (const status of ['approved', 'exported']) {
    assert.deepEqual(sessionDestination({ id: 'a/b', status }), { path: '/session/a%2Fb/export', notice: '' });
  }
  for (const status of ['future_status', '__proto__', undefined]) {
    const result = sessionDestination({ id: 'saved', status });
    assert.equal(result.path, null);
    assert.match(result.notice, /chưa được hỗ trợ/);
  }
});

test('chỉ đọc detail khi bấm mở, lấy trạng thái mới thay vì badge list', async () => {
  let status = 'future_status';
  const { opener, calls, destinations } = setup({ load: async (id) => { calls.push({ id }); return { id, status }; } });
  assert.equal(calls.length, 0);
  await opener.open('saved');
  assert.deepEqual(destinations, []);
  assert.match(opener.getSnapshot().notice, /chưa được hỗ trợ/);
  status = 'approved';
  await opener.open('saved');
  assert.deepEqual(destinations, ['/session/saved/export']);
  assert.equal(calls.length, 2);
});

test('pending chặn click lặp; hủy mở abort request và bỏ kết quả về muộn', async () => {
  const pending = deferred();
  let signal;
  let requests = 0;
  const { opener, destinations } = setup({ load: (_, config) => { requests += 1; signal = config.signal; return pending.promise; } });
  const first = opener.open('saved');
  await opener.open('saved');
  assert.equal(requests, 1);
  assert.equal(opener.getSnapshot().phase, 'loading');
  opener.cancel();
  assert.equal(signal.aborted, true);
  pending.resolve({ id: 'saved', status: 'draft' });
  await first;
  assert.equal(opener.getSnapshot().phase, 'idle');
  assert.deepEqual(destinations, []);
});

test('đổi ID bỏ response cũ cả khi adapter không tôn trọng abort', async () => {
  const pending = deferred();
  let oldSignal;
  const { opener, destinations } = setup({ load: (id, config) => {
    if (id === 'old') { oldSignal = config.signal; return pending.promise; }
    return Promise.resolve({ id, status: 'draft' });
  } });
  const old = opener.open('old');
  await opener.open('next');
  assert.equal(oldSignal.aborted, true);
  pending.resolve({ id: 'old', status: 'draft' });
  await old;
  assert.equal(opener.getSnapshot().sessionId, 'next');
  assert.deepEqual(destinations, ['/session/next/stage1']);
});

for (const rejects of [false, true]) {
  test(`đổi account/logout bỏ ${rejects ? 'lỗi' : 'detail'} cũ và không điều hướng`, async () => {
    let current = true;
    const pending = deferred();
    const { opener, destinations } = setup({ load: () => pending.promise, isCurrent: () => current });
    const request = opener.open('saved');
    const snapshot = opener.getSnapshot();
    current = false;
    if (rejects) pending.reject(new Error('Private error'));
    else pending.resolve({ id: 'saved', status: 'draft' });
    await request;
    assert.equal(opener.getSnapshot(), snapshot);
    await opener.open('another');
    assert.deepEqual(destinations, []);
  });
}

test('lỗi chỉ hiện thông báo an toàn; không tự retry, thử lại chủ động đọc detail mới', async () => {
  for (const status of [401, 403, 404, 422, 429, 500, undefined]) {
    let attempts = 0;
    const { opener, destinations } = setup({ load: async (id) => {
      attempts += 1;
      if (attempts === 1) throw { response: { status }, message: 'PRIVATE_BACKEND_DETAIL' };
      return { id, status: 'draft' };
    } });
    await opener.open('saved');
    assert.equal(attempts, 1);
    assert.equal(opener.getSnapshot().phase, 'error');
    assert.ok(opener.getSnapshot().error);
    assert.doesNotMatch(opener.getSnapshot().error, /PRIVATE_BACKEND_DETAIL/);
    assert.deepEqual(destinations, []);
    await opener.open('saved');
    assert.equal(attempts, 2);
    assert.deepEqual(destinations, ['/session/saved/stage1']);
  }
});

test('rời trang rồi mở mới không để lỗi request cũ ghi đè', async () => {
  const pending = deferred();
  const { opener, destinations } = setup({ load: (id) => id === 'old' ? pending.promise : Promise.resolve({ id, status: 'draft' }) });
  const old = opener.open('old');
  opener.cancel();
  await opener.open('next');
  pending.reject(new Error('Late failure'));
  await old;
  assert.equal(opener.getSnapshot().sessionId, 'next');
  assert.equal(opener.getSnapshot().error, '');
  assert.deepEqual(destinations, ['/session/next/stage1']);
});

test('confirmation boundary keeps drafts in the editor and resumes generation on its own route', () => {
  const id = 'resume';
  for (const status of ['draft', 'configured', 'generating', 'partial_generated', 'generated']) {
    const expected = status === 'draft' ? stage1Path(id)
      : ['configured', 'generating'].includes(status) ? stage2Path(id) : stage3Path(id);
    for (const is_ready of [false, true]) {
      assert.equal(sessionDestination({ id, status, blueprint_summary: { is_ready } }).path, expected);
    }
  }
});
