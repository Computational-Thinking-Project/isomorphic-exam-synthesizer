import { useAuthStore } from '../auth/authStore.js';
import { normalizeVersions } from '../stage2-config/s04ConfigModel.js';

const PREFIX = 's03-prelim-config:';

function storage() {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage ?? null;
  } catch {
    return null;
  }
}

function key(userId, sessionId) {
  return `${PREFIX}${JSON.stringify([userId ?? null, sessionId])}`;
}

export function clearAllPreliminaryConfigs() {
  const store = storage();
  if (!store) return;
  try {
    const keys = [];
    for (let i = 0; i < store.length; i += 1) {
      const k = store.key(i);
      if (k && k.startsWith(PREFIX)) keys.push(k);
    }
    for (const k of keys) store.removeItem(k);
  } catch {
    // Ignore storage failures so navigation never blocks.
  }
}

// Invalidate all preliminary selections whenever the active account logs out or switches.
useAuthStore.subscribe((next, prev) => {
  const nextUser = next?.session?.user?.id ?? next?.user?.id ?? null;
  const prevUser = prev?.session?.user?.id ?? prev?.user?.id ?? null;
  if (
    next?.status === 'signed_out'
    || next?.signOutStatus === 'signing_out'
    || (prevUser && nextUser && prevUser !== nextUser)
    || (prevUser && !nextUser)
  ) {
    clearAllPreliminaryConfigs();
  }
});

/**
 * Reads a preliminary S03C version count scoped by user, session, and source revision.
 * Automatically clears the entry when `sourceRevision` no longer matches.
 */
export function readPreliminaryVersions(...args) {
  return readConfigDraft(...args)?.n_versions ?? null;
}

export function readConfigDraft(userId, sessionId, expectedSourceRevision = null) {
  if (!userId || !sessionId) return null;
  const store = storage();
  if (!store) return null;
  const storageKey = key(userId, sessionId);
  try {
    const raw = store.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      store.removeItem(storageKey);
      return null;
    }
    const storedRevision = parsed.sourceRevision ?? null;
    const currentRevision = expectedSourceRevision ?? null;
    if (storedRevision !== currentRevision) {
      store.removeItem(storageKey);
      return null;
    }
    const numeric = Number(parsed.n_versions);
    if (!Number.isFinite(numeric)) {
      store.removeItem(storageKey);
      return null;
    }
    // Older entries only contain the count. Never import arbitrary API fields.
    const result = { n_versions: normalizeVersions(numeric) };
    if (['ai_generation', 'shuffle_only'].includes(parsed.generation_mode)) {
      result.generation_mode = parsed.generation_mode;
      result.ordering_preferences = { shuffle_questions: parsed.shuffle_questions === true };
    }
    return result;
  } catch {
    try { store.removeItem(storageKey); } catch { /* ignore */ }
    return null;
  }
}

/**
 * Persists preliminary S03C version count scoped to user, session, and source revision.
 */
export function writePreliminaryVersions(userId, sessionId, versions, sourceRevision = null) {
  return writeConfigDraft(userId, sessionId, { n_versions: versions }, sourceRevision);
}

export function writeConfigDraft(userId, sessionId, draft, sourceRevision) {
  const normalized = normalizeVersions(draft.n_versions);
  if (!userId || !sessionId) return normalized;
  const store = storage();
  if (!store) return normalized;
  try {
    store.setItem(key(userId, sessionId), JSON.stringify({
      n_versions: normalized,
      generation_mode: draft.generation_mode,
      shuffle_questions: draft.shuffle_questions,
      sourceRevision: sourceRevision ?? null,
    }));
  } catch {
    // Storage quota failures should not block selecting a preliminary version count.
  }
  return normalized;
}

/**
 * Clears any stored preliminary S03C selection for the given user + session.
 */
export function clearPreliminaryVersions(userId, sessionId) {
  if (!userId || !sessionId) return;
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(key(userId, sessionId));
  } catch {
    // Ignore storage removal failures.
  }
}
