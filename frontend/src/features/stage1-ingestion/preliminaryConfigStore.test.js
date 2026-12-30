import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    get length() { return map.size; },
    key(index) { return Array.from(map.keys())[index] ?? null; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(k); },
    clear() { map.clear(); },
  };
}

let previousStorage;

beforeEach(() => {
  ensureDomEnvironment();
  previousStorage = window.sessionStorage;
  window.sessionStorage = createMemoryStorage();
});

afterEach(() => {
  window.sessionStorage.clear();
  window.sessionStorage = previousStorage;
});

test('read/write scopes preliminary version selection by user, session, and source revision', async () => {
  const {
    readPreliminaryVersions,
    writePreliminaryVersions,
    clearPreliminaryVersions,
  } = await import('./preliminaryConfigStore.js');

  assert.equal(writePreliminaryVersions('user-1', 'sess-1', 4, 'rev-1'), 4);
  assert.equal(readPreliminaryVersions('user-1', 'sess-1', 'rev-1'), 4);
  assert.equal(readPreliminaryVersions('user-2', 'sess-1', 'rev-1'), null);
  assert.equal(readPreliminaryVersions('user-1', 'sess-2', 'rev-1'), null);

  // Source revision change invalidates stored entry automatically
  assert.equal(readPreliminaryVersions('user-1', 'sess-1', 'rev-2'), null);
  assert.equal(
    window.sessionStorage.getItem(`s03-prelim-config:${JSON.stringify(['user-1', 'sess-1'])}`),
    null,
  );

  // Clamp out-of-range inputs cleanly and clear on demand
  assert.equal(writePreliminaryVersions('user-1', 'sess-1', 99, 'rev-2'), 4);
  assert.equal(readPreliminaryVersions('user-1', 'sess-1', 'rev-2'), 4);
  clearPreliminaryVersions('user-1', 'sess-1');
  assert.equal(readPreliminaryVersions('user-1', 'sess-1', 'rev-2'), null);
});

test('clears all preliminary selections on logout or account switch', async () => {
  const { useAuthStore } = await import('../auth/authStore.js');
  const {
    readPreliminaryVersions,
    writePreliminaryVersions,
  } = await import('./preliminaryConfigStore.js');

  useAuthStore.setState({
    status: 'signed_in',
    session: { user: { id: 'account-a' } },
    sessionVersion: 1,
  });

  writePreliminaryVersions('account-a', 'sess-a', 3, 'rev-a');
  assert.equal(readPreliminaryVersions('account-a', 'sess-a', 'rev-a'), 3);

  // Switch account clears keys
  useAuthStore.setState({
    status: 'signed_in',
    session: { user: { id: 'account-b' } },
    sessionVersion: 2,
  });
  assert.equal(
    window.sessionStorage.getItem(`s03-prelim-config:${JSON.stringify(['account-a', 'sess-a'])}`),
    null,
  );

  writePreliminaryVersions('account-b', 'sess-b', 1, 'rev-b');
  useAuthStore.setState({
    status: 'signed_out',
    session: null,
    sessionVersion: 3,
  });
  assert.equal(
    window.sessionStorage.getItem(`s03-prelim-config:${JSON.stringify(['account-b', 'sess-b'])}`),
    null,
  );
});

test('configuration drafts preserve ordering and mode but never carry across source revisions', async () => {
  const { writeConfigDraft, readConfigDraft } = await import('./preliminaryConfigStore.js');
  writeConfigDraft('u', 's', { n_versions: 4, generation_mode: 'shuffle_only', shuffle_questions: true }, 'r1');
  assert.deepEqual(readConfigDraft('u', 's', 'r1'), {
    n_versions: 4, generation_mode: 'shuffle_only', ordering_preferences: { shuffle_questions: true },
  });
  assert.equal(readConfigDraft('u', 's', 'r2'), null);
});
