/* global window, setTimeout, document */
import React from 'react';
import { createRoot } from 'react-dom/client';
import axios from 'axios';
import App from '../../../src/App.jsx';
import { api } from '../../../src/services/api.js';
import '../../../src/index.css';

const params = new window.URLSearchParams(window.location.search);
const scenario = params.get('scenario');
const labels = ['draft', 'approved', 'exported', 'generating', 'failed', 'generated', 'blueprinted', 'configured', 'partial_generated', 'reviewed'];
const items = Array.from({ length: scenario === 'empty' ? 0 : 25 }, (_, i) => ({
  id: `fixture-${i + 1}`, user_id: 'fixture-teacher', title: i === 1 ? 'Đề ôn tập Đại số với tên rất dài để kiểm tra hàng danh sách và thao tác mở phiên' : `Ôn tập Đại số ${i + 1}`,
  subject: 'Toán', grade: 12, status: labels[i % labels.length], created_at: '2026-11-30T00:00:00Z', updated_at: '2026-11-30T00:00:00Z',
}));
api.defaults.adapter = async (config) => {
  await new Promise((resolve) => setTimeout(resolve, config.url === '/users/me' ? 350 : 160));
  let data;
  if (config.url === '/users/me') data = { id: 'fixture-teacher', email: 'fixture@example.test', name: 'Giáo viên thử nghiệm' };
  else if (config.url === '/sessions/workspace-list' && config.method === 'get') {
    if (scenario === 'error') throw new axios.AxiosError('Fixture unavailable', 'ERR_BAD_RESPONSE', config, null, { status: 503 });
    const searchQ = (config.params?.q || '').trim().toLowerCase();
    const statusParam = config.params?.status;
    const filtered = items.filter((item) => {
      if (statusParam && statusParam !== 'completed' && item.status !== statusParam) return false;
      if (statusParam === 'completed' && !['approved', 'exported'].includes(item.status)) return false;
      if (searchQ && !item.title.toLowerCase().includes(searchQ)) return false;
      return true;
    });
    const page = config.params?.page ?? 1;
    const pageSize = 20;
    data = { items: filtered.slice((page - 1) * pageSize, page * pageSize), total: filtered.length, page, page_size: pageSize };
  } else if (config.url === '/sessions' && config.method === 'get') {
    if (scenario === 'error') throw new axios.AxiosError('Fixture unavailable', 'ERR_BAD_RESPONSE', config, null, { status: 503 });
    const filtered = items.filter((item) => !config.params.status || item.status === config.params.status);
    const { page, page_size: pageSize } = config.params;
    data = { items: filtered.slice((page - 1) * pageSize, page * pageSize), total: filtered.length, page, page_size: pageSize };
  } else {
    // Mutations are deliberately unavailable in this visual fixture; Node suites
    // cover create/clone submissions, and live acceptance is recorded separately.
    throw new axios.AxiosError('Visual fixture is read-only', 'ERR_BAD_RESPONSE', config, null, { status: 403 });
  }
  return { config, status: 200, headers: {}, data };
};
createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);
