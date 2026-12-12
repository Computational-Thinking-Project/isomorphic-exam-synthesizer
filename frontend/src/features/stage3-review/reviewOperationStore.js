const VALID_REVERT_STATUSES = ['approved', 'pending_review'];
const REVIEW_ACTIONS = ['accept', 'reject', 'revert', 'unapprove'];

export function validateReviewResponse(action, sessionId, id, response) {
  if (!response || !REVIEW_ACTIONS.includes(action)) return false;
  if (typeof response.question_id !== 'string' || !response.question_id.trim()) return false;
  if (action === 'reject') {
    if (response.session_id !== undefined && response.session_id !== null && response.session_id !== sessionId) return false;
    return response.regenerated_from_id === id && response.question_id !== id;
  }
  if (typeof response.session_id !== 'string' || !response.session_id || response.session_id !== sessionId) return false;
  if (response.is_current !== true) return false;
  if (action === 'accept') return response.question_id === id && response.status === 'approved';
  if (action === 'unapprove') return response.question_id === id && response.status === 'pending_review';
  return response.is_reverted === true && VALID_REVERT_STATUSES.includes(response.status);
}
export function reviewOperationStore(userId, sessionId, storage = globalThis.sessionStorage) {
  const key = `review:operations:v1:${userId}:${sessionId}`;
  return {
    read() {
      const records = JSON.parse(storage.getItem(key) || '[]');
      if (!Array.isArray(records) || records.length > 1000) throw new Error('Invalid review operations');
      for (const entry of records) {
        if (!Array.isArray(entry) || entry.length !== 2) throw new Error('Invalid review entry');
        const [id, record] = entry;
        if (typeof id !== 'string' || !REVIEW_ACTIONS.includes(record?.action)
          || typeof record.attempt?.key !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(record.attempt.key)
          || !Array.isArray(record.attempt.reasons) || record.attempt.reasons.some(reason => typeof reason !== 'string')
          || record.attempt.reasons.length > 20 || record.attempt.reasons.some(reason => reason.length > 100)
          || !['pending', 'unknown', 'confirmed', 'failed'].includes(record.status)
          || record.qNo < 1 || record.versionIndex < 1 || !Number.isInteger(record.qNo) || !Number.isInteger(record.versionIndex)) throw new Error('Invalid review operation');
        record.binding = JSON.stringify([record.action, id]);
      }
      return records;
    },
    write(records) {
      if (!records.length) { storage.removeItem(key); return; }
      storage.setItem(key, JSON.stringify(records.map(([id, record]) => [id, {
        action: record.action, attempt: record.attempt, binding: record.binding,
        qNo: record.qNo, versionIndex: record.versionIndex, status: record.status,
        response: record.response && { session_id: record.response.session_id, question_id: record.response.question_id,
          regenerated_from_id: record.response.regenerated_from_id, status: record.response.status,
          is_current: record.response.is_current, is_reverted: record.response.is_reverted },
      }])));
    },
  };
}

export function clearReviewOperations(userId, storage = globalThis.sessionStorage) {
  if (!storage) return;
  const prefix = `review:operations:v1:${userId}:`;
  for (let index = storage.length - 1; index >= 0; index--) {
    const key = storage.key(index);
    if (key?.startsWith(prefix)) storage.removeItem(key);
  }
}
