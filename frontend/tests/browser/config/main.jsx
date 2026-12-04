/* global document, window */
import React from 'react';
import { createRoot } from 'react-dom/client';
import axios from 'axios';
import App from '../../../src/App.jsx';
import { api } from '../../../src/services/api.js';
import '../../../src/index.css';

const id = '10000000-0000-4000-8000-000000000077';
let detail = { id, user_id: 'fixture-teacher', title: 'Đề Đại số kiểm motion', subject: 'Toán', grade: 10,
  status: 'draft', created_at: '2026-12-02T00:00:00Z', updated_at: '2026-12-02T00:00:00Z',
  source_revision: '20000000-0000-4000-8000-000000000077', exam_versions: [],
  blueprint_summary: { is_ready: false }, source_questions: [{ id: 'q1', session_id: id, question_no: 1,
    raw_content: 'Giải phương trình $2x=4$.', options: { A: '1', B: '2', C: '3', D: '4' },
    correct_key: 'B', solution_md: 'Chia hai vế cho 2 được $x=2$.' }] };
const scenario = new window.URLSearchParams(window.location.search);
const instant = scenario.get('ready') === 'instant';
const holdRunning = scenario.get('canonical') === 'running';
let artifactReads = 0;
api.defaults.adapter = async config => {
  const response = data => ({ config, data, status: 200, headers: {} });
  if (config.method === 'post' && config.url === `/sessions/${id}/confirm-source`) {
    detail = { ...detail, status: 'blueprinted', blueprint_summary: { is_ready: instant && !holdRunning,
      is_stale: false, total_questions: 1, supported_modes: [{ id: 'NUMERIC_CONSTANT', is_available: true }] } };
    return response({ session_id: id, confirmation_id: config.headers.get('Idempotency-Key'),
      status: 'blueprinted', canonical_status: holdRunning ? 'running' : instant ? 'ready' : 'pending' });
  }
  if ((config.method || 'get').toLowerCase() !== 'get') {
    throw new axios.AxiosError('Read-only native fixture', 'ERR_BAD_RESPONSE', config, null, { status: 403, data: {} });
  }
  if (config.url === '/users/me') return response({ id: 'fixture-teacher', email: 'fixture@example.test', name: 'Giáo viên thử nghiệm' });
  if (config.url === '/sessions') return response({ items: [{ ...detail }], total: 1, page: 1, page_size: 20 });
  if (config.url === `/sessions/${id}`) return response({ ...detail });
  if (config.url === `/sessions/${id}/source-artifacts`) {
    artifactReads++;
    if (detail.status === 'blueprinted' && holdRunning) {
      return response({ session_id: id, ready: false, canonical_status: 'running',
        supported_modes: null, total_questions: 1, completed_count: 0 });
    }
    if (detail.status !== 'blueprinted' || !instant && artifactReads === 1) {
      return response({ session_id: id, ready: false, canonical_status: 'pending', supported_modes: null, total_questions: 1,
        completed_count: 0 });
    }
    detail = { ...detail, blueprint_summary: { is_ready: true, is_stale: false, total_questions: 1,
      supported_modes: [{ id: 'NUMERIC_CONSTANT', is_available: true }] } };
    return response({ session_id: id, ready: true, canonical_status: 'ready', total_questions: 1,
      completed_count: 1, supported_modes: ['NUMERIC_CONSTANT'] });
  }
  throw new axios.AxiosError('Unmocked native fixture endpoint', 'ERR_BAD_RESPONSE', config, null, { status: 403, data: {} });
};
createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);
