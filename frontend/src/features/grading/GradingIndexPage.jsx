import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Clock, FileCheck2, RefreshCw, ScanLine, Search } from 'lucide-react';
import { bankPath, gradingPath } from '../../sessionPaths.js';
import { listWorkspace, workspaceListError } from '../../services/workspaceLists.js';
import { useAuthStore } from '../auth/authStore.js';

const statuses = {
  all: 'Tất cả',
  exported: 'Đã xuất tài liệu',
  approved: 'Đã phê duyệt, chưa xuất',
};
const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

export default function GradingIndexPage({ bankEnabled, resolveGradingPath = gradingPath }) {
  const accountVersion = useAuthStore((state) => state.sessionVersion);
  return (
    <div className="paper-ui ws-canvas min-h-full pb-12">
      <GradingIndex key={accountVersion} bankEnabled={bankEnabled} resolveGradingPath={resolveGradingPath} />
    </div>
  );
}

function OmrReticleGraphic({ count, loading }) {
  return (
    <div className="relative flex items-center gap-4 rounded-[26px] border border-[#e6ad5c]/30 bg-[#2a1c12]/70 px-5 py-4 shadow-[0_12px_28px_rgba(0,0,0,0.22)]">
      <svg viewBox="0 0 88 88" className="h-16 w-16 shrink-0" aria-hidden="true">
        <circle cx="44" cy="44" r="40" stroke="#e6ad5c" strokeOpacity="0.28" strokeWidth="1.2" strokeDasharray="4 4" fill="none" />
        <circle cx="44" cy="44" r="29" stroke="#e6ad5c" strokeOpacity="0.55" strokeWidth="1.5" fill="#3d291a" />
        {/* 4x3 OMR optical bubble grid inside reticle */}
        {[29, 39, 49, 59].map((cy, rIdx) =>
          [32, 44, 56].map((cx, cIdx) => {
            const filled = (rIdx === 0 && cIdx === 1) || (rIdx === 1 && cIdx === 2) || (rIdx === 2 && cIdx === 0) || (rIdx === 3 && cIdx === 1);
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
      <div className="min-w-0">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#e6ad5c]">Khay phiếu sẵn sàng</p>
        <p className="mt-0.5 font-mono text-2xl font-extrabold tabular-nums text-[#fbf7ee]">
          {loading ? '—' : `${count} lượt`}
        </p>
        <p className="mt-0.5 text-xs text-[#fbf7ee]/75">Hỗ trợ quét PDF &amp; đối chiếu mã đề</p>
      </div>
    </div>
  );
}

function GradingIndex({ bankEnabled, resolveGradingPath }) {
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
    <main className="min-h-full">
      {/* Full-Bleed Deep Walnut Optical Scanner Command Header */}
      <div className="ws-band-walnut pb-14 pt-8 sm:pb-16 sm:pt-10">
        <div className="mx-auto flex max-w-[1160px] flex-col gap-6 px-4 sm:px-8 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-xl">
            <span className="ws-eyebrow ws-eyebrow--light">Trạm quét OMR A4</span>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[#fbf7ee] sm:text-[42px] sm:leading-[1.1]">
              Chấm bài
            </h1>
            <p className="mt-2.5 text-base leading-relaxed text-[#fbf7ee]/80">
              Chọn lượt đề đã phê duyệt hoặc đã xuất để tải tệp phiếu trắc nghiệm,{' '}
              <span className="ws-serif-italic text-[#e6ad5c]">rà soát lỗi nhận dạng ô tô</span>{' '}
              và xuất bảng điểm CSV.
            </p>
          </div>

          <OmrReticleGraphic count={totalCount} loading={isLoading} />
        </div>
      </div>

      {/* Main Content Overlapping the Walnut-to-Cream Seam via Floating Capsule */}
      <div className="mx-auto max-w-[1160px] space-y-6 px-4 sm:px-8">
        <div className="ws-filter-capsule relative z-10 -mt-8 p-4 sm:px-6 sm:py-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_240px_auto] md:items-end">
            <label className="block space-y-1.5 text-xs font-bold uppercase tracking-wider text-[#5b5145]">
              <span className="inline-flex items-center gap-1.5">
                <Search className="h-3.5 w-3.5 text-[#9a5b13]" aria-hidden="true" />
                Tìm theo tên bộ đề
              </span>
              <input
                className="ws-input"
                type="search"
                value={query}
                maxLength={255}
                placeholder="Nhập tên bộ đề cần chấm…"
                onChange={(event) => update('q', event.target.value)}
              />
            </label>

            <label className="block space-y-1.5 text-xs font-bold uppercase tracking-wider text-[#5b5145]">
              <span>Trạng thái</span>
              <select
                className="ws-input"
                value={status}
                onChange={(event) => update('status', event.target.value)}
              >
                {Object.entries(statuses).map(([value, label]) => (
                  <option value={value} key={value}>{label}</option>
                ))}
              </select>
            </label>

            <div className="flex h-[44px] items-center gap-2 rounded-full border border-[#8c5828]/20 bg-[#efe8d9]/80 px-4 text-xs font-semibold text-[#3d291a]">
              <ScanLine className="h-4 w-4 text-[#9a5b13]" aria-hidden="true" />
              <span className="font-mono tabular-nums">
                {current.data ? `${current.data.items.length} / ${totalCount} hiển thị` : 'Đang đồng bộ…'}
              </span>
            </div>
          </div>
        </div>

        {isLoading && (
          <div className="ws-paper-sheet flex min-h-[240px] flex-col items-center justify-center p-8 text-center">
            <div className="ws-medallion h-12 w-12 animate-pulse">
              <ScanLine className="h-5 w-5 text-[#9a5b13]" aria-hidden="true" />
            </div>
            <p role="status" className="mt-3 text-base font-bold text-[#1d1813]">
              Đang tải danh sách lượt đề…
            </p>
          </div>
        )}

        {current.error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#a32b32]/30 bg-[#fff1f2] p-5 text-sm font-medium text-[#a32b32]"
          >
            <span>{current.error}</span>
            <button
              className="ws-pill-btn !border-[#a32b32]/40 !text-[#a32b32]"
              onClick={() => setAttempt((value) => value + 1)}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Thử lại
            </button>
          </div>
        )}

        {current.data?.items.length === 0 && (
          <div role="status" className="ws-paper-sheet flex flex-col items-center justify-center p-10 text-center">
            <div className="ws-medallion h-14 w-14">
              <FileCheck2 className="h-6 w-6 text-[#9a5b13]" aria-hidden="true" />
            </div>
            <p className="mt-4 text-base font-semibold text-[#1d1813]">
              {query || status !== 'all' ? 'Không có lượt đề phù hợp.' : 'Chưa có đề đã phê duyệt để chấm.'}
              {!query && status === 'all' && (
                <>
                  {' '}
                  <Link className="font-bold text-[#304c9d] underline underline-offset-4" to={bankEnabled ? bankPath() : '/dashboard'}>
                    {bankEnabled ? 'Xem Ngân hàng đề' : 'Về Tổng quan'}
                  </Link>
                </>
              )}
            </p>
          </div>
        )}

        {current.data?.items.length > 0 && (
          <ul className="space-y-3.5" aria-label="Lượt có thể chấm">
            {current.data.items.map((round) => {
              const isExported = round.status === 'exported';
              return (
                <li
                  key={round.session_id}
                  className="ws-omr-ticket flex flex-col justify-between gap-4 overflow-hidden p-5 sm:flex-row sm:items-center"
                >
                  {/* Color-coded left status stripe */}
                  <span
                    aria-hidden="true"
                    className={`absolute bottom-0 left-0 top-0 w-1.5 ${isExported ? 'bg-[#255c3b]' : 'bg-[#c8832b]'}`}
                  />

                  <div className="flex min-w-0 flex-1 items-start gap-4 pl-2">
                    <div
                      aria-hidden="true"
                      className={`ws-medallion hidden h-12 w-12 shrink-0 flex-col font-mono text-xs font-extrabold sm:inline-flex ${
                        isExported ? '!border-[#b7d8c1] !bg-[#eaf5ed] !text-[#255c3b]' : '!border-[#f0d26b] !bg-[#fef7dd] !text-[#9a5b13]'
                      }`}
                    >
                      {round.round_number ? `L${String(round.round_number).padStart(2, '0')}` : 'OMR'}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1.5 [overflow-wrap:anywhere]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                            isExported
                              ? 'border-[#b7d8c1] bg-[#eaf5ed] text-[#255c3b]'
                              : 'border-[#f0d26b] bg-[#fef7dd] text-[#9a5b13]'
                          }`}
                        >
                          {isExported ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : <Clock className="h-3.5 w-3.5" aria-hidden="true" />}
                          {statuses[round.status]}
                        </span>
                        <span className="font-mono text-xs text-[#5b5145]">
                          {round.round_number && <>Lượt tạo đề {round.round_number} · </>}
                          <time dateTime={round.created_at}>{dateFormat.format(new Date(round.created_at))}</time>
                        </span>
                      </div>

                      <h2 className="text-lg font-extrabold text-[#1d1813]">{round.display_name}</h2>

                      <p className="text-xs font-medium text-[#5b5145]">
                        {round.versions.length} mã đề ·{' '}
                        {round.versions.map(({ code, question_count }) => [code, ' (', question_count, ' câu)'].join('')).join(', ')}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center pl-2 sm:pl-0">
                    <Link
                      className="ws-pill-btn ws-pill-btn--cobalt"
                      to={resolveGradingPath(round.session_id)}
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

        {current.last > 1 && (
          <nav
            className="flex flex-wrap items-center justify-between gap-3 rounded-full border border-[#8c5828]/25 bg-[#fbf7ee] px-4 py-2.5 shadow-sm"
            aria-label="Phân trang chấm bài"
          >
            <button
              className="ws-pill-btn !min-h-[40px]"
              disabled={page === 1}
              onClick={() => update('page', page - 1)}
            >
              Trang trước
            </button>
            <span className="font-mono text-xs font-semibold tabular-nums text-[#5b5145]">
              Trang {page} / {current.last}
            </span>
            <button
              className="ws-pill-btn !min-h-[40px]"
              disabled={page === current.last}
              onClick={() => update('page', page + 1)}
            >
              Trang sau
            </button>
          </nav>
        )}
      </div>
    </main>
  );
}
