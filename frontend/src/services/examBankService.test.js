import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createExamBankClient, optionEntries } from './examBankService.js';

const bank = '10000000-0000-4000-8000-000000000001';
const session = '20000000-0000-4000-8000-000000000001';
const version = '30000000-0000-4000-8000-000000000001';
const nextSession = '40000000-0000-4000-8000-000000000001';
const question = { question_no: 1, content: '$x^2$', options: ['1', '2', '3', '4'], solution_md: null };
const base = { bank_item_id: bank, display_name: 'Bộ trùng tên', tags: [], metadata: { school: null }, created_at: '2026-12-01T01:00:00Z' };
const detail = () => ({ ...base, original: { session_id: session, questions: [question] },
  versions: [{ session_id: session, version_id: version, public_version_code: 'A01', questions: [{ ...question, options: { A: '1', B: '2' } }] }] });

test('Bank forwards AND filters with repeated tag keys and server pagination', async () => {
  const client = createExamBankClient({ get: async (path, config) => {
    assert.equal(path, '/exam-bank');
    assert.deepEqual(config.params.getAll('tags'), ['Toán', 'Khó']);
    assert.equal(config.params.get('grade'), '12');
    assert.equal(config.params.get('page'), '2');
    assert.equal(config.params.has('school'), false);
    return { data: { items: [{ ...base, version_count: 2 }], total: 21, page: 2, page_size: 20 } };
  } });
  assert.equal((await client.list({ tags: ['Toán', 'Khó'], grade: 12, school: '', page: 2 })).total, 21);
});
test('Bank detail supports frozen original arrays, keyed options and legacy codes', async () => {
  const client = createExamBankClient({ get: async () => ({ data: detail() }) });
  const result = await client.detail(bank);
  assert.equal(result.versions[0].public_version_code, 'A01');
  assert.deepEqual(optionEntries(result.original.questions[0].options), [['A', '1'], ['B', '2'], ['C', '3'], ['D', '4']]);
});
test('Bank rejects mismatched detail IDs and duplicate version IDs', async () => {
  for (const broken of [{ ...detail(), bank_item_id: session }, { ...detail(), versions: [...detail().versions, ...detail().versions] }]) {
    await assert.rejects(createExamBankClient({ get: async () => ({ data: broken }) }).detail(bank));
  }
});
test('Bank rename/tag patch cannot change title or replay after auth failure', async () => {
  const client = createExamBankClient({ patch: async (path, body, config) => {
    assert.equal(path, `/exam-bank/${bank}`);
    assert.deepEqual(body, { display_name: 'Tên mới', tags: ['Khó'] });
    assert.equal(config.authReplay, false);
    return { data: { bank_item_id: bank, ...body } };
  } });
  await client.patch(bank, { display_name: ' Tên mới ', tags: ['Khó', 'Khó', ''], title: 'must not send' });
});
test('sparse rename leaves arbitrary existing tags including commas untouched', async () => {
  const client = createExamBankClient({ patch: async (path, body) => {
    assert.deepEqual(body, { display_name: 'Tên mới' });
    return { data: { bank_item_id: bank, display_name: body.display_name, tags: ['A,B'] } };
  } });
  assert.deepEqual((await client.patch(bank, { display_name: 'Tên mới' })).tags, ['A,B']);
});
for (const source_type of ['original', 'version']) {
  test(`Reuse ${source_type} keeps exact request identity and validates provenance`, async () => {
    const body = { source_type, generation_mode: 'shuffle_only', ...(source_type === 'version' ? { source_version_id: version } : {}) };
    const response = { success: true, replayed: false, status: 'draft', session_id: nextSession,
      generation_mode: 'shuffle_only', next_step: 'confirm_source', question_count: 1,
      source: { bank_item_id: bank, source_type, source_session_id: session, source_version_id: body.source_version_id ?? null, new_source_order: [1] } };
    let data = response;
    const client = createExamBankClient({ post: async (path, sent, config) => {
      assert.equal(path, `/exam-bank/${bank}/reuse`); assert.deepEqual(sent, body);
      assert.equal(config.authReplay, false); assert.equal(config.headers['Idempotency-Key'], 'same-key');
      return { data };
    } });
    assert.equal((await client.reuse(bank, body, 'same-key', { sourceSessionId: session })).session_id, nextSession);
    for (const broken of [
      { ...response, source: { ...response.source, bank_item_id: nextSession } },
      { ...response, source: { ...response.source, source_session_id: nextSession } },
      { ...response, source: { ...response.source, source_version_id: session } },
      { ...response, next_step: 'guess' }, { ...response, question_count: 2 },
    ]) { data = broken; await assert.rejects(client.reuse(bank, body, 'same-key', { sourceSessionId: session })); }
  });
}
