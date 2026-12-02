import { isSourceUuid } from '../../services/sourceConfirmation.js';

export function createPdfIngestIntentStore(accountId, sessionId) {
  const key = `stage1-pdf-ingest:${JSON.stringify([accountId, sessionId])}`;
  function storage() {
    if (!accountId || !window.sessionStorage) throw new Error('PDF ingestion storage unavailable');
    return window.sessionStorage;
  }
  return {
    read() {
      const value = storage().getItem(key);
      if (value === null) return null;
      const intent = JSON.parse(value);
      if (!isSourceUuid(intent?.sourceRevision) || !isSourceUuid(intent?.operationId)) {
        throw new Error('Invalid PDF ingest intent');
      }
      return intent;
    },
    save(intent) {
      storage().setItem(key, JSON.stringify({
        operationId: intent.operationId, sourceRevision: intent.sourceRevision,
      }));
    },
    clear() { storage().removeItem(key); },
  };
}
