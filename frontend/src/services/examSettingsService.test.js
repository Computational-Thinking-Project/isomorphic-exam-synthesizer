import assert from 'node:assert/strict';
import { test } from 'node:test';
import { api } from './api.js';
import { examSettingsClient } from './examSettingsService.js';
import { emptyDraft } from '../features/settings/examMetadata.js';

const empty = () => Object.fromEntries(Object.keys(emptyDraft()).map((key) => [key, null]));

test('Settings uses the authenticated API path and forwards sparse PATCH, null and abort signals', async (t) => {
  const originalGet = api.get, originalPatch = api.patch;
  t.after(() => { api.get = originalGet; api.patch = originalPatch; });
  const signal = new AbortController().signal;
  api.get = async (path, options) => { assert.equal(path, '/users/me/settings'); assert.equal(options.signal, signal); return { data: empty() }; };
  api.patch = async (path, patch, options) => {
    assert.equal(options.authReplay, false);
    assert.equal(path, '/users/me/settings'); assert.deepEqual(patch, { school: null, grade: 12 }); assert.equal(options.signal, signal);
    return { data: { ...empty(), grade: 12 } };
  };
  assert.deepEqual(await examSettingsClient.load({ signal }), empty());
  assert.equal((await examSettingsClient.save({ school: null, grade: 12 }, { signal })).grade, 12);
  api.get = async () => ({ data: { school: null } });
  await assert.rejects(examSettingsClient.load({ signal }), /Invalid settings response/);
});
