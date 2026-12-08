import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import BrandLogo from '../../components/BrandLogo.jsx';
import { api } from '../../services/api.js';
import { normalStatisticsFixture, emptyStatisticsFixture } from '../../../dev-mocks/statistics.js';
import { useAuthStore } from '../auth/authStore.js';
import UserAvatar from '../auth/UserAvatar.jsx';
import BankPage from '../bank/BankPage.jsx';
import GradingIndexPage from '../grading/GradingIndexPage.jsx';
import GradingPage from '../grading/GradingPage.jsx';
import StatisticsPage from '../statistics/StatisticsPage.jsx';
import HelpPage from '../help/HelpPage.jsx';
import SettingsPage from '../settings/SettingsPage.jsx';
import SessionExportPage from '../export/SessionExportPage.jsx';

const MOCK_PROTOTYPE_TEACHER = {
  id: 'proto-teacher-01',
  name: 'Cô Nguyễn Minh Anh',
  email: 'minhanh.toan@thptlehongphong.edu.vn',
  created_at: '2026-09-05T08:00:00Z',
};

const INITIAL_PROTOTYPE_METADATA = {
  school: 'THPT Chuyên Lê Hồng Phong',
  subject: null,
  exam_type: 'Giữa học kỳ I',
  grade: 12,
  semester: 1,
  academic_year: '2026-2027',
  exam_date: '2026-11-12',
  duration_minutes: 90,
};

function usePrototypeAuthReady() {
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    const previousAuth = useAuthStore.getState();
    useAuthStore.setState({
      status: 'authenticated',
      user: MOCK_PROTOTYPE_TEACHER,
      session: { user: { id: MOCK_PROTOTYPE_TEACHER.id, user_metadata: {} } },
      sessionVersion: (previousAuth.sessionVersion ?? 0) + 1,
    });
    setAuthReady(true);

    return () => {
      useAuthStore.setState(previousAuth);
    };
  }, []);

  return authReady;
}

function PrototypeProfileRoute({ metadataClient }) {
  const authReady = usePrototypeAuthReady();
  return authReady ? <SettingsPage metadataClient={metadataClient} /> : null;
}

function findPrototypeExportSession(sessionId) {
  for (const item of MOCK_BANK_ITEMS) {
    const round = item.rounds.find((entry) => entry.session_id === sessionId);
    if (!round) continue;
    const codes = (round.versions ?? []).map((ver) => ver.code).filter(Boolean);
    return {
      id: sessionId,
      title: item.display_name,
      school: item.metadata?.school ?? null,
      subject: item.metadata?.subject ?? null,
      exam_type: item.metadata?.exam_type ?? null,
      grade: item.metadata?.grade ?? null,
      semester: item.metadata?.semester ?? null,
      academic_year: item.metadata?.academic_year ?? null,
      exam_date: item.metadata?.exam_date ?? null,
      duration_minutes: item.metadata?.duration_minutes ?? null,
      status: 'approved',
      question_count: round.versions?.[0]?.question_count || item.questions?.length || 15,
      public_version_codes: codes,
      questions: item.questions ?? [],
      bank_item_id: item.bank_item_id,
    };
  }
  return null;
}

function PrototypeExportRoute({ adapters }) {
  const authReady = usePrototypeAuthReady();
  if (!authReady) return null;
  return (
    <SessionExportPage
      loadSession={adapters.loadSession}
      getStatus={adapters.getStatus}
      triggerExport={adapters.triggerExport}
      issueDownloadUrl={adapters.issueDownloadUrl}
      fetchAnswerKey={adapters.fetchAnswerKey}
      openDownload={adapters.openDownload}
      listExportFiles={adapters.listExportFiles}
      downloadExportFile={adapters.downloadExportFile}
      privateExportEnabled
      configuredExportEnabled
      omrExportEnabled
    />
  );
}

const PROTOTYPE_TABS = [
  { to: '/prototype/bank', label: 'Ngân hàng đề' },
  { to: '/prototype/grading', label: 'Chấm bài' },
  { to: '/prototype/statistics', label: 'Thống kê' },
  { to: '/prototype/help', label: 'Trợ giúp' },
];

const MOCK_BANK_ITEMS = [
  {
    bank_item_id: 'proto-bank-01',
    display_name: 'Đề kiểm tra Giữa kỳ I — Ứng dụng Đạo hàm & Khảo sát Hàm số',
    created_at: '2026-12-03T08:30:00Z',
    version_count: 6,
    tags: ['Hàm số', 'Giữa kỳ I', 'Chính thức'],
    generation_mode: 'ai_generation',
    metadata: {
      school: 'THPT Chuyên Lê Hồng Phong',
      subject: 'Toán Đại số 12',
      exam_type: 'Giữa học kỳ I',
      grade: 12,
      semester: 1,
      academic_year: '2026-2027',
      exam_date: '2026-12-12',
      duration_minutes: 90,
    },
    rounds: [
      {
        session_id: 'proto-sess-01a',
        round_number: 1,
        created_at: '2026-12-02T09:15:00Z',
        versions: [
          { code: '101', question_count: 25 },
          { code: '102', question_count: 25 },
          { code: '103', question_count: 25 },
        ],
      },
      {
        session_id: 'proto-sess-01b',
        round_number: 2,
        created_at: '2026-12-03T08:30:00Z',
        versions: [
          { code: '201', question_count: 25 },
          { code: '202', question_count: 25 },
          { code: '203', question_count: 25 },
        ],
      },
    ],
    questions: [
      {
        question_no: 1,
        content: 'Cho hàm số $y = x^3 - 3x^2 + 2$. Tọa độ điểm cực tiểu của đồ thị hàm số là:',
        options: { A: '$(2; -2)$', B: '$(0; 2)$', C: '$(1; 0)$', D: '$(-1; -2)$' },
        correct_key: 'A',
        solution_md: 'Ta có $y\' = 3x^2 - 6x = 0 \\Leftrightarrow x = 0$ hoặc $x = 2$. Vì $y\'\'(2) = 6 > 0$ nên điểm cực tiểu là $(2; -2)$.',
      },
      {
        question_no: 2,
        content: 'Tìm giá trị lớn nhất $M$ của hàm số $f(x) = \\dfrac{2x - 1}{x + 1}$ trên đoạn $[0; 3]$.',
        options: { A: '$M = \\dfrac{5}{4}$', B: '$M = -1$', C: '$M = 2$', D: '$M = 1$' },
        correct_key: 'A',
        solution_md: 'Đạo hàm $f\'(x) = \\dfrac{3}{(x + 1)^2} > 0$ với mọi $x \\in [0; 3]$, suy ra $\\max_{[0;3]} f(x) = f(3) = \\dfrac{5}{4}$.',
      },
    ],
  },
  {
    bank_item_id: 'proto-bank-02',
    display_name: 'Đề thi thử Tốt nghiệp THPT — Phương trình Mũ & Logarit',
    created_at: '2026-12-01T14:20:00Z',
    version_count: 4,
    tags: ['Mũ - Logarit', 'Thi thử THPT'],
    generation_mode: 'ai_generation',
    metadata: {
      school: 'THPT Nguyễn Thượng Hiền',
      subject: 'Toán Đại số 12',
      exam_type: 'Thi thử THPT',
      grade: 12,
      semester: 1,
      academic_year: '2026-2027',
      exam_date: '2026-12-18',
      duration_minutes: 90,
    },
    rounds: [
      {
        session_id: 'proto-sess-02a',
        round_number: 1,
        created_at: '2026-12-01T14:20:00Z',
        versions: [
          { code: '301', question_count: 30 },
          { code: '302', question_count: 30 },
          { code: '303', question_count: 30 },
          { code: '304', question_count: 30 },
        ],
      },
    ],
    questions: [
      {
        question_no: 1,
        content: 'Nghiệm của bất phương trình $\\log_2(3x - 1) < 3$ là:',
        options: { A: '$\\dfrac{1}{3} < x < 3$', B: '$x < 3$', C: '$1 < x < 3$', D: '$x > \\dfrac{1}{3}$' },
        correct_key: 'A',
        solution_md: 'Điều kiện $x > \\dfrac{1}{3}$. Kết hợp $3x - 1 < 2^3 = 8 \\Rightarrow x < 3$.',
      },
    ],
  },
  {
    bank_item_id: 'proto-bank-03',
    display_name: 'Chuyên đề Bất đẳng thức & Cực trị Đại số (Đề bồi dưỡng HSG)',
    created_at: '2026-11-28T10:05:00Z',
    version_count: 2,
    tags: ['HSG', 'Bất đẳng thức'],
    generation_mode: 'shuffle_only',
    metadata: {
      school: 'THPT Gia Định',
      subject: 'Toán Đại số 10',
      exam_type: 'Bồi dưỡng HSG',
      grade: 10,
      semester: 1,
      academic_year: '2026-2027',
      exam_date: '2026-11-30',
      duration_minutes: 120,
    },
    rounds: [
      {
        session_id: 'proto-sess-03a',
        round_number: 1,
        created_at: '2026-11-28T10:05:00Z',
        versions: [
          { code: '401', question_count: 20 },
          { code: '402', question_count: 20 },
        ],
      },
    ],
    questions: [
      {
        question_no: 1,
        content: 'Với các số thực dương $a, b$ thỏa mãn $a + b = 2$, giá trị nhỏ nhất của $P = \\dfrac{1}{a} + \\dfrac{1}{b}$ là:',
        options: { A: '$2$', B: '$1$', C: '$4$', D: '$\\dfrac{1}{2}$' },
        correct_key: 'A',
        solution_md: 'Áp dụng BĐT Cauchy-Schwarz: $\\dfrac{1}{a} + \\dfrac{1}{b} \\ge \\dfrac{4}{a+b} = 2$.',
      },
    ],
  },
  {
    bank_item_id: 'proto-bank-04',
    display_name: 'Kiểm tra 45 phút — Dãy số, Cấp số cộng & Cấp số nhân',
    created_at: '2026-11-24T07:45:00Z',
    version_count: 4,
    tags: ['Dãy số', '15-45 phút'],
    generation_mode: 'ai_generation',
    metadata: {
      school: 'THPT Bùi Thị Xuân',
      subject: 'Toán Đại số 11',
      exam_type: 'Kiểm tra 1 tiết',
      grade: 11,
      semester: 1,
      academic_year: '2026-2027',
      exam_date: '2026-11-25',
      duration_minutes: 45,
    },
    rounds: [
      {
        session_id: 'proto-sess-04a',
        round_number: 1,
        created_at: '2026-11-24T07:45:00Z',
        versions: [
          { code: '501', question_count: 20 },
          { code: '502', question_count: 20 },
        ],
      },
    ],
    questions: [
      {
        question_no: 1,
        content: 'Cho cấp số cộng $(u_n)$ có $u_1 = 3$ và công sai $d = 4$. Số hạng $u_{10}$ bằng:',
        options: { A: '$39$', B: '$43$', C: '$35$', D: '$40$' },
        correct_key: 'A',
        solution_md: '$u_{10} = u_1 + 9d = 3 + 9 \\cdot 4 = 39$.',
      },
    ],
  },
];

const MOCK_GRADING_ROUNDS = [
  {
    session_id: 'proto-grade-01',
    display_name: 'Đề kiểm tra Giữa kỳ I — Ứng dụng Đạo hàm & Khảo sát Hàm số',
    round_number: 2,
    status: 'exported',
    created_at: '2026-12-03T08:30:00Z',
    versions: [
      { code: '201', question_count: 20 },
      { code: '202', question_count: 20 },
      { code: '203', question_count: 20 },
    ],
  },
  {
    session_id: 'proto-grade-02',
    display_name: 'Đề thi thử Tốt nghiệp THPT — Phương trình Mũ & Logarit',
    round_number: 1,
    status: 'exported',
    created_at: '2026-12-01T14:20:00Z',
    versions: [
      { code: '301', question_count: 30 },
      { code: '302', question_count: 30 },
      { code: '303', question_count: 30 },
      { code: '304', question_count: 30 },
    ],
  },
  {
    session_id: 'proto-grade-03',
    display_name: 'Kiểm tra 45 phút — Dãy số, Cấp số cộng & Cấp số nhân',
    round_number: 1,
    status: 'approved',
    created_at: '2026-11-29T16:10:00Z',
    versions: [
      { code: '501', question_count: 20 },
      { code: '502', question_count: 20 },
    ],
  },
  {
    session_id: 'proto-grade-04',
    display_name: 'Chuyên đề Bất đẳng thức & Cực trị Đại số (Đề bồi dưỡng HSG)',
    round_number: 1,
    status: 'approved',
    created_at: '2026-11-28T10:05:00Z',
    versions: [
      { code: '401', question_count: 20 },
      { code: '402', question_count: 20 },
    ],
  },
];

const MIXED_STATISTICS = {
  total_sessions: 14,
  in_progress_sessions: 3,
  approved_not_exported_sessions: 3,
  exported_sessions: 6,
  by_status: {
    draft: 1,
    blueprinted: 0,
    configured: 1,
    generating: 1,
    partial_generated: 0,
    generated: 0,
    reviewed: 1,
    approved: 2,
    exported: 6,
    failed: 1,
    unknown: 1,
  },
};

function createPrototypeBankClient() {
  return {
    async list(filters = {}) {
      const q = (filters.q ?? '').trim().toLowerCase();
      const schoolFilter = (filters.school ?? '').trim().toLowerCase();
      const examTypeFilter = (filters.exam_type ?? '').trim().toLowerCase();
      const filtered = MOCK_BANK_ITEMS.filter((item) => {
        if (q) {
          const hay = `${item.display_name} ${item.metadata.school} ${item.metadata.subject} ${item.tags.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (schoolFilter && String(item.metadata.school ?? '').toLowerCase() !== schoolFilter) return false;
        if (examTypeFilter && String(item.metadata.exam_type ?? '').toLowerCase() !== examTypeFilter) return false;
        if (filters.grade && String(item.metadata.grade) !== String(filters.grade)) return false;
        if (filters.generation_mode && item.generation_mode !== filters.generation_mode) return false;
        if (filters.semester && String(item.metadata.semester) !== String(filters.semester)) return false;
        if (filters.academic_year && item.metadata.academic_year !== filters.academic_year) return false;
        if (filters.duration_minutes && String(item.metadata.duration_minutes) !== String(filters.duration_minutes)) return false;
        if (filters.exam_date_from && (!item.metadata.exam_date || item.metadata.exam_date < filters.exam_date_from)) return false;
        if (filters.exam_date_to && (!item.metadata.exam_date || item.metadata.exam_date > filters.exam_date_to)) return false;
        const createdDate = String(item.created_at ?? '').slice(0, 10);
        if (filters.created_from && (!createdDate || createdDate < filters.created_from)) return false;
        if (filters.created_to && (!createdDate || createdDate > filters.created_to)) return false;
        if (Array.isArray(filters.tags) && filters.tags.length > 0) {
          const itemTags = item.tags.map((t) => t.toLowerCase());
          const allMatched = filters.tags.every((tag) => itemTags.some((it) => it.includes(tag.toLowerCase())));
          if (!allMatched) return false;
        }
        return true;
      });
      const page = filters.page ?? 1;
      const pageSize = filters.page_size ?? 20;
      return {
        page,
        page_size: pageSize,
        total: filtered.length,
        items: filtered.slice((page - 1) * pageSize, page * pageSize),
      };
    },
    async detail(bankId) {
      const item = MOCK_BANK_ITEMS.find((entry) => entry.bank_item_id === bankId) ?? MOCK_BANK_ITEMS[0];
      const versions = item.rounds.flatMap((round) =>
        round.versions.map((ver) => ({
          version_id: `ver-${round.session_id}-${ver.code}`,
          session_id: round.session_id,
          public_version_code: ver.code,
          questions: item.questions,
        })),
      );
      return {
        ...item,
        original: { session_id: item.rounds[0].session_id, questions: item.questions },
        versions,
      };
    },
  };
}

function createPrototypeOmrDemo(session) {
  if (!session?.versions?.length) return null;
  const count = session.versions[0].question_count;
  const codes = session.versions.map((v) => v.code);
  const choices = ['A', 'B', 'C', 'D'];
  const buildAnswers = (seed, unresolvedAt = null) =>
    Array.from({ length: count }, (_, idx) => {
      const qNo = idx + 1;
      if (qNo === unresolvedAt) {
        return { question_no: qNo, status: 'AMBIGUOUS', choice: null };
      }
      return { question_no: qNo, status: 'SINGLE_MARK', choice: choices[(seed + idx) % 4] };
    });

  return {
    source: { name: 'phieu-cham-lop-12A1-dot-1.pdf', size: 184320 },
    batch: {
      template_version: 'omr-v2',
      pages: [
        { page: 1, student_id: '260101', exam_code: codes[0], answers: buildAnswers(0) },
        { page: 2, student_id: '260102', exam_code: codes[1] ?? codes[0], answers: buildAnswers(1) },
        { page: 3, student_id: '260103', exam_code: codes[2] ?? codes[0], answers: buildAnswers(2) },
        { page: 4, student_id: null, exam_code: codes[0], answers: buildAnswers(0) },
        { page: 5, student_id: '260105', exam_code: codes[1] ?? codes[0], answers: buildAnswers(3) },
        { page: 6, student_id: '260106', exam_code: codes[0], answers: buildAnswers(1) },
        { page: 7, student_id: '260107', exam_code: codes[2] ?? codes[0], answers: buildAnswers(2, Math.min(12, count)) },
        { page: 8, student_id: '260108', exam_code: codes[1] ?? codes[0], answers: buildAnswers(0) },
      ],
    },
  };
}

function renderPrototypeOmrPreview(_source, page) {
  const isErrPage = page === 4 || page === 7;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="820" viewBox="0 0 640 820">
    <rect width="640" height="820" fill="#fbf7ee"/>
    <rect x="24" y="24" width="20" height="20" fill="#1d1813"/>
    <rect x="596" y="24" width="20" height="20" fill="#1d1813"/>
    <rect x="24" y="776" width="20" height="20" fill="#1d1813"/>
    <rect x="596" y="776" width="20" height="20" fill="#1d1813"/>
    <text x="64" y="64" font-family="monospace" font-size="18" font-weight="bold" fill="#1d1813">EXAM MIRROR · PHIẾU OMR A4 · TRANG ${page}</text>
    <rect x="64" y="88" width="240" height="112" rx="10" fill="#efe8d9" stroke="${page === 4 ? '#a32b32' : '#8c5828'}" stroke-width="2"/>
    <text x="80" y="114" font-family="sans-serif" font-size="13" font-weight="bold" fill="#3d291a">SỐ BÁO DANH: ${page === 4 ? 'KHÔNG ĐỌC ĐƯỢC' : `26010${page}`}</text>
    <text x="80" y="142" font-family="monospace" font-size="12" fill="#5b5145">MÃ ĐỀ: 20${((page - 1) % 3) + 1}</text>
    <rect x="330" y="88" width="246" height="112" rx="10" fill="#efe8d9" stroke="#8c5828" stroke-width="1.5"/>
    <text x="348" y="114" font-family="sans-serif" font-size="13" font-weight="bold" fill="#3d291a">GHI CHÚ QUÉT</text>
    <text x="348" y="142" font-family="sans-serif" font-size="12" fill="${isErrPage ? '#a32b32' : '#255c3b'}">${page === 4 ? 'Thiếu ô tô SBD hợp lệ' : page === 7 ? 'Câu 12: Tô mờ / chưa rõ ô' : 'Nhận dạng hợp lệ 100%'}</text>
    <line x1="64" y1="224" x2="576" y2="224" stroke="#8c5828" stroke-opacity="0.35"/>
    ${Array.from({ length: 10 }, (_, r) => {
      const y = 264 + r * 48;
      const highlightErr = page === 7 && r === 1;
      return `<text x="72" y="${y + 5}" font-family="monospace" font-size="14" font-weight="bold" fill="${highlightErr ? '#a32b32' : '#1d1813'}">${String(r + 1).padStart(2, '0')}.</text>`
        + ['A', 'B', 'C', 'D'].map((opt, c) => {
          const cx = 140 + c * 48;
          const filled = (r + page + c) % 4 === 0;
          return `<circle cx="${cx}" cy="${y}" r="13" fill="${filled ? (highlightErr ? '#a32b32' : '#1d1813') : '#fff'}" stroke="${highlightErr ? '#a32b32' : '#5b5145'}" stroke-width="1.5"/>
                  <text x="${cx}" y="${y + 4}" text-anchor="middle" font-family="sans-serif" font-size="11" font-weight="bold" fill="${filled ? '#fbf7ee' : '#5b5145'}">${opt}</text>`;
        }).join('');
    }).join('')}
  </svg>`;
  return Promise.resolve(new Blob([svg], { type: 'image/svg+xml' }));
}

function PrototypeGradingRoute({ gradingScenario }) {
  return (
    <GradingPage
      key={gradingScenario}
      resolveBackToBank={(id) => (id ? `/prototype/bank/${id}` : '/prototype/bank')}
      resolveGradingIndex={() => '/prototype/grading'}
      renderPreview={renderPrototypeOmrPreview}
      initialDemoLoader={gradingScenario === 'empty' ? undefined : createPrototypeOmrDemo}
    />
  );
}

export default function WorkspacePrototypePreview() {
  const { pathname } = useLocation();
  const [statScenario, setStatScenario] = useState('normal');
  const [gradingScenario, setGradingScenario] = useState('mixed');
  const [adapterReady, setAdapterReady] = useState(false);
  const activeProfileName = useAuthStore((state) => state.user?.name) || MOCK_PROTOTYPE_TEACHER.name;
  const prototypeMetadataRef = useRef({ ...INITIAL_PROTOTYPE_METADATA });
  const exportPackagesRef = useRef(new Map());
  const bankClient = useMemo(() => createPrototypeBankClient(), []);
  const prototypeExportAdapters = useMemo(() => ({
    async loadSession(sessionId) {
      const detail = findPrototypeExportSession(sessionId);
      if (!detail || detail.public_version_codes.length === 0) {
        throw new Error('Không tìm thấy dữ liệu mã đề hợp lệ để xuất tài liệu.');
      }
      return detail;
    },
    async getStatus(sessionId, { packagingKey } = {}) {
      const sessionPackages = exportPackagesRef.current.get(sessionId);
      if (packagingKey && sessionPackages?.has(packagingKey)) {
        return sessionPackages.get(packagingKey);
      }
      if (!packagingKey && sessionPackages && sessionPackages.size > 0) {
        return Array.from(sessionPackages.values()).at(-1);
      }
      return { state: 'idle', status: 'idle' };
    },
    async triggerExport(sessionId, config = {}) {
      const detail = findPrototypeExportSession(sessionId);
      if (!detail) {
        throw new Error('Không tìm thấy bộ đề để đóng gói.');
      }
      await new Promise((resolve) => setTimeout(resolve, 320));
      const formats = Array.isArray(config?.formats) && config.formats.length > 0 ? config.formats : ['pdf'];
      const answerSheet = config?.answer_sheet || 'none';
      const packagingKey = `proto-${sessionId}-${formats.join('_')}-${answerSheet}`;
      const record = {
        state: 'ready',
        status: 'ready',
        filename: `${detail.bank_item_id}_${sessionId}.zip`,
        sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        size_bytes: 245760,
        packaging_key: packagingKey,
        identity_kind: 'configured',
        effective_config: {
          visible_fields: Array.isArray(config?.visible_fields) ? config.visible_fields : [],
          answer_sheet: answerSheet,
          formats,
          documents: Array.isArray(config?.documents) && config.documents.length > 0
            ? config.documents
            : ['exam', 'answer_key', 'solutions'],
        },
      };
      if (!exportPackagesRef.current.has(sessionId)) {
        exportPackagesRef.current.set(sessionId, new Map());
      }
      exportPackagesRef.current.get(sessionId).set(packagingKey, record);
      return record;
    },
    async issueDownloadUrl(sessionId, { packagingKey } = {}) {
      const sessionPackages = exportPackagesRef.current.get(sessionId);
      const record = (packagingKey ? sessionPackages?.get(packagingKey) : null)
        ?? (sessionPackages ? Array.from(sessionPackages.values()).at(-1) : null);
      const filename = record?.filename || `exam_${sessionId}.zip`;
      return {
        url: `https://prototype.exam-mirror.local/download/${encodeURIComponent(filename)}`,
        filename,
        expires_at: new Date(Date.now() + 600000).toISOString(),
        expires_in: 600,
      };
    },
    async fetchAnswerKey(sessionId, { target = 'original', format = 'json' } = {}) {
      const detail = findPrototypeExportSession(sessionId);
      if (!detail) throw new Error('Không có dữ liệu đáp án.');
      return {
        session_id: sessionId,
        target,
        format,
        items: detail.questions.map((q) => ({
          question_no: q.question_no,
          correct_key: q.correct_key,
        })),
      };
    },
    openDownload(_url, filename) {
      if (typeof document === 'undefined') return;
      const safeName = filename || 'exam_bundle.zip';
      const content = `EXAM MIRROR Prototype Export Package\nFile: ${safeName}\nGeneratedAt: ${new Date().toISOString()}\n`;
      const blob = new Blob([content], { type: 'application/octet-stream' });
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = safeName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    },
    async listExportFiles(sessionId, format = 'pdf') {
      const detail = findPrototypeExportSession(sessionId);
      if (!detail) {
        throw new Error('Không tìm thấy tài liệu xuất của phiên này.');
      }
      return detail.public_version_codes.map((code, idx) => ({
        filename: `exam_${code}.${format}`,
        size_bytes: 40960 + idx * 1024,
      }));
    },
    async downloadExportFile(sessionId, format = 'pdf', filename = '') {
      const detail = findPrototypeExportSession(sessionId);
      if (!detail) {
        throw new Error('Không tìm thấy tài liệu để tải.');
      }
      const safeFile = filename || `exam_sample.${format}`;
      return new Blob(
        [`EXAM MIRROR Prototype File\nSession: ${sessionId}\nTitle: ${detail.title}\nFile: ${safeFile}\n`],
        { type: 'application/octet-stream' },
      );
    },
  }), []);
  const profileMetadataClient = useMemo(() => ({
    async load() {
      return { ...prototypeMetadataRef.current };
    },
    async save(patch) {
      prototypeMetadataRef.current = { ...prototypeMetadataRef.current, ...patch };
      return { ...prototypeMetadataRef.current };
    },
  }), []);

  useEffect(() => {
    const originalAdapter = api.defaults.adapter;
    api.defaults.adapter = async (config) => {
      if (config.url === '/users/me/statistics') {
        const data = statScenario === 'empty'
          ? emptyStatisticsFixture
          : statScenario === 'mixed'
            ? MIXED_STATISTICS
            : normalStatisticsFixture;
        return { status: 200, config, data, headers: {} };
      }

      if (config.url === '/sessions/workspace-list' && config.params?.view === 'round') {
        const sid = config.params.session_id;
        const found = MOCK_GRADING_ROUNDS.find((item) => item.session_id === sid)
          ?? (() => {
            for (const item of MOCK_BANK_ITEMS) {
              const r = item.rounds.find((entry) => entry.session_id === sid);
              if (r) {
                return {
                  session_id: sid,
                  display_name: item.display_name,
                  round_number: r.round_number,
                  created_at: r.created_at,
                  bank_item_id: item.bank_item_id,
                  versions: r.versions,
                };
              }
            }
            return null;
          })();
        return {
          status: 200,
          config,
          data: { items: found ? [found] : [], total: found ? 1 : 0, page: 1, page_size: 20 },
          headers: {},
        };
      }

      const gradingMatch = typeof config.url === 'string' && config.url.match(/^\/sessions\/([^/]+)\/grading$/);
      if (gradingMatch) {
        const sid = decodeURIComponent(gradingMatch[1]);
        const round = MOCK_GRADING_ROUNDS.find((item) => item.session_id === sid) ?? MOCK_GRADING_ROUNDS[0];
        if ((config.method || 'get').toLowerCase() === 'get') {
          return {
            status: 200,
            config,
            data: {
              title: round.display_name,
              revision: 'proto-rev-1',
              versions: round.versions,
            },
            headers: {},
          };
        }
        const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
        const validCodes = new Set(round.versions.map((v) => v.code));
        const idCounts = new Map();
        for (const p of body.pages ?? []) {
          if (p.student_id) idCounts.set(p.student_id, (idCounts.get(p.student_id) ?? 0) + 1);
        }
        const gradedPages = (body.pages ?? []).map((p) => {
          const issues = [];
          if (!p.student_id || !/^[0-9]{6}$/.test(p.student_id)) issues.push({ code: 'INVALID_STUDENT_ID' });
          if (p.student_id && (idCounts.get(p.student_id) ?? 0) > 1) issues.push({ code: 'DUPLICATE_STUDENT_ID' });
          if (!p.exam_code || !validCodes.has(p.exam_code)) issues.push({ code: 'UNKNOWN_EXAM_CODE' });
          for (const ans of p.answers ?? []) {
            if (ans.status === 'AMBIGUOUS' || ans.status === 'INVALID') {
              issues.push({ code: 'UNRESOLVED_MARK', question_no: ans.question_no });
            }
          }
          const totalQ = round.versions[0]?.question_count ?? 20;
          const correctCount = issues.length ? null : Math.max(8, totalQ - ((p.page * 2) % 7));
          return { page: p.page, correct_count: correctCount, issues };
        });
        return {
          status: 200,
          config,
          data: {
            revision: body.revision,
            can_export: gradedPages.some((p) => p.correct_count !== null),
            pages: gradedPages,
          },
          headers: {},
        };
      }

      if (config.url === '/sessions/workspace-list' && config.params?.view === 'grading') {
        const q = (config.params.q ?? config.params.query ?? '').trim().toLowerCase();
        const status = config.params.status;
        const page = Number(config.params.page || 1);
        const filtered = MOCK_GRADING_ROUNDS.filter((item) => {
          if (status && status !== 'all' && item.status !== status) return false;
          if (q && !item.display_name.toLowerCase().includes(q)) return false;
          return true;
        });
        return {
          status: 200,
          config,
          data: { items: filtered, total: filtered.length, page, page_size: 20 },
          headers: {},
        };
      }

      return originalAdapter ? originalAdapter(config) : Promise.reject(new Error('Unmocked prototype endpoint'));
    };
    setAdapterReady(true);

    return () => {
      setAdapterReady(false);
      api.defaults.adapter = originalAdapter;
    };
  }, [statScenario]);

  const isStatistics = pathname.startsWith('/prototype/statistics');
  const isGradingSession = pathname.startsWith('/prototype/session/') && pathname.endsWith('/grading');

  return (
    <div className="flex min-h-screen flex-col bg-[#f7f3e8]">
      {/* Authentic Dark Walnut Prototype Navigation Header */}
      <header className="sticky top-0 z-30 border-b border-[#5a3d28] bg-[#3d291a] text-[#fbf7ee] shadow-[0_2px_12px_rgba(29,24,19,0.2)]">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-8">
          <div className="flex flex-wrap items-center gap-4 sm:gap-6">
            <Link to="/" aria-label="Về Trang giới thiệu" className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e6ad5c]">
              <BrandLogo size="sm" variant="light" className="!w-32 sm:!w-40" />
            </Link>

            <nav aria-label="Điều hướng prototype 4 trang" className="flex flex-wrap items-center gap-1.5">
              {PROTOTYPE_TABS.map((tab) => (
                <NavLink
                  key={tab.to}
                  to={tab.to}
                  className={({ isActive }) =>
                    `inline-flex min-h-[40px] items-center rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors ${
                      isActive
                        ? 'bg-[#e6ad5c] text-[#1d1813] shadow-sm'
                        : 'text-[#fbf7ee]/85 hover:bg-white/10 hover:text-[#fbf7ee]'
                    }`
                  }
                >
                  {tab.label}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            {isGradingSession && (
              <label className="inline-flex items-center gap-2 text-xs text-[#fbf7ee]/80">
                <span>Trạng thái mẫu:</span>
                <select
                  value={gradingScenario}
                  onChange={(e) => setGradingScenario(e.target.value)}
                  className="rounded-lg border border-[#e6ad5c]/40 bg-[#2a1c12] px-2.5 py-1 text-xs font-semibold text-[#fbf7ee]"
                >
                  <option value="mixed">8 phiếu (6 đạt · 2 lỗi)</option>
                  <option value="empty">Chưa nạp PDF</option>
                </select>
              </label>
            )}
            {isStatistics && (
              <label className="inline-flex items-center gap-2 text-xs text-[#fbf7ee]/80">
                <span>Dữ liệu:</span>
                <select
                  value={statScenario}
                  onChange={(e) => setStatScenario(e.target.value)}
                  className="rounded-lg border border-[#e6ad5c]/40 bg-[#2a1c12] px-2.5 py-1 text-xs font-semibold text-[#fbf7ee]"
                >
                  <option value="normal">23 lượt (Đầy đủ)</option>
                  <option value="mixed">14 lượt (Có cảnh báo lỗi)</option>
                  <option value="empty">0 lượt (Tài khoản mới)</option>
                </select>
              </label>
            )}
            <span className="hidden rounded-full border border-[#e6ad5c]/35 bg-white/5 px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-[#e6ad5c] xl:inline-flex">
              UI Prototype Mode
            </span>
            <NavLink
              to="/prototype/profile"
              aria-label={`Hồ sơ ${activeProfileName}`}
              className={({ isActive }) =>
                `inline-flex min-h-[40px] items-center gap-2 rounded-full border p-1 sm:pr-3 text-xs font-semibold transition-colors sm:text-sm ${
                  isActive
                    ? 'border-[#e6ad5c] bg-[#e6ad5c] text-[#1d1813] shadow-sm'
                    : 'border-[#e6ad5c]/35 bg-white/5 text-[#fbf7ee] hover:bg-white/15'
                }`
              }
            >
              <UserAvatar name={activeProfileName} size="sm" />
              <span className="hidden sm:inline">{activeProfileName}</span>
            </NavLink>
          </div>
        </div>
      </header>

      <div className="flex-1">
        {adapterReady && (
          <Routes>
            <Route
              path="bank"
              element={(
                <BankPage
                  client={bankClient}
                  gradingEnabled
                  exportEnabled
                  resolveBankPath={(id) => (id ? `/prototype/bank/${id}` : '/prototype/bank')}
                  resolveExportPath={(sid) => `/prototype/session/${encodeURIComponent(sid)}/export`}
                />
              )}
            />
            <Route
              path="bank/:bankItemId"
              element={(
                <BankPage
                  client={bankClient}
                  gradingEnabled
                  exportEnabled
                  resolveBankPath={(id) => (id ? `/prototype/bank/${id}` : '/prototype/bank')}
                  resolveExportPath={(sid) => `/prototype/session/${encodeURIComponent(sid)}/export`}
                />
              )}
            />
            <Route
              path="session/:sessionId/export"
              element={<PrototypeExportRoute adapters={prototypeExportAdapters} />}
            />
            <Route
              path="session/:sessionId/grading"
              element={<PrototypeGradingRoute gradingScenario={gradingScenario} />}
            />
            <Route
              path="grading"
              element={(
                <GradingIndexPage
                  bankEnabled
                  resolveGradingPath={(sid) => `/prototype/session/${encodeURIComponent(sid)}/grading`}
                />
              )}
            />
            <Route path="statistics" element={<StatisticsPage key={statScenario} />} />
            <Route path="help" element={<HelpPage insideShell />} />
            <Route path="profile" element={<PrototypeProfileRoute metadataClient={profileMetadataClient} />} />
            <Route path="*" element={<Navigate to="/prototype/bank" replace />} />
          </Routes>
        )}
      </div>
    </div>
  );
}
