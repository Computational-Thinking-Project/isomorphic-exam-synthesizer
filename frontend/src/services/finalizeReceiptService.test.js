import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api } from './api.js';
import { finalizeReceiptClient } from './finalizeReceiptService.js';
import { adaptPreviewSnapshot } from './stage3PreviewService.js';

test('EXT approval sends only opaque revision, with transport cancellation', async () => {
  const original = api.post;
  const signal = new AbortController().signal;
  let request;
  try {
    api.post = async (...args) => { request = args; return { data: { ok: true } }; };
    await finalizeReceiptClient.approve('round/id', 'opaque+revision', { signal });
    assert.deepEqual(request, ['/sessions/round%2Fid/finalize/approve',
      { preview_revision: 'opaque+revision' }, { signal, authReplay: false }]);
  } finally { api.post = original; }
});
test('receipt uses read-only exact-session route and no-store', async () => {
  const original = api.get;
  const signal = new AbortController().signal;
  let request;
  try {
    api.get = async (...args) => { request = args; return { data: { session_id: 'round' } }; };
    assert.deepEqual(await finalizeReceiptClient.receipt('round', { signal }), { session_id: 'round' });
    assert.deepEqual(request, ['/sessions/round/finalize/receipt',
      { signal, headers: { 'Cache-Control': 'no-store' } }]);
  } finally { api.get = original; }
});
test('preview adapter retains EXT destination, metadata and opaque revision without inventing MVP fields', () => {
  const context = { preview_revision: 'opaque', title: 'Đề mẫu', metadata: { subject: 'Toán' },
    save_action: 'create_new', bank_item_id: null, bank_display_name: 'Bộ mới',
    version_mapping: [{ version_id: 'v', public_version_code: '105' }] };
  const preview = adaptPreviewSnapshot({ session_id: 'round', ...context });
  for (const [key, value] of Object.entries(context)) assert.deepEqual(preview[key], value);
  assert.equal(Object.hasOwn(adaptPreviewSnapshot({ session_id: 'mvp' }), 'preview_revision'), false);
});
