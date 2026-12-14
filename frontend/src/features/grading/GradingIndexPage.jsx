import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Clock, FileCheck2, RefreshCw, ScanLine, Search } from 'lucide-react';
import { bankPath, gradingPath } from '../../sessionPaths.js';
import { listWorkspace, workspaceListError } from '../../services/workspaceLists.js';
import { useAuthStore } from '../auth/authStore.js';
import { LIST_PAGE_SIZE } from '../../services/listPageSize.js';
import ListPagination from '../../components/ListPagination.jsx';
import '../../styles/grading.css';

const statuses = {
  all: 'Tất cả',
  exported: 'Đã xuất bộ đề',
  approved: 'Đã phê duyệt, chưa xuất',
};
const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

export default function GradingIndexPage({ bankEnabled }) {
  const accountVersion = useAuthStore((state) => state.sessionVersion);
  return (
    <div className="paper-ui grading-route min-h-full pb-12">
      <GradingIndex key={accountVersion} bankEnabled={bankEnabled} />
    </div>
  );
}

function OmrReticleGraphic({ count, loading }) {
  return (
    <div className="inline-flex items-center gap-3.5 self-start rounded-full border border-[var(--color-border-medium)] bg-[var(--color-paper)] px-4 py-2.5 shadow-[var(--color-shadow-warm-sm)] sm:self-auto">
      <svg viewBox="0 0 64 64" className="h-11 w-11 shrink-0" aria-hidden="true">
        <circle cx="32" cy="32" r="29" stroke="#8c5828" strokeOpacity="0.28" strokeWidth="1.2" strokeDasharray="3 3" fill="none" />
        <circle cx="32" cy="32" r="22" stroke="#a66b32" strokeOpacity="0.6" strokeWidth="1.4" fill="#efe8d9" />
        {/* 4x3 OMR optical bubble grid inside reticle */}
        {[21, 28.5, 36, 43.5].map((cy, rIdx) =>
          [23.5, 32, 40.5].map((cx, cIdx) => {
            const filled = (rIdx === 0 && cIdx === 1) || (rIdx === 1 && cIdx === 2) || (rIdx === 2 && cIdx === 0) || (rIdx === 3 && cIdx === 1);
            return (
              <circle
                key={`${rIdx}-${cIdx}`}
                cx={cx}
                cy={cy}
                r="2.4"
                fill={filled ? '#a66b32' : 'none'}
                stroke={filled ? '#8c5828' : '#8c5828'}
                strokeOpacity={filled ? 1 : 0.42}
                strokeWidth="1.1"
              />
            );
          }),
        )}
      </svg>
      <div className="min-w-0 pr-1">
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--color-caramel)]">Sẵn sàng chấm</p>
        <p className="mt-0.5 font-mono text-xl font-extrabold tabular-nums leading-tight text-[var(--color-heading)]">
          {loading ? '—' : `${count} lượt`}
        </p>
      </div>
    </div>
  );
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
    listWorkspace('grading', { query, status, page, pageSize: LIST_PAGE_SIZE, signal: request.signal }).then((data) => {
      if (request.signal.aborted) return;
      const last = Math.max(1, Math.ceil(data.total / data.page_size));
      if (page > last) {
        setParams((previous) => {
          const next = new URLSearchParams(previous);
          next.set('page', last);
          return next;
        }, { replace: true });
      } else {
        setRead({ requestKey, data, last });
      }
    }).catch((error) => {
      if (!request.signal.aborted) setRead({ requestKey, error: workspaceListError(error) });
    });
    return () => request.abort();
  }, [query, status, page, requestKey, setParams]);

  const current = read.requestKey === requestKey ? read : {};
  const isLoading = !current.error && !current.data;
  const totalCount = current.data?.total ?? current.data?.items?.length ?? 0;

  return (
    <main className="mx-auto max-w-[1160px] space-y-6 px-5 pt-7 sm:px-8 sm:pt-9">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-xl">
          <h1 className="text-[30px] font-extrabold leading-[1.12] tracking-[-0.025em] text-[var(--color-heading)] sm:text-[38px]">
            Chấm bài
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--color-text-secondary)] sm:text-[15px]">
            Chọn bộ đề đã phê duyệt để tải PDF phiếu đã scan, rà soát bài làm và xuất điểm CSV.
          </p>
        </div>

        <OmrReticleGraphic count={totalCount} loading={isLoading} />
      </header>

      <div className="grading-paper-raised p-4 sm:px-6 sm:py-5">
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-[minmax(0,1fr)_240px_auto] md:items-end">
          <label className="block space-y-1.5 text-xs font-bold uppercase tracking-wider text-[var(--color-text-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <Search className="h-3.5 w-3.5 text-[var(--color-caramel)]" aria-hidden="true" />
              Tìm theo tên bộ đề
            </span>
            <input
              className="grading-input"
              type="search"
              value={query}
              maxLength={255}
              placeholder="Nhập tên bộ đề cần chấm…"
              onChange={(event) => update('q', event.target.value)}
            />
          </label>

          <label className="block space-y-1.5 text-xs font-bold uppercase tracking-wider text-[var(--color-text-secondary)]">
            <span>Trạng thái</span>
            <select
              className="grading-input"
              value={status}
              onChange={(event) => update('status', event.target.value)}
            >
              {Object.entries(statuses).map(([value, label]) => (
                <option value={value} key={value}>{label}</option>
              ))}
            </select>
          </label>

          <div className="flex h-[44px] items-center gap-2 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-4 text-xs font-semibold text-[var(--color-espresso)]">
            <ScanLine className="h-4 w-4 text-[var(--color-caramel)]" aria-hidden="true" />
            <span className="font-mono tabular-nums">
              {current.data ? `${current.data.items.length} / ${totalCount} hiển thị` : 'Đang đồng bộ…'}
            </span>
          </div>
        </div>
      </div>

      {isLoading && (
        <div className="grading-paper-sheet flex min-h-[240px] flex-col items-center justify-center p-8 text-center">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-[var(--color-border-medium)] bg-[var(--color-surface-muted)]">
            <ScanLine className="h-5 w-5 text-[var(--color-caramel)]" aria-hidden="true" />
          </div>
          <p role="status" className="mt-3 text-base font-bold text-[var(--color-heading)]">
            Đang tải danh sách lượt đề…
          </p>
        </div>
      )}

      {current.error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[rgba(175,73,58,0.3)] bg-[var(--color-status-error-bg)] p-5 text-sm font-medium text-[var(--color-status-error)]"
        >
          <span>{current.error}</span>
          <button
            className="grading-btn-secondary !min-h-[38px] !border-[rgba(175,73,58,0.35)] !px-4 !text-[var(--color-status-error)]"
            onClick={() => setAttempt((value) => value + 1)}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Thử lại
          </button>
        </div>
      )}

      {current.data?.items.length === 0 && (
        <div role="status" className="grading-paper-sheet flex flex-col items-center justify-center p-10 text-center">
          <div className="inline-flex h-14 w-14 items-center justify-center rounded-full border border-[var(--color-border-medium)] bg-[var(--color-surface-muted)]">
            <FileCheck2 className="h-6 w-6 text-[var(--color-caramel)]" aria-hidden="true" />
          </div>
          <p className="mt-4 text-base font-semibold text-[var(--color-heading)]">
            {query || status !== 'all' ? 'Không có lượt đề phù hợp.' : 'Chưa có đề đã phê duyệt để chấm.'}
            {!query && status === 'all' && (
              <>
                {' '}
                <Link className="font-bold text-[var(--color-link)] underline underline-offset-4 hover:text-[var(--color-link-hover)]" to={bankEnabled ? bankPath() : '/dashboard'}>
                  {bankEnabled ? 'Xem Ngân hàng đề' : 'Về Tổng quan'}
                </Link>
              </>
            )}
          </p>
        </div>
      )}

      {current.data?.items.length > 0 && (
        <ul className="space-y-3" aria-label="Lượt có thể chấm">
          {current.data.items.map((round) => {
            const isExported = round.status === 'exported';
            return (
              <li
                key={round.session_id}
                className="grading-ticket group flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
              >
                <span
                  aria-hidden="true"
                  className={`absolute bottom-0 left-0 top-0 w-1.5 ${isExported ? 'bg-[var(--color-status-success)]' : 'bg-[var(--color-caramel)]'}`}
                />

                <div className="flex min-w-0 flex-1 items-start gap-4 pl-2">
                  <div
                    aria-hidden="true"
                    className={`hidden h-12 w-12 shrink-0 items-center justify-center rounded-xl border font-mono text-xs font-extrabold tabular-nums sm:inline-flex ${
                      isExported
                        ? 'border-[rgba(50,101,79,0.3)] bg-[var(--color-status-success-bg)] text-[var(--color-status-success)]'
                        : 'border-[rgba(166,107,50,0.32)] bg-[var(--color-status-warning-bg)] text-[var(--color-walnut)]'
                    }`}
                  >
                    {round.round_number ? `L${String(round.round_number).padStart(2, '0')}` : 'OMR'}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5 [overflow-wrap:anywhere]">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                          isExported
                            ? 'border-[rgba(50,101,79,0.28)] bg-[var(--color-status-success-bg)] text-[var(--color-status-success)]'
                            : 'border-[rgba(166,107,50,0.32)] bg-[var(--color-status-warning-bg)] text-[var(--color-walnut)]'
                        }`}
                      >
                        {isExported ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : <Clock className="h-3.5 w-3.5" aria-hidden="true" />}
                        {statuses[round.status]}
                      </span>
                      <span className="font-mono text-xs tabular-nums text-[var(--color-text-secondary)]">
                        {round.round_number && <>Lượt tạo đề {round.round_number} — </>}
                        <time dateTime={round.created_at}>{dateFormat.format(new Date(round.created_at))}</time>
                      </span>
                    </div>

                    <h2 className="text-lg font-bold text-[var(--color-heading)] transition-colors group-hover:text-[var(--color-espresso)]">
                      {round.display_name}
                    </h2>

                    <p className="text-xs font-medium text-[var(--color-text-secondary)]">
                      <span className="font-semibold text-[var(--color-espresso)]">{round.versions.length} mã đề</span>
                      {' — '}
                      {round.versions.map(({ code, question_count }) => [code, ' (', question_count, ' câu)'].join('')).join(', ')}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center pl-2 sm:pl-0">
                  <Link
                    className="grading-row-action"
                    to={gradingPath(round.session_id)}
                    state={{ gradingSearch: params.toString() }}
                  >
                    <span>Chấm bài</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {current.data && (
        <ListPagination
          page={page}
          totalPages={current.last}
          total={totalCount}
          unit="bộ"
          label="Phân trang chấm bài"
          onPageChange={(next) => update('page', next)}
        />
      )}
    </main>
  );
}
