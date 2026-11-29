import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFinalizeController, readReceipt } from './finalizeController.js';

const receipt = {
  session_id: 'round', status: 'approved', approved_at: '2026-11-28T08:30:00Z',
  bank_item_id: '20000000-0000-4000-8000-000000000100', save_action: 'append_existing', preview_revision: 'opaque',
  versions: [{ version_id: '20000000-0000-4000-8000-000000000201', public_version_code: '105' }],
};
const missing = () => Object.assign(new Error('not found'), {
  response: { status: 404, data: { error_code: 'ERR_FINALIZE_RECEIPT_NOT_FOUND' } },
});
function setup(overrides = {}) {
  const calls = [];
  const client = {
    receipt: async () => { calls.push('receipt'); throw missing(); },
    session: async () => { calls.push('session'); return { id: 'round', status: 'reviewed' }; },
    approve: async (_id, revision) => { calls.push(['approve', revision]); },
    ...overrides,
  };
  return { calls, client, controller: createFinalizeController(client, 'round') };
}
test('reload reads committed receipt first without any preview or mutation', async () => {
  const { controller, calls } = setup({ receipt: async () => receipt });
  await controller.load();
  assert.equal(controller.getSnapshot().phase, 'saved');
  assert.deepEqual(calls, []);
});
test('only the exact not-found response permits reading current session and resuming', async () => {
  const { controller, calls } = setup();
  await controller.load();
  assert.equal(controller.getSnapshot().phase, 'preview');
  assert.deepEqual(calls, ['receipt', 'session']);
});
test('generic 404, unavailable receipt and access failures block mutations', async () => {
  for (const [status, code] of [[404, 'ERR_SESSION_NOT_FOUND'], [409, 'ERR_FINALIZE_RECEIPT_UNAVAILABLE'], [403, 'ERR_UNAUTHORIZED']]) {
    const { controller, calls } = setup({ receipt: async () => { throw Object.assign(new Error(code), {
      response: { status, data: { error_code: code } },
    }); } });
    await controller.load();
    assert.equal(controller.getSnapshot().phase, 'blocked');
    await assert.rejects(controller.approve('opaque'));
    assert.deepEqual(calls, []);
  }
});
test('locked session without receipt never offers approval', async () => {
  const { controller } = setup({ session: async () => ({ id: 'round', status: 'exported' }) });
  await controller.load();
  assert.equal(controller.getSnapshot().phase, 'blocked');
});
test('lost write response recovers committed receipt with one POST', async () => {
  const { controller, client, calls } = setup();
  await controller.load();
  client.approve = async (_id, revision) => {
    calls.push(['approve', revision]);
    client.receipt = async () => receipt;
    throw new Error('timeout');
  };
  await controller.approve('opaque');
  assert.equal(controller.getSnapshot().phase, 'saved');
  assert.equal(calls.filter(Array.isArray).length, 1);
});
test('uncommitted response loss requires explicit confirmation; never auto-replays', async () => {
  const { controller, client, calls } = setup();
  await controller.load();
  client.approve = async () => { calls.push('post'); throw new Error('timeout'); };
  await assert.rejects(controller.approve('opaque'));
  assert.equal(controller.getSnapshot().phase, 'preview');
  assert.match(controller.getSnapshot().error, /kiểm tra/);
  assert.equal(calls.filter((x) => x === 'post').length, 1);
});
test('double confirmation cannot issue concurrent POSTs', async () => {
  let resolve;
  const { controller, calls } = setup({ approve: async () => {
    calls.push('post'); await new Promise((done) => { resolve = done; });
  } });
  await controller.load();
  const first = controller.approve('opaque');
  await assert.rejects(controller.approve('opaque'));
  resolve(); await assert.rejects(first);
  assert.equal(calls.filter((x) => x === 'post').length, 1);
});
test('dispose ignores old account/session responses and aborts transport', async () => {
  let resolve, signal;
  const { controller } = setup({ receipt: async (_id, config) => {
    signal = config.signal;
    return new Promise((done) => { resolve = done; });
  } });
  let notifications = 0;
  controller.subscribe(() => notifications++);
  const load = controller.load();
  controller.dispose();
  resolve(receipt); await load;
  assert.equal(signal.aborted, true);
  assert.equal(notifications, 1);
  assert.equal(controller.getSnapshot().phase, 'loading');
});
test('receipt validation rejects cross-round, duplicates, missing evidence and accepts legacy null revision', () => {
  assert.equal(readReceipt({ ...receipt, preview_revision: null }, 'round').preview_revision, null);
  for (const code of ['100', '099', 'A01', 'old_code-1']) {
    const legacy = { ...receipt, preview_revision: null,
      versions: [{ ...receipt.versions[0], public_version_code: code }] };
    assert.equal(readReceipt(legacy, 'round').versions[0].public_version_code, code);
  }
  for (const patch of [{ session_id: 'other' }, { bank_item_id: null }, { bank_item_id: 'bad-id' }, { approved_at: null },
    { versions: [{ version_id: 'bad-id', public_version_code: '105' }] },
    ...['100', '099', '1000'].map((code) => ({ versions: [{ ...receipt.versions[0], public_version_code: code }] })),
    { preview_revision: undefined }, { versions: [receipt.versions[0], receipt.versions[0]] }]) {
    assert.throws(() => readReceipt({ ...receipt, ...patch }, 'round'));
  }
});
test('non-reviewed sessions resume their actual workflow without POST', async () => {
  const { controller, calls } = setup({ session: async () => ({ id: 'round', status: 'generating' }) });
  await controller.load();
  assert.equal(controller.getSnapshot().phase, 'resume');
  await assert.rejects(controller.approve('opaque'));
  assert.deepEqual(calls, ['receipt']);
});
