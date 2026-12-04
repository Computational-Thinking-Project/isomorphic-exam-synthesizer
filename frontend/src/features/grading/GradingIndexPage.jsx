import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { bankPath, gradingPath } from '../../sessionPaths.js';
import { listWorkspace, workspaceListError } from '../../services/workspaceLists.js';
import { useAuthStore } from '../auth/authStore.js';
import WorkspaceHeader from '../dashboard/WorkspaceHeader.jsx';

const statuses = {
  all: 'Tất cả',
  exported: 'Đã xuất tài liệu',
  approved: 'Đã phê duyệt, chưa xuất',
};
const control = 'rounded-lg border border-line px-3 py-2 text-ink disabled:opacity-50';
const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

export default function GradingIndexPage({ bankEnabled }) {
  const accountVersion = useAuthStore((state) => state.sessionVersion);
  return <div className="paper-ui min-h-screen bg-canvas">
    <WorkspaceHeader bankEnabled={bankEnabled} gradingEnabled />
    <GradingIndex key={accountVersion} bankEnabled={bankEnabled} />
  </div>;
}

function GradingIndex({ bankEnabled }) {
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const status = Object.hasOwn(statuses, params.get('status')) ? params.get('status') : 'all';
  const page = Math.min(1000000, Math.max(1, Number.parseInt(params.get('page'), 10) || 1));
  const [read, setRead] = useState({});
  const [attempt, setAttempt] = useState(0);
  const requestKey = JSON.stringify([query, status, page, attempt]);

  function update(key, value) {
    const next = new URLSearchParams(params);
    if (key !== 'page') next.delete('page');
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }

  useEffect(() => {
    const request = new AbortController();
    listWorkspace('grading', { query, status, page, signal: request.signal }).then((data) => {
      if (request.signal.aborted) return;
      const last = Math.max(1, Math.ceil(data.total / data.page_size));
      if (page > last) {
        setParams((previous) => {
          const next = new URLSearchParams(previous);
          next.set('page', last);
          return next;
        }, { replace: true });
      } else setRead({ requestKey, data, last });
    }).catch((error) => {
      if (!request.signal.aborted) setRead({ requestKey, error: workspaceListError(error) });
    });
    return () => request.abort();
  }, [query, status, page, requestKey, setParams]);

  const current = read.requestKey === requestKey ? read : {};
  return <main className="mx-auto max-w-[1160px] space-y-5 px-4 py-6 text-ink sm:px-8">
    <h1 className="text-3xl font-bold">Chấm bài</h1>
    <div className="flex flex-wrap gap-3">
      <label>Tìm theo tên bộ đề <input className={control} type="search" value={query} maxLength={255}
        onChange={(event) => update('q', event.target.value)} /></label>
      <label>Trạng thái <select className={control} value={status}
        onChange={(event) => update('status', event.target.value)}>
        {Object.entries(statuses).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
      </select></label>
    </div>
    {!current.error && !current.data && <p role="status">Đang tải danh sách lượt đề…</p>}
    {current.error && <div role="alert">{current.error}
      <button className={control} onClick={() => setAttempt((value) => value + 1)}>Thử lại</button></div>}
    {current.data?.items.length === 0 && <div role="status">
      {query || status !== 'all' ? 'Không có lượt đề phù hợp.' : 'Chưa có đề đã phê duyệt để chấm.'}
      {!query && status === 'all' && <> <Link className="text-highlight underline" to={bankEnabled ? bankPath() : '/dashboard'}>
        {bankEnabled ? 'Xem Ngân hàng đề' : 'Về Tổng quan'}</Link></>}
    </div>}
    {current.data?.items.length > 0 && <ul className="space-y-3" aria-label="Lượt có thể chấm">
      {current.data.items.map((round) => <li key={round.session_id}
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <h2 className="font-bold">{round.display_name}</h2>
          <p>{round.round_number && <>Lượt tạo đề {round.round_number} · </>}
            <time dateTime={round.created_at}>{dateFormat.format(new Date(round.created_at))}</time> · {statuses[round.status]}</p>
          <p>{round.versions.length} mã đề · {round.versions.map(({ code, question_count }) =>
            [code, ' (', question_count, ' câu)'].join('')).join(', ')}</p>
        </div>
        <Link className={control} to={gradingPath(round.session_id)}
          state={{ gradingSearch: params.toString() }}>Chấm bài</Link>
      </li>)}
    </ul>}
    {current.last > 1 && <nav className="flex items-center gap-3" aria-label="Phân trang chấm bài">
      <button className={control} disabled={page === 1} onClick={() => update('page', page - 1)}>Trang trước</button>
      <span>Trang {page} / {current.last}</span>
      <button className={control} disabled={page === current.last} onClick={() => update('page', page + 1)}>Trang sau</button>
    </nav>}
  </main>;
}
