import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  beginLibraryLogin,
  peekLibraryLogin,
  takeLibraryLogin,
  committedLibraryIntent,
  makeHeroLibraryIntent,
  committedHeroLibraryIntent,
  LIBRARY_TICKET_TTL,
} from './libraryArrivalIntent.js';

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

test('S00 -> S02 PUSH transition only animates for the matching authenticated account and route', () => {
  const intent = makeHeroLibraryIntent({
    event: { detail: 1, button: 0, defaultPrevented: false },
    from: '/',
    fromKey: 'hero',
    accountKey: 'A:2',
    now: () => 12,
    paper: { left: 100, top: 80, width: 640, height: 360 },
    logo: { left: 32, top: 8, width: 176, height: 38 },
    story: null,
    cta: { left: 72, top: 680, width: 140, height: 48 },
  });
  assert.equal(intent.kind, 'hero-to-library');
  assert.equal(intent.instant, false);
  assert.deepEqual(intent.cta, { left: 72, top: 680, width: 140, height: 48 });
  const location = { pathname: '/dashboard', key: 'library' };
  assert.equal(committedHeroLibraryIntent(intent, 'hero', location, 'PUSH', 'A:2', false).instant, false);
  assert.equal(committedHeroLibraryIntent(intent, 'hero', location, 'PUSH', 'A:2', true).instant, true);
  assert.equal(committedHeroLibraryIntent(intent, 'hero', location, 'POP', 'A:2', false), null);
  assert.equal(committedHeroLibraryIntent(intent, 'hero', location, 'PUSH', 'B:3', false), null);
  assert.equal(committedHeroLibraryIntent(intent, 'other', location, 'PUSH', 'A:2', false), null);
  assert.equal(committedHeroLibraryIntent(intent, 'hero', { ...location, pathname: '/settings' }, 'PUSH', 'A:2', false), null);
});

test('omitted navigation reads the browser navigation entry', (t) => {
  const storage = memory();
  beginLibraryLogin({ detail: 1 }, { storage, now: () => 1000 });
  const original = Object.getOwnPropertyDescriptor(globalThis, 'performance');
  t.after(() => Object.defineProperty(globalThis, 'performance', original));
  for (const [type, expected] of [['navigate', 'pointer'], ['reload', null]]) {
    Object.defineProperty(globalThis, 'performance', {
      configurable: true,
      value: { getEntriesByType: (kind) => (kind === 'navigation' ? [{ type }] : []) },
    });
    assert.equal(peekLibraryLogin({ storage, now: () => 1000 })?.input ?? null, expected);
  }
  Object.defineProperty(globalThis, 'performance', { configurable: true, value: {} });
  assert.equal(peekLibraryLogin({ storage, now: () => 1000 }), null);
});
