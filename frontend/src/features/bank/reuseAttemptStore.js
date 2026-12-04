// Persist only request identity/body, never auth credentials or exam content.
export function reuseAttemptStore(scope, bankId, storage) {
  const key = `ext04:reuse:${scope}:${bankId}`;
  const getStorage = () => storage ?? globalThis.sessionStorage;
  return {
    read() {
      const value = getStorage().getItem(key);
      if (!value) return null;
      const attempt = JSON.parse(value);
      const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const body = attempt?.body;
      if (!attempt || typeof attempt.key !== 'string' || !attempt.key.trim() || attempt.key.length > 200
        || !['original', 'version'].includes(attempt.body?.source_type)
        || !['ai_generation', 'shuffle_only'].includes(attempt.body?.generation_mode)
        || !uuid.test(attempt.sourceSessionId)
        || (body.source_type === 'version' ? !uuid.test(body.source_version_id) : body.source_version_id != null)
        || Object.keys(body).some((name) => !['source_type', 'source_version_id', 'generation_mode'].includes(name))) {
        throw new Error('Invalid saved reuse request');
      }
      return attempt;
    },
    write(attempt) { getStorage().setItem(key, JSON.stringify(attempt)); },
    clear() { getStorage().removeItem(key); },
  };
}
