/* global window, document, setTimeout */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import Stage2ConfigPage from '../../../src/features/stage2-config/Stage2ConfigPage.jsx';
import PublicEntryShell from '../../../src/features/entry/PublicEntryShell.jsx';
import { useAuthStore } from '../../../src/features/auth/authStore.js';
import Stage3ReviewPage from '../../../src/features/stage3-review/Stage3ReviewPage.jsx';
import '../../../src/index.css';
import { observeReviewArrival } from '../review/arrivalObservations.js';
observeReviewArrival();

// Only this test entry imports these adapters. Nothing calls a real API or persists a mutation.
const params = new window.URLSearchParams(window.location.search);
const scenario = params.get('scenario') || 'default';
const id = 's06-local-review';
const count = scenario === 'long' ? 40 : 5;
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

// This entry owns all simulated generation state; no API adapter is installed in product code.
useAuthStore.setState({ status: 'authenticated', user: { id: 'fixture-teacher' }, sessionVersion: 1 });
const initialScreen = params.get('screen') || 's04';
const mode = params.get('mode') === 'shuffle_only' ? 'shuffle_only' : 'ai_generation';
const total = count * versions;
let config = { n_versions: versions, generation_mode: mode, active_variation_modes: ['parameter_variation'],
  ordering_preferences: { shuffle_questions: false, shuffle_options: false } };
let job = { status: window.location.pathname.endsWith('/stage3') ? 'generated' : initialScreen === 's04' ? 'blueprinted' : scenario === 'generated' ? 'generated' : 'generating',
  start: window.performance.now(), base: 0, duration: scenario === 'slow' ? 24000 : 2500, done: 0 };
if (scenario === 'partial-unknown' && initialScreen === 's05') job.status = 'partial_generated';
let recovered = false, resynced = false;
function snapshot() {
  if (scenario === 'partial-unknown' && job.status === 'partial_generated' && !job.retry) {
    data.session_status = job.status;
    data.read_only = true;
    return { session_status: job.status, progress: null, question_statuses: {} };
  }
  if (job.status === 'generating') {
    const ratio = Math.min(1, (window.performance.now() - job.start) / job.duration);
    job.done = Math.min(total, job.base + Math.floor(ratio * (total - job.base)));
    if (ratio === 1 && scenario !== 'hundred-generating') job.status = scenario === 'partial' && !job.retry ? 'partial_generated'
      : scenario === 'failed' && !job.retry ? 'failed' : 'generated';
    if (job.status === 'partial_generated') job.done = Math.max(0,total - 1);
  }
  if (job.status === 'generated') job.done = total;
  const statuses = {};
  for (let i = 0; i < job.done; i++) statuses[(Math.floor(i / count) + 1) + '-' + (i % count + 1)] = { status: 'done' };
  data.session_status = job.status;
  data.generation_mode = mode;
  data.read_only = job.status === 'partial_generated';
  return { session_status: job.status, generation_error_code: job.status === 'failed' ? 'ERR_GENERATION_INTERRUPTED' : null,
    progress: { hasData: true, completedCount: job.done, totalCount: total, percent: Math.round(job.done / total * 100), session_status: job.status, is_partial: job.status === 'partial_generated' },
    question_statuses: statuses };
}
function useFixtureStream(_id, options) {
  const [, refresh] = React.useState(0);
  React.useEffect(() => {
    if (!options.enabled) return undefined;
    const timer = window.setInterval(() => refresh(value => value + 1), 200);
    return () => window.clearInterval(timer);
  }, [options.enabled]);
  const snap = snapshot();
  React.useEffect(() => {
    if (options.enabled && scenario === 'history' && !resynced) { resynced = true; void options.onResync?.(id); }
  }, [options.enabled, options.onResync]);
  return { progress: snap.progress, questionStatuses: snap.question_statuses, warnings: scenario === 'warning' ? [{ message: 'Một câu cần đối chiếu điều kiện xác định.' }] : [],
    isDone: ['generated','partial_generated','failed'].includes(job.status),
    connectionState: scenario === 'disconnect' && !recovered ? 'disconnected' : 'connected',
    error: null, reconnectCount: 0, reconnect: () => { recovered = true; refresh(value => value + 1); } };
}
const generationProps = {
  loadSession: async () => ({ id, title: data.title, status: job.status, config,
    source_questions: data.source_questions, blueprint_summary: { is_ready: true, is_stale: false, total_questions: count,
      supported_modes: [{ id: 'parameter_variation', is_available: true, question_count: count }] }, ...snapshot() }),
  fetchGenSnapshot: async () => snapshot(),
  saveConfig: async (_id, saved) => { config = saved; },
  startGen: async () => { job = { status: 'generating', start: window.performance.now(), base: 0, done: 0, duration: scenario === 'slow' ? 24000 : 2500 }; },
  retryGen: async () => { job = { ...job, status: 'generating', start: window.performance.now(), base: job.done, duration: 2500, retry: true }; },
  useSSEHook: useFixtureStream,
};
const reviewLoad = props.loadSession;
props.loadSession = async () => {
  snapshot();
  if (job.status === 'generating') throw error(409, 'ERR_REVIEW_STATE_CONFLICT', 'Phiên vẫn đang tạo đề.');
  if (job.status === 'partial_generated') {
    data.versions[data.versions.length - 1].slots[count - 1].candidate = null;
    data.progress.missing_slots = 1;
  }
  return reviewLoad();
};
function Destination() { return <main style={{padding:32}}><h1>Thư viện đề của fixture</h1><Link to={'/session/' + id + '/stage2' + window.location.search}>Mở lại phiên</Link></main>; }
createRoot(document.getElementById('root')).render(<React.StrictMode><BrowserRouter><Routes>
  <Route element={<PublicEntryShell />}><Route path="/session/:sessionId/stage2" element={<Stage2ConfigPage {...generationProps} />} /></Route>
  <Route path="/session/:sessionId/stage3" element={<Stage3ReviewPage {...props} />} />
  <Route path="/" element={<Navigate to={'/session/' + id + '/stage2' + window.location.search} replace />} />
  <Route path="*" element={<Destination />} />
</Routes></BrowserRouter></React.StrictMode>);
