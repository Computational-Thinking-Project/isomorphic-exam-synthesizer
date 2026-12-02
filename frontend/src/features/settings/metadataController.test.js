import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changedFields, emptyDraft, parseDraft, readMetadata, toDraft } from './examMetadata.js';
import { createMetadataController } from './metadataController.js';

const empty = () => Object.fromEntries(Object.keys(emptyDraft()).map((key) => [key, null]));
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };

test('duration accepts MAX_SAFE, rejects overflow edits and preserves untouched legacy on sparse saves', async () => {
  const huge = { ...empty(), ...JSON.parse('{"duration_minutes":1e400}') };
  assert.deepEqual(changedFields(toDraft(readMetadata(huge)), readMetadata(huge)).patch, {});
  let server = { ...empty(), duration_minutes: 9007199254740992 };
  const sent = [];
  const controller = createMetadataController({ client: {
    load: async () => server,
    save: async (patch) => { sent.push(patch); server = { ...server, ...patch }; return server; },
  } });
  await controller.load();
  assert.equal(controller.getSnapshot().phase, 'ready');
  assert.equal(controller.getSnapshot().draft.duration_minutes, '');
  await controller.save(); assert.equal(sent.length, 0);
  controller.edit('school', 'Trường A'); await controller.save();
  assert.deepEqual(sent[0], { school: 'Trường A' });
  assert.equal(server.duration_minutes, 9007199254740992);
  controller.edit('duration_minutes', '9007199254740992'); await controller.save();
  assert.equal(sent.length, 1);
  assert.ok(controller.getSnapshot().errors.duration_minutes);
  controller.edit('duration_minutes', '9007199254740991'); await controller.save();
  assert.deepEqual(sent[1], { duration_minutes: Number.MAX_SAFE_INTEGER });
  server.duration_minutes = 9007199254740992;
  await controller.load();
  controller.edit('duration_minutes', ''); await controller.save();
  assert.deepEqual(sent[2], { duration_minutes: null });
  assert.equal(server.duration_minutes, null);
});

test('legacy duration remains omitted during lost-response recovery; explicit clear stays explicit', async () => {
  let server = { ...empty(), duration_minutes: 1e30 };
  const sent = [];
  const controller = createMetadataController({ client: {
    load: async () => server,
    save: async (patch) => { sent.push(patch); throw new Error('Lost'); },
  } });
  await controller.load(); controller.edit('subject', 'Toán'); await controller.save();
  server.school = 'Mới từ server';
  await controller.load();
  assert.equal(controller.getSnapshot().draft.subject, 'Toán');
  assert.equal(controller.getSnapshot().draft.school, 'Mới từ server');
  await controller.save(); assert.deepEqual(sent[1], { subject: 'Toán' });
  await controller.load();
  controller.edit('duration_minutes', ''); await controller.save();
  await controller.load(); await controller.save();
  assert.deepEqual(sent.at(-1), { subject: 'Toán', duration_minutes: null });
});

test('metadata rejects invalid types, dates, academic years and incomplete responses', () => {
  for (const [key, value] of [['grade', '12x'], ['grade', '13'], ['semester', '3'], ['duration_minutes', '1.5'], ['exam_date', '2026-02-29'], ['academic_year', '2026-2028'], ['academic_year', '0000-0001']]) {
    assert.ok(parseDraft({ ...emptyDraft(), [key]: value }).errors[key]);
  }
  assert.deepEqual(parseDraft({ ...emptyDraft(), grade: '12', semester: '2', duration_minutes: '45', exam_date: '2028-02-29', academic_year: '2026-2027' }).errors, {});
  assert.throws(() => readMetadata({}));
  assert.throws(() => readMetadata({ ...empty(), grade: '12' }));
  assert.throws(() => readMetadata({ ...empty(), school: false }));
});

test('normalizes text, patches only changed fields and explicitly clears with null', () => {
  const baseline = { ...empty(), school: 'Trường A', grade: 12 };
  const draft = { ...toDraft(baseline), school: '  ', subject: ' Toa\u0301n ', grade: '12' };
  assert.deepEqual(changedFields(draft, baseline), { errors: {}, patch: { school: null, subject: 'Toán' } });
});

test('save adopts full normalized server response; duplicate saves are suppressed', async () => {
  const pending = deferred(); let calls = 0, sent;
  const controller = createMetadataController({ client: { load: async () => empty(), save: async (patch) => { calls++; sent = patch; return pending.promise; } } });
  await controller.load(); controller.edit('subject', ' Toa\u0301n ');
  const saving = controller.save(); await controller.save(); controller.edit('subject', 'Ignored while saving');
  assert.equal(calls, 1); assert.deepEqual(sent, { subject: 'Toán' });
  pending.resolve({ ...empty(), subject: 'Toán' }); await saving;
  assert.equal(controller.getSnapshot().draft.subject, 'Toán');
  assert.match(controller.getSnapshot().message, /Đã lưu/);
  await controller.save(); assert.equal(calls, 1);
});

test('uncertain writes require read recovery, preserve draft through failed recovery and never repeat PATCH automatically', async () => {
  let reads = 0, writes = 0;
  const controller = createMetadataController({ client: {
    load: async () => { reads++; if (reads === 2) throw new Error('Offline'); return reads === 3 ? { ...empty(), subject: 'Toán' } : empty(); },
    save: async () => { writes++; throw new Error('Response lost'); },
  } });
  await controller.load(); controller.edit('subject', 'Toán'); await controller.save();
  assert.equal(controller.getSnapshot().phase, 'uncertain');
  await controller.save(); assert.equal(writes, 1);
  await controller.load(); assert.equal(controller.getSnapshot().phase, 'uncertain'); assert.equal(controller.getSnapshot().draft.subject, 'Toán');
  await controller.load(); assert.equal(controller.getSnapshot().phase, 'ready'); assert.equal(controller.getSnapshot().baseline.subject, 'Toán'); assert.equal(writes, 1);
});

test('recovery with differing server state retains user draft for explicit resubmission', async () => {
  const controller = createMetadataController({ client: { load: async () => empty(), save: async () => { throw { response: { status: 503 } }; } } });
  await controller.load(); controller.edit('school', 'Trường A'); await controller.save(); await controller.load();
  assert.equal(controller.getSnapshot().draft.school, 'Trường A');
  assert.equal(controller.getSnapshot().baseline.school, null);
  assert.match(controller.getSnapshot().message, /kiểm tra/);
});

test('lost-response recovery adopts changes to untouched fields instead of overwriting another tab', async () => {
  let reads = 0;
  const controller = createMetadataController({ client: {
    load: async () => ({ ...empty(), school: ++reads === 1 ? 'A' : 'B', subject: reads === 1 ? 'Toán' : 'Vật lý' }),
    save: async () => { throw new Error('Committed, response lost'); },
  } });
  await controller.load(); controller.edit('school', 'B'); await controller.save(); await controller.load();
  assert.equal(controller.getSnapshot().draft.subject, 'Vật lý');
  assert.deepEqual(changedFields(controller.getSnapshot().draft, controller.getSnapshot().baseline).patch, {});
});

test('validation and server rejection retain edits and do not report success', async () => {
  let calls = 0;
  const controller = createMetadataController({ client: { load: async () => empty(), save: async () => { calls++; throw { response: { status: 422, data: { detail: [{ loc: ['body', 'school'] }] } } }; } } });
  await controller.load(); controller.edit('grade', '13'); await controller.save();
  assert.equal(calls, 0); assert.ok(controller.getSnapshot().errors.grade);
  controller.edit('grade', '12'); controller.edit('school', 'Trường A'); await controller.save();
  assert.equal(controller.getSnapshot().phase, 'ready'); assert.ok(controller.getSnapshot().errors.school);
  assert.equal(controller.getSnapshot().failed, true);
  assert.equal(controller.getSnapshot().draft.school, 'Trường A'); assert.doesNotMatch(controller.getSnapshot().message, /Đã lưu/);
});

test('stale GET, PATCH and recovery completion cannot publish after account change or unmount', async () => {
  for (const operation of ['load', 'save', 'recovery']) {
    const pending = deferred(); let active = true, reads = 0;
    const controller = createMetadataController({ isCurrent: () => active, client: {
      load: async () => { reads++; return operation === 'load' || (operation === 'recovery' && reads > 1) ? pending.promise : empty(); },
      save: async () => { if (operation === 'recovery') throw new Error('Lost'); return pending.promise; },
    } });
    let running;
    if (operation === 'load') running = controller.load();
    else { await controller.load(); controller.edit('subject', 'Toán'); running = controller.save(); if (operation === 'recovery') { await running; running = controller.load(); } }
    active = false; controller.cancel(); const state = controller.getSnapshot();
    pending.resolve({ ...empty(), subject: 'Another account' }); await running;
    assert.equal(controller.getSnapshot(), state);
  }
});

test('later load wins even when an aborted transport still resolves', async () => {
  const first = deferred(); let count = 0;
  const controller = createMetadataController({ client: { load: async () => ++count === 1 ? first.promise : { ...empty(), school: 'Current' } } });
  const old = controller.load(); await controller.load(); first.resolve({ ...empty(), school: 'Stale' }); await old;
  assert.equal(controller.getSnapshot().draft.school, 'Current');
});
