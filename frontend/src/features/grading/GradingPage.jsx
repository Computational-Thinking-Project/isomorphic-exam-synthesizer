import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuthStore } from '../auth/authStore.js';
import { exportPath } from '../../sessionPaths.js';
import { api } from '../../services/api.js';
import { choices, gradingCsv, markStatuses, maxBatchBytes, parseGradingBatch } from './gradingBatch.js';

const fieldClass = 'rounded-lg border border-line bg-surface px-2 py-1 text-ink';
const buttonClass = 'rounded-lg border border-line px-3 py-2 font-semibold disabled:opacity-50';
const issueLabels = {
  INVALID_STUDENT_ID: 'Số báo danh cần gồm các chữ số.',
  DUPLICATE_STUDENT_ID: 'Số báo danh trùng với trang khác.',
  UNKNOWN_EXAM_CODE: 'Mã đề không thuộc lượt này.',
  INVALID_QUESTION_NUMBERS: 'Số thứ tự câu thiếu, thừa hoặc lặp. Kiểm tra lại tệp JSON.',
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

export default function GradingPage() {
  const { sessionId } = useParams();
  const accountVersion = useAuthStore((state) => state.sessionVersion);
  return <GradingView key={`${accountVersion}:${sessionId}`} sessionId={sessionId} />;
}

function GradingView({ sessionId }) {
  const endpoint = `/sessions/${encodeURIComponent(sessionId)}/grading`;
  const [session, setSession] = useState(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [batch, setBatch] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const gradingRequest = useRef(null);
  const fileVersion = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    api.get(endpoint, { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setSession(data);
    }).catch(() => {
      if (!controller.signal.aborted) setError('Không tải được lượt đã duyệt.');
    });
    return () => controller.abort();
  }, [endpoint, loadAttempt]);

  useEffect(() => () => {
    gradingRequest.current?.abort();
    fileVersion.current += 1;
  }, []);

  function invalidateResult() {
    gradingRequest.current?.abort();
    gradingRequest.current = null;
    setResult(null);
    setBusy(false);
    setError('');
  }

  async function importBatch(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const version = ++fileVersion.current;
    invalidateResult();
    try {
      if (file.size > maxBatchBytes) throw new Error('File too large');
      const next = parseGradingBatch(await file.text());
      if (version === fileVersion.current) {
        invalidateResult();
        setBatch(next);
      }
    } catch {
      if (version === fileVersion.current) setError('Chọn tệp JSON phiếu hợp lệ, tối đa 256 KiB.');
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

  async function grade() {
    if (!batch || !session || gradingRequest.current) return;
    const controller = new AbortController();
    gradingRequest.current = controller;
    setResult(null);
    setError('');
    setBusy(true);
    try {
      const { data } = await api.post(endpoint, {
        ...batch, revision: session.revision,
      }, { signal: controller.signal });
      if (!controller.signal.aborted) setResult(data);
    } catch (cause) {
      if (!controller.signal.aborted) {
        if (cause.response?.data?.error_code === 'ERR_GRADING_REVISION_CHANGED') {
          setSession(null);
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

  const csv = gradingCsv(batch?.pages ?? [], result);
  const results = new Map(result?.pages.map((page) => [page.page, page]));
  return (
    <main className="mx-auto max-w-4xl space-y-5 p-5 text-ink">
      <Link className="text-sm font-semibold text-highlight underline" to={exportPath(sessionId)}>Xuất đề</Link>
      <h1 className="text-2xl font-bold text-strong">Chấm phiếu trắc nghiệm</h1>
      {session && (
        <p>{session.title} · {session.versions.map(({ code, question_count }) =>
          `${code} (${question_count} câu)`).join(', ')}</p>
      )}
      {error && <p role="alert" className="text-danger">{error}</p>}
      {!session && (error ? (
        <button className={buttonClass} onClick={() => {
          setError('');
          setLoadAttempt((attempt) => attempt + 1);
        }}>Tải lại thông tin lượt</button>
      ) : <p role="status">Đang tải thông tin lượt…</p>)}
      {session && (
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex flex-wrap items-center gap-2">
            Tệp JSON phiếu
            <input type="file" accept=".json,application/json" onChange={importBatch} />
          </label>
          <button className={buttonClass} disabled={!batch || busy} onClick={grade}>
            {busy ? 'Đang chấm…' : 'Chấm đợt'}
          </button>
          <button className={buttonClass} disabled={!csv} onClick={() => csv && downloadCsv(csv)}>Xuất CSV</button>
          {batch && <button className={buttonClass} onClick={() => {
            fileVersion.current += 1;
            invalidateResult();
            setBatch(null);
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
            </summary>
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
    </main>
  );
}
