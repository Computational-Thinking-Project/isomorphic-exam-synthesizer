// Remembers, per browser, that a session's source rows came from a PDF ingest at a given
// source revision, so the "extracted by AI" reminder survives a page reload. Any later
// source write changes the revision and the reminder no longer matches.
import { isSourceUuid } from '../../services/sourceConfirmation.js';

const key = (sessionId) => `stage1-pdf-source:${sessionId}`;

function storage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export function markPdfSource(sessionId, revision) {
  if (!sessionId || !isSourceUuid(revision)) return;
  try { storage()?.setItem(key(sessionId), revision.toLowerCase()); } catch { /* storage full or blocked */ }
}

export function clearPdfSource(sessionId) {
  if (!sessionId) return;
  try { storage()?.removeItem(key(sessionId)); } catch { /* storage blocked */ }
}

export function isPdfSource(sessionId, revision) {
  if (!sessionId || !isSourceUuid(revision)) return false;
  try { return storage()?.getItem(key(sessionId)) === revision.toLowerCase(); } catch { return false; }
}
