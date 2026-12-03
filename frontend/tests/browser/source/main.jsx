/* global setTimeout, document */
import React from 'react';
import { createRoot } from 'react-dom/client';
import axios from 'axios';
import App from '../../../src/App.jsx';
import { api } from '../../../src/services/api.js';
import '../../../src/index.css';

const sampleQuestions = (sessionId) => [
  {
    id: `${sessionId}-q1`,
    session_id: sessionId,
    question_no: 1,
    raw_content: 'Cho hàm số $y = x^3 - 3x + 2$. Giá trị cực đại của hàm số bằng bao nhiêu?',
    options: { A: '$0$', B: '$4$', C: '$2$', D: '$-1$' },
    correct_key: 'B',
    solution_md: 'Ta có $y\' = 3x^2 - 3 = 0 \\Leftrightarrow x = \\pm 1$, nên $y_{\\text{CĐ}} = y(-1) = 4$.',
  },
];

const store = new Map([
  ['fixture-1', {
    id: 'fixture-1',
    user_id: 'fixture-teacher',
    title: 'Ôn tập Đại số 12',
    subject: 'Toán',
    grade: 12,
    status: 'draft',
    source_revision: '20000000-0000-4000-8000-000000000001',
    created_at: '2026-11-30T00:00:00Z',
    updated_at: '2026-11-30T00:00:00Z',
    source_questions: sampleQuestions('fixture-1'),
    exam_versions: [],
  }],
  ['fixture-2', {
    id: 'fixture-2',
    user_id: 'fixture-teacher',
    title: 'Đề nháp chưa có câu hỏi',
    subject: 'Toán',
    grade: 11,
    status: 'draft',
    created_at: '2026-11-30T00:00:00Z',
    updated_at: '2026-11-30T00:00:00Z',
    source_questions: [],
    exam_versions: [],
  }],
]);

let nextId = 3;

api.defaults.adapter = async (config) => {
  await new Promise((resolve) => setTimeout(resolve, config.url === '/users/me' ? 120 : 100));
  const method = (config.method || 'get').toLowerCase();

  if (config.url === '/users/me' && method === 'get') {
    return {
      config,
      status: 200,
      headers: {},
      data: { id: 'fixture-teacher', email: 'fixture@example.test', name: 'Giáo viên thử nghiệm' },
    };
  }

  if (config.url === '/sessions' && method === 'get') {
    const all = [...store.values()];
    const filtered = all.filter((item) => !config.params?.status || item.status === config.params.status);
    const page = config.params?.page ?? 1;
    const pageSize = config.params?.page_size ?? 20;
    return {
      config,
      status: 200,
      headers: {},
      data: {
        items: filtered.slice((page - 1) * pageSize, page * pageSize),
        total: filtered.length,
        page,
        page_size: pageSize,
      },
    };
  }

  if (config.url === '/sessions' && method === 'post') {
    const body = JSON.parse(config.data);
    const id = `fixture-${nextId++}`;
    const created = {
      id,
      user_id: 'fixture-teacher',
      title: body.title,
      subject: body.subject,
      grade: body.grade,
      status: 'draft',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      source_questions: [],
      exam_versions: [],
    };
    store.set(id, created);
    return { config, status: 201, headers: {}, data: created };
  }

  const sessionMatch = /^\/sessions\/([^/]+)$/.exec(config.url || '');
  if (sessionMatch) {
    const id = decodeURIComponent(sessionMatch[1]);
    const existing = store.get(id);
    if (!existing) {
      throw new axios.AxiosError('Not found', 'ERR_BAD_RESPONSE', config, null, { status: 404, data: {} });
    }
    if (method === 'get') {
      return { config, status: 200, headers: {}, data: existing };
    }
    if (method === 'patch') {
      const body = JSON.parse(config.data);
      const updated = { ...existing, ...body, updated_at: new Date().toISOString() };
      store.set(id, updated);
      return { config, status: 200, headers: {}, data: updated };
    }
  }

  const ingestMatch = /^\/sessions\/([^/]+)\/(ingest-file|ingest-text)$/.exec(config.url || '');
  if (ingestMatch && method === 'post') {
    const id = decodeURIComponent(ingestMatch[1]);
    const existing = store.get(id);
    if (!existing) {
      throw new axios.AxiosError('Not found', 'ERR_BAD_RESPONSE', config, null, { status: 404, data: {} });
    }
    const questions = sampleQuestions(id);
    const updated = {
      ...existing,
      source_revision: '20000000-0000-4000-8000-000000000009',
      source_questions: questions,
      updated_at: new Date().toISOString(),
    };
    store.set(id, updated);
    return { config, status: 200, headers: {}, data: { session_id: id, total_questions: questions.length, questions } };
  }

  throw new axios.AxiosError('Fixture endpoint not mocked', 'ERR_BAD_RESPONSE', config, null, { status: 403, data: {} });
};

createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);
