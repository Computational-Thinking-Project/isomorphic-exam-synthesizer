import { isSourceUuid } from '../../services/sourceConfirmation.js';

// Metadata only: never persist question text, solutions, files or a payload digest.
export function createSourceWriteIntentStore(accountId, sessionId) {
  const key = `stage1-source-write:${JSON.stringify([accountId, sessionId])}`;
  const storage = () => {
    if (!accountId || !window.sessionStorage) throw new Error('Source write storage unavailable');
    return window.sessionStorage;
  };
  function validate(value) {
    const expected = ['version', 'kind', 'sessionId', 'expectedSourceRevision',
      ...(value?.kind === 'source-edit' ? ['questionId'] : [])];
    if (!value || value.version !== 1 || !['source-edit', 'legacy-ingest'].includes(value.kind)
      || !isSourceUuid(value.sessionId) || value.sessionId.toLowerCase() !== sessionId.toLowerCase()
      || !isSourceUuid(value.expectedSourceRevision)
      || (value.kind === 'source-edit' && !isSourceUuid(value.questionId))
      || Object.keys(value).length !== expected.length || !expected.every(k => k in value)) {
      throw new Error('Invalid source write metadata');
    }
    return value;
  }
  return {
    read() {
      const raw = storage().getItem(key);
      return raw === null ? null : validate(JSON.parse(raw));
    },
    save(value) { storage().setItem(key, JSON.stringify(validate(value))); },
    clear() { storage().removeItem(key); },
  };
}
