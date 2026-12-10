import { useAuthStore } from '../features/auth/authStore.js';

// One in-memory navigation envelope, never persisted in history or storage.
// History contains only an opaque token, so F5 and consumed Back/Forward fetch.
let pending = null;
let revision = 0;
let serial = 0;
const TTL_MS = 5000;
const account = (state) => `${state.user?.id ?? ''}:${state.sessionVersion}`;
const authenticated = (state) => state.status === 'authenticated' && state.user?.id
  && state.signOutStatus !== 'pending';

export function invalidateSessionHandoff() {
  pending = null;
  revision += 1;
}

export const sessionDataRevision = () => revision;

useAuthStore.subscribe((state, previous) => {
  if (!authenticated(state) || account(state) !== account(previous)) invalidateSessionHandoff();
});

export function stageSessionHandoff(detail, path) {
  const state = useAuthStore.getState();
  pending = null;
  if (!authenticated(state) || !detail?.id || detail.user_id !== state.user.id
      || !Array.isArray(detail.source_questions) || !Array.isArray(detail.exam_versions)) return undefined;
  const token = `session-handoff-${++serial}`;
  pending = { token, path, accountKey: account(state), detail: structuredClone(detail), expires: Date.now() + TTL_MS };
  return { sessionHandoff: token };
}

export function takeSessionHandoff(location, sessionId) {
  const state = useAuthStore.getState();
  const entry = pending;
  if (!entry || entry.token !== location?.state?.sessionHandoff) return null;
  pending = null;
  if (!authenticated(state) || account(state) !== entry.accountKey || Date.now() > entry.expires
      || entry.path !== location.pathname || entry.detail.id.toLowerCase() !== sessionId?.toLowerCase()) return null;
  return entry.detail;
}

export async function loadNavigationSession(load, sessionId, location, options) {
  return takeSessionHandoff(location, sessionId) ?? await load(sessionId, options);
}
