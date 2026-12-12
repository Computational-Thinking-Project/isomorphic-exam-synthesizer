/* global window, document, setTimeout */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import Stage3ReviewPage from '../../../src/features/stage3-review/Stage3ReviewPage.jsx';
import '../../../src/index.css';
import { prepareS05ReviewArrival } from '../../../src/features/stage2-config/s05ReviewArrival.js';
import { useAuthStore } from '../../../src/features/auth/authStore.js';
import { observeReviewArrival } from './arrivalObservations.js';
observeReviewArrival();

// Only this test entry imports these adapters. Nothing calls a real API or persists a mutation.
const params = new window.URLSearchParams(window.location.search);
const scenario = params.get('scenario') || 'default';
const id = 's06-local-review';
const requestedCount = Number(params.get('count'));
const count = Number.isInteger(requestedCount) && requestedCount >= 1 && requestedCount <= 100
  ? requestedCount
  : scenario === 'long' ? 40 : 5;
const versions = Math.max(1, Math.min(4, Number(params.get('n')) || 2));
const delay = params.get('delay') === 'slow' ? 1600 : 160;
const wait = () => new Promise(resolve => setTimeout(resolve, delay));
const question = number => ({ content: `**Câu ${number}.** Với $x \\ne 3$, rút gọn biểu thức $P = \\frac{x^2-9}{x-3}$.`,
  options: { A: '$x+3$', B: '$x-3$', C: '$x^2-3$', D: '$1$' }, correct_key: 'A',
  solution_md: 'Ta có $x^2-9=(x-3)(x+3)$. Với $x \\ne 3$, suy ra $P=x+3$.\n\nChọn **A**.' });
const data = { session_id: id, title: 'Ôn tập Đại số', session_status: 'generated', read_only: false,
  generation_mode: 'ai_variants', confirmation_id: 'fixture-confirmation', job_snapshot_id: 'fixture-job',
  sources: Array.from({ length: count }, (_, i) => ({ ...question(i + 1), source_question_id: `source-${i + 1}`, question_no: i + 1 })),
  versions: Array.from({ length: versions }, (_, i) => ({ version_index: i + 1, version_code: i === 1 ? 'ALG-B' : String(101 + i),
    slots: Array.from({ length: count }, (_, j) => ({ question_no: j + 1, source_question_id: `source-${j + 1}`, result_kind: 'AI_GENERATED',
      candidate: { ...question(j + 1), candidate_id: `candidate-${i + 1}-${j + 1}`, status: 'pending_review', origin: 'ai_generated' } })),
  })), progress: { expected_slots: count * versions, current_slots: count * versions, approved_slots: 0, missing_slots: 0, ready: false } };
const allSlots = () => data.versions.flatMap(version => version.slots);
if (scenario === 'long') {
  data.sources[0].content += '\n\n' + 'Đối chiếu điều kiện xác định trước khi biến đổi biểu thức. '.repeat(60);
  data.versions[0].slots[0].candidate.solution_md += '\n\n' + 'Một bước giải thích dài vẫn phải đọc và cuộn được. '.repeat(70);
}
if (scenario === 'warning') Object.assign(data.versions[0].slots[0].candidate, {
  has_warning: true, warning_message: 'Cần đối chiếu điều kiện xác định.', origin: 'confirmed_source_fallback', is_fallback: true,
});
if (scenario === 'partial') {
  data.session_status = 'partial_generated'; data.read_only = true;
  data.versions[0].slots[0].candidate = null;
  Object.assign(data.progress, { current_slots: count * versions - 1, missing_slots: 1 });
}
if (scenario === 'recovery') data.versions[0].slots[0].candidate.status = 'regenerating';
if (scenario === 'readonly') data.read_only = true;
if (scenario === 'shuffle') {
  data.generation_mode = 'shuffle_only';
  allSlots().forEach(slot => { slot.result_kind = 'ORIGINAL_CLONE'; slot.candidate.origin = 'original_clone'; });
}
if (scenario === 'approved') {
  allSlots().forEach(slot => { slot.candidate.status = 'approved'; });
  data.session_status = 'reviewed';
  Object.assign(data.progress, { approved_slots: count * versions, ready: true });
}
let failNextRead = false;
function updateProgress() {
  const approved = allSlots().filter(slot => slot.candidate?.status === 'approved').length;
  data.progress.approved_slots = approved;
  data.progress.ready = approved === count * versions;
  data.session_status = data.progress.ready ? 'reviewed' : 'generated';
}
const error = (status, code, message) => ({ response: { status, data: { error_code: code, message } } });
async function loadSession() {
  await wait();
  if (scenario === 'locked') throw error(423, 'ERR_SESSION_LOCKED', 'Phiên đã khóa.');
  if (scenario === 'generating') throw error(409, 'ERR_REVIEW_STATE_CONFLICT', 'Phiên vẫn đang tạo mã đề.');
  if (failNextRead) { failNextRead = false; throw error(503, 'FIXTURE_READ_FAILED', 'Chưa đọc được snapshot.'); }
  return window.structuredClone(data);
}
const attempts = new Map();
async function mutate(kind, candidateId, key) {
  await wait();
  if (attempts.has(key)) return attempts.get(key);
  const slot = allSlots().find(item => item.candidate?.candidate_id === candidateId);
  if (!slot) throw error(409, 'ERR_REVIEW_STATE_CONFLICT', 'Candidate đã thay đổi.');
  if (kind === 'accept') slot.candidate.status = 'approved';
  else slot.candidate = { ...question(slot.question_no), candidate_id: `${candidateId}-replacement`, status: 'pending_review',
    origin: kind === 'revert' ? 'reverted' : 'ai_generated', is_reverted: kind === 'revert' };
  updateProgress();
  if (scenario === 'sync-error') failNextRead = true;
  const result = { question_id: slot.candidate.candidate_id };
  attempts.set(key, result);
  return result;
}
const props = { loadSession,
  loadSessionDetail: async () => ({ id, title: data.title, status: scenario === 'locked' ? 'exported' : data.session_status }),
  recoverSession: async () => { await wait(); return { snapshot: window.structuredClone(data), has_active_operation: true }; },
  retryGen: async () => { await wait(); },
  acceptQuestionFn: (_id, candidate, key) => mutate('accept', candidate, key),
  regenerateQuestionFn: (_id, candidate, key) => mutate('regenerate', candidate, key),
  revertQuestionFn: (_id, candidate, key) => mutate('revert', candidate, key),
  confirmShuffleOnlyFn: async () => {
    allSlots().forEach(slot => { slot.candidate.status = 'approved'; }); updateProgress();
    return { session_status: data.session_status, progress: data.progress };
  },
};
function Destination() {
  return <main style={{ padding: 32 }}><h1>Đích điều hướng của fixture</h1><p>Không có API, sinh đề hoặc PDF thật.</p>
    <Link to={`/session/${id}/stage3${window.location.search}`}>Quay lại S06</Link></main>;
}
function ArrivalLauncher() {
  const navigate = useNavigate();
  return <main style={{padding:32}}><h1>Fixture arrival S06</h1><p>Chỉ kiểm arrival độc lập; gate S05 được kiểm ở generation fixture.</p>
    <button type="button" onClick={() => {
      const account = useAuthStore.getState();
      const accountKey = `${account.user?.id ?? ''}:${account.sessionVersion}`;
      const state = prepareS05ReviewArrival(id, accountKey, 'review-fixture', {runKey:`fixture:${window.performance.now()}`});
      navigate(`/session/${id}/stage3${window.location.search}`, {replace:true,state});
    }}>Chạy arrival S06</button></main>;
}
createRoot(document.getElementById('root')).render(<React.StrictMode><BrowserRouter><Routes>
  <Route path="/session/:sessionId/stage3" element={<Stage3ReviewPage {...props} />} />
  <Route path="/session/:sessionId/stage2" element={<ArrivalLauncher />} />
  <Route path="/" element={<Navigate to={`/session/${id}/${params.get('arrival') === '1' ? 'stage2' : 'stage3'}${window.location.search}`} replace />} />
  <Route path="*" element={<Destination />} />
</Routes></BrowserRouter></React.StrictMode>);
