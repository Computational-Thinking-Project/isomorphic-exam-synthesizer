import { api } from './api.js';
import { isSourceUuid } from './sourceConfirmation.js';
import { sourceQuestionOptions } from '../features/stage1-ingestion/sourceQuestionOptions.js';

const same = (a, b) => isSourceUuid(a) && a.toLowerCase() === b.toLowerCase();
const failure = () => Object.assign(new Error('Phản hồi lưu nguồn không hợp lệ. Hãy đối soát trước khi tiếp tục.'),
  { code: 'ERR_SOURCE_WRITE_RESPONSE', outcomeUncertain: true });
const sessionPath = (id) => {
  if (!isSourceUuid(id)) throw Object.assign(new Error('Phiên không hợp lệ.'), { code: 'ERR_SOURCE_WRITE_INPUT' });
  return `/sessions/${id}`;
};
export function isSourceQuestionRow(q, sessionId) {
  const raw = q?.options;
  const shape = Array.isArray(raw) ? raw.length === 4 && raw.every(v => typeof v === 'string')
    : raw && typeof raw === 'object' && Object.keys(raw).length === 4
      && ['A', 'B', 'C', 'D'].every(k => typeof raw[k] === 'string');
  const options = sourceQuestionOptions(raw);
  return q && same(q.id, q.id) && same(q.session_id, sessionId)
    && Number.isInteger(q.question_no) && q.question_no > 0
    && typeof q.raw_content === 'string' && typeof q.correct_key === 'string'
    && shape && Object.values(options).every(v => typeof v === 'string')
    && (q.solution_md === null || typeof q.solution_md === 'string')
    && typeof q.has_missing_answer === 'boolean' && typeof q.has_security_warning === 'boolean';
}
export async function updateSourceQuestion(sessionId, questionId, payload, { signal } = {}) {
  const path = sessionPath(sessionId);
  if (!isSourceUuid(questionId) || !isSourceUuid(payload?.source_revision)) {
    throw Object.assign(new Error('Câu hỏi hoặc revision không hợp lệ.'), { code: 'ERR_SOURCE_WRITE_INPUT' });
  }
  const { status, data } = await api.patch(`${path}/source-questions/${questionId}`, payload,
    { signal, authReplay: false });
  if (status !== 200 || !same(data?.session_id, sessionId) || !isSourceUuid(data.source_revision)
    || !isSourceQuestionRow(data.question, sessionId) || !same(data.question.id, questionId)
    || !['A', 'B', 'C', 'D'].includes(data.question.correct_key) || data.question.has_missing_answer
    || !data.question.raw_content.trim()
    || Object.values(sourceQuestionOptions(data.question.options)).some(v => !v.trim())) throw failure();
  return data;
}
export async function reconcileSourceWrite(sessionId, sourceRevision, { signal } = {}) {
  const path = sessionPath(sessionId);
  if (!isSourceUuid(sourceRevision)) throw failure();
  const { status, data } = await api.post(`${path}/source-writes/reconcile`,
    { source_revision: sourceRevision }, { signal, authReplay: false });
  if (status !== 200 || !same(data?.session_id, sessionId) || !isSourceUuid(data.source_revision)
    || !['fenced', 'revision_advanced', 'source_locked'].includes(data.outcome)
    || typeof data.status !== 'string' || !Array.isArray(data.source_questions)
    || !data.source_questions.every(q => isSourceQuestionRow(q, sessionId))
    || new Set(data.source_questions.map(q => q.id)).size !== data.source_questions.length
    || (data.outcome !== 'source_locked' && data.status !== 'draft')
    || (data.outcome !== 'source_locked' && same(data.source_revision, sourceRevision))) throw failure();
  return data;
}
