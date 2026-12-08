import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useAuthStore } from '../features/auth/authStore.js';
import { createSessionOpener } from '../features/dashboard/sessionDestination.js';
import { invalidateSessionHandoff, stageSessionHandoff, takeSessionHandoff, loadNavigationSession } from './sessionHandoff.js';

const path = '/session/s/stage2';
const detail = { id: 's', user_id: 'alice', status: 'configured', source_questions: [], exam_versions: [] };
function prepare() {
  useAuthStore.getState().setUser({ id: 'alice' });
  return { pathname: path, state: stageSessionHandoff(detail, path) };
}

test('handoff is isolated, single-consume; retry, direct URL and Back fetch', async () => {
  const location = prepare();
  let reads = 0;
  const load = async () => { reads++; return detail; };
  const handed = await loadNavigationSession(load, 's', location);
  assert.deepEqual(handed, detail);
  assert.notEqual(handed, detail);
  await loadNavigationSession(load, 's', location);
  await loadNavigationSession(load, 's', { pathname: path });
  assert.equal(reads, 2);
});

for (const reason of ['logout', 'account', 'session', 'mutation', 'signout-pending']) {
  test(`handoff is invalidated on ${reason}`, () => {
    const location = prepare();
    if (reason === 'logout') useAuthStore.getState().setSession(null);
    if (reason === 'account') useAuthStore.getState().setUser({ id: 'bob' });
    if (reason === 'session') useAuthStore.getState().setUser({ id: 'alice' });
    if (reason === 'mutation') invalidateSessionHandoff();
    if (reason === 'signout-pending') useAuthStore.setState({ signOutStatus: 'pending' });
    assert.equal(takeSessionHandoff(location, 's'), null);
  });
}

test('wrong destination/session and expired envelopes cannot be used', (t) => {
  assert.equal(takeSessionHandoff({ ...prepare(), pathname: '/different' }, 's'), null);
  assert.equal(takeSessionHandoff(prepare(), 'other'), null);
  const location = prepare();
  const later = Date.now() + 6000;
  t.mock.method(Date, 'now', () => later);
  assert.equal(takeSessionHandoff(location, 's'), null);
});

test('incomplete confirmation responses and another owner are not navigation detail', () => {
  prepare();
  assert.equal(stageSessionHandoff({ session_id: 's', status: 'blueprinted' }, path), undefined);
  assert.equal(stageSessionHandoff({ ...detail, user_id: 'bob' }, path), undefined);
});

test('opener hands its freshly fetched detail to the unchanged destination', async () => {
  prepare();
  let reads = 0;
  let destination;
  const opener = createSessionOpener({
    load: async () => { reads++; return detail; },
    navigate: (pathname, options) => { destination = { pathname, state: options.state }; },
    navigationState: stageSessionHandoff,
    isCurrent: () => true,
  });
  await opener.open('s');
  const actual = await loadNavigationSession(async () => { reads++; }, 's', destination);
  assert.deepEqual(actual, detail);
  assert.equal(reads, 1);
});
