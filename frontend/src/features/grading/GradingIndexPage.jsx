import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { gradingPath } from '../../sessionPaths.js';
import { listSessions } from '../../services/sessions.js';
import { useAuthStore } from '../auth/authStore.js';
import WorkspaceHeader from '../dashboard/WorkspaceHeader.jsx';

const tabs = { approved: 'Đã phê duyệt, chưa xuất', exported: 'Đã xuất đề' };
const buttonClass = 'rounded-lg border border-line px-3 py-2 font-semibold text-highlight disabled:opacity-50';
const formatDate = new Intl.DateTimeFormat('vi-VN');

function creationDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Chưa có ngày tạo' : formatDate.format(date);
}

export default function GradingIndexPage({ bankEnabled }) {
  const accountId = useAuthStore((state) => state.user?.id);
  const accountVersion = useAuthStore((state) => state.sessionVersion);
  return <div className="paper-ui min-h-screen bg-canvas">
    <WorkspaceHeader bankEnabled={bankEnabled} gradingEnabled />
    <GradingIndex key={`${accountId}:${accountVersion}`} accountId={accountId} />
  </div>;
}

function GradingIndex({ accountId }) {
  const [status, setStatus] = useState('approved');
  const [pages, setPages] = useState({ approved: 1, exported: 1 });
  const page = pages[status];
  function changePage(next) {
    setPages((previous) => ({ ...previous, [status]: next }));
  }

  return <main className="mx-auto max-w-[1160px] space-y-5 px-4 py-6 text-ink sm:px-8">
    <h1 className="text-3xl font-bold">Chấm bài</h1>
    <div className="flex flex-wrap gap-2" role="group" aria-label="Trạng thái lượt đề">
      {Object.entries(tabs).map(([value, label]) => <button key={value} type="button" onClick={() => setStatus(value)}
        className={`${buttonClass} aria-pressed:bg-highlight aria-pressed:text-white`} aria-pressed={value === status}>
        {label}
      </button>)}
    </div>
    <SessionList key={`${status}:${page}`} status={status} page={page} accountId={accountId} onPage={changePage} />
  </main>;
}

function SessionList({ status, page, accountId, onPage }) {
  const [read, setRead] = useState({ phase: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    listSessions({ status, page, pageSize: 20, signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      const items = result.items.filter((item) => item.status === status && item.user_id === accountId);
      setRead({ phase: 'ready', items, totalPages: Math.max(1, Math.ceil(result.total / result.page_size)) });
    }).catch(() => {
      if (!controller.signal.aborted) setRead({ phase: 'error' });
    });
    return () => controller.abort();
  }, [accountId, attempt, page, status]);

  return <section aria-label="Lượt có thể chấm" aria-busy={read.phase === 'loading'} className="space-y-3">
    {read.phase === 'loading' && <p role="status">Đang tải danh sách lượt đề…</p>}
    {read.phase === 'error' && <div className="space-y-2">
      <p role="alert">Không tải được danh sách lượt đề.</p>
      <button type="button" className={buttonClass} onClick={() => {
        setRead({ phase: 'loading' }); setAttempt((value) => value + 1);
      }}>Thử lại</button>
    </div>}
    {read.phase === 'ready' && (read.items.length > 0 ? <ul className="space-y-3">
      {read.items.map((session) => <li key={session.id}
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4 [overflow-wrap:anywhere]">
        <div className="min-w-0">
          <h2 className="font-bold">{session.title || 'Đề chưa đặt tên'}</h2>
          <p className="text-sm text-muted"><time dateTime={session.created_at}>{creationDate(session.created_at)}</time> · {tabs[status]}</p>
        </div>
        <Link className={buttonClass} aria-label={`Chấm bài ${session.title || 'đề chưa đặt tên'}`} to={gradingPath(session.id)}>Chấm bài</Link>
      </li>)}
    </ul> : <p role="status">{page === 1 ? 'Chưa có lượt đề ở trạng thái này.' : 'Trang này không còn lượt đề.'}</p>)}
    {(page > 1 || read.totalPages > 1) && <nav aria-label="Phân trang chấm bài" className="flex flex-wrap items-center gap-3">
      <button type="button" className={buttonClass} disabled={page <= 1} onClick={() => onPage(page - 1)}>Trang trước</button>
      <span>Trang {page}{read.totalPages >= page ? ` / ${read.totalPages}` : ''}</span>
      <button type="button" className={buttonClass} disabled={!(page < read.totalPages)} onClick={() => onPage(page + 1)}>Trang sau</button>
    </nav>}
  </section>;
}
