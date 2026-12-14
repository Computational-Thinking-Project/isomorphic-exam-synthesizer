import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useBlocker, useLocation, useParams } from 'react-router-dom';
import { isSignOutPending, registerBeforeSignOut, useAuthStore } from '../auth/authStore.js';
import { GRADING_INDEX_ROUTE, bankPath } from '../../sessionPaths.js';
import useDialogFocus from '../../hooks/useDialogFocus.js';
import { api } from '../../services/api.js';
import { listWorkspace } from '../../services/workspaceLists.js';
import { gradingCsv, gradingResultsByPage, maxBatchBytes, supportsPdfGrading } from './gradingBatch.js';
import '../../styles/grading.css';

const buttonClass = 'ws-pill-btn text-xs sm:text-sm';
const primaryButtonClass = 'ws-pill-btn ws-pill-btn--cobalt text-xs sm:text-sm';
const discardMessage = 'Đợt chấm chưa được tải kết quả. Dữ liệu của đợt sẽ mất nếu bạn rời đi.';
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
    <main className="paper-ui grading-route ws-canvas min-h-screen text-[#1d1813]">
      <div className="ws-band-linen px-4 py-7 sm:px-6 lg:px-10">
        <div className="mx-auto max-w-4xl space-y-3">
          <div>
            <Link
              className="ws-pill-btn text-xs"
              to={backToBank ? bankPath(round.bank_item_id) : {
                pathname: GRADING_INDEX_ROUTE, search: origin?.gradingSearch,
              }}
              state={backToBank ? { bankSearch: origin.bankSearch } : undefined}
            >
              {backToBank ? 'Về chi tiết bộ đề' : 'Danh sách chấm bài'}
            </Link>
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#1d1813] sm:text-3xl">
            Chấm phiếu trắc nghiệm
          </h1>
          {isRoundReady && (
            <div className="space-y-2 pt-1 [overflow-wrap:anywhere]">
              <h2 className="text-base font-bold text-[#1d1813]">{round.display_name ?? session.title}</h2>
              {(round.round_number != null || round.created_at) && (
                <p className="text-sm text-[#5b5145]">
                  {round.round_number != null && <>Lượt tạo đề {round.round_number}{round.created_at ? ' · ' : ''}</>}
                  {round.created_at && <time dateTime={round.created_at}>{new Date(round.created_at).toLocaleString('vi-VN')}</time>}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#5b5145]">
                <span className="font-semibold text-[#1d1813]">Mã đề hợp lệ:</span>
                {session.versions.map(({ code, question_count }) => (
                  <span key={code} className="ws-chip">{`${code} (${question_count} câu)`}</span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-4xl space-y-6 px-4 py-7 sm:px-6 lg:px-10">
        {error && (
          <p role="alert" className="rounded-2xl border border-[#a32b32]/25 bg-[#fff1f2] p-4 text-sm font-medium text-[#a32b32]">
            {error}
          </p>
        )}
        {!isRoundReady && (loading ? (
          <div className="ws-paper-sheet p-6">
            <p role="status" className="text-sm font-medium text-[#5b5145]">Đang tải thông tin lượt đề…</p>
          </div>
        ) : (
          error && (
            <div>
              <button className={buttonClass} onClick={() => {
                setError('');
                setSession(null);
                setRound(null);
                setLoading(true);
                setLoadAttempt((attempt) => attempt + 1);
              }}>Tải lại thông tin lượt</button>
            </div>
          )
        ))}
        {isRoundReady && (
          <section className="ws-paper-sheet p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              {supportsPdf ? (
                <label className="flex flex-wrap items-center gap-3 text-sm font-semibold text-[#1d1813]">
                  <span>PDF phiếu đã scan</span>
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    onChange={importPdf}
                    className="block rounded-xl border border-[rgba(140,88,40,0.25)] bg-[#f7f3e8] px-3 py-2 text-xs text-[#1d1813] file:mr-3 file:rounded-full file:border-0 file:bg-[#efe8d9] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#3d291a] hover:file:bg-[#e5dcc7]"
                  />
                </label>
              ) : (
                <p className="rounded-xl border border-[rgba(140,88,40,0.22)] bg-[#f7f3e8]/80 px-4 py-3 text-sm text-[#5b5145]">
                  Phiếu OMR dùng mã đề gồm ba chữ số từ 101 đến 999 và cùng số câu trên mọi mã, từ 1 đến 20 câu.
                </p>
              )}
              {progress && (
                <>
                  <p role="status" className="text-sm font-medium text-[#5b5145]">{progress}</p>
                  <button className={buttonClass} onClick={resetPdf}>Hủy đọc PDF</button>
                </>
              )}
              {busy && <p role="status" className="text-sm font-medium text-[#304c9d]">Đang chấm các phiếu…</p>}
              {gradingInterrupted && batch && !result && (
                <button className={buttonClass} disabled={busy || checkingCsv || isSigningOut} onClick={retryGrade}>
                  Thử chấm lại
                </button>
              )}
              <button className={primaryButtonClass} disabled={!csv || checkingCsv} onClick={exportCsv}>
                {checkingCsv ? 'Đang kiểm tra lượt…' : 'Xuất CSV'}
              </button>
              {batch && (
                <button className={buttonClass} onClick={() => {
                  if (hasUnsavedBatch && !window.confirm(discardMessage)) return;
                  resetPdf();
                }}>Đợt mới</button>
              )}
            </div>
          </section>
        )}
        {result && batch && (
          <section aria-label="Kết quả chấm" className="ws-paper-sheet p-5 sm:p-6 space-y-4">
            <p role="status" className="text-sm font-semibold text-[#1d1813]">
              Tổng số phiếu: {batch.pages.length} · Chấm thành công: {gradedCount} · Phiếu lỗi: {batch.pages.length - gradedCount}
            </p>
            {csv && gradedCount < batch.pages.length && (
              <p className="text-sm text-[#5b5145]">CSV không bao gồm {batch.pages.length - gradedCount} phiếu lỗi.</p>
            )}
            {batch.pages.filter(({ page }) => results.get(page)?.correct_count === null).map(({ page }) => (
              <details key={page} className="rounded-xl border border-[rgba(140,88,40,0.22)] bg-[#f7f3e8]/70 p-4">
                <summary className="font-semibold text-[#1d1813]">Trang {page}</summary>
                {batch.readIssues?.[page] ? (
                  <p className="mt-2 text-sm text-[#a32b32]">{batch.readIssues[page]}</p>
                ) : (
                  <ul className="mt-2 list-disc pl-5 text-sm text-[#a32b32]">
                    {results.get(page).issues.map(({ code, question_no }, index) => (
                      <li key={index}>{issueLabels[code] ?? 'Không chấm được phiếu.'}{question_no != null && ' ' + question_no + '.'}</li>
                    ))}
                  </ul>
                )}
                {source && <button className={`${buttonClass} mt-3`} onClick={() => showPreview(page)}>Xem trang scan</button>}
                {preview?.page === page && <img className="mt-3 rounded-lg border border-[rgba(140,88,40,0.22)]" src={preview.url} alt={'Ảnh scan trang ' + page} />}
              </details>
            ))}
          </section>
        )}
      </div>

      {blocker.state === 'blocked' && (() => {
        const portalTarget = typeof document !== 'undefined' && document.body ? document.body : null;
        const leaveDialog = (
          <div className="paper-ui grading-dialog-backdrop fixed inset-0 z-[100] flex items-center justify-center bg-[#1d1813]/42 p-4 backdrop-blur-[3px]">
            <div className="w-full max-w-lg rounded-[24px] border border-[#1d1813]/12 bg-[#efe8d9] p-1.5 shadow-[0_28px_68px_rgba(29,24,19,0.24)]">
              <div ref={prompt} role="alertdialog" aria-modal="true" aria-labelledby="grading-leave-title"
                aria-describedby="grading-leave-description" tabIndex={-1}
                className="w-full space-y-4 rounded-[18px] border border-[#3d291a]/10 bg-[#fbf7ee] p-6 text-[#1d1813]">
                <h2 id="grading-leave-title" className="text-lg font-bold text-[#1d1813]">Rời đợt chấm?</h2>
                <p id="grading-leave-description" className="text-sm text-[#5b5145]">{discardMessage}</p>
                <div className="flex flex-wrap justify-end gap-2 border-t border-[rgba(140,88,40,0.22)] pt-4">
                  <button type="button" className={buttonClass} onClick={blocker.reset}>Ở lại</button>
                  <button type="button" className="rounded-full border border-[#a32b32]/30 bg-[#a32b32] px-4 py-2 text-sm font-semibold text-[#fbf7ee] hover:bg-[#872228] transition-colors" onClick={blocker.proceed}>Rời đợt chấm</button>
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
