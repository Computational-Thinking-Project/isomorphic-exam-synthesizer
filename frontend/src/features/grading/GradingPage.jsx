import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useBlocker, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, FileText, FileUp, RefreshCw, ScanLine, Upload } from 'lucide-react';
import { isSignOutPending, registerBeforeSignOut, useAuthStore } from '../auth/authStore.js';
import { GRADING_INDEX_ROUTE, bankPath } from '../../sessionPaths.js';
import useDialogFocus from '../../hooks/useDialogFocus.js';
import { api } from '../../services/api.js';
import { listWorkspace } from '../../services/workspaceLists.js';
import { gradingCsv, gradingResultsByPage, maxBatchBytes, supportsPdfGrading } from './gradingBatch.js';
import '../../styles/grading.css';

const buttonClass = 'grading-btn-secondary text-xs sm:text-sm';
const primaryButtonClass = 'grading-btn-primary text-xs sm:text-sm';
const discardMessage = 'Đợt chấm chưa được tải kết quả. Dữ liệu của đợt sẽ mất nếu bạn rời đi.';

function isPdfFile(file) {
  if (!file) return false;
  if (file.type === 'application/pdf') return true;
  return /\.pdf$/i.test(String(file.name ?? '').trim());
}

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
  UNRESOLVED_MARK: 'Không xác định được ô tô ở câu',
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
  const gradingRequest = useRef(null);
  const gradingMode = useRef(null);
  const pdfRequest = useRef(null);
  const imageRequest = useRef(null);
  const imageUrl = useRef(null);
  const [source, setSource] = useState(null);
  const [preview, setPreview] = useState(null);
  const [progress, setProgress] = useState(null);
  const [dragActive, setDragActive] = useState(false);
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

  function importPdf(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    void importPdfFile(file);
  }

  async function showPreview(page) {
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
  const gradedCount = result?.pages.filter(({ correct_count }) => Number.isInteger(correct_count)).length ?? 0;
  return (
    <main className="paper-ui grading-route min-h-screen pb-12 text-[var(--color-text-primary)]">
      <div className="mx-auto max-w-[1160px] space-y-6 px-5 pt-7 sm:px-8 sm:pt-9">
        <header className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              className="grading-back-link"
              to={backToBank ? bankPath(round.bank_item_id) : {
                pathname: GRADING_INDEX_ROUTE, search: origin?.gradingSearch,
              }}
              state={backToBank ? { bankSearch: origin.bankSearch } : undefined}
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{backToBank ? 'Về chi tiết bộ đề' : 'Danh sách chấm bài'}</span>
            </Link>
          </div>

          <div className="space-y-1.5">
            <h1 className="text-[26px] font-extrabold leading-[1.15] tracking-[-0.02em] text-[var(--color-heading)] sm:text-[30px]">
              Chấm phiếu trắc nghiệm
            </h1>
            {isRoundReady && (
              <div className="space-y-2.5 pt-1 [overflow-wrap:anywhere]">
                <h2 className="text-[18px] font-bold leading-snug text-[var(--color-espresso)] sm:text-[21px]">
                  {round.display_name ?? session.title}
                </h2>
                {(round.round_number != null || round.created_at) && (
                  <p className="font-mono text-xs tabular-nums text-[var(--color-text-secondary)]">
                    {round.round_number != null && <>Lượt tạo đề {round.round_number}{round.created_at ? ' — ' : ''}</>}
                    {round.created_at && <time dateTime={round.created_at}>{new Date(round.created_at).toLocaleString('vi-VN')}</time>}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--color-text-secondary)]">
                  <span className="font-semibold text-[var(--color-heading)]">Mã đề hợp lệ:</span>
                  {session.versions.map(({ code, question_count }) => (
                    <span key={code} className="grading-chip font-mono tabular-nums">{`${code} (${question_count} câu)`}</span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </header>

        {error && (
          <p role="alert" className="rounded-2xl border border-[rgba(175,73,58,0.3)] bg-[var(--color-status-error-bg)] p-4 text-sm font-medium text-[var(--color-status-error)]">
            {error}
          </p>
        )}

        {!isRoundReady && (loading ? (
          <div className="grading-paper-sheet flex min-h-[200px] items-center justify-center p-8 text-center">
            <p role="status" className="text-sm font-semibold text-[var(--color-text-secondary)]">Đang tải thông tin lượt đề…</p>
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

        {isRoundReady && (
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(320px,42fr)_minmax(0,58fr)]">
            {/* Left Desk: PDF Dropzone & Batch Controls */}
            <section className="grading-paper-raised space-y-4 p-5 sm:p-6">
              <p className="grading-eyebrow">Nạp phiếu OMR đã scan</p>

              {supportsPdf ? (
                <div
                  data-testid="grading-pdf-dropzone"
                  className={`grading-dropzone p-5 text-center ${dragActive ? 'is-dragover' : ''}`}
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
                  <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--color-border-medium)] bg-[var(--color-surface-muted)] text-[var(--color-caramel)]">
                    <FileUp className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <p className="mt-3 text-sm font-bold text-[var(--color-heading)]">
                    {dragActive ? 'Thả tệp PDF để bắt đầu chấm' : 'Kéo thả tệp PDF phiếu đã scan vào đây'}
                  </p>
                  <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
                    Định dạng PDF phiếu chuẩn OMR (1 đến 20 câu)
                  </p>

                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                    <label
                      className={`grading-file-trigger ${!batch && !progress && !gradingInterrupted ? primaryButtonClass : buttonClass}`}
                    >
                      <Upload className="h-4 w-4" aria-hidden="true" />
                      <span>{source ? 'Chọn PDF khác' : 'Chọn tệp PDF'}</span>
                      <input
                        type="file"
                        accept=".pdf,application/pdf"
                        aria-label="PDF phiếu đã scan"
                        onChange={importPdf}
                        className="sr-only"
                      />
                    </label>
                  </div>

                  {source && (
                    <div className="grading-file-pill mt-4 text-left">
                      <FileText className="h-4 w-4 shrink-0 text-[var(--color-walnut)]" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-[var(--color-heading)]">{source.name}</p>
                        {formatBytes(source.size) && (
                          <p className="font-mono text-[11px] tabular-nums text-[var(--color-text-secondary)]">
                            {formatBytes(source.size)}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <p className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-4 py-3 text-sm text-[var(--color-text-secondary)]">
                  Phiếu OMR dùng mã đề gồm ba chữ số từ 101 đến 999 và cùng số câu trên mọi mã, từ 1 đến 20 câu.
                </p>
              )}

              {(progress || busy) && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[rgba(166,107,50,0.3)] bg-[var(--color-status-warning-bg)] px-4 py-3">
                  <div className="flex items-center gap-2.5 text-sm font-semibold text-[var(--color-caramel)]">
                    <ScanLine className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <p role="status" className="tabular-nums">{progress || 'Đang chấm các phiếu…'}</p>
                  </div>
                  {progress && (
                    <button className={buttonClass} onClick={resetPdf}>Hủy đọc PDF</button>
                  )}
                </div>
              )}

              {(gradingInterrupted || batch) && (
                <div className="flex flex-wrap items-center gap-2.5 border-t border-[var(--color-border-subtle)] pt-3.5">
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
            </section>

            {/* Right Desk: Overview, Results & CSV Export */}
            <div className="min-w-0 space-y-5">
              <section className="grading-paper-sheet space-y-4 p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border-subtle)] pb-3.5">
                  <div>
                    <p className="grading-eyebrow">Tổng quan đợt chấm</p>
                    <h3 className="mt-1 text-lg font-extrabold text-[var(--color-heading)]">
                      {result ? 'Kết quả đối chiếu OMR' : 'Quy trình chấm bài'}
                    </h3>
                  </div>

                  <button className={primaryButtonClass} disabled={!csv || checkingCsv} onClick={exportCsv}>
                    {checkingCsv ? 'Đang kiểm tra lượt…' : 'Xuất CSV'}
                  </button>
                </div>

                {!(result && batch) ? (
                  <ol className="grid gap-3 sm:grid-cols-3">
                    {[
                      ['01', 'Nạp PDF phiếu scan', 'Tải một đợt phiếu scan A4 theo định dạng OMR chuẩn.'],
                      ['02', 'Đối chiếu mã đề', 'Hệ thống đọc số báo danh, mã đề và so khớp đáp án đã lưu.'],
                      ['03', 'Rà lỗi & xuất CSV', 'Kiểm tra từng phiếu lỗi kèm ảnh trang trước khi tải bảng điểm.'],
                    ].map(([stepNo, title, desc]) => (
                      <li key={stepNo} className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)]/75 p-3.5">
                        <span className="font-mono text-xs font-extrabold tabular-nums text-[var(--color-caramel)]">{stepNo}</span>
                        <p className="mt-1 text-sm font-bold text-[var(--color-heading)]">{title}</p>
                        <p className="mt-1 text-xs leading-relaxed text-[var(--color-text-secondary)]">{desc}</p>
                      </li>
                    ))}
                  </ol>
                ) : (() => {
                  const failedCount = batch.pages.length - gradedCount;
                  return (
                    <section aria-label="Kết quả chấm" className="space-y-4">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="grading-kpi-card">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-secondary)]">Tổng số phiếu</p>
                          <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[var(--color-heading)]">
                            {batch.pages.length}
                          </p>
                        </div>
                        <div className="grading-kpi-card grading-kpi-card--success">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-status-success)]">Chấm thành công</p>
                          <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[var(--color-status-success)]">
                            {gradedCount}
                          </p>
                        </div>
                        <div className={`grading-kpi-card ${failedCount > 0 ? 'grading-kpi-card--error' : ''}`}>
                          <p className={`text-[11px] font-bold uppercase tracking-wider ${failedCount > 0 ? 'text-[var(--color-status-error)]' : 'text-[var(--color-text-secondary)]'}`}>
                            Phiếu lỗi
                          </p>
                          <p className={`mt-1 font-mono text-2xl font-extrabold tabular-nums ${failedCount > 0 ? 'text-[var(--color-status-error)]' : 'text-[var(--color-heading)]'}`}>
                            {failedCount}
                          </p>
                        </div>
                      </div>

                      <p role="status" className="text-sm font-semibold tabular-nums text-[var(--color-heading)]">
                        Tổng số phiếu: {batch.pages.length} · Chấm thành công: {gradedCount} · Phiếu lỗi: {failedCount}
                      </p>
                      {csv && gradedCount < batch.pages.length && (
                        <p className="text-sm text-[var(--color-text-secondary)]">
                          CSV không bao gồm {failedCount} phiếu lỗi.
                        </p>
                      )}
                      {batch.pages.filter(({ page }) => results.get(page)?.correct_count === null).map(({ page }) => (
                        <details key={page} className="grading-error-sheet">
                          <summary className="cursor-pointer font-bold text-[var(--color-heading)]">Trang {page}</summary>
                          {batch.readIssues?.[page] ? (
                            <p className="mt-2 text-sm font-medium text-[var(--color-status-error)]">{batch.readIssues[page]}</p>
                          ) : (
                            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm font-medium text-[var(--color-status-error)]">
                              {results.get(page).issues.map(({ code, question_no }, index) => (
                                <li key={index}>{issueLabels[code] ?? 'Không chấm được phiếu.'}{question_no != null && ' ' + question_no + '.'}</li>
                              ))}
                            </ul>
                          )}
                          {source && (
                            <button
                              className="grading-btn-secondary mt-3 !min-h-[38px] !px-4 !text-xs !text-[var(--color-walnut)]"
                              onClick={() => showPreview(page)}
                            >
                              Xem trang scan
                            </button>
                          )}
                          {preview?.page === page && (
                            <div className="grading-preview-frame mt-3">
                              <img className="w-full rounded-lg" src={preview.url} alt={'Ảnh scan trang ' + page} />
                            </div>
                          )}
                        </details>
                      ))}
                    </section>
                  );
                })()}
              </section>
            </div>
          </div>
        )}
      </div>

      {blocker.state === 'blocked' && (() => {
        const portalTarget = typeof document !== 'undefined' && document.body ? document.body : null;
        const leaveDialog = (
          <div className="paper-ui grading-dialog-backdrop fixed inset-0 z-[100] flex items-center justify-center bg-[#1d1813]/42 p-4 backdrop-blur-[3px]">
            <div className="w-full max-w-lg rounded-[24px] border border-[var(--color-border-medium)] bg-[var(--color-surface-muted)] p-1.5 shadow-[0_28px_68px_rgba(29,24,19,0.24)]">
              <div ref={prompt} role="alertdialog" aria-modal="true" aria-labelledby="grading-leave-title"
                aria-describedby="grading-leave-description" tabIndex={-1}
                className="w-full space-y-4 rounded-[18px] border border-[var(--color-border-subtle)] bg-[var(--color-paper)] p-6 text-[var(--color-text-primary)]">
                <h2 id="grading-leave-title" className="text-lg font-bold text-[var(--color-heading)]">Rời đợt chấm?</h2>
                <p id="grading-leave-description" className="text-sm text-[var(--color-text-secondary)]">{discardMessage}</p>
                <div className="flex flex-wrap justify-end gap-2.5 border-t border-[var(--color-border-subtle)] pt-4">
                  <button type="button" className={buttonClass} onClick={blocker.reset}>Ở lại</button>
                  <button type="button" className="grading-btn-danger" onClick={blocker.proceed}>Rời đợt chấm</button>
                </div>
              </div>
            </div>
          </div>
        );
        return portalTarget ? createPortal(leaveDialog, portalTarget) : leaveDialog;
      })()}
    </main>
  );
}
