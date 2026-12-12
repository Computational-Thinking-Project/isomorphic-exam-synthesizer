import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSourceIngestionController } from './sourceIngestion.js';

const a = [{ id: 'qa', session_id: 'session-a', question_no: 1, raw_content: 'Nguồn A' }];
const b = [{ id: 'qb', session_id: 'session-a', question_no: 1, raw_content: 'Nguồn B' }];
const detail = (overrides = {}) => ({ id: 'session-a', status: 'draft', source_revision: revA, source_questions: a, ...overrides });
const httpError = (status) => ({ response: { status, data: { detail: 'private backend text' } } });
const revA = '20000000-0000-4000-8000-000000000002';
const revB = '20000000-0000-4000-8000-000000000003';
const firstKey = '30000000-0000-4000-8000-000000000001';
const secondKey = '30000000-0000-4000-8000-000000000002';

test('F03: corrupt storage recovery requires explicit fresh ingestion before a new confirmation', async () => {
  let corrupt = true;
  const store = { read: () => { if (corrupt) throw Object.assign(new Error('Corrupt'), { code: 'ERR_CONFIRM_STORAGE_CORRUPT' }); return null; },
    clear: () => { corrupt = false; }, save: () => {}, saveRecovery: () => { corrupt = false; } };
  let server = detail({ source_revision: revA });
  const f = confirmationFixture({ confirmationStore: store, load: async () => server,
    ingestText: async () => { server = detail({ source_revision: revB, source_questions: b }); return { session_id: 'session-a', source_revision: revB, questions: b }; } });
  assert(!f.controller.canSubmit());
  await f.controller.recoverConfirmationStorage();
  assert(f.controller.canSubmit());
  assert(!f.controller.canConfirm());
  await f.controller.reload();
  assert(!f.controller.canConfirm());
  f.controller.setText('Nguồn mới');
  await f.controller.submit();
  assert(f.controller.canConfirm());
  assert.equal(f.confirms.length, 0);
});

test('F03: inaccessible storage remains safely blocked, then restores the original key when readable', async () => {
  let accessible = false;
  const original = { sourceRevision: revA, idempotencyKey: firstKey };
  const f = confirmationFixture({ confirmationStore: {
    read: () => { if (!accessible) throw new Error('Denied'); return original; }, save: () => {}, clear: () => {} } });
  await f.controller.recoverConfirmationStorage();
  assert(!f.controller.canSubmit());
  assert(!f.controller.canConfirm());
  accessible = true;
  await f.controller.recoverConfirmationStorage();
  assert(f.controller.canConfirm());
  await f.controller.confirm();
  assert.equal(f.confirms[0][1].idempotencyKey, firstKey);
});

test('F03: storage read failure still hands off an authoritative configured GET without POST', async () => {
  const f = confirmationFixture({ confirmationStore: { read: () => { throw new Error('Denied'); }, clear: () => { throw new Error('Denied'); } },
    load: async () => detail({ status: 'configured', source_revision: revA }) });
  await f.controller.reload();
  assert.deepEqual(f.navigations, ['session-a']);
  assert.equal(f.confirms.length, 0);
});

test('F01: uncertain request then F5 retry 400/422 releases intent for source repair', async () => {
  for (const status of [400, 422]) {
    const first = confirmationFixture({ confirmSource: async () => { throw new Error('Not delivered'); } });
    await first.controller.confirm();
    const next = confirmationFixture({ confirmSource: async () => { throw httpError(status); } }, first.memory);
    await next.controller.restoreConfirmation();
    await next.controller.confirm();
    assert.equal(next.memory.intent, null);
    assert(next.controller.canSubmit());
    next.controller.setText('Sửa nguồn');
    assert.equal(next.controller.getSnapshot().text, 'Sửa nguồn');
    await next.controller.submit();
    assert.equal(next.writes.length, 1);
  }
});

test('F02: ordinary reload hands off confirmed states without POST, blueprinted stays in Stage 1 until ready', async () => {
  for (const status of ['configured', 'generating']) {
    const f = confirmationFixture({ load: async () => detail({ status, source_revision: revA }) });
    await f.controller.reload();
    assert.deepEqual(f.navigations, ['session-a']);
    assert.equal(f.confirms.length, 0);
  }
  const fBlue = confirmationFixture({ load: async () => detail({ status: 'blueprinted', source_revision: revA }) });
  await fBlue.controller.reload();
  assert.deepEqual(fBlue.navigations, []);
  assert.equal(fBlue.confirms.length, 0);
  assert.equal(fBlue.controller.getSnapshot().detail.status, 'blueprinted');
});

test('F03: replacement fence persists across F5 and same-revision GET cannot unlock confirm', async () => {
  let stored;
  const store = { read: () => { if (!stored) throw Object.assign(new Error('Corrupt'), { code: 'ERR_CONFIRM_STORAGE_CORRUPT' }); return stored; },
    saveRecovery: (sourceRevision) => { stored = { kind: 'replace-required', sourceRevision }; },
    clear: () => { stored = null; }, save: (value) => { stored = value; } };
  const f = confirmationFixture({ confirmationStore: store });
  await f.controller.recoverConfirmationStorage();
  const restarted = confirmationFixture({ confirmationStore: store });
  assert(restarted.controller.canSubmit());
  assert(!restarted.controller.canConfirm());
  await restarted.controller.reload();
  await restarted.controller.confirm();
  assert.equal(restarted.confirms.length, 0);
  await restarted.controller.submit();
  assert(!restarted.controller.canConfirm(), 'unchanged revision must remain fenced');
});

test('F02/F03: late recovery GET after account switch cannot hand off or clear storage', async () => {
  for (const recover of [false, true]) {
    let current = true;
    let clears = 0;
    const pending = deferred();
    const f = confirmationFixture({ isCurrent: () => current, load: () => pending.promise,
      ...(recover ? { confirmationStore: { read: () => { throw new Error('Denied'); }, clear: () => { clears++; } } } : {}) });
    const request = recover ? f.controller.recoverConfirmationStorage() : f.controller.reload();
    current = false;
    f.controller.dispose();
    pending.resolve(detail({ status: 'blueprinted', source_revision: revA }));
    await request;
    assert.deepEqual(f.navigations, []);
    assert.equal(clears, 0);
  }
});
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}
function fixture(overrides = {}) {
  const writes = [];
  const reads = [];
  let sourceIntent = null;
  const controller = createSourceIngestionController({
    sourceWriteStore: { read: () => sourceIntent, save: value => { sourceIntent = value; }, clear: () => { sourceIntent = null; } },
    initialDetail: detail(),
    validateText: (text) => text,
    validateFile: (file) => {
      if (!file) throw Object.assign(new Error('Chọn tệp'), { code: 'ERR_INGEST_INPUT' });
      return file;
    },
    ingestFile: async (...args) => { writes.push(args); return { session_id: 'session-a', source_revision: revB, questions: b }; },
    ingestText: async (...args) => { writes.push(args); return { session_id: 'session-a', source_revision: revB, questions: b }; },
    load: async (...args) => { reads.push(args); return detail({ source_questions: b, source_revision: revB }); },
    ...overrides,
  });
  return { controller, writes, reads };
}

function confirmationFixture(overrides = {}, memory = { intent: null }) {
  const keys = [firstKey, secondKey];
  const confirms = [];
  const navigations = [];
  const result = fixture({
    initialDetail: detail({ source_revision: revA }),
    load: async () => detail({ source_revision: revA }),
    confirmSource: async (...args) => { confirms.push(args); },
    readArtifacts: async () => { throw httpError(404); },
    confirmationStore: {
      read: () => memory.intent,
      save: (intent) => { memory.intent = intent; },
      clear: () => { memory.intent = null; },
    },
    newConfirmationKey: () => keys.shift(),
    onConfirmed: (session) => navigations.push(session.id),
    ...overrides,
  });
  return { ...result, confirms, navigations, memory };
}

for (const committed of [true, false]) {
  test(`PDF timeout sau khi gửi ghi: F5 giữ intent và đối soát ${committed ? 'đã ghi' : 'đã đóng'}`, async () => {
    let stored = null;
    const store = {
      read: () => stored,
      save: (value) => { stored = value; },
      clear: () => { stored = null; },
    };
    const file = { name: 'đề.PDF' };
    const first = confirmationFixture({
      pdfIntentStore: store,
      newPdfOperationId: () => firstKey,
      reconcilePdfIngest: async () => assert.fail('No automatic reconcile'),
      ingestFile: async (_id, sent, config) => {
        assert.equal(sent, file);
        assert.deepEqual(config.pdfIntent, { operationId: firstKey, sourceRevision: revA });
        throw httpError(504);
      },
    });
    first.controller.setMode('file');
    first.controller.selectFiles([file]);
    await first.controller.submit();
    assert(!first.controller.canSubmit());
    assert(!first.controller.canConfirm());
    const second = confirmationFixture({
      pdfIntentStore: store,
      reconcilePdfIngest: async (_id, intent) => {
        assert.deepEqual(intent, stored);
        return committed
          ? { outcome: 'committed', source_revision: revB, total_questions: 1 }
          : { outcome: 'closed_without_write' };
      },
      load: async () => detail({ source_questions: committed ? b : a, source_revision: committed ? revB : revA }),
    });
    assert(!second.controller.canSubmit());
    await second.controller.reload();
    assert.equal(stored, null);
    assert.equal(second.controller.getSnapshot().detail.source_revision, committed ? revB : revA);
    assert.equal(second.controller.getSnapshot().detail.source_questions, committed ? b : a);
    assert.equal(second.controller.getSnapshot().sourceFromPdf, committed);
    assert(second.controller.canSubmit());
    assert(second.controller.canConfirm());
  });
}

test('PDF mất phản hồi: đối soát thành công trong cùng tab mở xác nhận bản vừa nạp', async () => {
  const { controller } = confirmationFixture({
    pdfIntentStore: { read: () => null, save() {}, clear() {} },
    newPdfOperationId: () => firstKey,
    reconcilePdfIngest: async () => ({ outcome: 'committed', source_revision: revB, total_questions: 1 }),
    ingestFile: async () => { throw new Error('Response lost'); },
    load: async () => detail({ source_questions: b, source_revision: revB }),
  });
  controller.setMode('file');
  controller.selectFiles([{ name: 'đề.pdf' }]);
  await controller.submit();
  assert(!controller.canConfirm());
  await controller.reload();
  assert(controller.canConfirm());
  assert.equal(controller.getSnapshot().detail.source_revision, revB);
  assert.equal(controller.getSnapshot().sourceFromPdf, true);
});

test('PDF timeout trước ghi được báo rõ và cho thử lại chủ động', async () => {
  let stored = null;
  const { controller } = confirmationFixture({
    pdfIntentStore: {
      read: () => stored,
      save: (value) => { stored = value; },
      clear: () => { stored = null; },
    },
    newPdfOperationId: () => firstKey,
    reconcilePdfIngest: async () => assert.fail('Known prewrite failure'),
    ingestFile: async () => {
      throw { response: { status: 504, data: { detail: {
        code: 'PDF_EXTRACTION_TIMEOUT', operation_id: firstKey, phase: 'extraction', source_write: 'not_started',
      } } } };
    },
  });
  controller.setMode('file');
  controller.selectFiles([{ name: 'đề.pdf' }]);
  await controller.submit();
  assert.equal(stored, null);
  assert(controller.canSubmit());
  assert.equal(controller.getSnapshot().detail.source_questions, a);
  assert.match(controller.getSnapshot().error, /Quá thời gian đọc PDF/);
});

for (const operationId of [firstKey, secondKey]) {
  const matches = operationId === firstKey;
  test(`PDF lỗi tiền kiểm DB với mã ${matches ? 'đúng mở nhập văn bản' : 'khác giữ yêu cầu đối soát'}`, async () => {
    let stored = null;
    const { controller, writes } = confirmationFixture({
      pdfIntentStore: {
        read: () => stored,
        save: (value) => { stored = value; },
        clear: () => { stored = null; },
      },
      newPdfOperationId: () => firstKey,
      reconcilePdfIngest: async () => assert.fail('No automatic reconciliation'),
      ingestFile: async () => {
        throw { response: { status: 503, data: { detail: {
          code: 'PDF_SERVICE_UNAVAILABLE', operation_id: operationId, phase: 'upload',
          source_write: 'not_started',
        } } } };
      },
      load: async () => detail({ source_questions: b, source_revision: revB }),
    });
    controller.setMode('file');
    controller.selectFiles([{ name: 'đề.pdf' }]);
    await controller.submit();
    assert.equal(controller.getSnapshot().detail.source_questions, a);
    assert.equal(controller.getSnapshot().detail.source_revision, revA);
    assert.equal(stored?.operationId ?? null, matches ? null : firstKey);
    controller.setMode('text');
    controller.setText('Đề thay thế');
    await controller.submit();
    assert.equal(writes.length, matches ? 1 : 0);
    assert.equal(controller.getSnapshot().detail.source_revision, matches ? revB : revA);
  });
}

test('sau nạp chỉ thay câu và revision khi GET hợp lệ; GET lỗi giữ A và khóa confirm', async () => {
  let read = async () => { throw new Error('Offline'); };
  const { controller, writes } = confirmationFixture({ load: () => read() });
  assert(controller.canConfirm());
  await controller.submit();
  assert.equal(writes.length, 1);
  assert.equal(controller.getSnapshot().detail.source_questions, a);
  assert(!controller.canConfirm());
  assert.match(controller.getSnapshot().error, /Đã nạp/);
  read = async () => detail({ source_questions: b, source_revision: revB });
  await controller.reload();
  assert.equal(controller.getSnapshot().detail.source_questions, b);
  assert.equal(controller.getSnapshot().detail.source_revision, revB);
  assert(controller.canConfirm());
});

test('hai nút ghi loại trừ nhau trước cả khi React render lại', async () => {
  const pending = deferred();
  let calls = 0;
  const { controller, memory, writes } = confirmationFixture({ confirmSource: () => {
    calls++;
    return pending.promise;
  } });
  const confirming = controller.confirm();
  assert.deepEqual(memory.intent, { sourceRevision: revA, idempotencyKey: firstKey });
  await controller.confirm();
  await controller.submit();
  assert.equal(calls, 1);
  assert.equal(writes.length, 0);
  pending.resolve();
  await confirming;
  assert.equal(memory.intent, null);
  assert(!controller.canSubmit());
  const ingest = deferred();
  const duringIngest = confirmationFixture({ ingestText: () => ingest.promise });
  const submitting = duringIngest.controller.submit();
  await duringIngest.controller.confirm();
  assert.equal(duringIngest.confirms.length, 0);
  ingest.resolve({ session_id: 'session-a', source_revision: revB, questions: b });
  await submitting;
});

test('mất response, F5 đọc trạng thái và chỉ retry cùng key khi người dùng bấm', async () => {
  const first = confirmationFixture({ confirmSource: async () => { throw new Error('Lost response'); } });
  await first.controller.confirm();
  assert(!first.controller.canConfirm());
  assert(!first.controller.canSubmit());
  const restarted = confirmationFixture({}, first.memory);
  await restarted.controller.restoreConfirmation();
  assert.deepEqual(restarted.confirms, []);
  assert(restarted.controller.canConfirm());
  assert(!restarted.controller.canSubmit());
  await restarted.controller.confirm();
  assert.equal(restarted.confirms[0][1].idempotencyKey, firstKey);
  assert.equal(restarted.confirms[0][1].sourceRevision, revA);
  assert.equal(first.memory.intent, null);
});

test('artifact xuất hiện giữa hai lần đọc, chỉ ghi nhận blueprinted và xóa intent khi GET phiên xác nhận đã commit', async () => {
  let reads = 0;
  const { controller, navigations, confirms, memory } = confirmationFixture({
    load: async () => detail({ source_revision: revA, status: ++reads === 1 ? 'draft' : 'blueprinted' }),
    readArtifacts: async () => ({ ready: false, canonical_status: 'pending' }),
  }, { intent: { sourceRevision: revA, idempotencyKey: firstKey } });
  await controller.restoreConfirmation();
  assert.equal(reads, 2);
  assert.deepEqual(navigations, []);
  assert.deepEqual(confirms, []);
  assert.equal(memory.intent, null);
  assert.equal(controller.getSnapshot().canonicalStatus, 'pending');
  assert.equal(controller.getSnapshot().canonicalReady, false);
});

test('409 tải lại bản B, cần click mới và dùng key mới; 422 confirm giữ preview/nháp', async () => {
  const attempts = [];
  const { controller, memory } = confirmationFixture({
    load: async () => detail({ source_questions: b, source_revision: revB }),
    confirmSource: async (id, input) => {
      attempts.push(input);
      throw httpError(attempts.length === 1 ? 409 : 422);
    },
  });
  await controller.confirm();
  assert.equal(attempts.length, 1);
  assert.equal(controller.getSnapshot().detail.source_questions, b);
  assert.match(controller.getSnapshot().confirmationError, /xác nhận lại/);
  await controller.confirm();
  assert.equal(attempts[1].sourceRevision, revB);
  assert.equal(attempts[1].idempotencyKey, secondKey);
  assert.equal(controller.getSnapshot().cause, null);
  assert.equal(memory.intent, null);
});

test('storage lỗi không POST; phản hồi muộn sau đổi tài khoản không điều hướng', async () => {
  const blocked = confirmationFixture({ confirmationStore: { read: () => null, save: () => { throw new Error('Denied'); } } });
  await blocked.controller.confirm();
  assert.deepEqual(blocked.confirms, []);
  assert.match(blocked.controller.getSnapshot().confirmationError, /lưu/);
  let current = true;
  const pending = deferred();
  const active = confirmationFixture({ confirmSource: () => pending.promise, isCurrent: () => current });
  const submitting = active.controller.confirm();
  current = false;
  active.controller.dispose();
  pending.resolve();
  await submitting;
  assert.deepEqual(active.navigations, []);
  assert.equal(active.memory.intent.idempotencyKey, firstKey);
});

test('GET sau 409 lỗi không mở nút ghi; đọc lại rồi cần một xác nhận mới', async () => {
  let readable = false;
  const keys = [];
  const { controller, memory } = confirmationFixture({
    load: async () => {
      if (!readable) throw new Error('Offline');
      return detail({ source_revision: revB, source_questions: b });
    },
    confirmSource: async (_id, input) => {
      keys.push(input.idempotencyKey);
      if (keys.length === 1) throw httpError(409);
    },
  });
  await controller.confirm();
  assert(!controller.canConfirm());
  assert(!controller.canSubmit());
  assert.equal(memory.intent.idempotencyKey, firstKey);
  readable = true;
  await controller.reload();
  assert.equal(memory.intent, null);
  assert.deepEqual(keys, [firstKey]);
  assert.match(controller.getSnapshot().confirmationError, /xác nhận lại/);
  await controller.confirm();
  assert.deepEqual(keys, [firstKey, secondKey]);
});

test('khởi tạo/sửa input không gọi API hoặc xóa nguồn; success thay cùng snapshot nguồn', async () => {
  const { controller, writes, reads } = fixture();
  assert.equal(controller.getSnapshot().detail.source_questions, a);
  controller.setText('Nguồn B');
  assert.deepEqual([writes.length, reads.length], [0, 0]);
  assert.equal(controller.getSnapshot().detail.source_questions, a);
  await controller.submit();
  assert.equal(writes[0][0], 'session-a');
  assert.equal(writes[0][1], 'Nguồn B');
  assert(writes[0][2].signal instanceof AbortSignal);
  assert.equal(writes[0][2].sourceRevision, revA);
  assert.equal(controller.getSnapshot().detail.source_questions, b);
  assert.equal(controller.getSnapshot().text, 'Nguồn B');
  assert.match(controller.getSnapshot().message, /1 câu/);
  assert.equal(a[0].raw_content, 'Nguồn A');
});

test('validation trước POST, giữ cause và cho sửa input', async () => {
  const cause = Object.assign(new Error('Thiếu nội dung'), { code: 'ERR_INGEST_INPUT' });
  const { controller, writes } = fixture({ validateText: () => { throw cause; } });
  await controller.submit();
  assert.equal(writes.length, 0);
  assert.equal(controller.getSnapshot().cause, cause);
  assert.equal(controller.getSnapshot().uncertain, false);
  controller.setText('Nội dung mới');
  assert.equal(controller.getSnapshot().error, '');
});

test('khóa đồng bộ hai POST, sửa input/GET khi đang gửi; không xóa A trong pending', async () => {
  const pending = deferred();
  let calls = 0;
  const { controller, reads } = fixture({ ingestText: () => { calls++; return pending.promise; } });
  controller.setText('B');
  const operation = controller.submit();
  await controller.submit();
  await controller.reload();
  controller.setText('C');
  assert.equal(calls, 1);
  assert.equal(reads.length, 0);
  assert.equal(controller.getSnapshot().text, 'B');
  assert.equal(controller.getSnapshot().detail.source_questions, a);
  pending.resolve({ session_id: 'session-a', source_revision: revB, questions: b });
  await operation;
  assert.equal(controller.getSnapshot().phase, 'idle');
});

for (const status of [400, 422, 429]) {
  test(`HTTP${status} giữ nguồn A/input/cause, chỉ gửi lại khi người dùng chủ động`, async () => {
    const cause = httpError(status);
    let calls = 0;
    const { controller } = fixture({ ingestText: async () => {
      calls++; if (calls === 1) throw cause;
      return { session_id: 'session-a', source_revision: revB, questions: b };
    } });
    controller.setText('B');
    await controller.submit();
    assert.equal(calls, 1);
    assert.equal(controller.getSnapshot().detail.source_questions, a);
    assert.equal(controller.getSnapshot().text, 'B');
    assert.equal(controller.getSnapshot().cause, cause);
    assert(!controller.getSnapshot().error.includes('private'));
    assert(controller.canSubmit());
    await controller.submit();
    assert.equal(controller.getSnapshot().detail.source_questions, b);
  });
}

test('409 khóa gửi tới khi GET xác nhận lại draft; non-draft chỉ đọc, không navigate', async () => {
  let read = detail();
  const { controller } = fixture({ ingestText: async () => { throw httpError(409); }, load: async () => read });
  await controller.submit();
  assert(!controller.canSubmit());
  await controller.reload();
  assert(controller.canSubmit());
  read = detail({ status: 'blueprinted', source_questions: b });
  await controller.reload();
  assert(!controller.canSubmit());
  assert.equal(controller.getSnapshot().detail.status, 'blueprinted');
});

for (const status of [401, 403, 404]) {
  test(`HTTP${status} khóa nhập/ẩn nguồn tới khi đọc lại hợp lệ`, async () => {
    const { controller } = fixture({ ingestText: async () => { throw httpError(status); } });
    await controller.submit();
    assert(controller.getSnapshot().unavailable);
    assert(!controller.canSubmit());
    await controller.reload();
    assert.equal(controller.getSnapshot().unavailable, false);
  });
}

for (const cause of [new Error('Lost response'), httpError(408), httpError(500), httpError(504),
  { code: 'ERR_INGEST_RESPONSE', outcomeUncertain: true }]) {
  test(`kết quả chưa rõ (${cause.response?.status ?? cause.code ?? 'network'}): explicit fence settles before another write`, async () => {
    let writes = 0;
    let fences = 0;
    let fenceAvailable = false;
    const { controller, reads } = fixture({ ingestText: async () => { writes++; throw cause; },
      reconcileSourceWrite: async (id, expected, config) => {
        fences++;
        assert.equal(id, 'session-a');
        assert.equal(expected, revA);
        assert(config.signal instanceof AbortSignal);
        if (!fenceAvailable) throw httpError(503);
        return { session_id: id, source_revision: revB, status: 'draft', outcome: 'fenced', source_questions: b };
      } });
    await controller.submit();
    assert.equal(fences, 0, 'no automatic fence or mutation retry');
    await controller.reload();
    assert.equal(controller.getSnapshot().detail.source_questions, a);
    assert(controller.getSnapshot().uncertain);
    assert(!controller.canSubmit());
    await controller.submit();
    assert.equal(writes, 1);
    fenceAvailable = true;
    await controller.reload();
    assert.equal(fences, 2);
    assert.equal(reads.length, 0, 'unknown legacy write is settled by the fence, not a GET snapshot');
    assert.equal(controller.getSnapshot().detail.source_questions, b);
    assert.equal(controller.getSnapshot().uncertain, false);
    assert.equal(controller.getSnapshot().sourceWritePending, false);
    assert.equal(controller.getSnapshot().isInputDirty, true, 'fence is not replacement evidence');
    assert(controller.canSubmit());
  });
}

test('GET sai phiên/lỗi không ghi đè A hoặc mở khóa gửi; retry chủ động lấy B', async () => {
  let next = { ...detail(), id: 'foreign' };
  const { controller } = fixture({ load: async () => next });
  await controller.reload();
  assert.equal(controller.getSnapshot().detail.source_questions, a);
  assert(!controller.canSubmit());
  next = detail({ source_questions: b });
  await controller.reload();
  assert.equal(controller.getSnapshot().detail.source_questions, b);
  assert(controller.canSubmit());
});

test('response POST sai phiên cũng là uncertain, không đưa nguồn khác vào preview', async () => {
  const { controller } = fixture({ ingestText: async () => ({ session_id: 'foreign', questions: b }) });
  await controller.submit();
  assert.equal(controller.getSnapshot().detail.source_questions, a);
  assert(controller.getSnapshot().uncertain);
});

test('hủy POST giữ A và khóa gửi lại, phản hồi muộn không đổi state', async () => {
  const pending = deferred();
  let signal;
  const { controller } = fixture({ ingestText: (id, text, config) => { signal = config.signal; return pending.promise; } });
  const operation = controller.submit();
  controller.cancelRequest();
  assert(signal.aborted);
  const canceled = controller.getSnapshot();
  pending.resolve({ session_id: 'session-a', source_revision: revB, questions: b });
  await operation;
  assert.equal(controller.getSnapshot(), canceled);
  assert(controller.getSnapshot().uncertain);
});

test('GET cũ bị hủy không ghi đè POST mới, GET pending cũng chặn gửi', async () => {
  const pending = deferred();
  let reads = 0;
  const { controller, writes } = fixture({ load: () => ++reads === 1 ? pending.promise : detail({ source_questions: b, source_revision: revB }) });
  const reading = controller.reload();
  await controller.submit();
  assert.equal(writes.length, 0);
  controller.cancelRequest();
  await controller.submit();
  pending.resolve(detail());
  await reading;
  assert.equal(controller.getSnapshot().detail.source_questions, b);
});

for (const kind of ['load', 'ingestText']) {
  test(`${kind}: dispose/account đổi bỏ kết quả cũ và chặn tác vụ tiếp`, async () => {
    for (const dispose of [false, true]) {
      const pending = deferred();
      let current = true;
      const { controller } = fixture({ [kind]: () => pending.promise, isCurrent: () => current });
      const operation = kind === 'load' ? controller.reload() : controller.submit();
      const snapshot = controller.getSnapshot();
      if (dispose) controller.dispose();
      else current = false;
      pending.resolve(kind === 'load' ? detail({ source_questions: b }) : { session_id: 'session-a', source_revision: revB, questions: b });
      await operation;
      assert.equal(controller.getSnapshot(), snapshot);
      if (!current) assert(!controller.canSubmit());
    }
  });
}

test('nguồn non-draft ban đầu không gửi POST', async () => {
  const { controller, writes } = fixture({ initialDetail: detail({ status: 'approved' }) });
  await controller.submit();
  assert.equal(writes.length, 0);
});

const file = new File(['Câu 1: Giải 3x-5=10.'], 'đại số.md');

test('file: chọn/đổi cách nhập không POST, giữ text và nguồn; chỉ submit mới gửi file', async () => {
  const { controller, writes } = fixture();
  controller.setText('Văn bản chưa gửi');
  controller.setMode('file');
  controller.selectFiles([file]);
  controller.setMode('text');
  controller.setMode('file');
  assert.equal(controller.getSnapshot().text, 'Văn bản chưa gửi');
  assert.equal(controller.getSnapshot().detail.source_questions, a);
  assert.equal(writes.length, 0);
  await controller.submit();
  assert.equal(writes[0][1], file);
  assert.equal(typeof writes[0][2].onUploadProgress, 'function');
  assert.equal(controller.getSnapshot().detail.source_questions, b);
  assert.equal(controller.getSnapshot().upload, null);
});

test('file: thiếu/chọn nhiều file chặn gửi, bỏ file cũ; chọn lại cùng file và bỏ chọn được', async () => {
  const { controller, writes } = fixture();
  controller.setMode('file');
  await controller.submit();
  assert.equal(controller.getSnapshot().cause.code, 'ERR_INGEST_INPUT');
  controller.selectFiles([file]);
  controller.selectFiles([file, file]);
  assert.equal(controller.getSnapshot().file, null);
  assert.match(controller.getSnapshot().error, /đúng một/);
  await controller.submit();
  assert.equal(writes.length, 0);
  controller.selectFiles([file]);
  controller.clearFile();
  controller.selectFiles([file]);
  assert.equal(controller.getSnapshot().error, '');
  assert.equal(controller.getSnapshot().file, file);
});

test('file: tiến độ không total/total0 là chưa xác định;100% vẫn pending, không thay nguồn hoặc cho gửi tiếp', async () => {
  const pending = deferred();
  let config;
  const { controller } = fixture({ ingestFile: (id, input, options) => { config = options; return pending.promise; } });
  controller.setMode('file');
  controller.selectFiles([file]);
  const operation = controller.submit();
  for (const total of [undefined, 0, NaN, Infinity]) {
    config.onUploadProgress({ loaded: 5, total });
    assert.equal(controller.getSnapshot().upload.total, null);
    assert.equal(controller.getSnapshot().upload.complete, false);
  }
  config.onUploadProgress({ loaded: 5, total: 10 });
  assert.deepEqual(controller.getSnapshot().upload, { loaded: 5, total: 10, complete: false });
  controller.selectFiles([new File(['x'], 'khác.md')]);
  controller.setMode('text');
  controller.clearFile();
  assert.equal(controller.getSnapshot().file, file);
  assert.equal(controller.getSnapshot().mode, 'file');
  config.onUploadProgress({ loaded: 10, total: 10 });
  const complete = controller.getSnapshot();
  assert.equal(complete.phase, 'submitting');
  assert.equal(complete.detail.source_questions, a);
  assert(!controller.canSubmit());
  config.onUploadProgress({ loaded: 2 });
  assert.equal(controller.getSnapshot(), complete);
  pending.resolve({ session_id: 'session-a', source_revision: revB, questions: b });
  await operation;
  const saved = controller.getSnapshot();
  config.onUploadProgress({ loaded: 3, total: 10 });
  assert.equal(controller.getSnapshot(), saved);
});

test('file:422 giữ file/text/nguồn A và raw cause, sửa file rồi chủ động nạp lại', async () => {
  const cause = httpError(422);
  let attempts = 0;
  const { controller } = fixture({ ingestFile: async () => {
    if (++attempts === 1) throw cause;
    return { session_id: 'session-a', source_revision: revB, questions: b };
  } });
  controller.setText('text riêng');
  controller.setMode('file');
  controller.selectFiles([file]);
  await controller.submit();
  assert.equal(controller.getSnapshot().file, file);
  assert.equal(controller.getSnapshot().text, 'text riêng');
  assert.equal(controller.getSnapshot().cause, cause);
  assert.equal(controller.getSnapshot().detail.source_questions, a);
  controller.selectFiles([file]);
  await controller.submit();
  assert.equal(attempts, 2);
  assert.equal(controller.getSnapshot().detail.source_questions, b);
});

test('file: cancel sau upload khóa uncertain; chọn file/đổi cách nhập/GET không xóa cảnh báo hay mở khóa', async () => {
  const pending = deferred();
  let config;
  const { controller } = fixture({ ingestFile: (id, input, options) => { config = options; return pending.promise; },
    reconcileSourceWrite: async () => { throw httpError(503); } });
  controller.setMode('file');
  controller.selectFiles([file]);
  const operation = controller.submit();
  config.onUploadProgress({ loaded: 10, total: 10 });
  controller.cancelRequest();
  assert(config.signal.aborted);
  controller.selectFiles([file]);
  controller.selectFiles([]);
  controller.setMode('text');
  await controller.reload();
  const snapshot = controller.getSnapshot();
  assert(snapshot.uncertain);
  assert.match(snapshot.error, /Chưa đối soát được kết quả ghi/);
  assert(!controller.canSubmit());
  config.onUploadProgress({ loaded: 4, total: 10 });
  pending.resolve({ session_id: 'session-a', source_revision: revB, questions: a });
  await operation;
  assert.equal(controller.getSnapshot(), snapshot);
});

for (const boundary of ['dispose', 'account']) {
  test(`file: ${boundary} bỏ cả progress và response muộn`, async () => {
    const pending = deferred();
    let config;
    let current = true;
    const { controller } = fixture({ isCurrent: () => current,
      ingestFile: (id, input, options) => { config = options; return pending.promise; } });
    controller.setMode('file');
    controller.selectFiles([file]);
    const operation = controller.submit();
    const snapshot = controller.getSnapshot();
    if (boundary === 'dispose') controller.dispose();
    else current = false;
    config.onUploadProgress({ loaded: 10, total: 10 });
    pending.resolve({ session_id: 'session-a', source_revision: revB, questions: b });
    await operation;
    assert.equal(controller.getSnapshot(), snapshot);
  });
}

test('Issue 44: Confirm thành công với canonical_status=pending → vẫn ở Stage 1, không tự chuyển Stage 2', async () => {
  const { controller, navigations, confirms } = confirmationFixture({
    confirmSource: async (...args) => {
      confirms.push(args);
      return { session_id: 'session-a', confirmation_id: firstKey, status: 'blueprinted', canonical_status: 'pending' };
    },
  });
  await controller.confirm();
  assert.equal(confirms.length, 1);
  assert.deepEqual(navigations, [], 'Không được tự chuyển Stage 2 khi canonical_status là pending');
  const snap = controller.getSnapshot();
  assert.equal(snap.detail.status, 'blueprinted');
  assert.equal(snap.canonicalStatus, 'pending');
  assert.equal(snap.canonicalReady, false);
});

test('Issue 44: checkCanonicalStatus cập nhật running/ready và chỉ cho phép tiếp tục khi ready=true', async () => {
  let artifactState = { session_id: 'session-a', ready: false, canonical_status: 'running', supported_modes: null };
  const { controller, navigations } = confirmationFixture({
    initialDetail: detail({ status: 'blueprinted', source_revision: revA }),
    readArtifacts: async () => artifactState,
  });
  await controller.checkCanonicalStatus();
  assert.equal(controller.getSnapshot().canonicalStatus, 'running');
  assert.equal(controller.getSnapshot().canonicalReady, false);
  controller.proceedToStage2();
  assert.deepEqual(navigations, [], 'running không được chuyển Stage 2');

  artifactState = { session_id: 'session-a', ready: true, canonical_status: 'ready', supported_modes: [] };
  await controller.checkCanonicalStatus();
  assert.equal(controller.getSnapshot().canonicalStatus, 'ready');
  assert.equal(controller.getSnapshot().canonicalReady, true);
  controller.proceedToStage2();
  assert.deepEqual(navigations, ['session-a'], 'ready=true chuyển được Stage 2');
});

test('Issue 44: failed hiển thị lỗi và retryCanonical gọi retry rồi đọc lại trạng thái', async () => {
  let retryCalls = 0;
  let artifactState = { session_id: 'session-a', ready: false, canonical_status: 'failed', supported_modes: null };
  const { controller } = confirmationFixture({
    initialDetail: detail({ status: 'blueprinted', source_revision: revA }),
    readArtifacts: async () => artifactState,
    retryArtifacts: async () => {
      retryCalls++;
      artifactState = { session_id: 'session-a', ready: false, canonical_status: 'running', supported_modes: null };
      return { session_id: 'session-a', ready: false, canonical_status: 'running' };
    },
  });
  await controller.checkCanonicalStatus();
  assert.equal(controller.getSnapshot().canonicalStatus, 'failed');
  assert.equal(controller.getSnapshot().canonicalReady, false);

  await controller.retryCanonical();
  assert.equal(retryCalls, 1);
  assert.equal(controller.getSnapshot().canonicalStatus, 'running');
  assert.equal(controller.getSnapshot().canonicalReady, false);
});

test('Issue 44: F5 với session đã confirm nhưng chưa ready trở về Stage 1 read-only', async () => {
  const { controller, navigations } = confirmationFixture({
    initialDetail: detail({ status: 'blueprinted', source_revision: revA }),
    readArtifacts: async () => ({ session_id: 'session-a', ready: false, canonical_status: 'pending', supported_modes: null }),
  });
  assert(!controller.canSubmit(), 'Không thể nạp đề mới sau khi đã confirm');
  assert(!controller.canConfirm(), 'Không thể xác nhận lại sau khi đã confirm');
  await controller.restoreConfirmation();
  assert.deepEqual(navigations, []);
  assert.equal(controller.getSnapshot().canonicalStatus, 'pending');
});

test('Issue 44: Đổi account khi request confirm còn pending không được điều hướng', async () => {
  const pending = deferred();
  let current = true;
  const { controller, navigations } = confirmationFixture({
    isCurrent: () => current,
    confirmSource: () => pending.promise,
  });
  const operation = controller.confirm();
  current = false;
  pending.resolve({ session_id: 'session-a', confirmation_id: firstKey, status: 'blueprinted', canonical_status: 'ready' });
  await operation;
  assert.deepEqual(navigations, []);
});

test('Phillip F03: recoverConfirmationStorage with failed status gets authoritative status and never labels pending', async () => {
  let stored = null;
  const store = {
    read: () => {
      if (!stored) throw Object.assign(new Error('Corrupt'), { code: 'ERR_CONFIRM_STORAGE_CORRUPT' });
      return stored;
    },
    save: (v) => { stored = v; },
    clear: () => { stored = null; },
  };
  const { controller } = confirmationFixture({
    initialDetail: detail({ status: 'draft', source_revision: revA }),
    load: async () => detail({ status: 'blueprinted', source_revision: revA }),
    readArtifacts: async () => ({ session_id: 'session-a', ready: false, canonical_status: 'failed' }),
    confirmationStore: store,
  });
  // Storage was blocked during init because stored is null
  assert(controller.canRecoverStorage());
  stored = { kind: 'intent', sourceRevision: revA, idempotencyKey: firstKey };
  await controller.recoverConfirmationStorage();
  assert.equal(controller.getSnapshot().detail.status, 'blueprinted');
  assert.equal(controller.getSnapshot().canonicalStatus, 'failed', 'Must not label pending when backend is failed');
  assert.equal(controller.getSnapshot().canonicalReady, false);
});

test('Phillip F03: submit after ingest returns blueprinted with failed status reads authoritative canonical status', async () => {
  const { controller } = confirmationFixture({
    initialDetail: detail({ status: 'draft', source_revision: revA }),
    ingestText: async () => ({ session_id: 'session-a', source_revision: revB, questions: b }),
    load: async () => detail({ status: 'blueprinted', source_revision: revB }),
    readArtifacts: async () => ({ session_id: 'session-a', ready: false, canonical_status: 'failed' }),
  });
  controller.setMode('text');
  controller.setText('Câu 1: 1+1=?\nA. 2\nB. 3\nC. 4\nD. 5\nĐáp án: A');
  await controller.submit();
  assert.equal(controller.getSnapshot().detail.status, 'blueprinted');
  assert.equal(controller.getSnapshot().canonicalStatus, 'failed', 'Submit must not label pending when backend is failed');
  assert.equal(controller.getSnapshot().canonicalReady, false);
});

test('Phillip F03: recoverConfirmationStorage with running status displays running, not pending', async () => {
  let stored = null;
  const store = {
    read: () => {
      if (!stored) throw Object.assign(new Error('Corrupt'), { code: 'ERR_CONFIRM_STORAGE_CORRUPT' });
      return stored;
    },
    save: (v) => { stored = v; },
    clear: () => { stored = null; },
  };
  const { controller } = confirmationFixture({
    initialDetail: detail({ status: 'draft', source_revision: revA }),
    load: async () => detail({ status: 'blueprinted', source_revision: revA }),
    readArtifacts: async () => ({ session_id: 'session-a', ready: false, canonical_status: 'running' }),
    confirmationStore: store,
  });
  assert(controller.canRecoverStorage());
  stored = { kind: 'intent', sourceRevision: revA, idempotencyKey: firstKey };
  await controller.recoverConfirmationStorage();
  assert.equal(controller.getSnapshot().canonicalStatus, 'running', 'Must show running, not pending');
  assert.equal(controller.getSnapshot().canonicalReady, false);
});

test('Phillip F03: recovery when canonical GET fails shows uncertainty error, not pending or false readiness', async () => {
  const { controller } = confirmationFixture({
    initialDetail: detail({ status: 'blueprinted', source_revision: revA }),
    load: async () => detail({ status: 'blueprinted', source_revision: revA }),
    readArtifacts: async () => { throw new Error('Network error'); },
  });
  await controller.reload();
  assert.equal(controller.getSnapshot().detail.status, 'blueprinted');
  assert.equal(controller.getSnapshot().canonicalStatus, null, 'Must be null when GET fails');
  assert.equal(controller.getSnapshot().canonicalReady, false);
  assert.match(controller.getSnapshot().canonicalError, /Không xác định được trạng thái Blueprint/);
});

test('F91-R06: accepted retry survives stale failed polls before running and ready', async () => {
  let retryCalls = 0;
  let artifactState = { session_id: 'session-a', ready: false, canonical_status: 'failed' };
  const { controller } = confirmationFixture({
    initialDetail: detail({ status: 'blueprinted', source_revision: revA }),
    readArtifacts: async () => artifactState,
    retryArtifacts: async () => {
      retryCalls++;
      // Backend returns 202, but background task hasn't changed status yet
      return { session_id: 'session-a', status: 'accepted' };
    },
  });
  await controller.checkCanonicalStatus();
  assert.equal(controller.getSnapshot().canonicalStatus, 'failed');
  assert.equal(controller.getSnapshot().retryAccepted, false);

  await controller.retryCanonical();
  assert.equal(retryCalls, 1);
  assert.equal(controller.getSnapshot().retryAccepted, true, 'retryAccepted must be true after 202');
  assert.equal(controller.getSnapshot().canonicalError, '', 'Must not report error when retry was accepted');

  for (let cycle = 1; cycle <= 2; cycle++) {
    await controller.checkCanonicalStatus();
    assert.equal(controller.getSnapshot().canonicalStatus, 'failed');
    assert.equal(controller.getSnapshot().retryAccepted, true, `Keep waiting on failed poll ${cycle}`);
    assert.equal(controller.getSnapshot().retryPendingCycles, cycle);
    await controller.retryCanonical();
  }
  assert.equal(retryCalls, 1);

  artifactState = { session_id: 'session-a', ready: false, canonical_status: 'running' };
  await controller.checkCanonicalStatus();
  assert.equal(controller.getSnapshot().canonicalStatus, 'running');
  assert.equal(controller.getSnapshot().retryAccepted, false, 'Cleared on running');
  assert.equal(controller.getSnapshot().retryPendingCycles, 0);
  assert.equal(controller.getSnapshot().canonicalReady, false);

  artifactState = { session_id: 'session-a', ready: true, canonical_status: 'ready' };
  await controller.checkCanonicalStatus();
  assert.equal(controller.getSnapshot().canonicalReady, true);
});

for (const responseLost of [false, true]) {
  const retryFlag = responseLost ? 'retryOutcomeUnknown' : 'retryAccepted';
  test(`F91-R06: ${retryFlag} becomes unresolved after elapsed observation window`, async () => {
    let posts = 0;
    let clock = 0;
    let status = 'failed';
    const { controller } = confirmationFixture({
      initialDetail: detail({ status: 'blueprinted', source_revision: revA }),
      readArtifacts: async () => ({ session_id: 'session-a', canonical_status: status, ready: false }),
      now: () => clock,
      retryArtifacts: async () => {
        posts++;
        if (responseLost) throw new Error('Retry response lost');
        return { session_id: 'session-a', canonical_status: 'failed', ready: false };
      },
    });

    await controller.checkCanonicalStatus();
    await controller.retryCanonical();
    assert.equal(controller.getSnapshot()[retryFlag], true);
    assert.equal(controller.getSnapshot().retryPendingCycles, 0);

    for (let cycle = 1; cycle <= 5; cycle++) {
      status = responseLost && cycle % 2 === 0 ? 'pending' : 'failed';
      await controller.checkCanonicalStatus();
      assert.equal(controller.getSnapshot()[retryFlag], true, `Keep waiting on ${status} poll ${cycle}`);
      assert.equal(controller.getSnapshot().retryPendingCycles, cycle);
      await controller.retryCanonical();
    }

    clock = 30_000;
    await controller.checkCanonicalStatus();
    assert.equal(controller.getSnapshot().retryUnresolved, true);
    assert.match(controller.getSnapshot().canonicalError, /Chưa xác định/);
    assert.equal(controller.getSnapshot().retryAccepted, false);
    assert.equal(controller.getSnapshot().retryOutcomeUnknown, false);
    assert.equal(controller.getSnapshot().retryPendingCycles, 0);
    assert.equal(posts, 1);
    await controller.retryCanonical();
    assert.equal(posts, 2);
  });
}

test('INT-03: POST retry succeeds but subsequent GET throws 503 -> preserves accepted state and reports status check error', async () => {
  let readAttempts = 0;
  const { controller } = confirmationFixture({
    initialDetail: detail({ status: 'blueprinted', source_revision: revA }),
    readArtifacts: async () => {
      readAttempts++;
      if (readAttempts === 1) return { session_id: 'session-a', ready: false, canonical_status: 'failed' };
      throw Object.assign(new Error('Service Unavailable'), { response: { status: 503 } });
    },
    retryArtifacts: async () => ({ session_id: 'session-a' }),
  });
  await controller.checkCanonicalStatus();
  await controller.retryCanonical();
  assert.equal(controller.getSnapshot().retryAccepted, true);
  assert.match(controller.getSnapshot().canonicalError, /Đã tiếp nhận yêu cầu tạo lại nhưng chưa đọc được trạng thái/);
});

test('F91-R01: HTTP rejection leaves retry available without outcome-unknown polling', async () => {
  let reads = 0;
  const { controller } = confirmationFixture({
    initialDetail: detail({ status: 'blueprinted', source_revision: revA }),
    readArtifacts: async () => {
      reads++;
      return { session_id: 'session-a', ready: false, canonical_status: 'pending' };
    },
    retryArtifacts: async () => {
      throw Object.assign(new Error('Service Unavailable'), { response: { status: 503 } });
    },
  });
  await controller.checkCanonicalStatus();
  await controller.retryCanonical();
  assert.equal(reads, 1);
  assert.equal(controller.getSnapshot().canonicalStatus, 'pending');
  assert.equal(controller.getSnapshot().retryAccepted, false);
  assert.equal(controller.getSnapshot().retryOutcomeUnknown, false);
  assert.match(controller.getSnapshot().canonicalError, /Không thể thử lại tạo Blueprint/);
});

test('F91-03 / S87-E: POST retry gặp network error nhưng server-side đã running -> tự động phục hồi qua read-only GET', async () => {
  const { controller } = confirmationFixture({
    initialDetail: detail({ status: 'blueprinted', source_revision: revA }),
    readArtifacts: async () => ({ session_id: 'session-a', ready: false, canonical_status: 'running', supported_modes: null }),
    retryArtifacts: async () => {
      throw new Error('Network Timeout on POST retry');
    },
  });
  await controller.retryCanonical();
  assert.equal(controller.getSnapshot().canonicalStatus, 'running');
  assert.equal(controller.getSnapshot().canonicalError, '');
  assert.equal(controller.getSnapshot().retryAccepted, false);
});

test('F91-R01: timed-out retry stays hidden through pending polls, then running and ready reconcile', async () => {
  let status = 'pending';
  let posts = 0;
  const { controller } = confirmationFixture({
    initialDetail: detail({ status: 'blueprinted', source_revision: revA }),
    retryArtifacts: async () => {
      posts++;
      throw new Error('POST retry timed out');
    },
    readArtifacts: async () => ({
      canonical_status: status,
      ready: status === 'ready',
      completed_count: status === 'ready' ? 3 : 0,
      total_questions: 3,
      supported_modes: status === 'ready' ? ['NUMERICAL'] : null,
    }),
  });

  await controller.checkCanonicalStatus();
  await controller.retryCanonical();
  assert.equal(controller.getSnapshot().canonicalStatus, 'pending');
  assert.equal(controller.getSnapshot().retryAccepted, false);
  assert.equal(controller.getSnapshot().retryOutcomeUnknown, true);
  assert.equal(controller.getSnapshot().canonicalError, '');
  for (let cycle = 1; cycle <= 4; cycle++) {
    await controller.checkCanonicalStatus();
    assert.equal(controller.getSnapshot().retryOutcomeUnknown, true);
    await controller.retryCanonical();
  }
  assert.equal(posts, 1);

  status = 'running';
  await controller.checkCanonicalStatus();
  assert.equal(controller.getSnapshot().canonicalStatus, 'running');
  assert.equal(controller.getSnapshot().retryOutcomeUnknown, false);
  status = 'ready';
  await controller.checkCanonicalStatus();
  assert.equal(controller.getSnapshot().canonicalReady, true);
  assert.deepEqual(controller.getSnapshot().detail.blueprint_summary.supported_modes, ['NUMERICAL']);
});

test('FIX-04: timed-out retry becomes recoverable after elapsed observation window', async () => {
  let posts = 0;
  let clock = 0;
  const { controller } = confirmationFixture({
    initialDetail: detail({ status: 'blueprinted', source_revision: revA }),
    now: () => clock,
    retryArtifacts: async () => {
      posts++;
      throw new Error('POST retry timed out');
    },
    readArtifacts: async () => ({ canonical_status: 'pending', ready: false }),
  });

  await controller.checkCanonicalStatus();
  await controller.retryCanonical();
  for (let cycle = 1; cycle <= 5; cycle++) {
    await controller.checkCanonicalStatus();
    assert.equal(controller.getSnapshot().retryOutcomeUnknown, true);
  }
  clock = 30_000;
  await controller.checkCanonicalStatus();
  assert.equal(controller.getSnapshot().retryUnresolved, true);
  assert.equal(controller.getSnapshot().retryOutcomeUnknown, false);
  assert.equal(controller.getSnapshot().canonicalStatus, 'pending');
  await controller.retryCanonical();
  assert.equal(posts, 2);
});

test('F91-03 / S87-A: Retry khi pending -> 3-5 lần GET tiếp vẫn pending: retryAccepted vẫn giữ true, không reset về false ngay', async () => {
  let retryPosts = 0;
  const { controller } = confirmationFixture({
    initialDetail: detail({ status: 'blueprinted', source_revision: revA }),
    readArtifacts: async () => ({ session_id: 'session-a', ready: false, canonical_status: 'pending', supported_modes: null }),
    retryArtifacts: async () => {
      retryPosts++;
      return { session_id: 'session-a', ready: false, canonical_status: 'pending', supported_modes: null };
    },
  });

  await controller.checkCanonicalStatus();
  assert.equal(controller.getSnapshot().canonicalStatus, 'pending');

  await controller.retryCanonical();
  assert.equal(retryPosts, 1);
  assert.equal(controller.getSnapshot().retryAccepted, true);

  // 4 lần GET polling tiếp theo vẫn pending
  for (let i = 1; i <= 4; i++) {
    await controller.checkCanonicalStatus();
    assert.equal(controller.getSnapshot().retryAccepted, true, `Vòng polling ${i} retryAccepted phải giữ true`);
    assert.equal(controller.getSnapshot().canonicalStatus, 'pending');
  }
  assert.equal(retryPosts, 1, 'Không được phát thêm POST retry nào trong lúc polling pending');
});

test('F91-03 / S87-B: Sau retry, polling GET running -> ready: retryAccepted false, canonicalReady true', async () => {
  let status = 'pending';
  let isReady = false;
  const { controller } = confirmationFixture({
    initialDetail: detail({ status: 'blueprinted', source_revision: revA }),
    readArtifacts: async () => ({
      session_id: 'session-a',
      ready: isReady,
      canonical_status: status,
      total_questions: 3,
      completed_count: isReady ? 3 : 1,
      supported_modes: isReady ? ['NUMERICAL'] : null,
    }),
    retryArtifacts: async () => {
      status = 'running';
      return { session_id: 'session-a', ready: false, canonical_status: 'running', supported_modes: null };
    },
  });

  await controller.checkCanonicalStatus();
  await controller.retryCanonical();
  assert.equal(controller.getSnapshot().canonicalStatus, 'running');

  // Chuyển sang ready
  status = 'ready';
  isReady = true;
  await controller.checkCanonicalStatus();
  assert.equal(controller.getSnapshot().canonicalStatus, 'ready');
  assert.equal(controller.getSnapshot().canonicalReady, true);
  assert.equal(controller.getSnapshot().retryAccepted, false);
});

test('F91-03 / S87-C: FIX-04: pending has an elapsed-time observation limit', async () => {
  let clock = 0;
  const { controller } = confirmationFixture({
    initialDetail: detail({ status: 'blueprinted', source_revision: revA }),
    readArtifacts: async () => ({ session_id: 'session-a', ready: false, canonical_status: 'pending', supported_modes: null }),
    now: () => clock,
    retryArtifacts: async () => ({ session_id: 'session-a', ready: false, canonical_status: 'pending', supported_modes: null }),
  });

  await controller.checkCanonicalStatus();
  await controller.retryCanonical();
  assert.equal(controller.getSnapshot().retryAccepted, true);

  // Polling 1 đến 5: retryAccepted vẫn true
  for (let i = 1; i <= 5; i++) {
    await controller.checkCanonicalStatus();
    assert.equal(controller.getSnapshot().retryAccepted, true, `Chu kỳ ${i} retryAccepted phải là true`);
  }

  clock = 30_000;
  // Elapsed observation limit allows recovery without claiming production failed.
  await controller.checkCanonicalStatus();
  assert.equal(controller.getSnapshot().retryAccepted, false, 'Chu kỳ 6 phải reset retryAccepted về false để cho phép thử lại');
});

test('INT-03: Double click retry while pending triggers only one POST', async () => {
  const pending = deferred();
  let retryCalls = 0;
  const { controller } = confirmationFixture({
    initialDetail: detail({ status: 'blueprinted', source_revision: revA }),
    readArtifacts: async () => ({ session_id: 'session-a', ready: false, canonical_status: 'failed' }),
    retryArtifacts: async () => {
      retryCalls++;
      return pending.promise;
    },
  });
  const first = controller.retryCanonical();
  const second = controller.retryCanonical();
  pending.resolve({ session_id: 'session-a' });
  await Promise.all([first, second]);
  assert.equal(retryCalls, 1, 'Only one retry POST permitted while busy');
});

test('Phillip F04: proceedToStage2 is guarded against busy states', async () => {
  let navigations = [];
  const pending = deferred();
  const { controller } = confirmationFixture({
    initialDetail: detail({ status: 'blueprinted', source_revision: revA }),
    readArtifacts: async () => pending.promise,
    onConfirmed: (s) => navigations.push(s.id),
  });
  const check = controller.checkCanonicalStatus();
  // While busy checking status, calling proceedToStage2 must do nothing
  controller.proceedToStage2();
  assert.equal(navigations.length, 0);
  pending.resolve({ session_id: 'session-a', ready: true, canonical_status: 'ready', supported_modes: [] });
  await check;
  assert.equal(controller.getSnapshot().canonicalReady, true);
  controller.proceedToStage2();
  assert.deepEqual(navigations, ['session-a']);
});

test('UX-14: Sửa input sau ingest đánh dấu isInputDirty và khóa canConfirm; nạp lại mở khóa', async () => {
  let server = detail({ source_revision: revA, source_questions: a });
  const f = confirmationFixture({
    initialDetail: server,
    load: async () => server,
    ingestText: async () => {
      server = detail({ source_revision: revB, source_questions: b });
      return { session_id: 'session-a', source_revision: revB, questions: b };
    },
  });
  f.controller.setText('Nội dung A');
  await f.controller.submit();
  assert.equal(f.controller.getSnapshot().isInputDirty, false);
  assert.equal(f.controller.canConfirm(), true);

  // Sửa input sau khi nạp thành công
  f.controller.setText('Nội dung A đã bị sửa');
  assert.equal(f.controller.getSnapshot().isInputDirty, true);
  assert.equal(f.controller.canConfirm(), false, 'canConfirm phải bị khóa khi input dirty');

  // Thao tác confirm bị chặn
  await f.controller.confirm();
  assert.equal(f.confirms.length, 0, 'Không được gửi confirm khi input dirty');

  // Nạp lại thành công
  await f.controller.submit();
  assert.equal(f.controller.getSnapshot().isInputDirty, false);
  assert.equal(f.controller.canConfirm(), true, 'canConfirm được mở khóa sau khi nạp mới');
  await f.controller.confirm();
  assert.equal(f.confirms.length, 1, 'Confirm gửi thành công sau khi nạp mới');
});

test('F84-02-A: Reload với nguồn đã lưu — sửa text đánh dấu dirty và chặn confirm', async () => {
  const server = detail({ source_revision: revA, source_questions: a });
  const f = confirmationFixture({
    initialDetail: server,
    load: async () => server,
  });

  // Ban đầu sau khi F5/reload, chưa sửa gì: canConfirm = true
  assert.equal(f.controller.getSnapshot().isInputDirty, false);
  assert.equal(f.controller.canConfirm(), true);

  // Người dùng nhập text mới
  f.controller.setText('Đề đã thay đổi sau reload');
  assert.equal(f.controller.getSnapshot().isInputDirty, true);
  assert.equal(f.controller.canConfirm(), false, 'canConfirm phải bị khóa khi input dirty sau reload');

  // Thao tác confirm bị chặn
  await f.controller.confirm();
  assert.equal(f.confirms.length, 0, 'Không được gửi confirm khi input dirty sau reload');
});

test('F84-02-B: File replacement — chọn file khác cùng tên/kích thước vẫn nhận diện dirty', async () => {
  const file1 = new File(['1234567890abcdef'], 'de-toan.md');
  const file2 = new File(['abcdef1234567890'], 'de-toan.md'); // cùng tên và size (16 bytes)

  let server = detail({ source_revision: revA, source_questions: a });
  const f = confirmationFixture({
    initialDetail: server,
    load: async () => server,
    ingestFile: async () => {
      server = detail({ source_revision: revB, source_questions: b });
      return { session_id: 'session-a', source_revision: revB, questions: b };
    },
  });

  f.controller.setMode('file');
  f.controller.selectFiles([file1]);
  await f.controller.submit();
  assert.equal(f.controller.getSnapshot().isInputDirty, false);
  assert.equal(f.controller.canConfirm(), true);

  // Chọn file2 (cùng tên, cùng size nhưng là file mới)
  f.controller.selectFiles([file2]);
  assert.equal(f.controller.getSnapshot().isInputDirty, true, 'Phải nhận diện dirty khi chọn file mới');
  assert.equal(f.controller.canConfirm(), false, 'canConfirm phải bị chặn khi chọn file mới');

  await f.controller.confirm();
  assert.equal(f.confirms.length, 0, 'Không được gửi confirm');
});

test('F84-02-C: Retry confirmation không được vượt qua dirty guard khi input đã sửa', async () => {
  const memory = { intent: { sourceRevision: revA, idempotencyKey: firstKey } };
  const server = detail({ source_revision: revA, source_questions: a });
  const f = confirmationFixture(
    {
      initialDetail: server,
      load: async () => server,
      readArtifacts: async () => { throw httpError(404); },
    },
    memory,
  );

  // Reconcile để đưa vào trạng thái retryConfirmation: true
  await f.controller.reload();
  assert.equal(f.controller.getSnapshot().retryConfirmation, true);
  assert.equal(f.controller.getSnapshot().isInputDirty, false);
  assert.equal(f.controller.canConfirm(), true);

  // Sửa input
  f.controller.setText('Sửa nội dung khi đang chờ retry confirm');
  assert.equal(f.controller.getSnapshot().isInputDirty, true);
  assert.equal(f.controller.canConfirm(), false, 'retryConfirmation không được bỏ qua dirty guard');

  await f.controller.confirm();
  assert.equal(f.confirms.length, 0, 'Confirm không được gửi khi input dirty');
});

test('F84-02-D: Re-ingest thành công sau dirty cập nhật baseline và mở khóa confirm', async () => {
  let server = detail({ source_revision: revA, source_questions: a });
  const f = confirmationFixture({
    initialDetail: server,
    load: async () => server,
    ingestText: async () => {
      server = detail({ source_revision: revB, source_questions: b });
      return { session_id: 'session-a', source_revision: revB, questions: b };
    },
  });

  f.controller.setText('Nội dung đề mới');
  assert.equal(f.controller.getSnapshot().isInputDirty, true);
  assert.equal(f.controller.canConfirm(), false);

  // Submit re-ingest thành công
  await f.controller.submit();
  assert.equal(f.controller.getSnapshot().isInputDirty, false);
  assert.equal(f.controller.getSnapshot().detail.source_revision, revB);
  assert.equal(f.controller.canConfirm(), true, 'canConfirm mở khóa sau khi nạp thành công bản mới');

  await f.controller.confirm();
  assert.equal(f.confirms.length, 1);
});

test('Issue #55: corrupt intent -> recovery A -> POST ingest B OK, GET fails -> reload retrieves B unlocks confirm without second POST', async () => {
  let stored = null;
  let clearCalls = 0;
  const store = {
    read: () => {
      if (!stored) throw Object.assign(new Error('Corrupt'), { code: 'ERR_CONFIRM_STORAGE_CORRUPT' });
      return stored;
    },
    saveRecovery: (sourceRevision) => { stored = { kind: 'replace-required', sourceRevision }; },
    save: (value) => { stored = value; },
    clear: () => { clearCalls++; stored = null; },
  };
  let server = detail({ source_revision: revA, source_questions: a });
  let ingests = 0;
  let reads = 0;
  let failReads = false;
  const f = confirmationFixture({
    initialDetail: server,
    confirmationStore: store,
    ingestText: async () => {
      ingests++;
      server = detail({ source_revision: revB, source_questions: b });
      return { session_id: 'session-a', source_revision: revB, questions: b };
    },
    load: async () => {
      reads++;
      if (failReads) throw httpError(503);
      return server;
    },
  });

  await f.controller.recoverConfirmationStorage();
  assert.equal(reads, 1);
  assert.deepEqual(stored, { kind: 'replace-required', sourceRevision: revA });
  assert.equal(f.controller.canSubmit(), true);
  assert.equal(f.controller.canConfirm(), false);

  f.controller.setText('Nguồn B hợp lệ');
  failReads = true;
  await f.controller.submit();
  assert.equal(ingests, 1);
  assert.equal(reads, 2);
  assert.equal(f.controller.canConfirm(), false);
  assert.match(f.controller.getSnapshot().error, /Đã nạp đề nhưng chưa đọc được bản mới/);

  // First reload still fails transiently, second reload succeeds with revB.
  await f.controller.reload();
  assert.equal(reads, 3);
  assert.equal(f.controller.canConfirm(), false);

  failReads = false;
  await f.controller.reload();
  assert.equal(reads, 4);
  assert.equal(stored, null);
  assert.equal(clearCalls, 1);
  assert.equal(f.controller.getSnapshot().detail.source_revision, revB);
  assert.equal(f.controller.getSnapshot().detail.source_questions, b);
  assert.equal(f.controller.getSnapshot().isInputDirty, false);
  assert.equal(f.controller.getSnapshot().confirmationError, '');
  assert.equal(f.controller.canConfirm(), true, 'Must allow confirm after reload retrieves revB');

  await f.controller.confirm();
  assert.equal(ingests, 1, 'Must NOT require a second ingest POST');
  assert.equal(f.confirms.length, 1);
  assert.equal(f.confirms[0][1].sourceRevision, revB);
});

test('Issue #55 guards: stale revA reload, unsubmitted reload, uncertain POST reload, and post-ingest dirty edits stay locked', async () => {
  // 1) POST succeeded + follow-up GET fails, manual reload returns stale revA, then later GET revB recovers without a second POST.
  let stored = null;
  const corruptStore = () => ({
    read: () => {
      if (!stored) throw Object.assign(new Error('Corrupt'), { code: 'ERR_CONFIRM_STORAGE_CORRUPT' });
      return stored;
    },
    saveRecovery: (sourceRevision) => { stored = { kind: 'replace-required', sourceRevision }; },
    save: (value) => { stored = value; },
    clear: () => { stored = null; },
  });
  let failRead = false;
  let staleIngests = 0;
  let staleRev = revA;
  const staleF = confirmationFixture({
    initialDetail: detail({ source_revision: revA }),
    confirmationStore: corruptStore(),
    ingestText: async () => {
      staleIngests++;
      return { session_id: 'session-a', source_revision: revB, questions: b };
    },
    load: async () => {
      if (failRead) throw httpError(503);
      return staleRev === revB
        ? detail({ source_revision: revB, source_questions: b })
        : detail({ source_revision: revA, source_questions: a });
    },
  });
  await staleF.controller.recoverConfirmationStorage();
  staleF.controller.setText('Nguồn B hợp lệ');
  failRead = true;
  await staleF.controller.submit();
  failRead = false;
  await staleF.controller.reload();
  assert.equal(stored.kind, 'replace-required');
  assert.equal(staleF.controller.canConfirm(), false);

  staleRev = revB;
  await staleF.controller.reload();
  assert.equal(stored, null);
  assert.equal(staleF.controller.getSnapshot().detail.source_revision, revB);
  assert.equal(staleF.controller.getSnapshot().isInputDirty, false);
  assert.equal(staleF.controller.canConfirm(), true, 'Later GET of committed B should recover without another POST');
  await staleF.controller.confirm();
  assert.equal(staleIngests, 1);
  assert.equal(staleF.confirms.length, 1);
  assert.equal(staleF.confirms[0][1].sourceRevision, revB);

  // 2) No explicit ingest POST succeeded (or uncertain POST): ordinary reload seeing revB must NOT clear fence.
  for (const afterUncertainPost of [false, true]) {
    stored = null;
    let recovered = false;
    const f = confirmationFixture({
      initialDetail: detail({ source_revision: revA }),
      confirmationStore: corruptStore(),
      ingestText: async () => { throw new Error('Network lost before response'); },
      reconcileSourceWrite: async (id, expected) => {
        assert.equal(expected, revA);
        return { session_id: id, source_revision: revB, status: 'draft', outcome: 'fenced', source_questions: b };
      },
      load: async () => (recovered ? detail({ source_revision: revB, source_questions: b }) : detail({ source_revision: revA })),
    });
    await f.controller.recoverConfirmationStorage();
    recovered = true;
    if (afterUncertainPost) {
      f.controller.setText('Nguồn chưa rõ');
      await f.controller.submit();
      assert.equal(f.controller.getSnapshot().uncertain, true);
    }
    await f.controller.reload();
    assert.deepEqual(stored, { kind: 'replace-required', sourceRevision: revA });
    assert.equal(f.controller.canConfirm(), false);
    if (afterUncertainPost) {
      assert.equal(f.controller.getSnapshot().uncertain, false, 'fence resolves the unknown write');
      assert.equal(f.controller.getSnapshot().sourceWritePending, false);
      assert.equal(f.controller.getSnapshot().isInputDirty, true, 'fence does not consume raw input');
    }
  }

  // 3) POST succeeded + follow-up GET failed, then teacher edits textarea before reload -> dirty guard still blocks confirm.
  stored = null;
  let dirtyReadFail = false;
  let dirtyServer = detail({ source_revision: revA, source_questions: a });
  const dirtyF = confirmationFixture({
    initialDetail: dirtyServer,
    confirmationStore: corruptStore(),
    ingestText: async () => {
      dirtyServer = detail({ source_revision: revB, source_questions: b });
      return { session_id: 'session-a', source_revision: revB, questions: b };
    },
    load: async () => {
      if (dirtyReadFail) throw httpError(503);
      return dirtyServer;
    },
  });
  await dirtyF.controller.recoverConfirmationStorage();
  dirtyF.controller.setText('Nguồn B đã gửi');
  dirtyReadFail = true;
  await dirtyF.controller.submit();
  dirtyF.controller.setText('Bản sửa C chưa gửi');
  dirtyReadFail = false;
  await dirtyF.controller.reload();
  assert.equal(stored, null);
  assert.equal(dirtyF.controller.getSnapshot().isInputDirty, true);
  assert.equal(dirtyF.controller.canConfirm(), false);
});

test('F99-R01: immediate GET returning stale A inside submit() preserves receipt until GET B, and keeps dirty guard after stale read', async () => {
  let stored = null;
  const store = {
    read: () => {
      if (!stored) throw Object.assign(new Error('Corrupt'), { code: 'ERR_CONFIRM_STORAGE_CORRUPT' });
      return stored;
    },
    saveRecovery: (sourceRevision) => { stored = { kind: 'replace-required', sourceRevision }; },
    save: (value) => { stored = value; },
    clear: () => { stored = null; },
  };
  let ingests = 0;
  let server = detail({ source_revision: revA, source_questions: a });
  const f = confirmationFixture({
    initialDetail: server,
    confirmationStore: store,
    ingestText: async () => {
      ingests++;
      return { session_id: 'session-a', source_revision: revB, questions: b };
    },
    load: async () => server,
  });

  await f.controller.recoverConfirmationStorage();
  f.controller.setText('Nguồn B hợp lệ');
  // Immediate GET inside submit() still returns stale A.
  await f.controller.submit();
  assert.equal(ingests, 1);
  assert.deepEqual(stored, { kind: 'replace-required', sourceRevision: revA });
  assert.equal(f.controller.canConfirm(), false);
  assert.match(f.controller.getSnapshot().error, /bản đọc chưa cập nhật/);

  // Later reload sees revB without another POST -> clears fence and confirms revB.
  server = detail({ source_revision: revB, source_questions: b });
  await f.controller.reload();
  assert.equal(stored, null);
  assert.equal(f.controller.getSnapshot().detail.source_revision, revB);
  assert.equal(f.controller.getSnapshot().isInputDirty, false);
  assert.equal(f.controller.canConfirm(), true);
  await f.controller.confirm();
  assert.equal(ingests, 1);
  assert.equal(f.confirms.length, 1);
  assert.equal(f.confirms[0][1].sourceRevision, revB);

  // Variant: edit text after stale GET A before GET B -> baseline stays submitted input B so dirty guard still blocks C.
  stored = null;
  let failOnce = false;
  let dirtyServer = detail({ source_revision: revA, source_questions: a });
  const dirtyAfterStale = confirmationFixture({
    initialDetail: dirtyServer,
    confirmationStore: store,
    ingestText: async () => ({ session_id: 'session-a', source_revision: revB, questions: b }),
    load: async () => {
      if (failOnce) throw httpError(503);
      return dirtyServer;
    },
  });
  await dirtyAfterStale.controller.recoverConfirmationStorage();
  dirtyAfterStale.controller.setText('Nguồn B gửi lần 1');
  failOnce = true;
  await dirtyAfterStale.controller.submit();
  failOnce = false;
  // Stale A arrives first
  await dirtyAfterStale.controller.reload();
  assert.equal(dirtyAfterStale.controller.canConfirm(), false);
  // Teacher edits text locally before B arrives
  dirtyAfterStale.controller.setText('Bản sửa C chưa gửi');
  dirtyServer = detail({ source_revision: revB, source_questions: b });
  await dirtyAfterStale.controller.reload();
  assert.equal(stored, null);
  assert.equal(dirtyAfterStale.controller.getSnapshot().isInputDirty, true);
  assert.equal(dirtyAfterStale.controller.canConfirm(), false);
});


test('FIX-03: reopening a confirmed session does not announce a new confirmation', async () => {
  const { controller } = confirmationFixture({
    initialDetail: detail({ status: 'blueprinted' }),
    load: async () => detail({ status: 'blueprinted' }),
    readArtifacts: async () => ({ canonical_status: 'running', ready: false }),
  });
  await controller.reload();
  assert.equal(controller.getSnapshot().message, '');
  await controller.checkCanonicalStatus();
  assert.equal(controller.getSnapshot().message, '');
});

test('FIX-04: ready retry response is authoritative without an additional GET', async () => {
  let reads = 0;
  const { controller } = confirmationFixture({
    initialDetail: detail({ status: 'blueprinted' }),
    retryArtifacts: async () => ({ canonical_status: 'ready', ready: true, completed_count: 2,
      total_questions: 2, supported_modes: [] }),
    readArtifacts: async () => { reads++; throw new Error('offline'); },
  });
  await controller.retryCanonical();
  assert.equal(reads, 0);
  assert.equal(controller.getSnapshot().canonicalReady, true);
  assert.equal(controller.getSnapshot().retryAccepted, false);
});

test('FIX-04: offline observation releases retry as unknown and later recovers', async () => {
  let clock = 0;
  let offline = true;
  const { controller } = confirmationFixture({
    initialDetail: detail({ status: 'blueprinted' }), now: () => clock,
    retryArtifacts: async () => ({ canonical_status: 'failed', ready: false }),
    readArtifacts: async () => { if (offline) throw new Error('offline'); return { canonical_status: 'running', ready: false }; },
  });
  await controller.retryCanonical();
  clock = 30_000;
  await controller.checkCanonicalStatus();
  assert.equal(controller.getSnapshot().retryAccepted, false);
  assert.equal(controller.getSnapshot().retryUnresolved, true);
  assert.equal(controller.getSnapshot().canonicalReady, false);
  offline = false;
  await controller.checkCanonicalStatus();
  assert.equal(controller.getSnapshot().retryUnresolved, false);
  assert.equal(controller.getSnapshot().canonicalStatus, 'running');
});


test('FIX-04: old running work cannot resolve retry of a different failed question', async () => {
  let production = [
    { source_question_id: 'old', status: 'running' },
    { source_question_id: 'retry-target', status: 'failed' },
  ];
  const snapshot = () => ({ canonical_status: production.some(p => p.status === 'running') ? 'running' : 'failed',
    ready: false, production: production.map(p => ({ ...p })) });
  const { controller } = confirmationFixture({
    initialDetail: detail({ status: 'blueprinted' }),
    retryArtifacts: async () => snapshot(), readArtifacts: async () => snapshot(),
  });
  await controller.retryCanonical();
  assert.equal(controller.getSnapshot().retryAccepted, true);
  production[0].status = 'ready';
  await controller.checkCanonicalStatus();
  assert.equal(controller.getSnapshot().retryAccepted, true);
  assert.equal(controller.getSnapshot().canonicalStatus, 'failed');
  production[1].status = 'running';
  await controller.checkCanonicalStatus();
  assert.equal(controller.getSnapshot().retryAccepted, false);
  production[1].status = 'failed';
  await controller.checkCanonicalStatus();
  assert.equal(controller.getSnapshot().canonicalStatus, 'failed');
  assert.equal(controller.getSnapshot().retryUnresolved, false);
});

test('FIX-04: reload of canonical ready clears unresolved retry guidance', async () => {
  let clock = 0;
  const { controller } = confirmationFixture({
    initialDetail: detail({ status: 'blueprinted' }), now: () => clock,
    retryArtifacts: async () => ({ canonical_status: 'failed', ready: false }),
    readArtifacts: async () => ({ canonical_status: 'failed', ready: false }),
    load: async () => detail({ status: 'blueprinted', blueprint_summary: { is_ready: true, supported_modes: [] } }),
  });
  await controller.retryCanonical();
  clock = 30_000;
  await controller.checkCanonicalStatus();
  assert.equal(controller.getSnapshot().retryUnresolved, true);
  await controller.reload();
  assert.equal(controller.getSnapshot().canonicalReady, true);
  assert.equal(controller.getSnapshot().retryUnresolved, false);
  assert.equal(controller.getSnapshot().canonicalError, '');
});


test('503 exhaustion is allowlisted, clears on running and does not classify mixed/unknown failures', async () => {
  let artifact = { canonical_status: 'failed', ready: false, completed_count: 2, total_questions: 3,
    production: [{ status: 'ready' }, { status: 'failed', error_code: 'API_SERVICE_UNAVAILABLE' }] };
  const { controller } = confirmationFixture({
    initialDetail: detail({ status: 'blueprinted', source_revision: revA }),
    readArtifacts: async () => artifact,
  });
  await controller.checkCanonicalStatus();
  assert.equal(controller.getSnapshot().canonicalFailureCode, 'API_SERVICE_UNAVAILABLE');
  assert.equal(controller.getSnapshot().canonicalReady, false);
  artifact = { ...artifact, canonical_status: 'running', production: [{ status: 'running' }] };
  await controller.checkCanonicalStatus();
  assert.equal(controller.getSnapshot().canonicalFailureCode, null);
  for (const code of ['API_REQUEST', 'PRIVATE_ERROR_SENTINEL']) {
    artifact = { ...artifact, canonical_status: 'failed', production: [
      { status: 'failed', error_code: 'API_SERVICE_UNAVAILABLE' }, { status: 'failed', error_code: code }] };
    await controller.checkCanonicalStatus();
    assert.equal(controller.getSnapshot().canonicalFailureCode, null);
  }
});


test('503 is restored on reload and cleared by ready or pending recovery', async () => {
  let artifact = { canonical_status: 'failed', ready: false,
    production: [{ status: 'failed', error_code: 'API_SERVICE_UNAVAILABLE' }] };
  const { controller } = confirmationFixture({
    initialDetail: detail({ status: 'blueprinted' }),
    load: async () => detail({ status: 'blueprinted' }),
    readArtifacts: async () => artifact,
  });
  await controller.reload();
  assert.equal(controller.getSnapshot().canonicalFailureCode, 'API_SERVICE_UNAVAILABLE');
  assert.equal(controller.getSnapshot().canonicalReady, false);
  for (const status of ['pending', 'ready']) {
    artifact = { ...artifact, canonical_status: status, ready: status === 'ready' };
    await controller.reload();
    assert.equal(controller.getSnapshot().canonicalFailureCode, null);
    assert.equal(controller.getSnapshot().canonicalReady, status === 'ready');
  }
});
