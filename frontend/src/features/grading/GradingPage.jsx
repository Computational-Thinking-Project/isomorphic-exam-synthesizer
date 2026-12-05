import { useEffect, useRef, useState } from 'react';
import { Link, useBlocker, useLocation, useParams } from 'react-router-dom';
import { useAuthStore } from '../auth/authStore.js';
import { GRADING_INDEX_ROUTE, bankPath } from '../../sessionPaths.js';
import useDialogFocus from '../../hooks/useDialogFocus.js';
import { api } from '../../services/api.js';
import { listWorkspace } from '../../services/workspaceLists.js';
import { choices, gradingCsv, markStatuses, maxBatchBytes, pdfPageIssues, supportsPdfGrading } from './gradingBatch.js';

const fieldClass = 'rounded-lg border border-line bg-surface px-2 py-1 text-ink';
const buttonClass = 'rounded-lg border border-line px-3 py-2 font-semibold disabled:opacity-50';
const discardMessage = 'Đợt chấm chưa được tải kết quả. Dữ liệu của đợt sẽ mất nếu bạn rời đi.';
const issueLabels = {
  INVALID_STUDENT_ID: 'Số báo danh cần gồm các chữ số.',
  DUPLICATE_STUDENT_ID: 'Số báo danh trùng với trang khác.',
  UNKNOWN_EXAM_CODE: 'Mã đề không thuộc lượt này.',
  INVALID_QUESTION_NUMBERS: 'Số thứ tự câu thiếu, thừa hoặc lặp trên phiếu.',
  UNRESOLVED_MARK: 'Cần xác nhận ô tô ở câu',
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
  return <GradingView key={`${accountVersion}:${sessionId}`} sessionId={sessionId} customReadPdfBatch={customReadPdfBatch} />;
}

function GradingView({ sessionId, customReadPdfBatch }) {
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
  const [error, setError] = useState('');
  const gradingRequest = useRef(null);
  const fileVersion = useRef(0);
  const pdfRequest = useRef(null);
  const imageRequest = useRef(null);
  const imageUrl = useRef(null);
  const [source, setSource] = useState(null);
  const [preview, setPreview] = useState(null);
  const [progress, setProgress] = useState(null);
  const [confirmed, setConfirmed] = useState(false);
  const hasUnsavedBatch = Boolean(progress || (batch && !csvDownloaded));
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
    fileVersion.current += 1;
    pdfRequest.current?.abort();
    imageRequest.current?.abort();
    if (imageUrl.current) URL.revokeObjectURL(imageUrl.current);
  }, []);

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
    setResult(null);
    setBusy(false);
    setCheckingCsv(false);
    setCsvDownloaded(false);
    setError('');
  }

  function resetPdf() {
    pdfRequest.current?.abort();
    pdfRequest.current = null;
    releasePreview();
    setSource(null);
    setProgress(null);
    setConfirmed(false);
    setBatch(null);
    invalidateResult();
  }

  async function importPdf(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !isRoundReady || !supportsPdf || (hasUnsavedBatch && !window.confirm(discardMessage))) return;
    fileVersion.current += 1;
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
        setSource({ file, revision: session.revision });
        const publicCodeByOmrCode = new Map(session.versions.map(({ code, omr_code }) => [omr_code ?? code, code]));
        setBatch({
          ...next,
          pages: next.pages.map((page) => ({
            ...page,
            exam_code: publicCodeByOmrCode.get(page.exam_code) ?? page.exam_code,
          })),
        });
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
    releasePreview();
    const controller = new AbortController();
    imageRequest.current = controller;
    try {
      const { renderPreview } = await import('./pdfBatch.js');
      const blob = await renderPreview(source.file, page, controller.signal);
      if (!controller.signal.aborted && blob) {
        imageUrl.current = URL.createObjectURL(blob);
        setPreview({ page, url: imageUrl.current });
      }
    } catch {
      if (!controller.signal.aborted) setError('Không mở được ảnh xem trước.');
    }
  }

  function updatePage(pageNumber, update) {
    fileVersion.current += 1;
    invalidateResult();
    setBatch((previous) => ({
      ...previous,
      pages: previous.pages.map((page) => page.page === pageNumber ? update(page) : page),
    }));
  }

  const pdfIssues = new Map();
  if (source && batch && session) {
    for (const page of batch.pages) {
      const issues = pdfPageIssues(page, session.versions);
      if (issues.length) pdfIssues.set(page.page, issues);
    }
  }
  const pdfReady = !source || (batch && confirmed && supportsPdf &&
    source.revision === session?.revision && pdfIssues.size === 0);

  async function grade() {
    if (!isRoundReady || !batch || !session || !pdfReady || gradingRequest.current) return;
    const payload = JSON.stringify({ ...batch, revision: session.revision });
    if (new TextEncoder().encode(payload).byteLength > maxBatchBytes) {
      setError('Đợt chấm vượt 256 KiB. Hãy chia PDF thành các đợt nhỏ.');
      return;
    }
    const controller = new AbortController();
    gradingRequest.current = controller;
    setResult(null);
    setCsvDownloaded(false);
    setError('');
    setBusy(true);
    try {
      const { data } = await api.post(endpoint, {
        ...batch, revision: session.revision,
      }, { signal: controller.signal });
      if (!controller.signal.aborted) {
        if (data?.revision !== session.revision) {
          setSession(null);
          setRound(null);
          setError('Thông tin lượt đã đổi. Tải lại thông tin rồi chấm lại đợt.');
        } else {
          setResult(data);
        }
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        if (cause.response?.data?.error_code === 'ERR_GRADING_REVISION_CHANGED') {
          setSession(null);
          setRound(null);
          setError('Thông tin lượt đã đổi. Tải lại thông tin rồi chấm lại đợt.');
        } else {
          setError('Chưa chấm được đợt. Kiểm tra dữ liệu hoặc kết nối rồi thử lại.');
        }
      }
    } finally {
      if (gradingRequest.current === controller) {
        gradingRequest.current = null;
        setBusy(false);
      }
    }
  }

  const csv = pdfReady && result?.revision === session?.revision ? gradingCsv(batch?.pages ?? [], result) : null;

  async function exportCsv() {
    if (!isRoundReady || !csv || gradingRequest.current) return;
    const controller = new AbortController();
    gradingRequest.current = controller;
    setCheckingCsv(true);
    setError('');
    try {
      const { data } = await api.get(endpoint, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (data?.revision !== result.revision) {
        invalidateResult();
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
        setCheckingCsv(false);
      }
    }
  }

  const results = new Map(result?.pages.map((page) => [page.page, page]));
  return (
    <main className="mx-auto max-w-4xl space-y-5 p-5 text-ink">
      <Link className="text-sm font-semibold text-highlight underline"
        to={backToBank ? bankPath(round.bank_item_id) : {
          pathname: GRADING_INDEX_ROUTE, search: origin?.gradingSearch,
        }} state={backToBank ? { bankSearch: origin.bankSearch } : undefined}>
        {backToBank ? 'Về chi tiết bộ đề' : 'Danh sách chấm bài'}</Link>
      <h1 className="text-2xl font-bold text-strong">Chấm phiếu trắc nghiệm</h1>
      {isRoundReady && (
        <div className="[overflow-wrap:anywhere]">
          <h2 className="font-semibold">{round.display_name ?? session.title}</h2>
          {(round.round_number != null || round.created_at) && <p>
            {round.round_number != null && <>Lượt tạo đề {round.round_number}{round.created_at ? ' · ' : ''}</>}
            {round.created_at && <time dateTime={round.created_at}>{new Date(round.created_at).toLocaleString('vi-VN')}</time>}
          </p>}
          <p>Mã đề hợp lệ: {session.versions.map(({ code, question_count }) =>
            `${code} (${question_count} câu)`).join(', ')}</p>
        </div>
      )}
      {error && <p role="alert" className="text-danger">{error}</p>}
      {!isRoundReady && (loading ? (
        <p role="status">Đang tải thông tin lượt đề…</p>
      ) : (
        error && <button className={buttonClass} onClick={() => {
          setError('');
          setSession(null);
          setRound(null);
          setLoading(true);
          setLoadAttempt((attempt) => attempt + 1);
        }}>Tải lại thông tin lượt</button>
      ))}
      {isRoundReady && (
        <div className="flex flex-wrap items-center gap-3">
          {supportsPdf ? (
            <label className="flex flex-wrap items-center gap-2">
              PDF phiếu đã scan
              <input type="file" accept=".pdf,application/pdf" onChange={importPdf} />
            </label>
          ) : (
            <p>Không thể đọc phiếu OMR với dữ liệu của lượt này. Hãy kiểm tra số câu và mã tô của các đề.</p>
          )}
          {progress && <><p role="status">{progress}</p>
            <button className={buttonClass} onClick={resetPdf}>Hủy đọc PDF</button></>}
          {source && <label className="flex items-center gap-2">
            <input type="checkbox" checked={confirmed} onChange={(event) => {
              invalidateResult();
              setConfirmed(event.target.checked);
            }} />
            Tôi đã đối chiếu tập phiếu thuộc lượt tạo đề này, mẫu phiếu OMR chuẩn A4, {questionCount} câu.
          </label>}
          {source && source.revision !== session.revision && <p>Phiên bản lượt tạo đề đã thay đổi. Chọn lại PDF sau khi đối chiếu lượt.</p>}
          <button className={buttonClass} disabled={!batch || !pdfReady || busy || checkingCsv} onClick={grade}>
            {busy ? 'Đang chấm…' : 'Chấm đợt'}
          </button>
          <button className={buttonClass} disabled={!csv || checkingCsv} onClick={exportCsv}>
            {checkingCsv ? 'Đang kiểm tra lượt…' : 'Xuất CSV'}
          </button>
          {batch && <button className={buttonClass} onClick={() => {
            if (hasUnsavedBatch && !window.confirm(discardMessage)) return;
            fileVersion.current += 1;
            resetPdf();
          }}>Đợt mới</button>}
        </div>
      )}
      {batch?.pages.map((page) => {
        const graded = results.get(page.page);
        return (
          <details key={page.page} className="rounded-xl border border-line bg-surface p-4">
            <summary className="cursor-pointer font-semibold">
              Trang {page.page} · {page.student_id || 'Thiếu SBD'} · {page.exam_code || 'Thiếu mã đề'}
              {' · '}{graded?.correct_count != null
                ? `${graded.correct_count} câu đúng`
                : graded ? 'Cần kiểm tra' : 'Chờ chấm'}
              {pdfIssues.get(page.page)?.map((issue) => (
                <span key={issue} className="block text-danger">{issue}</span>
              ))}
            </summary>
            {source && <button className={buttonClass} onClick={() => showPreview(page.page)}>Xem trang scan</button>}
            {preview?.page === page.page && <img src={preview.url} alt={`Ảnh scan trang ${page.page}`} />}
            {graded?.issues.length > 0 && (
              <ul className="mt-2 list-disc pl-5 text-danger">
                {graded.issues.map(({ code, question_no }, index) => (
                  <li key={index}>{issueLabels[code]}{question_no != null && ` ${question_no}.`}</li>
                ))}
              </ul>
            )}
            <div className="mt-3 flex flex-wrap gap-3">
              <label className="flex items-center gap-2">
                Số báo danh
                <input type="text" className={fieldClass} value={page.student_id ?? ''} maxLength={32} inputMode="numeric"
                  onChange={(event) => {
                    const value = event.target.value;
                    updatePage(page.page, (current) => ({ ...current, student_id: value }));
                  }} />
              </label>
              <label className="flex items-center gap-2">
                Mã đề
                <input type="text" className={fieldClass} value={page.exam_code ?? ''} maxLength={32}
                  onChange={(event) => {
                    const value = event.target.value;
                    updatePage(page.page, (current) => ({ ...current, exam_code: value }));
                  }} />
              </label>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {page.answers.map((answer, index) => (
                <label key={index} className="grid gap-1">
                  Câu {answer.question_no}
                  <select className={fieldClass} value={answer.choice ?? answer.status}
                    onChange={(event) => {
                      const value = event.target.value;
                      const single = choices.includes(value);
                      updatePage(page.page, (current) => ({
                        ...current,
                        answers: current.answers.map((item, slot) => slot === index
                          ? { ...item, status: single ? 'SINGLE_MARK' : value, choice: single ? value : null }
                          : item),
                      }));
                    }}>
                    {choices.map((choice) => <option key={choice}>{choice}</option>)}
                    {Object.entries(markStatuses).map(([status, label]) => (
                      <option key={status} value={status}>{label}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </details>
        );
      })}
      {blocker.state === 'blocked' && <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/60 p-4">
        <div ref={prompt} role="alertdialog" aria-modal="true" aria-labelledby="grading-leave-title"
          aria-describedby="grading-leave-description" tabIndex={-1}
          className="w-full max-w-lg space-y-4 rounded-xl border border-line bg-surface p-6 shadow-2xl">
          <h2 id="grading-leave-title" className="text-lg font-bold">Rời đợt chấm?</h2>
          <p id="grading-leave-description">{discardMessage}</p>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={buttonClass} onClick={blocker.reset}>Ở lại</button>
            <button type="button" className={`${buttonClass} text-danger`} onClick={blocker.proceed}>Rời đợt chấm</button>
          </div>
        </div>
      </div>}
    </main>
  );
}
