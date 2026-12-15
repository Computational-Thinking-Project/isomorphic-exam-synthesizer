import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Clock, FileCheck2, RefreshCw, ScanLine, Search } from 'lucide-react';
import { bankPath, gradingPath } from '../../sessionPaths.js';
import { listWorkspace, workspaceListError } from '../../services/workspaceLists.js';
import { useAuthStore } from '../auth/authStore.js';
import { LIST_PAGE_SIZE } from '../../services/listPageSize.js';
import ListPagination from '../../components/ListPagination.jsx';
import { supportsPdfGrading } from './gradingBatch.js';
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
    <div className="paper-ui atelier-canvas atelier-canvas--sunlit grading-route min-h-full pb-12">
      <GradingIndex key={accountVersion} bankEnabled={bankEnabled} />
    </div>
  );
}

function OmrReticleGraphic({ count, loading }) {
  return (
    <div className="atelier-mirror-medallion inline-flex items-center gap-3.5 self-start px-4 py-2.5 sm:self-auto">
      <svg viewBox="0 0 64 64" className="h-11 w-11 shrink-0" aria-hidden="true">
        <circle cx="32" cy="32" r="29" stroke="var(--atelier-ink-emphasis)" strokeOpacity="0.28" strokeWidth="1.2" strokeDasharray="3 3" fill="none" />
        <circle cx="32" cy="32" r="22" stroke="var(--atelier-selection-accent)" strokeOpacity="0.6" strokeWidth="1.4" fill="var(--atelier-canvas-band)" />
        {[21, 28.5, 36, 43.5].map((cy, rIdx) =>
          [23.5, 32, 40.5].map((cx, cIdx) => {
            const filled = (rIdx === 0 && cIdx === 1) || (rIdx === 1 && cIdx === 2) || (rIdx === 2 && cIdx === 0) || (rIdx === 3 && cIdx === 1);
            return (
              <circle
                key={`${rIdx}-${cIdx}`}
                cx={cx}
                cy={cy}
                r="2.4"
                fill={filled ? 'var(--atelier-selection-accent)' : 'none'}
                stroke="var(--atelier-ink-emphasis)"
                strokeOpacity={filled ? 1 : 0.42}
                strokeWidth="1.1"
              />
            );
          }),
        )}
      </svg>
      <div className="min-w-0 pr-1">
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--atelier-ink-emphasis)]">Sẵn sàng chấm</p>
        <p className="mt-0.5 font-mono text-xl font-extrabold tabular-nums leading-tight text-[var(--atelier-ink-strong)]">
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
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-xl">
          <h1 className="text-[30px] font-extrabold leading-[1.12] tracking-[-0.025em] text-[var(--atelier-ink-strong)] sm:text-[38px]">
            Chấm bài
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--atelier-ink-muted)] sm:text-[15px]">
            Chọn bộ đề đã phê duyệt để tải PDF phiếu đã scan, rà soát bài làm và xuất điểm CSV.
          </p>
        </div>

        <OmrReticleGraphic count={totalCount} loading={isLoading} />
      </div>

      <div className="atelier-mirror-console grading-filter-band space-y-3">
        <div className="atelier-mirror-eyebrow">
          <span className="atelier-mirror-eyebrow-title">
            <svg viewBox="0 0 16 16" className="atelier-mirror-axis-mark" aria-hidden="true">
              <rect x="1.5" y="2.5" width="4.75" height="11" rx="1" fill="none" stroke="currentColor" strokeWidth="1.2" opacity="0.65" />
              <line x1="8" y1="1" x2="8" y2="15" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2 1.5" />
              <rect x="9.75" y="2.5" width="4.75" height="11" rx="1" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.2" />
            </svg>
            <span>Bộ lọc phiếu chấm</span>
          </span>
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--atelier-seam-medium)] bg-[var(--atelier-paper-raised)] px-3 py-1 text-xs font-semibold text-[var(--atelier-ink-emphasis)]">
            <ScanLine className="h-3.5 w-3.5 text-[var(--atelier-ink-emphasis)]" aria-hidden="true" />
            <span className="font-mono tabular-nums">
              {current.data ? `${current.data.items.length} / ${totalCount} hiển thị` : 'Đang đồng bộ…'}
            </span>
          </div>
        </div>

        <div className="atelier-mirror-compartment grading-filter-compartment grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
          <div className="grading-filter-cell">
            <label className="block space-y-1.5 text-xs font-bold uppercase tracking-wider text-[var(--atelier-ink-emphasis)]">
              <span className="inline-flex items-center gap-1.5">
                <Search className="h-3.5 w-3.5 text-[var(--atelier-ink-emphasis)]" aria-hidden="true" />
                Tìm theo tên bộ đề
              </span>
              <input
                className="atelier-input"
                type="search"
                value={query}
                maxLength={255}
                placeholder="Nhập tên bộ đề cần chấm…"
                onChange={(event) => update('q', event.target.value)}
              />
            </label>
          </div>

          <div className="grading-filter-cell space-y-1.5">
            <span id="grading-status-label" className="block text-xs font-bold uppercase tracking-wider text-[var(--atelier-ink-emphasis)]">
              Trạng thái
            </span>
            <div role="group" aria-labelledby="grading-status-label" className="grading-segmented">
              {Object.entries(statuses).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className="grading-segmented-btn"
                  aria-pressed={status === value}
                  onClick={() => update('status', value === 'all' ? '' : value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {isLoading && (
        <div className="atelier-sheet flex min-h-[240px] flex-col items-center justify-center p-8 text-center">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-[var(--atelier-seam-medium)] bg-[var(--atelier-canvas-band)]">
            <ScanLine className="h-5 w-5 text-[var(--atelier-selection-accent)]" aria-hidden="true" />
          </div>
          <p role="status" className="mt-3 text-base font-bold text-[var(--atelier-ink-strong)]">
            Đang tải danh sách lượt đề…
          </p>
        </div>
      )}

      {current.error && (
        <div
          role="alert"
          className="atelier-inset atelier-inset--danger flex flex-wrap items-center justify-between gap-4 rounded-[18px] p-5 text-sm font-medium"
        >
          <span>{current.error}</span>
          <button
            className="atelier-btn atelier-btn--danger-soft !min-h-[38px] !px-4"
            onClick={() => setAttempt((value) => value + 1)}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Thử lại
          </button>
        </div>
      )}

      {current.data?.items.length === 0 && (
        <div role="status" className="atelier-sheet flex flex-col items-center justify-center p-10 text-center">
          <div className="inline-flex h-14 w-14 items-center justify-center rounded-full border border-[var(--atelier-seam-medium)] bg-[var(--atelier-canvas-band)]">
            <FileCheck2 className="h-6 w-6 text-[var(--atelier-selection-accent)]" aria-hidden="true" />
          </div>
          <p className="mt-4 text-base font-semibold text-[var(--atelier-ink-strong)]">
            {query || status !== 'all' ? 'Không có lượt đề phù hợp.' : 'Chưa có đề đã phê duyệt để chấm.'}
            {!query && status === 'all' && (
              <>
                {' '}
                <Link className="font-bold text-[var(--atelier-ink-emphasis)] underline underline-offset-4 hover:text-[var(--atelier-ink-emphasis-hover)]" to={bankEnabled ? bankPath() : '/dashboard'}>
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
            const omrSupported = supportsPdfGrading(round.versions);
            const targetPath = gradingPath(round.session_id);
            const navState = { gradingSearch: params.toString() };
            return (
              <li
                key={round.session_id}
                className={`atelier-row grading-row-stagger flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center ${isExported ? 'atelier-row--success' : ''}`}
              >
                <div className="min-w-0 flex-1 space-y-1.5 pl-1 [overflow-wrap:anywhere]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`atelier-chip ${
                        isExported ? 'atelier-chip--success' : 'atelier-chip--warning'
                      }`}
                    >
                      {isExported ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : <Clock className="h-3.5 w-3.5" aria-hidden="true" />}
                      {statuses[round.status]}
                    </span>
                    {!omrSupported && (
                      <span className="atelier-chip atelier-chip--neutral">
                        Ngoài phạm vi OMR
                      </span>
                    )}
                    <span className="font-mono text-xs tabular-nums text-[var(--atelier-ink-muted)]">
                      {round.round_number && <>Lượt tạo đề {round.round_number} — </>}
                      <time dateTime={round.created_at}>{dateFormat.format(new Date(round.created_at))}</time>
                    </span>
                  </div>

                  <h2 className="text-lg font-bold text-[var(--atelier-ink-strong)]">
                    <Link
                      to={targetPath}
                      state={navState}
                      className="rounded-[6px] transition-colors hover:text-[var(--atelier-ink-emphasis)] hover:underline underline-offset-4"
                    >
                      {round.display_name}
                    </Link>
                  </h2>

                  <p className="text-xs font-medium text-[var(--atelier-ink-muted)]">
                    <span className="font-semibold text-[var(--atelier-structural)]">{round.versions.length} mã đề</span>
                    {' — '}
                    {round.versions.map(({ code, question_count }) => [code, ' (', question_count, ' câu)'].join('')).join(', ')}
                  </p>
                </div>

                <div className="flex shrink-0 items-center pl-1 sm:pl-0">
                  <Link
                    className="atelier-btn atelier-btn--structural !min-h-[40px] !px-4 text-sm"
                    to={targetPath}
                    state={navState}
                  >
                    <span>Chấm bài</span>
                    <ArrowRight className="atelier-btn-arrow h-4 w-4" aria-hidden="true" />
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
