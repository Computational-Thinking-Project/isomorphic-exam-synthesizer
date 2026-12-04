import assert from 'node:assert/strict';
import { test } from 'node:test';
import { beginLibraryLogin, peekLibraryLogin, takeLibraryLogin, committedLibraryIntent, LIBRARY_TICKET_TTL } from './libraryArrivalIntent.js';

function memory() {
  const data = new Map();
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: (key) => data.delete(key) };
}

test('OAuth presentation ticket is one-use, expiring, and retains keyboard modality without account data', () => {
  const storage = memory();
  const options = { storage, navigation: 'navigate', now: () => 1000 };
  beginLibraryLogin({ detail: 0 }, options);
  assert.deepEqual(peekLibraryLogin(options), { version: 1, issuedAt: 1000, input: 'keyboard' });
  assert.equal(takeLibraryLogin(options).input, 'keyboard');
  assert.equal(takeLibraryLogin(options), null);
  for (const navigation of ['reload', 'back_forward', undefined]) {
    beginLibraryLogin({ detail: 1 }, options);
    assert.equal(takeLibraryLogin({ ...options, navigation }), null);
    assert.equal(peekLibraryLogin(options), null);
  }
  for (const at of [999, 1001 + LIBRARY_TICKET_TTL]) {
    beginLibraryLogin({ detail: 1 }, options);
    assert.equal(takeLibraryLogin({ ...options, now: () => at }), null);
  }
});

test('Corrupt or inaccessible storage never blocks Login and never creates an arrival', () => {
  let removed = 0;
  const storage = { getItem: () => '{bad', setItem: () => { throw Error(); }, removeItem() { removed++; } };
  assert.equal(beginLibraryLogin({ detail: 1 }, { storage }), null);
  assert.equal(peekLibraryLogin({ storage, navigation: 'navigate' }), null);
  assert.equal(removed, 0, 'a render-time peek must only read storage');
  assert.equal(takeLibraryLogin({ storage, navigation: 'navigate' }), null);
  assert.equal(removed, 1);
});

test('Only a verified Login REPLACE for the current account and location may animate', () => {
  const intent = { kind: 'verified-login', fromKey: 'login', accountKey: 'A:2', instant: false, startedAt: 2 };
  const location = { pathname: '/dashboard', key: 'library' };
  assert.equal(committedLibraryIntent(intent, 'login', location, 'REPLACE', 'A:2', false).instant, false);
  assert.equal(committedLibraryIntent(intent, 'login', location, 'REPLACE', 'A:2', true).instant, true);
  assert.equal(committedLibraryIntent(intent, 'login', location, 'POP', 'A:2', false), null);
  assert.equal(committedLibraryIntent(intent, 'login', location, 'REPLACE', 'B:3', false), null);
  assert.equal(committedLibraryIntent(intent, 'old', location, 'REPLACE', 'A:2', false), null);
  assert.equal(committedLibraryIntent(intent, 'login', { ...location, pathname: '/settings' }, 'REPLACE', 'A:2', false), null);
});
