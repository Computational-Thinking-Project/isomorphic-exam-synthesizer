import { isSignOutPending, registerBeforeSignOut, useAuthStore } from '../auth/authStore.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, BookOpen, Calendar, Layers, Plus, RefreshCw, Search, SlidersHorizontal, Sparkles, Tag, Trash2 } from 'lucide-react';
import { bankError, examBankClient, optionEntries, reuseRejectedWithoutWrite } from '../../services/examBankService.js';
import { bankPath, exportPath, gradingPath } from '../../sessionPaths.js';
import { reuseDestination } from './reuseDestination.js';
import MathRenderer from '../../components/MathRenderer.jsx';
import { reuseAttemptStore } from './reuseAttemptStore.js';
import { reuseModeIntent } from './reuseModeIntent.js';

const primaryFields = [
  ['q', 'Tìm tên, môn, khối hoặc ngày', 'search'],
];
const quickAcademicFields = [
  ['school', 'Trường', 'text'],
  ['exam_type', 'Loại bài thi', 'text'],
  ['grade', 'Khối', 'number'],
];
const extraAcademicFields = [
  ['semester', 'Học kỳ', 'number'],
  ['academic_year', 'Năm học (YYYY-YYYY)', 'text'],
  ['duration_minutes', 'Thời lượng (phút)', 'number'],
];
const dateFields = [
  ['exam_date_from', 'Ngày thi từ', 'date'],
  ['exam_date_to', 'Ngày thi đến', 'date'],
  ['created_from', 'Ngày tạo từ', 'date'],
  ['created_to', 'Ngày tạo đến', 'date'],
];
const allFields = [...primaryFields, ...quickAcademicFields, ...extraAcademicFields, ...dateFields];

const cleanTags = (values) => values.map((value) => value.trim()).filter(Boolean);
const metadataLabels = {
  school: 'Trường',
  subject: 'Môn học',
  exam_type: 'Loại bài thi',
  grade: 'Khối',
  semester: 'Học kỳ',
  academic_year: 'Năm học',
  exam_date: 'Ngày thi',
  duration_minutes: 'Thời lượng (phút)',
};

export default function BankPage({
  client = examBankClient,
  makeKey = () => crypto.randomUUID(),
  accountScope = '',
  storage,
  gradingEnabled = false,
  exportEnabled = true,
  resolveBankPath = bankPath,
}) {
  const { bankItemId } = useParams();
  const signingOut = useAuthStore((state) => state.signOutStatus === 'pending');
  const [params] = useSearchParams();

  if (bankItemId) {
    return (
      <BankDetailPage
        key={bankItemId}
        {...{ bankId: bankItemId, client, makeKey, accountScope, storage, gradingEnabled, exportEnabled, resolveBankPath }}
      />
    );
  }
  if (signingOut && params.has('bank_item_id')) return null;
  if (params.has('bank_item_id')) {
    return <Navigate to={resolveBankPath(params.get('bank_item_id'))} replace />;
  }
  return <BankList client={client} resolveBankPath={resolveBankPath} />;
}

function BankList({ client, resolveBankPath }) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const filterKey = JSON.stringify({
    ...Object.fromEntries(allFields.filter(([key]) => params.has(key)).map(([key]) => [key, params.get(key)])),
    generation_mode: params.get('generation_mode') || '',
    tags: params.getAll('tags'),
  });
  const applied = useMemo(() => JSON.parse(filterKey), [filterKey]);
  const page = Math.max(1, Math.min(1000000, Number.parseInt(params.get('page'), 10) || 1));
  const filters = useMemo(() => ({ ...applied, page, page_size: 20 }), [applied, page]);

  function setFilters(next) {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(next)) {
      if (key === 'page_size' || !value || (key === 'page' && value === 1)) continue;
      if (Array.isArray(value)) value.forEach((part) => search.append(key, part));
      else search.set(key, value);
    }
    setParams(search);
  }

  const [list, setList] = useState(null);
  const [listError, setListError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setList(null);
    setListError('');
    client.list(filters, { signal: controller.signal }).then((result) => {
      if (!active) return;
      const last = Math.max(1, Math.ceil(result.total / result.page_size));
      if (filters.page > last) {
        setParams((previous) => {
          const next = new URLSearchParams(previous);
          next.set('page', last);
          return next;
        }, { replace: true });
      } else {
        setList(result);
      }
    }).catch((error) => {
      if (active) setListError(bankError(error));
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [client, filters, refresh, setParams]);

  const totalPages = list ? Math.max(1, Math.ceil(list.total / list.page_size)) : 1;

  return (
    <main className="paper-ui ws-canvas min-h-full pb-12 [overflow-wrap:anywhere]">
      {/* Tier 1 & 2: Warm Linen Search Command Stage */}
      <div className="ws-band-linen pb-8 pt-7 sm:pb-10 sm:pt-9">
        <div className="mx-auto max-w-[1160px] space-y-6 px-4 sm:px-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl">
              <span className="ws-eyebrow">Kho lưu trữ đẳng cấu</span>
              <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[#1d1813] sm:text-[42px] sm:leading-[1.1]">
                Ngân hàng đề
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[#5b5145] sm:text-base">
                Tìm kiếm nhanh theo tên đề, môn học, trường hoặc thẻ lưu trữ để{' '}
                <span className="ws-serif-italic text-[#9a5b13]">mở lại mã đề &amp; tái sinh lượt mới</span>.
              </p>
            </div>

            {/* Quiet Archival Index Counter */}
            <div className="inline-flex items-center gap-3 self-start rounded-full border border-[#8c5828]/25 bg-[#fbf7ee] px-4 py-2 shadow-sm sm:self-auto">
              <span className="ws-medallion h-9 w-9 font-mono text-sm font-extrabold text-[#3d291a]">
                {list ? list.total : '—'}
              </span>
              <div className="text-xs leading-tight text-[#5b5145]">
                <p className="font-bold uppercase tracking-wider text-[#3d291a]">Bộ đề đã duyệt</p>
                <p className="font-mono tabular-nums">
                  {list ? `Trang ${list.page}/${totalPages}` : 'Đang tải…'}
                </p>
              </div>
            </div>
          </div>

          <BankFiltersForm
            key={filterKey}
            applied={applied}
            setFilters={setFilters}
            onClear={() => {
              setFilters({ page: 1 });
              setRefresh((value) => value + 1);
            }}
          />
        </div>
      </div>

      {/* Tier 3: Full-Width Open Archival Catalog */}
      <div className="ws-crop-marks mx-auto mt-7 max-w-[1160px] space-y-5 px-4 sm:px-8">
        {listError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#a32b32]/30 bg-[#fff1f2] p-4 text-sm font-medium text-[#a32b32]"
          >
            <span>{listError}</span>
            <button className="ws-pill-btn !border-[#a32b32]/40 !text-[#a32b32]" onClick={() => setRefresh((v) => v + 1)}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Tải lại
            </button>
          </div>
        )}

        {!list && !listError && (
          <div className="ws-paper-sheet flex min-h-[260px] flex-col items-center justify-center p-8 text-center">
            <div className="ws-medallion h-12 w-12 animate-pulse">
              <Layers className="h-5 w-5 text-[#9a5b13]" aria-hidden="true" />
            </div>
            <p role="status" className="mt-3 text-base font-bold text-[#1d1813]">
              Đang tải Ngân hàng đề…
            </p>
          </div>
        )}

        {list && (
          <section aria-label="Các bộ đề" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#8c5828]/20 pb-2.5 text-xs font-semibold text-[#5b5145]">
              <span className="uppercase tracking-wider text-[#3d291a]">Danh mục kết quả</span>
              <span className="font-mono tabular-nums">
                Hiển thị {list.items.length} / {list.total} bộ đề
              </span>
            </div>

            {list.items.length === 0 ? (
              <div className="ws-paper-sheet flex flex-col items-center justify-center p-10 text-center">
                <div className="ws-medallion h-14 w-14">
                  <BookOpen className="h-6 w-6 text-[#9a5b13]" aria-hidden="true" />
                </div>
                <p role="status" className="mt-4 text-base font-semibold text-[#1d1813]">
                  {params.size ? 'Không có bộ đề phù hợp.' : 'Chưa có bộ đề đã phê duyệt.'}
                  {!params.size && (
                    <>
                      {' '}
                      <Link to="/dashboard" className="font-bold text-[#304c9d] underline underline-offset-4">
                        Về Tổng quan
                      </Link>
                    </>
                  )}
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                {list.items.map((item) => (
                  <article
                    key={item.bank_item_id}
                    className="ws-ledger-row grid grid-cols-1 items-center gap-4 md:grid-cols-[88px_minmax(0,1fr)_auto]"
                  >
                    <div className="hidden md:flex md:justify-center" aria-hidden="true">
                      <div className="ws-medallion h-14 w-14 flex-col">
                        <span className="font-mono text-base font-extrabold leading-none text-[#3d291a]">
                          {item.version_count}
                        </span>
                        <span className="mt-0.5 text-[9px] font-bold uppercase tracking-wider text-[#9a5b13]">
                          mã đề
                        </span>
                      </div>
                    </div>

                    <div className="min-w-0 space-y-2 pl-2 md:pl-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex h-6 items-center rounded-full bg-[#3d291a] px-2.5 font-mono text-[11px] font-bold tabular-nums text-[#e6ad5c] md:hidden">
                          {item.version_count} mã đề
                        </span>
                        <time className="inline-flex items-center gap-1 text-xs font-medium text-[#5b5145]">
                          <Calendar className="h-3.5 w-3.5 text-[#9a5b13]" aria-hidden="true" />
                          {new Date(item.created_at).toLocaleDateString('vi-VN')}
                        </time>
                        {item.metadata?.grade && (
                          <span className="ws-chip">Khối {item.metadata.grade}</span>
                        )}
                        {item.metadata?.school && (
                          <span className="ws-chip">{item.metadata.school}</span>
                        )}
                        {item.metadata?.exam_type && (
                          <span className="ws-chip">{item.metadata.exam_type}</span>
                        )}
                      </div>

                      <h2 className="text-lg font-extrabold leading-snug text-[#1d1813] sm:text-xl">
                        <button
                          type="button"
                          className="break-words text-left font-extrabold text-[#304c9d] underline decoration-[#304c9d]/35 underline-offset-4 transition-colors hover:text-[#1d1813] hover:decoration-[#9a5b13]"
                          onClick={() => navigate(resolveBankPath(item.bank_item_id), { state: { bankSearch: params.toString() } })}
                        >
                          {item.display_name}
                        </button>
                      </h2>

                      <p className="text-xs text-[#5b5145]">
                        {new Date(item.created_at).toLocaleDateString('vi-VN')} · {item.version_count} mã đề
                        {item.metadata?.grade && ` · Khối ${item.metadata.grade}`}
                        {item.tags.length > 0 && ` · ${item.tags.join(', ')}`}
                      </p>

                      {item.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5" aria-hidden="true">
                          {item.tags.map((tag) => (
                            <span key={tag} className="inline-flex items-center gap-1 rounded-full border border-[#8c5828]/20 bg-[#f7f3e8] px-2.5 py-0.5 text-[11px] font-semibold text-[#3d291a]">
                              <Tag className="h-2.5 w-2.5 text-[#9a5b13]" />
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="hidden shrink-0 items-center text-[#9a5b13] md:flex" aria-hidden="true">
                      <span className="flex h-10 w-10 items-center justify-center rounded-full border border-[#8c5828]/25 bg-[#f7f3e8]">
                        <ArrowRight className="h-4 w-4" />
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            )}

            {/* Centered Sculpted Pill Pagination Bar */}
            <nav
              aria-label="Phân trang Ngân hàng đề"
              className="flex flex-wrap items-center justify-between gap-3 rounded-full border border-[#8c5828]/25 bg-[#fbf7ee] px-4 py-2.5 shadow-sm"
            >
              <button
                className="ws-pill-btn !min-h-[40px]"
                disabled={filters.page <= 1}
                onClick={() => setFilters({ ...filters, page: filters.page - 1 })}
              >
                Trang trước
              </button>
              <span className="font-mono text-xs font-semibold tabular-nums text-[#5b5145]">
                Trang {list.page} / {totalPages} · {list.total} bộ
              </span>
              <button
                className="ws-pill-btn !min-h-[40px]"
                disabled={filters.page * list.page_size >= list.total}
                onClick={() => setFilters({ ...filters, page: filters.page + 1 })}
              >
                Trang sau
              </button>
            </nav>
          </section>
        )}
      </div>
    </main>
  );
}

function BankFiltersForm({ applied, setFilters, onClear }) {
  const [form, setForm] = useState(applied);

  return (
    <form
      className="space-y-3.5"
      onSubmit={(event) => {
        event.preventDefault();
        setFilters({ ...form, tags: cleanTags(form.tags ?? []), page: 1, page_size: 20 });
      }}
    >
      {/* Tier 1 Focal Centerpiece: Prominent Oversized Pill Search Bar */}
      <div className="ws-search-console">
        <Search className="h-5 w-5 shrink-0 text-[#9a5b13]" aria-hidden="true" />
        <label className="min-w-0 flex-1">
          <span className="sr-only">Tìm tên, môn, khối hoặc ngày</span>
          <input
            className="ws-search-input"
            type="search"
            value={form.q ?? ''}
            placeholder="Tìm theo tên bộ đề, môn học, trường, khối hoặc ngày…"
            onChange={(event) => setForm({ ...form, q: event.target.value })}
          />
        </label>
        <div className="flex w-full shrink-0 items-center justify-end gap-2 sm:w-auto">
          <button className="ws-pill-btn ws-pill-btn--primary w-full !px-6 sm:w-auto">Áp dụng bộ lọc</button>
        </div>
      </div>

      {/* Tier 2 Structured Quick Filters & Expandable Advanced Tray */}
      <div className="rounded-2xl border border-[#8c5828]/20 bg-[#fbf7ee]/85 p-4 shadow-sm space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[190px_1fr_1fr_110px_auto] lg:items-end">
          <label className="block space-y-1 text-xs font-bold uppercase tracking-wide text-[#5b5145]">
            <span>Chế độ sinh</span>
            <select
              className="ws-input"
              value={form.generation_mode ?? ''}
              onChange={(event) => setForm({ ...form, generation_mode: event.target.value })}
            >
              <option value="">Tất cả</option>
              <option value="ai_generation">Sinh bằng AI</option>
              <option value="shuffle_only">Chỉ hoán vị</option>
            </select>
          </label>

          {quickAcademicFields.map(([key, label, type]) => (
            <label key={key} className="block space-y-1 text-xs font-bold uppercase tracking-wide text-[#5b5145]">
              <span>{label}</span>
              <input
                className="ws-input"
                type={type}
                value={form[key] ?? ''}
                min={type === 'number' ? 1 : undefined}
                max={key === 'grade' ? 12 : undefined}
                onChange={(event) => setForm({ ...form, [key]: event.target.value })}
              />
            </label>
          ))}

          <button
            type="button"
            className="ws-pill-btn"
            onClick={() => {
              setForm({});
              onClear();
            }}
          >
            Xóa bộ lọc
          </button>
        </div>

        <TagFields label="Tags lọc" values={form.tags ?? []} onChange={(tags) => setForm({ ...form, tags })} />

        <details className="rounded-xl border border-[#8c5828]/15 bg-[#f7f3e8]/80 px-3.5 py-2.5">
          <summary className="flex cursor-pointer items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#3d291a]">
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#9a5b13]" aria-hidden="true" />
            <span>Bộ lọc nâng cao &amp; mốc thời gian</span>
          </summary>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {extraAcademicFields.map(([key, label, type]) => (
              <label key={key} className="block space-y-1 text-xs font-semibold text-[#5b5145]">
                <span>{label}</span>
                <input
                  className="ws-input"
                  type={type}
                  value={form[key] ?? ''}
                  min={type === 'number' ? 1 : undefined}
                  max={key === 'semester' ? 2 : undefined}
                  onChange={(event) => setForm({ ...form, [key]: event.target.value })}
                />
              </label>
            ))}
            {dateFields.map(([key, label, type]) => (
              <label key={key} className="block space-y-1 text-xs font-semibold text-[#5b5145]">
                <span>{label}</span>
                <input
                  className="ws-input"
                  type={type}
                  value={form[key] ?? ''}
                  onChange={(event) => setForm({ ...form, [key]: event.target.value })}
                />
              </label>
            ))}
          </div>
        </details>
      </div>
    </form>
  );
}

function BankDetailPage({ bankId, client, makeKey, accountScope, storage, gradingEnabled, exportEnabled, resolveBankPath }) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const [read, setRead] = useState({});
  const [refresh, setRefresh] = useState(0);

  function reload() {
    setRead({});
    setRefresh((value) => value + 1);
  }

  useEffect(() => {
    const request = new AbortController();
    client.detail(bankId, { signal: request.signal }).then((detail) => {
      if (!request.signal.aborted) setRead({ detail });
    }).catch((cause) => {
      if (!request.signal.aborted) setRead({ error: bankError(cause) });
    });
    return () => request.abort();
  }, [bankId, client, refresh]);

  return (
    <main className="paper-ui ws-canvas min-h-full pb-12 [overflow-wrap:anywhere]">
      {/* Deep Walnut Archival Dossier Banner */}
      <div className="ws-band-walnut py-6 sm:py-8">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-8">
          <Link
            className="inline-flex items-center gap-2 rounded-full border border-[#e6ad5c]/40 bg-white/5 px-3.5 py-1.5 text-sm font-semibold text-[#fbf7ee] transition-colors hover:bg-[#fbf7ee] hover:text-[#1d1813]"
            to={{ pathname: resolveBankPath(), search: state?.bankSearch }}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Về Ngân hàng đề
          </Link>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-[#fbf7ee]">
            Chi tiết bộ đề
          </h1>
        </div>
      </div>

      <div className="mx-auto mt-6 max-w-[1200px] space-y-5 px-4 sm:px-8">
        {read.error && (
          <p role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#a32b32]/30 bg-[#fff1f2] p-4 text-sm font-medium text-[#a32b32]">
            <span>{read.error}</span>
            <button className="ws-pill-btn !border-[#a32b32]/40 !text-[#a32b32]" onClick={reload}>
              Tải lại chi tiết
            </button>
          </p>
        )}

        {!read.detail && !read.error && (
          <div className="ws-paper-sheet p-8 text-center">
            <p role="status" className="text-base font-semibold text-[#1d1813]">
              Đang tải bộ đề…
            </p>
          </div>
        )}

        {read.detail && (
          <BankDetail
            detail={read.detail}
            {...{ client, makeKey, navigate, accountScope, storage, gradingEnabled, exportEnabled, reload }}
            bankSearch={state?.bankSearch}
          />
        )}
      </div>
    </main>
  );
}

function BankDetail({ detail, client, makeKey, navigate, reload, accountScope, storage, gradingEnabled, exportEnabled, bankSearch }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const signingOut = useAuthStore((state) => state.signOutStatus === 'pending');
  const [reuseNeedsRead, setReuseNeedsRead] = useState(false);
  const alive = useRef(true);
  const heading = useRef(null);
  const inFlight = useRef(false);
  const request = useRef(null);
  const [attemptStore] = useState(() => reuseAttemptStore(accountScope, detail.bank_item_id, storage));
  const [savedAttempt] = useState(() => {
    try {
      return { attempt: attemptStore.read(), error: false };
    } catch {
      return { attempt: null, error: true };
    }
  });
  const reuseAttempt = useRef(savedAttempt.attempt);
  const [source, setSource] = useState(savedAttempt.attempt?.body.source_version_id ?? 'original');
  const [viewSource, setViewSource] = useState('original');
  const [mode, setMode] = useState(savedAttempt.attempt?.body.generation_mode ?? 'ai_generation');

  useEffect(() => {
    alive.current = true;
    heading.current?.focus();
    return () => {
      alive.current = false;
      request.current?.controller.abort();
    };
  }, []);

  useEffect(() => registerBeforeSignOut(() => {
    const active = request.current;
    if (!active) return;
    active.controller.abort();
    request.current = null;
    inFlight.current = false;
    setBusy(false);
    setReuseNeedsRead(true);
  }), []);

  async function act(task) {
    if (isSignOutPending() || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    const controller = new AbortController();
    const active = { controller };
    request.current = active;
    const { signal } = controller;
    const canApply = () => alive.current && !signal.aborted && !isSignOutPending();
    try {
      await task(signal, canApply);
    } catch (cause) {
      if (canApply()) setError(bankError(cause));
    } finally {
      if (request.current === active) {
        request.current = null;
        inFlight.current = false;
        if (alive.current) setBusy(false);
      }
    }
  }

  const chosen = source === 'original' ? detail.original : detail.versions.find((v) => v.version_id === source);
  const viewed = viewSource === 'original' ? detail.original : detail.versions.find((v) => v.version_id === viewSource);
  const rounds = detail.rounds ?? [];
  const numberBySession = new Map(rounds.map((round) => [round.session_id, round.round_number]));
  const versionOptions = detail.versions.map((version) => {
    const round = numberBySession.get(version.session_id);
    const label = `Mã đề ${version.public_version_code}`;
    return (
      <option key={version.version_id} value={version.version_id}>
        {round == null ? label : `${label} · Lượt ${round}`}
      </option>
    );
  });

  return (
    <div className="space-y-6">
      {/* Top Dossier Summary Card */}
      <div className="ws-paper-sheet p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#8c5828]/20 pb-4">
          <div className="min-w-0">
            <h2 ref={heading} tabIndex={-1} className="break-words text-2xl font-extrabold text-[#1d1813] focus:outline-none">
              {detail.display_name}
            </h2>
            <p className="mt-1 text-xs font-mono text-[#5b5145]">
              {new Date(detail.created_at).toLocaleString('vi-VN')}
            </p>
          </div>
          {detail.tags.length > 0 && (
            <p className="rounded-full border border-[#8c5828]/25 bg-[#efe8d9] px-3.5 py-1 text-xs font-semibold text-[#3d291a]">
              Tags: {detail.tags.join(', ')}
            </p>
          )}
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Object.entries(detail.metadata).map(([key, value]) => (
            <div key={key} className="break-words rounded-xl border border-[#8c5828]/15 bg-[#f7f3e8]/80 px-3 py-2">
              <dt className="text-[11px] font-bold uppercase tracking-wider text-[#9a5b13]">{metadataLabels[key] ?? key}</dt>
              <dd className="mt-0.5 text-sm font-semibold text-[#1d1813]">{value ?? 'Chưa có thông tin'}</dd>
            </div>
          ))}
        </dl>
      </div>

      {/* 2-Column Body: Timeline Folios + A4 Question Sheet | Sticky Reuse Console */}
      <div className="grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_330px]">
        <div className="min-w-0 space-y-6">
          <div className="space-y-3">
            <h3 className="text-xl font-extrabold text-[#1d1813]">Các lượt đã lưu</h3>
            <div className="relative space-y-3 pl-4 before:absolute before:bottom-3 before:left-1.5 before:top-3 before:w-[2px] before:bg-[#8c5828]/25">
              {rounds.map(({ session_id: sessionId, round_number: number, created_at: created, versions }) => {
                const firstVersion = detail.versions.find((version) => version.session_id === sessionId);
                return (
                  <section
                    key={sessionId}
                    className="ws-paper-sheet relative space-y-2 p-4 pl-5 before:absolute before:-left-[15px] before:top-5 before:h-3 before:w-3 before:rounded-full before:border-2 before:border-[#fbf7ee] before:bg-[#9a5b13]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-bold text-[#1d1813]">Lượt tạo đề {number}</h4>
                      <time dateTime={created} className="font-mono text-xs text-[#5b5145]">
                        {new Date(created).toLocaleString('vi-VN')}
                      </time>
                    </div>
                    <p className="text-sm text-[#5b5145]">
                      {versions.length} mã đề · {versions.map(({ code, question_count: count }) => `${code} (${count} câu)`).join(', ')}
                    </p>
                    <div className="flex flex-wrap gap-3 pt-1">
                      {firstVersion ? (
                        <a
                          className="ws-pill-btn !min-h-[38px] !px-3.5 !py-1 text-xs font-bold text-[#304c9d]"
                          href="#noi-dung-bo-de"
                          onClick={() => setViewSource(firstVersion.version_id)}
                        >
                          Xem lại
                        </a>
                      ) : (
                        <span className="text-xs italic text-[#5b5145]">Chưa có mã đề để xem</span>
                      )}
                      {exportEnabled && (
                        <Link
                          className="ws-pill-btn ws-pill-btn--primary !min-h-[38px] !px-3.5 !py-1 text-xs"
                          to={exportPath(sessionId)}
                          state={{ bankItemId: detail.bank_item_id, bankSearch }}
                        >
                          Xuất tài liệu
                        </Link>
                      )}
                      {gradingEnabled && (
                        <Link
                          className="ws-pill-btn ws-pill-btn--cobalt !min-h-[38px] !px-3.5 !py-1 text-xs"
                          to={gradingPath(sessionId)}
                          state={{ bankItemId: detail.bank_item_id, bankSearch }}
                        >
                          Chấm bài
                        </Link>
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <h3 id="noi-dung-bo-de" className="text-xl font-extrabold text-[#1d1813]">
                Nội dung bộ đề
              </h3>
              <label className="block space-y-1 text-xs font-bold uppercase tracking-wide text-[#5b5145] sm:w-64">
                <span>Mã đề cần xem</span>
                <select className="ws-input" value={viewSource} onChange={(e) => setViewSource(e.target.value)}>
                  <option value="original">Đề gốc</option>
                  {versionOptions}
                </select>
              </label>
            </div>

            <div
              className="ws-paper-sheet divide-y divide-[#8c5828]/20 p-5 sm:p-7 [&_.katex-display]:overflow-x-auto"
              aria-label="Nội dung nguồn"
            >
              {viewed?.questions.map((q) => (
                <article key={q.question_no} className="whitespace-pre-wrap break-words py-5 first:pt-0 last:pb-0">
                  <div className="mb-2 flex items-center gap-2.5">
                    <span className="inline-flex h-7 items-center rounded-full bg-[#3d291a] px-3 font-mono text-xs font-bold text-[#e6ad5c]">
                      Câu {q.question_no}
                    </span>
                    <h4 className="sr-only font-bold">Câu {q.question_no}</h4>
                  </div>
                  <div className="text-base leading-relaxed text-[#1d1813]">
                    <MathRenderer content={q.content} />
                  </div>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {optionEntries(q.options).map(([key, value]) => (
                      <div key={key} className="rounded-xl border border-[#8c5828]/15 bg-[#f7f3e8]/70 px-3 py-2 text-sm text-[#1d1813]">
                        <span className="font-bold text-[#3d291a]">{key}. </span>
                        <MathRenderer inline content={value} />
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 space-y-1.5 rounded-xl border border-[#255c3b]/20 bg-[#eaf5ed]/65 px-3.5 py-2.5 text-sm">
                    <p className="font-bold text-[#255c3b]">Đáp án: {q.correct_key ?? 'Chưa có'}</p>
                    <div className="text-[#1d1813]">
                      <span className="font-semibold text-[#5b5145]">Lời giải: </span>
                      <MathRenderer content={q.solution_md ?? 'Chưa có lời giải'} />
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>

        {/* Sticky Arch-Top Reuse Console (no <form> tag per BankPage test contract) */}
        <aside className="ws-arch-top space-y-4 p-5 lg:sticky lg:top-24">
          <div className="flex items-center justify-between border-b border-[#8c5828]/20 pb-3">
            <div>
              <span className="ws-eyebrow">Nhân bản đẳng cấu</span>
              <h3 className="mt-1 text-lg font-extrabold text-[#1d1813]">Tái sử dụng bộ đề</h3>
            </div>
            <Sparkles className="h-4 w-4 text-[#9a5b13]" aria-hidden="true" />
          </div>

          <label className="block space-y-1 text-xs font-bold uppercase tracking-wide text-[#5b5145]">
            <span>Nguồn tái sử dụng</span>
            <select
              className="ws-input"
              disabled={busy || !!reuseAttempt.current}
              value={source}
              onChange={(e) => setSource(e.target.value)}
            >
              <option value="original">Đề gốc</option>
              {versionOptions}
              {source !== 'original' && !chosen && <option value={source}>Nguồn của yêu cầu đang kiểm tra</option>}
            </select>
          </label>

          <label className="block space-y-1 text-xs font-bold uppercase tracking-wide text-[#5b5145]">
            <span>Chế độ lượt mới</span>
            <select
              className="ws-input"
              value={mode}
              disabled={busy || !!reuseAttempt.current}
              onChange={(e) => setMode(e.target.value)}
            >
              <option value="ai_generation">Tạo đề tương đương</option>
              <option value="shuffle_only">Chỉ xáo trộn đề</option>
            </select>
          </label>

          {savedAttempt.error && (
            <p role="alert" className="rounded-xl border border-[#a32b32]/30 bg-[#fff1f2] p-3 text-xs font-medium text-[#a32b32]">
              Không đọc được yêu cầu tái sử dụng đề đã lưu. Hãy kiểm tra Tổng quan trước khi tiếp tục; chưa gửi yêu cầu mới.
            </p>
          )}

          <button
            className="ws-pill-btn ws-pill-btn--primary w-full text-center"
            disabled={signingOut || busy || reuseNeedsRead || (!chosen && !reuseAttempt.current) || savedAttempt.error}
            onClick={() => {
              if (reuseNeedsRead) return;
              void act(async (signal, canApply) => {
                // Keep this key and body after an uncertain outcome. Explicit retry replays the same receipt.
                reuseAttempt.current ??= {
                  key: makeKey(),
                  sourceSessionId: chosen.session_id,
                  body: {
                    source_type: source === 'original' ? 'original' : 'version',
                    ...(source === 'original' ? {} : { source_version_id: source }),
                    generation_mode: mode,
                  },
                };
                const attempt = reuseAttempt.current;
                attemptStore.write(attempt);
                let result;
                try {
                  result = await client.reuse(detail.bank_item_id, attempt.body, attempt.key, {
                    signal,
                    sourceSessionId: attempt.sourceSessionId,
                  });
                } catch (cause) {
                  if (canApply() && reuseRejectedWithoutWrite(cause)) {
                    attemptStore.clear();
                    reuseAttempt.current = null;
                  }
                  throw cause;
                }
                if (canApply()) {
                  const destination = reuseDestination(result);
                  // Persist before clearing the receipt key. If storage fails, replay the same
                  // request later rather than navigating with a potentially paid AI default.
                  reuseModeIntent(accountScope, result.session_id, storage).write(attempt.body.generation_mode);
                  attemptStore.clear();
                  navigate(destination);
                }
              });
            }}
          >
            {busy ? 'Đang xử lý…' : reuseAttempt.current ? 'Kiểm tra lại cùng yêu cầu tái sử dụng đề' : 'Tạo lượt mới từ nguồn đã chọn'}
          </button>

          {reuseAttempt.current && (
            <div className="space-y-2.5 rounded-2xl border border-[#9a5b13]/30 bg-[#fef7dd] p-3.5 text-xs leading-relaxed text-[#5e4a12]">
              <p>
                Giữ nguyên yêu cầu khi kiểm tra lại để tránh tạo lượt trùng. Nguồn:{' '}
                {reuseAttempt.current.body.source_type === 'original' ? 'đề gốc' : reuseAttempt.current.body.source_version_id};
                {' '}chế độ: {reuseAttempt.current.body.generation_mode === 'ai_generation' ? 'sinh bằng AI' : 'chỉ hoán vị'}.
                Yêu cầu được giữ khi tải lại trong tab này. Nếu mở tab khác, hãy kiểm tra Tổng quan trước khi tạo lượt mới.
              </p>
              <button className="ws-pill-btn w-full" disabled={signingOut || busy} onClick={reload}>
                Đọc lại bộ đề để xác minh
              </button>
            </div>
          )}

          {error && (
            <p role="alert" className="rounded-xl border border-[#a32b32]/30 bg-[#fff1f2] p-3 text-xs font-medium text-[#a32b32]">
              {error}
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}

function TagFields({ label, values, onChange, disabled = false }) {
  return (
    <fieldset className="min-w-0 rounded-xl border border-[#8c5828]/15 bg-[#f7f3e8]/70 px-3.5 py-2.5" disabled={disabled}>
      <legend className="px-1 text-xs font-bold uppercase tracking-wider text-[#5b5145]">{label}</legend>
      <div className="flex flex-wrap items-end gap-2.5">
        {values.map((value, index) => (
          <div key={index} className="flex min-w-[200px] items-end gap-1.5">
            <label className="min-w-0 flex-1 space-y-1 text-xs font-semibold text-[#5b5145]">
              <span>Tag {index + 1}</span>
              <input
                className="ws-input !min-h-[40px]"
                aria-label={`${label} ${index + 1}`}
                value={value}
                onChange={(event) => onChange(values.map((item, i) => (i === index ? event.target.value : item)))}
              />
            </label>
            <button
              type="button"
              className="ws-pill-btn !min-h-[40px] !px-2.5"
              aria-label={`Xóa ${label} ${index + 1}`}
              onClick={() => onChange(values.filter((_, i) => i !== index))}
            >
              <span className="sr-only">Xóa</span>
              <Trash2 className="h-4 w-4 text-[#a32b32]" aria-hidden="true" />
            </button>
          </div>
        ))}
        <button type="button" className="ws-pill-btn !min-h-[40px] !text-xs" onClick={() => onChange([...values, ''])}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Thêm {label.toLowerCase()}
        </button>
      </div>
    </fieldset>
  );
}
