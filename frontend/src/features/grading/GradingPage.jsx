import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useBlocker, useLocation, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  RefreshCw,
  RotateCcw,
  ScanLine,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { isSignOutPending, registerBeforeSignOut, useAuthStore } from '../auth/authStore.js';
import { GRADING_INDEX_ROUTE, bankPath } from '../../sessionPaths.js';
import useDialogFocus from '../../hooks/useDialogFocus.js';
import { api } from '../../services/api.js';
import { listWorkspace } from '../../services/workspaceLists.js';
import { gradingCsv, gradingResultsByPage, maxBatchBytes, supportsPdfGrading } from './gradingBatch.js';

const discardMessage = 'Đợt chấm chưa được tải kết quả. Dữ liệu của đợt sẽ mất nếu bạn rời đi.';
const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
const issueLabels = {
  INVALID_STUDENT_ID: 'Thiếu hoặc không đọc được số báo danh hợp lệ.',
  DUPLICATE_STUDENT_ID: 'Số báo danh trùng với trang khác.',
  UNKNOWN_EXAM_CODE: 'Mã đề không thuộc lượt này.',
  INVALID_QUESTION_NUMBERS: 'Số thứ tự câu thiếu, thừa hoặc lặp trên phiếu.',
  UNRESOLVED_MARK: 'Không xác định được ô tô ở câu',
};

const filterTabs = [
  { id: 'all', label: 'Tất cả' },
  { id: 'error', label: 'Phiếu lỗi' },
  { id: 'graded', label: 'Thành công' },
];

function downloadCsv(csv) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'ket-qua-cham.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function formatIssueText(issue) {
  const base = issueLabels[issue.code] ?? 'Không chấm được phiếu.';
  return issue.question_no != null ? `${base} ${issue.question_no}.` : base;
}

function OmrCalibrationCard({ versions }) {
  const questionCount = versions?.[0]?.question_count ?? 0;
  return (
    <div className="relative flex items-center gap-4 rounded-[24px] border border-[#e6ad5c]/30 bg-[#2a1c12]/80 px-5 py-4 shadow-[0_12px_28px_rgba(0,0,0,0.22)]">
      <svg viewBox="0 0 88 88" className="h-16 w-16 shrink-0" aria-hidden="true">
        <circle cx="44" cy="44" r="40" stroke="#e6ad5c" strokeOpacity="0.28" strokeWidth="1.2" strokeDasharray="4 4" fill="none" />
        <circle cx="44" cy="44" r="29" stroke="#e6ad5c" strokeOpacity="0.55" strokeWidth="1.5" fill="#3d291a" />
        {[29, 39, 49, 59].map((cy, rIdx) =>
          [32, 44, 56].map((cx, cIdx) => {
            const filled = (rIdx === 0 && cIdx === 2) || (rIdx === 1 && cIdx === 0) || (rIdx === 2 && cIdx === 1) || (rIdx === 3 && cIdx === 2);
            return (
              <circle
                key={`${rIdx}-${cIdx}`}
                cx={cx}
                cy={cy}
                r="3.2"
                fill={filled ? '#e6ad5c' : 'none'}
                stroke={filled ? '#e6ad5c' : '#fbf7ee'}
                strokeOpacity={filled ? 1 : 0.45}
                strokeWidth="1.2"
              />
            );
          }),
        )}
      </svg>
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#e6ad5c]">
          Mã đề hợp lệ ({versions.length})
        </p>
        <p className="font-mono text-sm font-bold tabular-nums text-[#fbf7ee] [overflow-wrap:anywhere]">
          {versions.map(({ code, question_count }) => `${code} (${question_count} câu)`).join(', ')}
        </p>
        <p className="text-xs text-[#fbf7ee]/75">
          Chuẩn phiếu OMR · {questionCount} câu / mã đề
        </p>
      </div>
    </div>
  );
}

function GradingSummaryStrip({ totalPages, gradedCount, hasCsv }) {
  const errorCount = totalPages - gradedCount;
  const successPct = totalPages > 0 ? Math.round((gradedCount / totalPages) * 100) : 0;
  const errorPct = totalPages > 0 ? 100 - successPct : 0;

  return (
    <section aria-label="Kết quả chấm" className="ws-paper-sheet overflow-hidden p-5 sm:px-6 sm:py-5">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#8c5828]/25 bg-[#efe8d9] px-3 py-1 text-xs font-bold text-[#3d291a]">
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#9a5b13]" aria-hidden="true" />
              Tổng hợp đợt chấm
            </span>
            <p role="status" className="font-mono text-sm font-semibold tabular-nums text-[#1d1813]">
              Tổng số phiếu: {totalPages} · Chấm thành công: {gradedCount} · Phiếu lỗi: {errorCount}
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[#efe8d9]" aria-hidden="true">
              {successPct > 0 && (
                <div className="h-full bg-[#255c3b] transition-all duration-300" style={{ width: `${successPct}%` }} />
              )}
              {errorPct > 0 && (
                <div className="h-full bg-[#a32b32] transition-all duration-300" style={{ width: `${errorPct}%` }} />
              )}
            </div>
            {hasCsv && gradedCount < totalPages && (
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#a32b32]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>CSV không bao gồm {errorCount} phiếu lỗi.</span>
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 border-t border-[#8c5828]/20 pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
          <div className="rounded-2xl border border-[#8c5828]/20 bg-[#efe8d9]/55 px-3.5 py-2.5 text-center">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#5b5145]">Tổng phiếu</p>
            <p className="mt-0.5 font-mono text-xl font-extrabold tabular-nums text-[#1d1813]">{totalPages}</p>
          </div>
          <div className="rounded-2xl border border-[#b7d8c1] bg-[#eaf5ed] px-3.5 py-2.5 text-center">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#255c3b]">Thành công</p>
            <p className="mt-0.5 font-mono text-xl font-extrabold tabular-nums text-[#255c3b]">{gradedCount}</p>
          </div>
          <div className={`rounded-2xl border px-3.5 py-2.5 text-center ${
            errorCount > 0 ? 'border-[#a32b32]/30 bg-[#fff1f2]' : 'border-[#8c5828]/20 bg-[#efe8d9]/40'
          }`}>
            <p className={`text-[11px] font-bold uppercase tracking-wider ${errorCount > 0 ? 'text-[#a32b32]' : 'text-[#5b5145]'}`}>
              Phiếu lỗi
            </p>
            <p className={`mt-0.5 font-mono text-xl font-extrabold tabular-nums ${errorCount > 0 ? 'text-[#a32b32]' : 'text-[#1d1813]'}`}>
              {errorCount}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

function GradingInspector({
  selectedItem,
  questionCount,
  source,
  preview,
  onShowPreview,
  onClosePreview,
}) {
  if (!selectedItem) {
    return (
      <div className="ws-paper-sheet flex min-h-[280px] flex-col items-center justify-center p-8 text-center">
        <div className="ws-medallion h-12 w-12">
          <Eye className="h-5 w-5 text-[#9a5b13]" aria-hidden="true" />
        </div>
        <p className="mt-3 text-sm font-bold text-[#1d1813]">Chọn một phiếu bên trái để kiểm tra</p>
        <p className="mt-1 text-xs text-[#5b5145]">Xem chi tiết lỗi nhận dạng và đối chiếu ảnh trang scan.</p>
      </div>
    );
  }

  const { pageData, pageResult, readIssue } = selectedItem;
  const page = pageData.page;
  const isError = pageResult?.correct_count === null;
  const answeredCount = Array.isArray(pageData.answers)
    ? pageData.answers.filter((a) => a.status === 'SINGLE_MARK').length
    : 0;
  const isPreviewOpen = preview?.page === page;

  return (
    <aside aria-label={`Chi tiết Trang ${page}`} className="ws-paper-sheet overflow-hidden lg:sticky lg:top-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#8c5828]/20 bg-[#efe8d9]/65 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className={`ws-medallion h-10 w-10 font-mono text-xs font-extrabold ${
            isError ? '!border-[#a32b32]/35 !bg-[#fff1f2] !text-[#a32b32]' : '!border-[#b7d8c1] !bg-[#eaf5ed] !text-[#255c3b]'
          }`}>
            T{String(page).padStart(2, '0')}
          </div>
          <div>
            <h3 className="text-base font-extrabold text-[#1d1813]">Trang {page}</h3>
            <p className="font-mono text-xs text-[#5b5145]">
              SBD: {pageData.student_id || 'Chưa nhận dạng'} · Mã đề: {pageData.exam_code || '—'}
            </p>
          </div>
        </div>

        <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${
          isError
            ? 'border-[#a32b32]/30 bg-[#fff1f2] text-[#a32b32]'
            : 'border-[#b7d8c1] bg-[#eaf5ed] text-[#255c3b]'
        }`}>
          {isError ? <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
          {isError ? 'Cần kiểm tra' : `${pageResult.correct_count}/${questionCount ?? '—'} câu đúng`}
        </span>
      </div>

      <div className="space-y-4 p-5">
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-[#8c5828]/20 bg-[#efe8d9]/40 px-3 py-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#5b5145]">Số báo danh</p>
            <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#1d1813]">
              {pageData.student_id || '—'}
            </p>
          </div>
          <div className="rounded-xl border border-[#8c5828]/20 bg-[#efe8d9]/40 px-3 py-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#5b5145]">Mã đề</p>
            <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#1d1813]">
              {pageData.exam_code || '—'}
            </p>
          </div>
          <div className="rounded-xl border border-[#8c5828]/20 bg-[#efe8d9]/40 px-3 py-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#5b5145]">Đã tô</p>
            <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#1d1813]">
              {answeredCount}/{questionCount ?? pageData.answers?.length ?? 0} câu
            </p>
          </div>
        </div>

        {isError ? (
          <div className="rounded-2xl border border-[#a32b32]/30 bg-[#fff1f2] p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-[#a32b32]">
              Nguyên nhân chưa chấm được
            </p>
            {readIssue ? (
              <p className="mt-2 text-sm font-medium text-[#a32b32]">{readIssue}</p>
            ) : (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm font-medium text-[#a32b32]">
                {pageResult.issues.map((issue, index) => (
                  <li key={index}>{formatIssueText(issue)}</li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="rounded-2xl border border-[#b7d8c1] bg-[#eaf5ed] p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-[#255c3b]">
              Phiếu hợp lệ · Đã ghi nhận vào CSV
            </p>
            <p className="mt-1 text-sm text-[#255c3b]">
              Đạt <strong className="font-mono tabular-nums">{pageResult.correct_count}</strong> trên tổng số{' '}
              <strong className="font-mono tabular-nums">{questionCount ?? '—'}</strong> câu hỏi.
            </p>
          </div>
        )}

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[#5b5145]">Ảnh trang scan</p>
            {source && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="ws-pill-btn !min-h-[40px] !px-3.5 !text-xs"
                  onClick={() => onShowPreview(page)}
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  Xem trang scan
                </button>
                {isPreviewOpen && (
                  <button
                    type="button"
                    aria-label="Đóng ảnh xem trước"
                    className="ws-pill-btn !min-h-[40px] !px-2.5"
                    onClick={onClosePreview}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            )}
          </div>

          {isPreviewOpen ? (
            <div className="overflow-hidden rounded-2xl border border-[#8c5828]/30 bg-[#efe8d9]/40 p-2">
              <img
                src={preview.url}
                alt={`Ảnh scan trang ${page}`}
                className="w-full rounded-xl border border-[#8c5828]/20 object-contain"
              />
            </div>
          ) : (
            <div className="flex min-h-[160px] flex-col items-center justify-center rounded-2xl border border-dashed border-[#8c5828]/35 bg-[#efe8d9]/30 p-6 text-center">
              <ScanLine className="h-6 w-6 text-[#9a5b13]" aria-hidden="true" />
              <p className="mt-2 text-xs font-medium text-[#5b5145]">
                {source
                  ? 'Nhấn "Xem trang scan" để đối chiếu ảnh phiếu gốc.'
                  : 'Không có tệp nguồn để hiển thị ảnh xem trước.'}
              </p>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

function GradingEmptyGuide({ supportsPdf }) {
  return (
    <section className="ws-paper-sheet flex flex-col items-center justify-center p-8 text-center sm:p-12">
      <div className="ws-medallion h-14 w-14">
        <FileCheck2 className="h-6 w-6 text-[#9a5b13]" aria-hidden="true" />
      </div>
      <h3 className="mt-4 text-lg font-extrabold text-[#1d1813]">
        {supportsPdf ? 'Sẵn sàng nhận tệp PDF phiếu trắc nghiệm' : 'Lượt đề chưa hỗ trợ quét PDF OMR tự động'}
      </h3>
      <p className="mt-1.5 max-w-lg text-sm leading-relaxed text-[#5b5145]">
        {supportsPdf
          ? 'Chọn tệp PDF đã scan từ máy quét. Hệ thống tự động nhận dạng SBD, mã đề và đối chiếu đáp án ngay sau khi đọc xong.'
          : 'Phiếu OMR yêu cầu mã đề 3 chữ số từ 101 đến 999 và tất cả mã đề có cùng số câu từ 1 đến 20 câu.'}
      </p>

      {supportsPdf && (
        <div className="mt-6 grid w-full max-w-2xl grid-cols-1 gap-3 text-left sm:grid-cols-3">
          {[
            { step: '01', title: 'Nạp PDF scan', desc: 'Tối đa 100 trang / đợt, dung lượng dưới 256 KiB dữ liệu.' },
            { step: '02', title: 'Tự động chấm', desc: 'Tách phiếu thành công và phiếu có lỗi ô tô / SBD.' },
            { step: '03', title: 'Soi lỗi & Xuất CSV', desc: 'Kiểm tra ảnh scan từng trang và tải bảng điểm CSV.' },
          ].map((item) => (
            <div key={item.step} className="rounded-2xl border border-[#8c5828]/20 bg-[#efe8d9]/45 p-4">
              <span className="font-mono text-xs font-extrabold text-[#9a5b13]">BƯỚC {item.step}</span>
              <p className="mt-1 text-sm font-bold text-[#1d1813]">{item.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-[#5b5145]">{item.desc}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default function GradingPage({
  readPdfBatch: customReadPdfBatch,
  renderPreview: customRenderPreview,
  resolveBackToBank = bankPath,
  resolveGradingIndex = () => GRADING_INDEX_ROUTE,
  initialDemoLoader,
} = {}) {
  const { sessionId } = useParams();
  const accountVersion = useAuthStore((state) => state.sessionVersion);
  const isSigningOut = useAuthStore((state) => state.signOutStatus === 'pending');
  return (
    <div className="paper-ui ws-canvas min-h-full pb-12">
      <GradingView
        key={`${accountVersion}:${sessionId}`}
        sessionId={sessionId}
        customReadPdfBatch={customReadPdfBatch}
        customRenderPreview={customRenderPreview}
        resolveBackToBank={resolveBackToBank}
        resolveGradingIndex={resolveGradingIndex}
        initialDemoLoader={initialDemoLoader}
        isSigningOut={isSigningOut}
      />
    </div>
  );
}

function GradingView({
  sessionId,
  customReadPdfBatch,
  customRenderPreview,
  resolveBackToBank,
  resolveGradingIndex,
  initialDemoLoader,
  isSigningOut,
}) {
  const endpoint = `/sessions/${encodeURIComponent(sessionId)}/grading`;
  const [session, setSession] = useState(null);
  const [round, setRound] = useState(null);
  const [loading, setLoading] = useState(true);
  const { state: origin } = useLocation();
  const backToBank = origin?.bankItemId && origin.bankItemId === round?.bank_item_id;
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [batch, setBatch] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [checkingCsv, setCheckingCsv] = useState(false);
  const [csvDownloaded, setCsvDownloaded] = useState(false);
  const [gradingInterrupted, setGradingInterrupted] = useState(false);
  const [error, setError] = useState('');
  const gradingRequest = useRef(null);
  const gradingMode = useRef(null);
  const pdfRequest = useRef(null);
  const imageRequest = useRef(null);
  const imageUrl = useRef(null);
  const demoLoadedRef = useRef(false);
  const [source, setSource] = useState(null);
  const [preview, setPreview] = useState(null);
  const [progress, setProgress] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedPage, setSelectedPage] = useState(null);

  const hasUnsavedBatch = Boolean(progress || busy || (batch && !csvDownloaded));
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    hasUnsavedBatch && currentLocation.pathname !== nextLocation.pathname);
  const prompt = useDialogFocus(blocker.state === 'blocked', false, () => blocker.reset?.());
  const questionCount = session?.versions[0]?.question_count;
  const supportsPdf = supportsPdfGrading(session?.versions);
  const isRoundReady = Boolean(!loading && session && round && round.session_id === sessionId);

  function releasePreview() {
    imageRequest.current?.abort();
    if (imageUrl.current) URL.revokeObjectURL(imageUrl.current);
    imageUrl.current = null;
    setPreview(null);
  }

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setSession(null);
    setRound(null);
    setError('');
    Promise.all([
      api.get(endpoint, { signal: controller.signal }),
      listWorkspace('round', { sessionId, signal: controller.signal }),
    ])
      .then(([gradingResponse, roundResponse]) => {
        if (controller.signal.aborted) return;
        const nextSession = gradingResponse?.data ?? null;
        const candidate = roundResponse?.items?.[0] ?? null;
        const nextRound = candidate?.session_id === sessionId ? candidate : null;
        if (!nextSession || !Array.isArray(nextSession.versions) || !nextRound) {
          setSession(null);
          setRound(null);
          setError('Không xác minh được đầy đủ thông tin lượt đề.');
          return;
        }
        setSession(nextSession);
        setRound(nextRound);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setSession(null);
          setRound(null);
          setError('Không tải được lượt đã duyệt.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [endpoint, loadAttempt, sessionId]);

  useEffect(() => () => {
    gradingRequest.current?.abort();
    pdfRequest.current?.abort();
    imageRequest.current?.abort();
    if (imageUrl.current) URL.revokeObjectURL(imageUrl.current);
  }, []);

  useEffect(() => registerBeforeSignOut(() => {
    const wasGrading = gradingRequest.current !== null && gradingMode.current === 'grade';
    pdfRequest.current?.abort();
    pdfRequest.current = null;
    gradingRequest.current?.abort();
    gradingRequest.current = null;
    gradingMode.current = null;
    imageRequest.current?.abort();
    setProgress(null);
    setBusy(false);
    setCheckingCsv(false);
    if (wasGrading) {
      setResult(null);
      setCsvDownloaded(false);
      setGradingInterrupted(true);
      setError('Đợt chấm bị gián đoạn. Bạn có thể thử chấm lại mà không cần nạp lại PDF.');
    }
  }), []);

  useEffect(() => {
    if (!hasUnsavedBatch) return;
    function warn(event) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasUnsavedBatch]);

  function invalidateResult() {
    gradingRequest.current?.abort();
    gradingRequest.current = null;
    gradingMode.current = null;
    setResult(null);
    setBusy(false);
    setCheckingCsv(false);
    setCsvDownloaded(false);
    setGradingInterrupted(false);
    setError('');
  }

  function resetPdf() {
    pdfRequest.current?.abort();
    pdfRequest.current = null;
    releasePreview();
    setSource(null);
    setProgress(null);
    setBatch(null);
    setSelectedPage(null);
    setSearchQuery('');
    setStatusFilter('all');
    invalidateResult();
  }

  async function importPdf(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (isSignOutPending() || !file || !isRoundReady || !supportsPdf || (hasUnsavedBatch && !window.confirm(discardMessage))) return;
    resetPdf();
    const controller = new AbortController();
    pdfRequest.current = controller;
    setProgress('Đang mở PDF…');
    try {
      const readBatch = customReadPdfBatch ?? (await import('./pdfBatch.js')).readPdfBatch;
      controller.signal.throwIfAborted();
      const next = await readBatch(file, questionCount, controller.signal, (done, total) => {
        if (!controller.signal.aborted) setProgress(`Đã đọc ${done}/${total} trang`);
      });
      if (!controller.signal.aborted) {
        setSource(file);
        setBatch(next);
        setProgress(null);
        await grade(next, session.revision);
      }
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause.message || 'Không đọc được PDF.');
    } finally {
      if (pdfRequest.current === controller) {
        pdfRequest.current = null;
        setProgress(null);
      }
    }
  }

  async function showPreview(page) {
    if (isSignOutPending() || !source) return;
    releasePreview();
    const controller = new AbortController();
    imageRequest.current = controller;
    try {
      const previewRenderer = customRenderPreview ?? (await import('./pdfBatch.js')).renderPreview;
      const blob = await previewRenderer(source, page, controller.signal);
      if (!controller.signal.aborted && blob) {
        imageUrl.current = URL.createObjectURL(blob);
        setPreview({ page, url: imageUrl.current });
      }
    } catch {
      if (!controller.signal.aborted) setError('Không mở được ảnh xem trước.');
    }
  }

  async function grade(recognizedBatch, revision) {
    if (isSignOutPending() || gradingRequest.current) return;
    const payload = { template_version: recognizedBatch.template_version, pages: recognizedBatch.pages, revision };
    if (new TextEncoder().encode(JSON.stringify(payload)).byteLength > maxBatchBytes) {
      setError('Đợt chấm vượt 256 KiB. Hãy chia PDF thành các đợt nhỏ.');
      return;
    }
    const controller = new AbortController();
    gradingRequest.current = controller;
    gradingMode.current = 'grade';
    setResult(null);
    setCsvDownloaded(false);
    setGradingInterrupted(false);
    setError('');
    setBusy(true);
    try {
      const { data } = await api.post(endpoint, payload, { signal: controller.signal });
      if (!controller.signal.aborted) {
        if (data?.revision !== revision) {
          setBatch(null);
          setSource(null);
          releasePreview();
          setSession(null);
          setRound(null);
          setError('Thông tin lượt đã đổi. Tải lại thông tin rồi chấm lại đợt.');
        } else if (!gradingResultsByPage(recognizedBatch.pages, data)) {
          setError('Kết quả chấm không khớp với các trang đã nạp. Hãy nạp lại PDF.');
        } else {
          setResult(data);
        }
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        if (cause.response?.data?.error_code === 'ERR_GRADING_REVISION_CHANGED') {
          setBatch(null);
          setSource(null);
          releasePreview();
          setSession(null);
          setRound(null);
          setError('Thông tin lượt đã đổi. Tải lại thông tin rồi chấm lại đợt.');
        } else {
          setGradingInterrupted(true);
          setError('Đợt chấm bị gián đoạn. Bạn có thể thử chấm lại mà không cần nạp lại PDF.');
        }
      }
    } finally {
      if (gradingRequest.current === controller) {
        gradingRequest.current = null;
        gradingMode.current = null;
        setBusy(false);
      }
    }
  }

  useEffect(() => {
    if (!initialDemoLoader || !isRoundReady || !supportsPdf || demoLoadedRef.current || batch || result) return;
    demoLoadedRef.current = true;
    const demo = initialDemoLoader(session);
    if (!demo) return;
    setSource(demo.source);
    setBatch(demo.batch);
    grade(demo.batch, session.revision);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDemoLoader, isRoundReady, supportsPdf, session]);

  async function retryGrade() {
    if (isSignOutPending() || !isRoundReady || !batch || gradingRequest.current) return;
    const controller = new AbortController();
    gradingRequest.current = controller;
    gradingMode.current = 'grade';
    setError('');
    setBusy(true);
    let verifiedRevision = null;
    try {
      const { data } = await api.get(endpoint, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (data?.revision !== session.revision) {
        setBatch(null);
        setSource(null);
        releasePreview();
        setSession(null);
        setRound(null);
        setGradingInterrupted(false);
        setError('Thông tin lượt đã đổi. Tải lại thông tin rồi chấm lại đợt.');
        return;
      }
      verifiedRevision = data.revision;
    } catch {
      if (!controller.signal.aborted) {
        setGradingInterrupted(true);
        setError('Đợt chấm bị gián đoạn. Bạn có thể thử chấm lại mà không cần nạp lại PDF.');
      }
      return;
    } finally {
      if (gradingRequest.current === controller) {
        gradingRequest.current = null;
        gradingMode.current = null;
        if (verifiedRevision == null) setBusy(false);
      }
    }
    await grade(batch, verifiedRevision);
  }

  const csv = isRoundReady && result?.revision === session?.revision ? gradingCsv(batch?.pages ?? [], result) : null;

  async function exportCsv() {
    if (isSignOutPending() || !isRoundReady || !csv || gradingRequest.current) return;
    const controller = new AbortController();
    gradingRequest.current = controller;
    gradingMode.current = 'csv';
    setCheckingCsv(true);
    setError('');
    try {
      const { data } = await api.get(endpoint, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (data?.revision !== result.revision) {
        invalidateResult();
        setBatch(null);
        setSource(null);
        releasePreview();
        setSession(null);
        setRound(null);
        setError('Thông tin lượt đã đổi. Tải lại thông tin rồi chấm lại đợt.');
        return;
      }
      downloadCsv(csv);
      setCsvDownloaded(true);
    } catch {
      if (!controller.signal.aborted) setError('Chưa xác minh được lượt để tải CSV. Vui lòng thử lại.');
    } finally {
      if (gradingRequest.current === controller) {
        gradingRequest.current = null;
        gradingMode.current = null;
        setCheckingCsv(false);
      }
    }
  }

  const resultsByPage = useMemo(
    () => new Map(result?.pages.map((page) => [page.page, page]) ?? []),
    [result],
  );
  const gradedCount = result?.pages.filter(({ correct_count }) => Number.isInteger(correct_count)).length ?? 0;

  const combinedRows = useMemo(() => {
    if (!result || !batch) return [];
    return batch.pages.map((pageData) => ({
      pageData,
      pageResult: resultsByPage.get(pageData.page),
      readIssue: batch.readIssues?.[pageData.page] ?? null,
    }));
  }, [batch, result, resultsByPage]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return combinedRows.filter(({ pageData, pageResult }) => {
      const isErr = pageResult?.correct_count === null;
      if (statusFilter === 'error' && !isErr) return false;
      if (statusFilter === 'graded' && isErr) return false;
      if (!q) return true;
      const haystack = `${pageData.page} ${pageData.student_id ?? ''} ${pageData.exam_code ?? ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [combinedRows, searchQuery, statusFilter]);

  const activeSelection = useMemo(() => {
    if (!combinedRows.length) return null;
    const explicit = combinedRows.find((row) => row.pageData.page === selectedPage);
    if (explicit) return explicit;
    return combinedRows.find((row) => row.pageResult?.correct_count === null) ?? combinedRows[0];
  }, [combinedRows, selectedPage]);

  const backTarget = backToBank
    ? resolveBackToBank(round.bank_item_id)
    : { pathname: resolveGradingIndex(), search: origin?.gradingSearch };

  return (
    <main className="min-h-full">
      {/* Section 1: Walnut Command Header */}
      <div className="ws-band-walnut pb-14 pt-8 sm:pb-16 sm:pt-10">
        <div className="mx-auto flex max-w-[1160px] flex-col gap-6 px-4 sm:px-8 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 flex-1 space-y-2.5">
            <Link
              className="inline-flex min-h-[36px] items-center gap-1.5 text-sm font-semibold text-[#e6ad5c] underline-offset-4 hover:underline"
              to={backTarget}
              state={backToBank ? { bankSearch: origin.bankSearch } : undefined}
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{backToBank ? 'Về chi tiết bộ đề' : 'Danh sách chấm bài'}</span>
            </Link>

            <div>
              <span className="ws-eyebrow ws-eyebrow--light">Trạm chấm phiếu OMR</span>
              <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight text-[#fbf7ee] sm:text-[36px] sm:leading-[1.15]">
                Chấm phiếu trắc nghiệm
              </h1>
            </div>

            {isRoundReady && (
              <div className="space-y-1 [overflow-wrap:anywhere]">
                <h2 className="text-base font-bold text-[#fbf7ee]/95 sm:text-lg">
                  {round.display_name ?? session.title}
                </h2>
                {(round.round_number != null || round.created_at) && (
                  <p className="font-mono text-xs text-[#fbf7ee]/75">
                    {round.round_number != null && <>Lượt tạo đề {round.round_number}{round.created_at ? ' · ' : ''}</>}
                    {round.created_at && (
                      <time dateTime={round.created_at}>{dateFormat.format(new Date(round.created_at))}</time>
                    )}
                  </p>
                )}
              </div>
            )}
          </div>

          {isRoundReady && <OmrCalibrationCard versions={session.versions} />}
        </div>
      </div>

      {/* Main Content Container */}
      <div className="mx-auto max-w-[1160px] space-y-6 px-4 sm:px-8">
        {/* Section 2: Floating Action Capsule */}
        <section className="ws-filter-capsule relative z-10 -mt-8 p-4 sm:px-6 sm:py-5">
          {!isRoundReady ? (
            <div className="flex flex-wrap items-center justify-between gap-4">
              {loading ? (
                <div className="flex items-center gap-3">
                  <div className="ws-medallion h-10 w-10 animate-pulse">
                    <ScanLine className="h-4 w-4 text-[#9a5b13]" aria-hidden="true" />
                  </div>
                  <p role="status" className="text-sm font-bold text-[#1d1813]">
                    Đang tải thông tin lượt đề…
                  </p>
                </div>
              ) : (
                error && (
                  <div className="flex w-full flex-wrap items-center justify-between gap-3">
                    <p role="alert" className="text-sm font-semibold text-[#a32b32]">{error}</p>
                    <button
                      type="button"
                      className="ws-pill-btn !border-[#a32b32]/40 !text-[#a32b32]"
                      onClick={() => {
                        setError('');
                        setSession(null);
                        setRound(null);
                        setLoading(true);
                        setLoadAttempt((attempt) => attempt + 1);
                      }}
                    >
                      Tải lại thông tin lượt
                    </button>
                  </div>
                )
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-3">
                  {supportsPdf ? (
                    <label className="ws-pill-btn ws-pill-btn--cobalt cursor-pointer">
                      <Upload className="h-4 w-4" aria-hidden="true" />
                      <span>{source ? 'Chọn PDF khác' : 'PDF phiếu đã scan'}</span>
                      <input
                        type="file"
                        accept=".pdf,application/pdf"
                        className="sr-only"
                        onChange={importPdf}
                      />
                    </label>
                  ) : (
                    <p className="text-sm font-medium text-[#5b5145]">
                      Phiếu OMR dùng mã đề gồm ba chữ số từ 101 đến 999 và cùng số câu trên mọi mã, từ 1 đến 20 câu.
                    </p>
                  )}

                  {source && (
                    <span className="ws-chip font-mono">
                      <FileCheck2 className="h-3.5 w-3.5 text-[#255c3b]" aria-hidden="true" />
                      {source.name}
                    </span>
                  )}

                  {progress && (
                    <>
                      <p role="status" className="font-mono text-sm font-semibold text-[#9a5b13]">
                        {progress}
                      </p>
                      <button type="button" className="ws-pill-btn" onClick={resetPdf}>
                        Hủy đọc PDF
                      </button>
                    </>
                  )}

                  {busy && (
                    <p role="status" className="inline-flex items-center gap-2 text-sm font-semibold text-[#9a5b13]">
                      <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Đang chấm các phiếu…
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {gradingInterrupted && batch && !result && (
                    <button
                      type="button"
                      className="ws-pill-btn ws-pill-btn--primary"
                      disabled={busy || checkingCsv || isSigningOut}
                      onClick={retryGrade}
                    >
                      Thử chấm lại
                    </button>
                  )}

                  <button
                    type="button"
                    className={`ws-pill-btn ${csv ? 'ws-pill-btn--primary' : ''}`}
                    disabled={!csv || checkingCsv}
                    onClick={exportCsv}
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    {checkingCsv ? 'Đang kiểm tra lượt…' : 'Xuất CSV'}
                  </button>

                  {batch && (
                    <button
                      type="button"
                      className="ws-pill-btn"
                      onClick={() => {
                        if (hasUnsavedBatch && !window.confirm(discardMessage)) return;
                        resetPdf();
                      }}
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      Đợt mới
                    </button>
                  )}
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl border border-[#a32b32]/30 bg-[#fff1f2] px-4 py-3 text-sm font-medium text-[#a32b32]"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Section 5 (Empty state when ready but no batch loaded yet) */}
        {isRoundReady && !batch && !progress && !busy && (
          <GradingEmptyGuide supportsPdf={supportsPdf} />
        )}

        {/* Section 3 & 4: Summary Strip + Asymmetric Grading Workbench */}
        {result && batch && (
          <>
            <GradingSummaryStrip
              totalPages={batch.pages.length}
              gradedCount={gradedCount}
              hasCsv={Boolean(csv)}
            />

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(340px,0.85fr)] lg:items-start">
              {/* Left Column: Search/Filter + Submission Ledger */}
              <section aria-label="Danh sách bài làm" className="space-y-4">
                <div className="ws-paper-sheet p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <label className="relative block flex-1">
                      <Search
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9a5b13]"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(event) => setSearchQuery(event.target.value)}
                        placeholder="Tìm theo SBD, mã đề hoặc số trang…"
                        className="ws-input !pl-9"
                      />
                    </label>

                    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc trạng thái phiếu">
                      {filterTabs.map((tab) => {
                        const active = statusFilter === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setStatusFilter(tab.id)}
                            className={`min-h-[40px] rounded-full border px-3.5 text-xs font-bold transition-colors ${
                              active
                                ? 'border-[#3d291a] bg-[#3d291a] text-[#fbf7ee]'
                                : 'border-[#8c5828]/25 bg-[#efe8d9]/60 text-[#3d291a] hover:bg-[#efe8d9]'
                            }`}
                          >
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {filteredRows.length === 0 ? (
                  <div className="ws-paper-sheet p-8 text-center">
                    <p className="text-sm font-semibold text-[#1d1813]">Không có phiếu nào khớp bộ lọc hiện tại.</p>
                    <button
                      type="button"
                      className="ws-pill-btn mt-3 !min-h-[40px]"
                      onClick={() => {
                        setSearchQuery('');
                        setStatusFilter('all');
                      }}
                    >
                      Xóa bộ lọc
                    </button>
                  </div>
                ) : (
                  <ul className="space-y-2.5">
                    {filteredRows.map(({ pageData, pageResult, readIssue }) => {
                      const page = pageData.page;
                      const isErr = pageResult?.correct_count === null;
                      const isSelected = activeSelection?.pageData.page === page;
                      const primaryIssue = readIssue || (pageResult?.issues?.[0] ? formatIssueText(pageResult.issues[0]) : null);

                      return (
                        <li key={page}>
                          <button
                            type="button"
                            onClick={() => setSelectedPage(page)}
                            aria-current={isSelected ? 'true' : undefined}
                            className={`ws-omr-ticket relative flex w-full items-center justify-between gap-3 overflow-hidden px-4 py-3.5 text-left transition-colors ${
                              isSelected
                                ? '!border-[#304c9d] !bg-[#efe8d9]/75 ring-2 ring-[#304c9d]/20'
                                : 'hover:bg-[#efe8d9]/40'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className={`absolute bottom-0 left-0 top-0 w-1.5 ${isErr ? 'bg-[#a32b32]' : 'bg-[#255c3b]'}`}
                            />

                            <div className="min-w-0 flex-1 pl-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-sm font-extrabold text-[#1d1813]">
                                  Trang {page}
                                </span>
                                <span className="font-mono text-xs font-semibold text-[#5b5145]">
                                  SBD: {pageData.student_id || 'Không đọc được'}
                                </span>
                                <span className="rounded-full border border-[#8c5828]/20 bg-[#efe8d9] px-2 py-0.5 font-mono text-[11px] font-bold text-[#3d291a]">
                                  Mã {pageData.exam_code || '—'}
                                </span>
                              </div>
                              {isErr && primaryIssue && (
                                <p className="mt-1 truncate text-xs font-medium text-[#a32b32]">
                                  {primaryIssue}
                                </p>
                              )}
                            </div>

                            <div className="shrink-0">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-xs font-bold tabular-nums ${
                                  isErr
                                    ? 'border-[#a32b32]/30 bg-[#fff1f2] text-[#a32b32]'
                                    : 'border-[#b7d8c1] bg-[#eaf5ed] text-[#255c3b]'
                                }`}
                              >
                                {isErr
                                  ? <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                                  : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                                {isErr ? 'Lỗi' : `${pageResult.correct_count}/${questionCount ?? '—'}`}
                              </span>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              {/* Right Column: Sticky Sheet & Scan Inspector */}
              <GradingInspector
                selectedItem={activeSelection}
                questionCount={questionCount}
                source={source}
                preview={preview}
                onShowPreview={showPreview}
                onClosePreview={releasePreview}
              />
            </div>
          </>
        )}
      </div>

      {/* Leave Confirmation Dialog */}
      {blocker.state === 'blocked' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1d1813]/60 p-4">
          <div
            ref={prompt}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="grading-leave-title"
            aria-describedby="grading-leave-description"
            tabIndex={-1}
            className="ws-paper-sheet w-full max-w-lg space-y-4 p-6 shadow-2xl"
          >
            <h2 id="grading-leave-title" className="text-lg font-extrabold text-[#1d1813]">
              Rời đợt chấm?
            </h2>
            <p id="grading-leave-description" className="text-sm text-[#5b5145]">
              {discardMessage}
            </p>
            <div className="flex flex-wrap justify-end gap-2.5">
              <button type="button" className="ws-pill-btn" onClick={blocker.reset}>
                Ở lại
              </button>
              <button
                type="button"
                className="ws-pill-btn !border-[#a32b32]/40 !bg-[#fff1f2] !text-[#a32b32]"
                onClick={blocker.proceed}
              >
                Rời đợt chấm
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
