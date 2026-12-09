/* global window, document, setTimeout */
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import '../../../src/index.css';
import Stage3PreviewPage from '../../../src/features/stage3-preview/Stage3PreviewPage.jsx';
import ExtFinalizePage from '../../../src/features/stage3-preview/ExtFinalizePage.jsx';
import { GOLDEN_PREVIEW_FIXTURE } from '../../../src/services/stage3PreviewService.js';
import { useAuthStore } from '../../../src/features/auth/authStore.js';

const params = new window.URLSearchParams(window.location.search);
const scenario = params.get('scenario') || 'default';
const sessionId = '11111111-1111-4111-8111-111111111111';
const bankItemId = '22222222-2222-4222-8222-222222222222';
const wait = (ms = 120) => new Promise((resolve) => setTimeout(resolve, ms));

useAuthStore.setState({
  status: 'authenticated',
  user: { id: 'preview-fixture-teacher', email: 'teacher@exam-mirror.local' },
  session: { user: { id: 'preview-fixture-teacher' }, access_token: 'fixture-token' },
});

let revisionCounter = 1;
let currentStatus = scenario === 'locked' || scenario === 'saved' ? 'approved' : 'reviewed';
let currentMetadata = {
  school: 'THPT Nguyễn Thị Minh Khai',
  subject: 'Toán Đại số',
  exam_type: 'Kiểm tra giữa kỳ I',
  grade: 11,
  semester: 1,
  academic_year: '2026-2027',
  exam_date: '2026-11-15',
  duration_minutes: 60,
};

function buildPreviewPayload() {
  return {
    ...window.structuredClone(GOLDEN_PREVIEW_FIXTURE),
    session_id: sessionId,
    status: currentStatus,
    is_finalized: true,
    preview_revision: `rev-${revisionCounter}`,
    title: 'Đề ôn tập Biểu thức đại số & Phương trình',
    save_action: 'create_new',
    bank_display_name: 'Ngân hàng Đại số 11 — HK1',
    ordering_preferences: {
      shuffle_questions: true,
      shuffle_options: true,
    },
    metadata: { ...currentMetadata },
  };
}

async function loadPreview() {
  if (scenario === 'loading') {
    return new Promise(() => {});
  }
  await wait();
  return buildPreviewPayload();
}

async function saveMetadata(_sid, patch) {
  await wait();
  currentMetadata = { ...currentMetadata, ...(patch?.metadata || {}) };
  revisionCounter += 1;
  return { session_id: sessionId, metadata: { ...currentMetadata } };
}

async function approveSession() {
  await wait();
  currentStatus = 'approved';
  return {
    session_id: sessionId,
    status: 'approved',
    approved_at: new Date().toISOString(),
    bank_item_id: bankItemId,
    save_action: 'create_new',
    preview_revision: `rev-${revisionCounter}`,
    versions: [
      { version_id: '33333333-3333-4333-8333-333333333101', public_version_code: '101' },
      { version_id: '33333333-3333-4333-8333-333333333102', public_version_code: '102' },
    ],
  };
}

const finalizeClient = {
  async receipt() {
    await wait();
    if (scenario === 'saved' || currentStatus === 'approved') {
      return {
        session_id: sessionId,
        status: 'approved',
        approved_at: '2026-12-08T04:30:00Z',
        bank_item_id: bankItemId,
        save_action: 'create_new',
        preview_revision: `rev-${revisionCounter}`,
        versions: [
          { version_id: '33333333-3333-4333-8333-333333333101', public_version_code: '101' },
          { version_id: '33333333-3333-4333-8333-333333333102', public_version_code: '102' },
        ],
      };
    }
    const err = new Error('not approved yet');
    err.response = { status: 404, data: { error_code: 'ERR_FINALIZE_RECEIPT_NOT_FOUND' } };
    throw err;
  },
  async session() {
    return { id: sessionId, status: currentStatus };
  },
  async preview() {
    return loadPreview();
  },
  async approve() {
    return approveSession();
  },
};

async function loadRound() {
  await wait();
  return {
    items: [
      {
        session_id: sessionId,
        display_name: 'Ngân hàng Đại số 11 — HK1',
        round_number: 2,
        created_at: '2026-12-08T04:00:00Z',
      },
    ],
  };
}

function StubDestination({ title }) {
  return (
    <main className="paper-ui stage3-preview-workspace p-8">
      <div className="s07-receipt-shell space-y-3">
        <h1 className="text-xl font-bold text-strong">{title}</h1>
        <p className="text-sm text-muted">Đích điều hướng cục bộ của fixture S07 (không gọi API thật).</p>
        <Link to={`/session/${sessionId}/stage3/preview${window.location.search}`} className="s07-back-pill">
          Quay lại S07
        </Link>
      </div>
    </main>
  );
}

createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <Routes>
      <Route path="/" element={<Navigate to={`/session/${sessionId}/stage3/preview`} replace />} />
      <Route
        path="/session/:sessionId/stage3/preview"
        element={
          scenario === 'saved' ? (
            <ExtFinalizePage client={finalizeClient} loadRound={loadRound} bankEnabled exportEnabled />
          ) : (
            <Stage3PreviewPage
              loadPreview={loadPreview}
              saveMetadata={saveMetadata}
              approveSession={approveSession}
              afterApprove={scenario === 'locked' ? undefined : () => {}}
              exportEnabled
            />
          )
        }
      />
      <Route path="/dashboard" element={<StubDestination title="Tổng quan (Fixture)" />} />
      <Route path="/session/:sessionId/stage3" element={<StubDestination title="S06 Duyệt từng câu (Fixture)" />} />
      <Route path="/session/:sessionId/export" element={<StubDestination title="Xuất tài liệu (Fixture)" />} />
      <Route path="/bank/:itemId" element={<StubDestination title="Ngân hàng đề (Fixture)" />} />
    </Routes>
  </BrowserRouter>,
);
