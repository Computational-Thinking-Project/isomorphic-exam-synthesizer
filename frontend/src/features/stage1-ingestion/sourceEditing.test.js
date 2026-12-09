import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSourceIngestionController } from './sourceIngestion.js';
import { createSourceWriteIntentStore } from './sourceWriteIntent.js';

const id = '10000000-0000-4000-8000-000000000001';
const qid = '20000000-0000-4000-8000-000000000001';
const r1 = '30000000-0000-4000-8000-000000000001';
const r2 = '30000000-0000-4000-8000-000000000002';
const payload = { raw_content: 'Edited $x=2$', options: { A: '1', B: '2', C: '3', D: '4' }, correct_key: 'B' };
const row = { id: qid, session_id: id, question_no: 7, ...payload, raw_content: 'Original',
  solution_md: 'Historical solution', has_missing_answer: false, has_security_warning: false };
const detail = { id, status: 'draft', source_revision: r1, source_questions: [row] };
const error = status => ({ response: { status } });
function memory(initial = null) {
  let value = initial;
  return { read: () => value, save: next => { value = next; }, clear: () => { value = null; } };
}
function fixture(overrides = {}) {
  const store = overrides.sourceWriteStore ?? memory();
  const saved = { ...row, ...payload };
  const controller = createSourceIngestionController({ initialDetail: structuredClone(detail),
    sourceWriteStore: store, confirmationStore: memory(), confirmSource: async () => {},
    validateText: value => value, validateFile: value => value,
    updateSourceQuestion: async () => ({ session_id: id, source_revision: r2, question: saved }),
    reconcileSourceWrite: async () => ({ session_id: id, source_revision: r2,
      status: 'draft', outcome: 'fenced', source_questions: [row] }),
    load: async () => structuredClone(detail), ...overrides });
  return { controller, store };
}

test('save uses editor base revision, only editable fields, atomic row/revision and unchanged raw input/solution', async () => {
  let sent;
  const { controller: c, store } = fixture({ updateSourceQuestion: async (...args) => {
    sent = args;
    assert.equal(store.read().expectedSourceRevision, r1);
    return { session_id: id, source_revision: r2, question: { ...row, ...payload } };
  } });
  c.openEditor(qid);
  assert(!c.canConfirm()); assert(!c.canSubmit());
  c.setText('blocked raw input');
  await c.saveQuestion(payload);
  assert.deepEqual(sent[2], { ...payload, source_revision: r1 });
  assert.equal(c.getSnapshot().detail.source_revision, r2);
  assert.equal(c.getSnapshot().detail.source_questions[0].solution_md, row.solution_md);
  assert.equal(c.getSnapshot().text, '');
  assert.equal(c.getSnapshot().isInputDirty, false);
  assert.equal(c.getSnapshot().editingQuestionId, null);
  assert(c.canConfirm()); assert.equal(store.read(), null);
});

test('double save and cancel during save do not start a second write or clear pending metadata', async () => {
  let resolve, calls = 0;
  const { controller: c, store } = fixture({ updateSourceQuestion: () => {
    calls++; return new Promise(done => { resolve = done; });
  } });
  c.openEditor(qid);
  const save = c.saveQuestion(payload);
  await c.saveQuestion(payload); c.closeEditor(); c.cancelRequest();
  assert.equal(calls, 1); assert(store.read()); assert.equal(c.getSnapshot().editingQuestionId, qid);
  resolve({ session_id: id, source_revision: r2, question: { ...row, ...payload } });
  await save;
});

for (const status of [401, 404, 409, 422, 429]) {
  test(`definitive rejection ${status} retains editor but releases write intent`, async () => {
    const { controller: c, store } = fixture({ updateSourceQuestion: async () => { throw error(status); } });
    c.openEditor(qid); await c.saveQuestion(payload);
    assert.equal(c.getSnapshot().editingQuestionId, qid);
    assert.equal(store.read(), null);
    assert.equal(c.getSnapshot().uncertain, false);
    assert.equal(c.getSnapshot().editorConflict, status === 409);
  });
}

test('unknown save is fenced on reload; changed revision is never reported as successful save', async () => {
  let fences = 0;
  const { controller: c, store } = fixture({ updateSourceQuestion: async () => { throw new Error('lost'); },
    reconcileSourceWrite: async (_, expected) => { fences++; assert.equal(expected, r1);
      return { session_id: id, source_revision: r2, status: 'draft', outcome: 'fenced', source_questions: [row] }; } });
  c.openEditor(qid); await c.saveQuestion(payload);
  assert(!c.canConfirm()); assert(store.read());
  await c.reload();
  assert.equal(fences, 1); assert.equal(store.read(), null);
  assert(c.getSnapshot().editorConflict); assert.equal(c.getSnapshot().detail.source_revision, r2);
  assert(!c.getSnapshot().message.includes('Đã lưu thay đổi'));
  c.closeEditor(); c.openEditor(qid);
  assert.equal(c.getSnapshot().editorBaseRevision, r2);
});

test('F5 restores pending write and failed fence can retry without automatic mutation replay', async () => {
  const store = memory({ version: 1, kind: 'source-edit', sessionId: id, questionId: qid, expectedSourceRevision: r1 });
  let attempts = 0, writes = 0;
  const { controller: c } = fixture({ sourceWriteStore: store, updateSourceQuestion: () => { writes++; },
    reconcileSourceWrite: async () => {
      if (++attempts === 1) throw new Error('offline');
      return { session_id: id, source_revision: r2, status: 'draft', outcome: 'revision_advanced', source_questions: [row] };
    } });
  assert(!c.canConfirm());
  await c.restoreConfirmation(); assert(store.read());
  await c.reload(); assert.equal(store.read(), null);
  assert.equal(writes, 0); assert.equal(c.getSnapshot().editingQuestionId, null); assert(c.canConfirm());
});

test('corrupt write metadata fences current revision while preserving replace-required confirmation marker', async () => {
  const sourceWriteStore = { read: () => { throw new Error('corrupt'); }, clear: () => {}, save: () => {} };
  const marker = memory({ kind: 'replace-required', sourceRevision: r1 });
  const { controller: c } = fixture({ sourceWriteStore, confirmationStore: marker });
  await c.reload();
  assert.equal(c.getSnapshot().detail.source_revision, r2);
  assert(!c.canConfirm()); assert.equal(marker.read().kind, 'replace-required');
  assert(!c.canEdit());
});

test('raw-input discard restores saved baseline; saved edit does not count as new ingestion', async () => {
  const { controller: c } = fixture();
  c.setText('not ingested'); assert(!c.canEdit());
  c.useSavedSource(); assert(c.canEdit()); assert.equal(c.getSnapshot().text, '');
  c.openEditor(qid); c.setEditorDirty(true); c.closeEditor();
  assert.equal(c.getSnapshot().detail.source_revision, r1);
});

test('superseded legacy replacement response cannot clear replace-required or adopt old raw input', async () => {
  const r3 = '30000000-0000-4000-8000-000000000003';
  const marker = memory({ kind: 'replace-required', sourceRevision: r1 });
  const { controller: c } = fixture({ confirmationStore: marker,
    ingestText: async () => ({ session_id: id, source_revision: r2, questions: [row] }),
    load: async () => ({ ...detail, source_revision: r3 }) });
  c.setText('submitted input'); await c.submit();
  assert.equal(c.getSnapshot().detail.source_revision, r3);
  assert.equal(c.getSnapshot().isInputDirty, true);
  assert.equal(marker.read().kind, 'replace-required'); assert(!c.canConfirm());
});

test('source replaced while editor open never maps unsaved draft by question number', async () => {
  const other = { ...row, id: '20000000-0000-4000-8000-000000000002' };
  const { controller: c } = fixture({ updateSourceQuestion: async () => { throw new Error('lost'); },
    reconcileSourceWrite: async () => ({ session_id: id, source_revision: r2, status: 'draft',
      outcome: 'revision_advanced', source_questions: [other] }) });
  c.openEditor(qid); await c.saveQuestion(payload); await c.reload();
  assert.equal(c.getSnapshot().editingQuestionId, qid);
  assert(c.getSnapshot().editorError.includes('thay thế'));
  c.closeEditor(); c.openEditor(other.id); assert.equal(c.getSnapshot().editingQuestionId, other.id);
});

test('disposed/account-switched request cannot publish late success', async () => {
  let resolve, current = true;
  const { controller: c, store } = fixture({ isCurrent: () => current,
    updateSourceQuestion: () => new Promise(done => { resolve = done; }) });
  c.openEditor(qid); const task = c.saveQuestion(payload);
  current = false; c.dispose();
  resolve({ session_id: id, source_revision: r2, question: { ...row, ...payload } }); await task;
  assert.equal(c.getSnapshot().detail.source_revision, r1); assert(store.read());
});

test('intent store is scoped metadata-only and rejects unknown fields/corruption', () => {
  const values = new Map();
  globalThis.window = { sessionStorage: { getItem: k => values.get(k) ?? null,
    setItem: (k,v) => values.set(k,v), removeItem: k => values.delete(k) } };
  const store = createSourceWriteIntentStore('owner', id);
  const intent = { version: 1, kind: 'source-edit', sessionId: id, questionId: qid, expectedSourceRevision: r1 };
  store.save(intent); assert.deepEqual(store.read(), intent);
  assert.equal(createSourceWriteIntentStore('other', id).read(), null);
  assert.throws(() => store.save({ ...intent, solution_md: 'forbidden' }));
  values.set([...values.keys()][0], '{invalid'); assert.throws(() => store.read());
  store.clear(); assert.equal(store.read(), null);
  delete globalThis.window;
});

test('storage write failure prevents dispatch and keeps editor until explicit recovery', async () => {
  let writes = 0;
  const store = memory();
  store.save = () => { throw new Error('quota'); };
  const { controller: c } = fixture({ sourceWriteStore: store,
    updateSourceQuestion: async () => { writes++; } });
  c.openEditor(qid); await c.saveQuestion(payload);
  assert.equal(writes, 0); assert(c.getSnapshot().sourceWriteStorageError);
  assert.equal(c.getSnapshot().editingQuestionId, qid); assert(!c.canConfirm());
  await c.reload();
  assert.equal(c.getSnapshot().sourceWriteStorageError, false);
});

test('explicit reload invalidates editor base without silently rebasing or submitting', async () => {
  let writes = 0;
  const { controller: c } = fixture({ load: async () => ({ ...detail, source_revision: r2 }),
    updateSourceQuestion: async () => { writes++; } });
  c.openEditor(qid); await c.reload(); await c.saveQuestion(payload);
  assert.equal(c.getSnapshot().editorBaseRevision, r1);
  assert(c.getSnapshot().editorConflict); assert.equal(writes, 0);
});
