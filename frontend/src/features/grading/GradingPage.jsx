import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useBlocker, useLocation, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ExternalLink,
  Eye,
  FileText,
  FileUp,
  RefreshCw,
  ScanLine,
  Table2,
  Upload,
} from 'lucide-react';
import { isSignOutPending, registerBeforeSignOut, useAuthStore } from '../auth/authStore.js';
import { GRADING_INDEX_ROUTE, bankPath } from '../../sessionPaths.js';
import useDialogFocus from '../../hooks/useDialogFocus.js';
import { api } from '../../services/api.js';
import { listWorkspace } from '../../services/workspaceLists.js';
import { gradingCsv, gradingResultsByPage, maxBatchBytes, supportsPdfGrading } from './gradingBatch.js';
import { gradingQuestionName } from './gradingConfig.js';
import '../../styles/grading.css';

const buttonClass = 'atelier-btn atelier-btn--secondary text-xs sm:text-sm';
const primaryButtonClass = 'atelier-btn atelier-btn--primary text-xs sm:text-sm';
const discardMessage = 'Đợt chấm chưa được tải kết quả. Dữ liệu của đợt sẽ mất nếu bạn rời đi.';

function isPdfFile(file) {
  if (!file) return false;
  if (file.type === 'application/pdf') return true;
  return /\.pdf$/i.test(String(file.name ?? '').trim());
}

const formatPoints = (value) => Number(value).toLocaleString('vi-VN', { maximumFractionDigits: 2 });

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

const issueLabels = {
  INVALID_STUDENT_ID: 'Thiếu hoặc không đọc được số báo danh hợp lệ.',
  DUPLICATE_STUDENT_ID: 'Số báo danh trùng với trang khác.',
  UNKNOWN_EXAM_CODE: 'Mã đề không thuộc lượt này.',
  INVALID_QUESTION_NUMBERS: 'Số thứ tự câu thiếu, thừa hoặc lặp trên phiếu.',
  UNRESOLVED_MARK: 'Không xác định được ô tô ở',
};

function downloadCsv(csv) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'ket-qua-cham.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export default function GradingPage({ readPdfBatch: customReadPdfBatch } = {}) {
  const { sessionId } = useParams();
  const accountVersion = useAuthStore((state) => state.sessionVersion);
  const isSigningOut = useAuthStore((state) => state.signOutStatus === 'pending');
  return <GradingView key={`${accountVersion}:${sessionId}`} sessionId={sessionId}
    customReadPdfBatch={customReadPdfBatch} isSigningOut={isSigningOut} />;
}

function GradingStepper({ currentStep, csvDownloaded }) {
  const steps = [
    { id: 1, num: '01', label: 'Nạp PDF' },
    { id: 2, num: '02', label: 'Rà soát phiếu' },
    { id: 3, num: '03', label: 'Xuất CSV' },
  ];
  return (
    <ol className="grading-stepper" aria-label="Tiến trình chấm bài">
      {steps.map(({ id, num, label }) => {
        const isDone = id < currentStep || (id === 3 && csvDownloaded);
        const isActive = id === currentStep && !isDone;
        const stateClass = isDone ? 'is-done' : isActive ? 'is-active' : '';
        return (
          <li
            key={id}
            aria-current={isActive ? 'step' : undefined}
            className={`grading-step ${stateClass}`.trim()}
          >
            <span className="grading-step-num" aria-hidden="true">
              {isDone ? <Check className="h-3.5 w-3.5" /> : num}
            </span>
            <span>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function GradingView({ sessionId, customReadPdfBatch, isSigningOut }) {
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
  const [activeTab, setActiveTab] = useState('errors');
  const [selectedErrorPage, setSelectedErrorPage] = useState(null);
  const gradingRequest = useRef(null);
  const gradingMode = useRef(null);
  const pdfRequest = useRef(null);
  const imageRequest = useRef(null);
  const imageUrl = useRef(null);
  const fileInputRef = useRef(null);
  const [source, setSource] = useState(null);
  const [preview, setPreview] = useState(null);
  const [progress, setProgress] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const hasUnsavedBatch = Boolean(progress || busy || (batch && !csvDownloaded));
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    hasUnsavedBatch && currentLocation.pathname !== nextLocation.pathname);
  const prompt = useDialogFocus(blocker.state === 'blocked', false, () => blocker.reset?.());
  const questionCount = session?.versions[0]?.question_count;
  const parts = session?.versions[0]?.parts ?? null;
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
    setSelectedErrorPage(null);
    setError('');
  }

  function resetPdf() {
    pdfRequest.current?.abort();
    pdfRequest.current = null;
    releasePreview();
    setSource(null);
    setProgress(null);
    setDragActive(false);
    setBatch(null);
    invalidateResult();
  }

  async function importPdfFile(file, { enforcePdfType = false } = {}) {
    if (isSignOutPending() || !file || !isRoundReady || !supportsPdf) return;
    if (enforcePdfType && !isPdfFile(file)) {
      setError('Chỉ hỗ trợ tệp PDF (.pdf) phiếu trắc nghiệm đã scan.');
      return;
    }
    if (hasUnsavedBatch && !window.confirm(discardMessage)) return;
    resetPdf();
    const controller = new AbortController();
    pdfRequest.current = controller;
    setProgress('Đang mở PDF…');
    try {
      const readBatch = customReadPdfBatch ?? (await import('./pdfBatch.js')).readPdfBatch;
      controller.signal.throwIfAborted();
      const next = await readBatch(file, questionCount, controller.signal, (done, total) => {
        if (!controller.signal.aborted) setProgress(`Đã đọc ${done}/${total} trang`);
      }, { parts });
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

  function importPdf(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    void importPdfFile(file);
  }

  async function showPreview(page) {
    setSelectedErrorPage(page);
    if (isSignOutPending() || !source) return;
    releasePreview();
    const controller = new AbortController();
    imageRequest.current = controller;
    try {
      const { renderPreview } = await import('./pdfBatch.js');
      const blob = await renderPreview(source, page, controller.signal);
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
          const errorPages = data.pages.filter((pageItem) => pageItem.correct_count === null);
          const firstErrorPage = recognizedBatch.pages.find(({ page }) =>
            errorPages.some((item) => item.page === page),
          )?.page ?? null;
          setActiveTab(errorPages.length > 0 ? 'errors' : 'scores');
          setSelectedErrorPage(firstErrorPage);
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

  const results = new Map(result?.pages.map((page) => [page.page, page]));
  const hasReviewDesk = Boolean(isRoundReady && result && batch);
  const gradedCount = result?.pages.filter(({ correct_count }) => Number.isInteger(correct_count)).length ?? 0;
  const failedPages = hasReviewDesk
    ? batch.pages.filter(({ page }) => results.get(page)?.correct_count === null)
    : [];
  const failedCount = hasReviewDesk ? batch.pages.length - gradedCount : 0;
  const scoredRows = hasReviewDesk
    ? batch.pages
      .map((pageItem) => ({ pageItem, score: results.get(pageItem.page) }))
      .filter(({ score }) => Number.isInteger(score?.correct_count))
      .sort((a, b) => String(a.pageItem.student_id ?? '').localeCompare(String(b.pageItem.student_id ?? ''), 'en'))
    : [];
  const currentStep = !hasReviewDesk ? 1 : csvDownloaded ? 3 : 2;

  return (
    <main className="paper-ui atelier-canvas atelier-canvas--sunlit grading-route min-h-screen pb-12 text-[var(--atelier-ink)]">
      <div className="mx-auto max-w-[1160px] space-y-6 px-5 pt-7 sm:px-8 sm:pt-9">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                className="atelier-btn atelier-btn--secondary !min-h-[36px] !px-3.5 text-xs"
                to={backToBank ? bankPath(round.bank_item_id) : {
                  pathname: GRADING_INDEX_ROUTE, search: origin?.gradingSearch,
                }}
                state={backToBank ? { bankSearch: origin.bankSearch } : undefined}
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{backToBank ? 'Về chi tiết bộ đề' : 'Danh sách chấm bài'}</span>
              </Link>
              {isRoundReady && round?.bank_item_id && !backToBank && (
                <Link
                  className="atelier-btn atelier-btn--secondary !min-h-[36px] !px-3.5 text-xs text-[var(--atelier-ink-emphasis)]"
                  to={bankPath(round.bank_item_id)}
                >
                  <span>Xem bộ đề</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
            </div>

            {isRoundReady && <GradingStepper currentStep={currentStep} csvDownloaded={csvDownloaded} />}
          </div>

          <div className="space-y-1.5">
            <h1 className="text-[26px] font-extrabold leading-[1.15] tracking-[-0.02em] text-[var(--atelier-ink-strong)] sm:text-[30px]">
              Chấm phiếu trắc nghiệm
            </h1>
            {isRoundReady && (
              <div className="space-y-2.5 pt-1 [overflow-wrap:anywhere]">
                <h2 className="text-[18px] font-bold leading-snug text-[var(--atelier-structural)] sm:text-[21px]">
                  {round.display_name ?? session.title}
                </h2>
                {(round.round_number != null || round.created_at) && (
                  <p className="font-mono text-xs tabular-nums text-[var(--atelier-ink-muted)]">
                    {round.round_number != null && <>Lượt tạo đề {round.round_number}{round.created_at ? ' — ' : ''}</>}
                    {round.created_at && <time dateTime={round.created_at}>{new Date(round.created_at).toLocaleString('vi-VN')}</time>}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--atelier-ink-muted)]">
                  <span className="font-semibold text-[var(--atelier-ink-strong)]">Mã đề hợp lệ:</span>
                  {session.versions.map(({ code, question_count: count }) => (
                    <span key={code} className="atelier-chip atelier-chip--neutral font-mono tabular-nums">{`${code} (${count} câu)`}</span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {error && (
          <p role="alert" className="atelier-inset atelier-inset--danger rounded-[18px] p-4 text-sm font-medium">
            {error}
          </p>
        )}

        {!isRoundReady && (loading ? (
          <div className="atelier-sheet flex min-h-[200px] items-center justify-center p-8 text-center">
            <p role="status" className="text-sm font-semibold text-[var(--atelier-ink-muted)]">Đang tải thông tin lượt đề…</p>
          </div>
        ) : (
          error && (
            <div>
              <button
                className={buttonClass}
                onClick={() => {
                  setError('');
                  setSession(null);
                  setRound(null);
                  setLoading(true);
                  setLoadAttempt((attempt) => attempt + 1);
                }}
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>Tải lại thông tin lượt</span>
              </button>
            </div>
          )
        ))}

        {/* State 1: Focused Upload Desk */}
        {isRoundReady && !hasReviewDesk && (
          <div className="mx-auto max-w-3xl space-y-5">
            <section className="atelier-sheet atelier-sheet--raised space-y-4 p-6 sm:p-8">
              <p className="grading-eyebrow">Bước 1 — Nạp phiếu OMR đã scan</p>

              {supportsPdf ? (
                <div
                  data-testid="grading-pdf-dropzone"
                  className={`grading-dropzone grading-dropzone--clickable p-6 text-center sm:p-8 ${dragActive ? 'is-dragover' : ''}`}
                  onClick={(event) => {
                    if (event.target?.closest?.('label, input, button, a')) return;
                    fileInputRef.current?.click();
                  }}
                  onDragEnter={(event) => {
                    event.preventDefault();
                    setDragActive(true);
                  }}
                  onDragOver={(event) => {
                    event.preventDefault();
                    if (!dragActive) setDragActive(true);
                  }}
                  onDragLeave={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget)) {
                      setDragActive(false);
                    }
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    setDragActive(false);
                    const dropped = event.dataTransfer?.files?.[0];
                    if (dropped) void importPdfFile(dropped, { enforcePdfType: true });
                  }}
                >
                  <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-[12px] border border-[var(--atelier-seam-medium)] bg-[var(--atelier-canvas-band)] text-[var(--atelier-selection-accent)]">
                    <FileUp className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <p className="mt-3 text-base font-bold text-[var(--atelier-ink-strong)]">
                    {dragActive ? 'Thả tệp PDF để bắt đầu chấm' : 'Kéo thả hoặc nhấn vào khung để chọn tệp PDF phiếu đã scan'}
                  </p>
                  <p className="mt-1 text-xs text-[var(--atelier-ink-muted)]">
                    {parts ? 'Hỗ trợ PDF phiếu OMR ba phần xuất từ lượt này (tối đa 100 trang mỗi đợt)' : 'Hỗ trợ PDF phiếu chuẩn OMR (1 đến 20 câu, tối đa 100 trang mỗi đợt)'}
                  </p>

                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                    <label
                      className={`grading-file-trigger ${!batch && !progress && !gradingInterrupted ? primaryButtonClass : buttonClass}`}
                    >
                      <Upload className="h-4 w-4" aria-hidden="true" />
                      <span>{source ? 'Chọn PDF khác' : 'Chọn tệp PDF'}</span>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".pdf,application/pdf"
                        aria-label="PDF phiếu đã scan"
                        onChange={importPdf}
                        className="sr-only"
                      />
                    </label>
                  </div>

                  {source && (
                    <div className="grading-file-pill mx-auto mt-4 max-w-md text-left">
                      <FileText className="h-4 w-4 shrink-0 text-[var(--atelier-ink-emphasis)]" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-[var(--atelier-ink-strong)]">{source.name}</p>
                        {formatBytes(source.size) && (
                          <p className="font-mono text-[11px] tabular-nums text-[var(--atelier-ink-muted)]">
                            {formatBytes(source.size)}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <p className="atelier-inset atelier-inset--neutral px-4 py-3 text-sm text-[var(--atelier-ink-muted)]">
                  {parts
                    ? 'Phiếu OMR ba phần có chỗ cho 24 câu phần I, 8 câu phần II và 6 câu phần III; mã đề gồm ba chữ số từ 101 đến 999.'
                    : 'Phiếu OMR dùng mã đề gồm ba chữ số từ 101 đến 999 và cùng số câu trên mọi mã, từ 1 đến 20 câu.'}
                </p>
              )}

              {(progress || busy) && (
                <div className="atelier-inset atelier-inset--warning flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="flex items-center gap-2.5 text-sm font-semibold text-[var(--atelier-selection-accent)]">
                    <ScanLine className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <p role="status" className="tabular-nums">{progress || 'Đang chấm các phiếu…'}</p>
                  </div>
                  {progress && (
                    <button className={buttonClass} onClick={resetPdf}>Hủy đọc PDF</button>
                  )}
                </div>
              )}

              {(gradingInterrupted || batch) && (
                <div className="flex flex-wrap items-center gap-2.5 border-t border-[var(--atelier-seam)] pt-3.5">
                  {gradingInterrupted && batch && !result && (
                    <button className={primaryButtonClass} disabled={busy || checkingCsv || isSigningOut} onClick={retryGrade}>
                      Thử chấm lại
                    </button>
                  )}
                  {batch && (
                    <button
                      className={buttonClass}
                      onClick={() => {
                        if (hasUnsavedBatch && !window.confirm(discardMessage)) return;
                        resetPdf();
                      }}
                    >
                      Đợt mới
                    </button>
                  )}
                </div>
              )}

              <ol className="grid gap-3 border-t border-[var(--atelier-seam)] pt-4 sm:grid-cols-3">
                {[
                  ['01', 'Nạp PDF phiếu scan', 'Tải một đợt phiếu scan A4 theo định dạng OMR chuẩn.'],
                  ['02', 'Đối chiếu mã đề', 'Hệ thống đọc số báo danh, mã đề và so khớp đáp án đã lưu.'],
                  ['03', 'Rà lỗi & xuất CSV', 'Kiểm tra phiếu lỗi và xem bảng điểm trước khi tải CSV.'],
                ].map(([stepNo, title, desc]) => (
                  <li key={stepNo} className="atelier-inset atelier-inset--neutral bg-[var(--atelier-canvas)] p-3.5">
                    <span className="font-mono text-xs font-extrabold tabular-nums text-[var(--atelier-selection-accent)]">{stepNo}</span>
                    <p className="mt-1 text-sm font-bold text-[var(--atelier-ink-strong)]">{title}</p>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--atelier-ink-muted)]">{desc}</p>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        )}

        {/* State 2: Review & Export Desk */}
        {hasReviewDesk && (
          <div className="space-y-5">
            {/* Compact source summary bar */}
            <section className="atelier-sheet flex flex-wrap items-center justify-between gap-4 px-5 py-3.5">
              <div className="flex min-w-0 items-center gap-3">
                <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] border border-[var(--atelier-seam-medium)] bg-[var(--atelier-canvas-band)] text-[var(--atelier-ink-emphasis)]">
                  <FileText className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[var(--atelier-ink-strong)]">
                    {source?.name ?? 'Đợt phiếu OMR đã nạp'}
                  </p>
                  <p className="font-mono text-xs tabular-nums text-[var(--atelier-ink-muted)]">
                    {batch.pages.length} trang đã đọc
                    {formatBytes(source?.size) ? ` — ${formatBytes(source.size)}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {supportsPdf && (
                  <label className={`grading-file-trigger ${buttonClass}`}>
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    <span>Chọn PDF khác</span>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,application/pdf"
                      aria-label="PDF phiếu đã scan"
                      onChange={importPdf}
                      className="sr-only"
                    />
                  </label>
                )}
                <button
                  className={buttonClass}
                  onClick={() => {
                    if (hasUnsavedBatch && !window.confirm(discardMessage)) return;
                    resetPdf();
                  }}
                >
                  Đợt mới
                </button>
              </div>
            </section>

            {/* Summary KPI + Single Primary Export Action + Tabbed Results */}
            <section aria-label="Kết quả chấm" className="atelier-sheet atelier-sheet--raised space-y-5 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--atelier-seam)] pb-4">
                <div>
                  <p className="grading-eyebrow">Kết quả đối chiếu OMR</p>
                  <h3 className="mt-1 text-lg font-extrabold text-[var(--atelier-ink-strong)]">
                    Rà soát phiếu &amp; xuất bảng điểm
                  </h3>
                </div>

                <button className={primaryButtonClass} disabled={!csv || checkingCsv} onClick={exportCsv}>
                  {checkingCsv ? 'Đang kiểm tra lượt…' : 'Xuất CSV'}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="atelier-inset atelier-inset--neutral">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--atelier-ink-muted)]">Tổng số phiếu</p>
                  <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[var(--atelier-ink-strong)]">
                    {batch.pages.length}
                  </p>
                </div>
                <div className="atelier-inset atelier-inset--success">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--atelier-success)]">Chấm thành công</p>
                  <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[var(--atelier-success)]">
                    {gradedCount}
                  </p>
                </div>
                <div className={`atelier-inset ${failedCount > 0 ? 'atelier-inset--danger' : 'atelier-inset--neutral'}`}>
                  <p className={`text-[11px] font-bold uppercase tracking-wider ${failedCount > 0 ? 'text-[var(--atelier-danger)]' : 'text-[var(--atelier-ink-muted)]'}`}>
                    Phiếu lỗi
                  </p>
                  <p className={`mt-1 font-mono text-2xl font-extrabold tabular-nums ${failedCount > 0 ? 'text-[var(--atelier-danger)]' : 'text-[var(--atelier-ink-strong)]'}`}>
                    {failedCount}
                  </p>
                </div>
              </div>

              <p role="status" className="sr-only">
                Tổng số phiếu: {batch.pages.length} — Chấm thành công: {gradedCount} — Phiếu lỗi: {failedCount}
              </p>

              {csv && gradedCount < batch.pages.length && (
                <p className="text-sm font-medium text-[var(--atelier-ink-muted)]">
                  CSV không bao gồm {failedCount} phiếu lỗi.
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--atelier-seam)] pt-4">
                <div role="tablist" aria-label="Xem chi tiết kết quả" className="grading-tabs">
                  <button
                    type="button"
                    role="tab"
                    id="grading-tab-errors"
                    aria-selected={activeTab === 'errors'}
                    aria-controls="grading-panel-errors"
                    className="grading-tab-btn"
                    onClick={() => setActiveTab('errors')}
                  >
                    <AlertCircle className="h-4 w-4" aria-hidden="true" />
                    <span>{`Phiếu lỗi (${failedCount})`}</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    id="grading-tab-scores"
                    aria-selected={activeTab === 'scores'}
                    aria-controls="grading-panel-scores"
                    className="grading-tab-btn"
                    onClick={() => setActiveTab('scores')}
                  >
                    <Table2 className="h-4 w-4" aria-hidden="true" />
                    <span>{`Bảng điểm (${gradedCount})`}</span>
                  </button>
                </div>
              </div>

              {activeTab === 'errors' && (
                <div id="grading-panel-errors" role="tabpanel" aria-labelledby="grading-tab-errors">
                  {failedCount === 0 ? (
                    <div className="atelier-inset atelier-inset--success flex items-center gap-2.5 text-sm font-semibold">
                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Tất cả {batch.pages.length} phiếu đều hợp lệ, sẵn sàng xuất bảng điểm CSV.</span>
                    </div>
                  ) : (
                    <div className="grid items-start gap-5 lg:grid-cols-[minmax(300px,42fr)_minmax(0,58fr)]">
                      <ul className="space-y-3" aria-label="Danh sách phiếu lỗi">
                        {failedPages.map(({ page }) => {
                          const isSelected = preview?.page === page || selectedErrorPage === page;
                          const pageResult = results.get(page);
                          return (
                            <li key={page} className={`grading-error-item ${isSelected ? 'is-active' : ''}`}>
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="font-mono text-sm font-extrabold tabular-nums text-[var(--atelier-ink-strong)]">
                                  Trang {page}
                                </p>
                                {source && (
                                  <button
                                    type="button"
                                    className="atelier-btn atelier-btn--secondary !min-h-[34px] !px-3 !text-xs !text-[var(--atelier-ink-emphasis)]"
                                    onClick={() => { void showPreview(page); }}
                                  >
                                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Xem trang scan</span>
                                  </button>
                                )}
                              </div>
                              {batch.readIssues?.[page] ? (
                                <p className="mt-2 text-sm font-medium text-[var(--atelier-danger)]">{batch.readIssues[page]}</p>
                              ) : (
                                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm font-medium text-[var(--atelier-danger)]">
                                  {pageResult.issues.map(({ code, question_no }, index) => (
                                    <li key={index}>{issueLabels[code] ?? 'Không chấm được phiếu.'}{question_no != null && ' ' + gradingQuestionName(parts, question_no) + '.'}</li>
                                  ))}
                                </ul>
                              )}
                            </li>
                          );
                        })}
                      </ul>

                      <div className="grading-preview-frame lg:sticky lg:top-24">
                        {preview ? (
                          <div className="space-y-2">
                            <p className="font-mono text-xs font-bold tabular-nums text-[var(--atelier-ink-emphasis)]">
                              Ảnh scan trang {preview.page}
                            </p>
                            <img className="w-full rounded-[12px]" src={preview.url} alt={'Ảnh scan trang ' + preview.page} />
                          </div>
                        ) : (
                          <div className="flex min-h-[220px] flex-col items-center justify-center p-6 text-center text-sm text-[var(--atelier-ink-muted)]">
                            <Eye className="h-6 w-6 text-[var(--atelier-ink-emphasis)] opacity-70" aria-hidden="true" />
                            <p className="mt-2 max-w-xs">
                              {source
                                ? 'Chọn "Xem trang scan" ở một phiếu lỗi bên trái để đối chiếu ảnh gốc.'
                                : 'Không có tệp PDF nguồn để hiển thị ảnh xem trước.'}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'scores' && (
                <div id="grading-panel-scores" role="tabpanel" aria-labelledby="grading-tab-scores" className="space-y-3">
                  {scoredRows.length === 0 ? (
                    <div className="atelier-inset atelier-inset--neutral text-sm font-medium text-[var(--atelier-ink-muted)]">
                      Chưa có phiếu hợp lệ nào trong đợt này để lập bảng điểm.
                    </div>
                  ) : (
                    <>
                      {!csv && (
                        <p className="atelier-inset atelier-inset--warning text-sm font-medium">
                          Một số phiếu hợp lệ có số báo danh thiếu hoặc trùng nên chưa đủ điều kiện xuất CSV.
                        </p>
                      )}
                      <div className="grading-score-table-wrap">
                        <table className="grading-score-table">
                          <thead>
                            <tr>
                              <th scope="col">Số báo danh</th>
                              <th scope="col">Mã đề</th>
                              <th scope="col">Trang</th>
                              {parts && ['Phần I', 'Phần II', 'Phần III'].map((label) => <th key={label} scope="col">{label}</th>)}
                              <th scope="col">{parts ? 'Điểm' : 'Số câu đúng'}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {scoredRows.map(({ pageItem, score }) => (
                              <tr key={pageItem.page}>
                                <td className="font-mono font-bold">{pageItem.student_id ?? '—'}</td>
                                <td className="font-mono">{pageItem.exam_code ?? '—'}</td>
                                <td className="font-mono text-[var(--atelier-ink-muted)]">{pageItem.page}</td>
                                {parts && score.part_scores.map((value, index) => (
                                  <td key={index} className="font-mono">{formatPoints(value)}</td>
                                ))}
                                <td className="font-mono font-bold text-[var(--atelier-success)]">
                                  {parts ? `${formatPoints(score.score)}/${formatPoints(score.max_score)}` : questionCount ? `${score.correct_count}/${questionCount}` : score.correct_count}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {blocker.state === 'blocked' && (() => {
        const portalTarget = typeof document !== 'undefined' && document.body ? document.body : null;
        const leaveDialog = (
          <div className="paper-ui grading-dialog-backdrop fixed inset-0 z-[100] flex items-center justify-center p-4">
            <div ref={prompt} role="alertdialog" aria-modal="true" aria-labelledby="grading-leave-title"
              aria-describedby="grading-leave-description" tabIndex={-1}
              className="w-full max-w-lg space-y-4 rounded-[24px] border border-[var(--atelier-seam-medium)] bg-[var(--atelier-paper)] p-6 text-[var(--atelier-ink)] shadow-[var(--atelier-shadow-overlay)]">
              <h2 id="grading-leave-title" className="text-lg font-bold text-[var(--atelier-ink-strong)]">Rời đợt chấm?</h2>
              <p id="grading-leave-description" className="text-sm text-[var(--atelier-ink-muted)]">{discardMessage}</p>
              <div className="flex flex-wrap justify-end gap-2.5 border-t border-[var(--atelier-seam)] pt-4">
                <button type="button" className={buttonClass} onClick={blocker.reset}>Ở lại</button>
                <button type="button" className="atelier-btn atelier-btn--danger" onClick={blocker.proceed}>Rời đợt chấm</button>
              </div>
            </div>
          </div>
        );
        return portalTarget ? createPortal(leaveDialog, portalTarget) : leaveDialog;
      })()}
    </main>
  );
}
