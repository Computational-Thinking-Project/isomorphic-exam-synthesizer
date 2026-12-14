import { isSignOutPending, registerBeforeSignOut, useAuthStore } from '../auth/authStore.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, BookOpen, Calendar, Check, ChevronDown, Download, Layers, RefreshCw, Search, SlidersHorizontal, Sparkles, Tag } from 'lucide-react';
import {
  ACADEMIC_YEAR_PRESETS,
  ALL_GRADE_OPTIONS,
  ALL_SCHOOL_PRESETS,
  EXAM_TYPE_PRESETS,
} from '../settings/k12ProfileCatalog.js';
import { bankError, examBankClient, optionEntries, reuseRejectedWithoutWrite } from '../../services/examBankService.js';
import { bankPath, exportPath, gradingPath } from '../../sessionPaths.js';
import { reuseDestination } from './reuseDestination.js';
import MathRenderer from '../../components/MathRenderer.jsx';
import { reuseAttemptStore } from './reuseAttemptStore.js';
import { reuseModeIntent } from './reuseModeIntent.js';
import { LIST_PAGE_SIZE } from '../../services/listPageSize.js';
import ListPagination from '../../components/ListPagination.jsx';
import '../../styles/bank.css';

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

const GENERATION_MODE_OPTIONS = [
  { value: 'ai_generation', label: 'Sinh bằng AI' },
  { value: 'shuffle_only', label: 'Chỉ hoán vị' },
];
const SEMESTER_OPTIONS = [
  { value: '1', label: 'Học kỳ 1' },
  { value: '2', label: 'Học kỳ 2' },
];

const EMPTY_KNOWN_OPTIONS = {
  school: [],
  exam_type: [],
  academic_year: [],
  duration_minutes: [],
};

function collectKnownFilterOptions(prev, items = []) {
  const next = {
    school: [...prev.school],
    exam_type: [...prev.exam_type],
    academic_year: [...prev.academic_year],
    duration_minutes: [...prev.duration_minutes],
  };
  let changed = false;

  for (const item of items) {
    const meta = item?.metadata;
    if (!meta || typeof meta !== 'object') continue;
    for (const key of ['school', 'exam_type', 'academic_year', 'duration_minutes']) {
      const raw = meta[key];
      const value = raw === null || raw === undefined ? '' : String(raw).trim();
      if (value && !next[key].includes(value)) {
        next[key].push(value);
        changed = true;
      }
    }
  }

  return changed ? next : prev;
}

function mergeTextFilterOptions(observed, presets, currentValue) {
  const seen = new Set();
  const result = [];
  for (const raw of [...observed, ...presets, currentValue]) {
    const value = String(raw ?? '').trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    result.push({ value, label: value });
  }
  return result;
}

export const BANK_DURATION_PRESETS = [15, 30, 45, 60, 90, 120];
const CUSTOM_DURATION_VALUE = '__custom__';

export function validateCustomDuration(rawValue) {
  const trimmed = String(rawValue ?? '').trim();
  if (!trimmed) {
    return { valid: false, value: '', error: 'Vui lòng nhập số phút (số nguyên dương).' };
  }
  if (!/^[0-9]+$/.test(trimmed)) {
    return { valid: false, value: '', error: 'Chỉ nhập số nguyên dương hợp lệ (ví dụ: 20, 35, 75).' };
  }
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    return { valid: false, value: '', error: 'Thời lượng phải là số nguyên lớn hơn 0.' };
  }
  return { valid: true, value: String(parsed), error: '' };
}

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

export function resolveBankExportTarget(detail, viewSource = 'original') {
  const unavailableReason = 'Bộ đề này chưa có mã đề hoặc câu hỏi hợp lệ để xuất tài liệu. Vui lòng tạo lượt mới hoặc kiểm tra lại dữ liệu.';
  if (!detail || typeof detail !== 'object') {
    return { valid: false, sessionId: null, reason: unavailableReason };
  }

  const rounds = Array.isArray(detail.rounds) ? detail.rounds : [];
  const versions = Array.isArray(detail.versions) ? detail.versions : [];
  const hasOriginalQuestions = Array.isArray(detail.original?.questions) && detail.original.questions.length > 0;

  if (viewSource && viewSource !== 'original') {
    const selectedVersion = versions.find((entry) => entry?.version_id === viewSource);
    const matchingRound = rounds.find((round) => round?.session_id === selectedVersion?.session_id);
    const hasRoundVersions = Array.isArray(matchingRound?.versions) && matchingRound.versions.length > 0;
    const hasVersionQuestions = Array.isArray(selectedVersion?.questions) && selectedVersion.questions.length > 0;
    if (selectedVersion?.session_id && (hasRoundVersions || hasVersionQuestions || hasOriginalQuestions)) {
      return { valid: true, sessionId: selectedVersion.session_id, reason: '' };
    }
  }

  const orderedRounds = [...rounds].sort((a, b) => (b?.round_number ?? 0) - (a?.round_number ?? 0));
  for (const round of orderedRounds) {
    if (!round?.session_id) continue;
    const hasRoundVersions = Array.isArray(round.versions) && round.versions.length > 0;
    const hasMatchingVersion = versions.some((entry) => entry?.session_id === round.session_id);
    if (hasRoundVersions || hasMatchingVersion || hasOriginalQuestions) {
      return { valid: true, sessionId: round.session_id, reason: '' };
    }
  }

  if (detail.original?.session_id && hasOriginalQuestions) {
    return { valid: true, sessionId: detail.original.session_id, reason: '' };
  }

  return { valid: false, sessionId: null, reason: unavailableReason };
}

export default function BankPage({
  client = examBankClient,
  makeKey = () => crypto.randomUUID(),
  accountScope = '',
  storage,
  gradingEnabled = false,
  exportEnabled = true,
  resolveBankPath = bankPath,
  resolveExportPath = exportPath,
}) {
  const { bankItemId } = useParams();
  const signingOut = useAuthStore((state) => state.signOutStatus === 'pending');
  const [params] = useSearchParams();

  if (bankItemId) {
    return (
      <BankDetailPage
        key={bankItemId}
        {...{ bankId: bankItemId, client, makeKey, accountScope, storage, gradingEnabled, exportEnabled, resolveBankPath, resolveExportPath }}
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
  const filters = useMemo(() => ({ ...applied, page, page_size: LIST_PAGE_SIZE }), [applied, page]);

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
  const [knownOptions, setKnownOptions] = useState(EMPTY_KNOWN_OPTIONS);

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
        setKnownOptions((prev) => collectKnownFilterOptions(prev, result.items));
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
  const openItemDetail = (bankItemId) => navigate(
    resolveBankPath(bankItemId),
    { state: { bankSearch: params.toString() } },
  );

  return (
    <main className="paper-ui bank-route min-h-full pb-12 [overflow-wrap:anywhere]">
      <div className="mx-auto max-w-[1160px] space-y-6 px-5 pt-7 sm:px-8 sm:pt-9">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <h1 className="text-[30px] font-extrabold leading-[1.12] tracking-[-0.025em] text-[var(--color-heading)] sm:text-[38px]">
              Ngân hàng đề
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--color-text-secondary)] sm:text-[15px]">
              Tìm, xem lại các bộ đề đã phê duyệt và tạo lượt mới khi cần.
            </p>
          </div>

          <div className="inline-flex items-center gap-3 self-start rounded-full border border-[var(--color-border-medium)] bg-[var(--color-paper)] px-4 py-2 shadow-[var(--color-shadow-warm-sm)] sm:self-auto">
            <span className="inline-flex h-8 min-w-[32px] items-center justify-center rounded-full bg-[var(--color-surface-muted)] px-2 font-mono text-sm font-extrabold tabular-nums text-[var(--color-espresso)]">
              {list ? list.total : '—'}
            </span>
            <div className="text-xs leading-tight text-[var(--color-text-secondary)]">
              <p className="font-bold uppercase tracking-wider text-[var(--color-espresso)]">Bộ đề đã lưu</p>
              <p className="font-mono tabular-nums">
                {list ? `Trang ${list.page}/${totalPages}` : 'Đang tải…'}
              </p>
            </div>
          </div>
        </div>

        <div className="relative z-20">
          <BankFiltersForm
            key={filterKey}
            applied={applied}
            knownOptions={knownOptions}
            setFilters={setFilters}
            onClear={() => {
              setFilters({ page: 1 });
              setRefresh((value) => value + 1);
            }}
          />
        </div>

        <div className="space-y-4">
          {listError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[rgba(175,73,58,0.3)] bg-[var(--color-status-error-bg)] p-4 text-sm font-medium text-[var(--color-status-error)]"
            >
              <span>{listError}</span>
              <button
                className="bank-btn-secondary !min-h-[38px] !border-[rgba(175,73,58,0.35)] !px-4 !text-[var(--color-status-error)]"
                onClick={() => setRefresh((v) => v + 1)}
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Tải lại
              </button>
            </div>
          )}

          {!list && !listError && (
            <div className="bank-paper-sheet flex min-h-[240px] flex-col items-center justify-center p-8 text-center">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-[var(--color-border-medium)] bg-[var(--color-surface-muted)]">
                <Layers className="h-5 w-5 text-[var(--color-caramel)]" aria-hidden="true" />
              </div>
              <p role="status" className="mt-3 text-base font-bold text-[var(--color-heading)]">
                Đang tải Ngân hàng đề…
              </p>
            </div>
          )}

          {list && (
            <section aria-label="Các bộ đề" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border-subtle)] pb-2.5 text-xs font-semibold text-[var(--color-text-secondary)]">
                <span className="uppercase tracking-wider text-[var(--color-caramel)]">Danh mục bộ đề</span>
                <span className="font-mono tabular-nums">
                  Hiển thị {list.items.length} / {list.total} bộ đề
                </span>
              </div>

              {list.items.length === 0 ? (
                <div className="bank-paper-sheet flex flex-col items-center justify-center p-10 text-center">
                  <div className="inline-flex h-14 w-14 items-center justify-center rounded-full border border-[var(--color-border-medium)] bg-[var(--color-surface-muted)]">
                    <BookOpen className="h-6 w-6 text-[var(--color-caramel)]" aria-hidden="true" />
                  </div>
                  <p role="status" className="mt-4 text-base font-semibold text-[var(--color-heading)]">
                    {params.size ? 'Không có bộ đề phù hợp.' : 'Chưa có bộ đề đã phê duyệt.'}
                    {!params.size && (
                      <>
                        {' '}
                        <Link to="/dashboard" className="font-bold text-[var(--color-link)] underline underline-offset-4 hover:text-[var(--color-link-hover)]">
                          Về Tổng quan
                        </Link>
                      </>
                    )}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {list.items.map((item) => (
                    <article
                      key={item.bank_item_id}
                      className="bank-ledger-row grid grid-cols-1 items-center gap-4 md:grid-cols-[76px_minmax(0,1fr)_auto]"
                    >
                      <div className="hidden md:flex md:justify-center" aria-hidden="true">
                        <div className="bank-count-tile">
                          <span className="font-mono text-base font-extrabold leading-none tabular-nums text-[var(--color-espresso)]">
                            {item.version_count}
                          </span>
                          <span className="mt-1 text-[10px] font-bold uppercase tracking-wider text-[var(--color-caramel)]">
                            mã đề
                          </span>
                        </div>
                      </div>

                      <div className="min-w-0 space-y-2 pl-2 md:pl-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex h-6 items-center rounded-full bg-[var(--color-espresso)] px-2.5 font-mono text-[11px] font-bold tabular-nums text-[var(--color-honey-gold)] md:hidden">
                            {item.version_count} mã đề
                          </span>
                          <time className="inline-flex items-center gap-1.5 font-mono text-xs font-medium tabular-nums text-[var(--color-text-secondary)]">
                            <Calendar className="h-3.5 w-3.5 text-[var(--color-caramel)]" aria-hidden="true" />
                            {new Date(item.created_at).toLocaleDateString('vi-VN')}
                          </time>
                          {item.metadata?.grade && (
                            <span className="bank-chip">Khối {item.metadata.grade}</span>
                          )}
                          {item.metadata?.school && (
                            <span className="bank-chip">{item.metadata.school}</span>
                          )}
                          {item.metadata?.exam_type && (
                            <span className="bank-chip">{item.metadata.exam_type}</span>
                          )}
                        </div>

                        <h2 className="min-w-0 max-w-full text-lg font-bold leading-snug text-[var(--color-heading)] sm:text-[19px]">
                          <button
                            type="button"
                            className="max-w-full break-words [overflow-wrap:anywhere] text-left font-bold text-[var(--color-heading)] underline-offset-4 transition-colors hover:text-[var(--color-walnut)] hover:underline"
                            onClick={() => openItemDetail(item.bank_item_id)}
                          >
                            {item.display_name}
                          </button>
                        </h2>

                        {item.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {item.tags.map((tag) => (
                              <span key={tag} className="bank-tag-pill">
                                <Tag className="h-2.5 w-2.5 text-[var(--color-caramel)]" aria-hidden="true" />
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center justify-end md:justify-center">
                        <button
                          type="button"
                          aria-label={`Xem chi tiết ${item.display_name}`}
                          title="Xem chi tiết bộ đề"
                          data-testid={`bank-item-arrow-${item.bank_item_id}`}
                          onClick={() => openItemDetail(item.bank_item_id)}
                          className="bank-row-arrow"
                        >
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}

              <ListPagination
                page={list.page}
                totalPages={totalPages}
                total={list.total}
                unit="bộ"
                label="Phân trang Ngân hàng đề"
                onPageChange={(next) => setFilters({ ...filters, page: next })}
              />
            </section>
          )}
        </div>
      </div>
    </main>
  );
}

function BankFilterDropdown({
  id,
  label,
  labelClassName,
  value,
  displayLabelOverride,
  options,
  placeholder = 'Tất cả',
  onChange,
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const listboxRef = useRef(null);
  const currentValue = String(value ?? '');
  const allOptions = useMemo(() => [{ value: '', label: placeholder }, ...options], [options, placeholder]);
  const selectedOption = allOptions.find((opt) => opt.value === currentValue);
  const displayLabel = displayLabelOverride ?? (selectedOption ? selectedOption.label : currentValue);

  useEffect(() => {
    if (!open) return undefined;
    function handlePointerDown(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    }
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  function focusOptionAt(index) {
    const items = listboxRef.current?.querySelectorAll('[role="option"]');
    if (!items || items.length === 0) return;
    const bounded = Math.max(0, Math.min(items.length - 1, index));
    items[bounded]?.focus();
  }

  function handleTriggerKeyDown(event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        requestAnimationFrame(() => focusOptionAt(event.key === 'ArrowDown' ? 0 : allOptions.length - 1));
      } else {
        focusOptionAt(event.key === 'ArrowDown' ? 0 : allOptions.length - 1);
      }
    }
  }

  function handleOptionKeyDown(event, index) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusOptionAt(index + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (index === 0) {
        setOpen(false);
        triggerRef.current?.focus();
      } else {
        focusOptionAt(index - 1);
      }
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusOptionAt(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusOptionAt(allOptions.length - 1);
    }
  }

  return (
    <div ref={containerRef} className={`relative space-y-1 ${open ? 'z-40' : 'z-auto'}`}>
      <label htmlFor={id} className={`block ${labelClassName}`}>
        {label}
      </label>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-listbox`}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className="bank-input relative flex w-full items-center justify-between gap-2 !pr-10 text-left font-medium"
      >
        <span className={`min-w-0 truncate ${currentValue ? 'text-[var(--color-text-primary)]' : 'text-[var(--color-text-secondary)]'}`}>
          {displayLabel}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-text-secondary)] transition-transform duration-150 ${
            open ? 'rotate-180 text-[var(--color-espresso)]' : ''
          }`}
        />
      </button>

      {open && (
        <ul
          ref={listboxRef}
          id={`${id}-listbox`}
          role="listbox"
          aria-label={label}
          className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-64 overflow-y-auto rounded-xl border border-[var(--color-border-medium)] bg-[var(--color-paper)] p-1 shadow-[0_14px_32px_rgba(42,28,18,0.16)]"
        >
          {allOptions.map((option, index) => {
            const selected = option.value === currentValue;
            return (
              <li
                key={option.value || '__all__'}
                role="presentation"
                className={option.dividerBefore ? 'mt-1 border-t border-[var(--color-border-subtle)] pt-1' : undefined}
              >
                <button
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    onChange(option.value);
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                  onKeyDown={(event) => handleOptionKeyDown(event, index)}
                  className={`flex min-h-[38px] w-full items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-left text-sm transition-colors ${
                    selected
                      ? 'border-[var(--color-selection-border)] bg-[var(--color-selection-soft)] font-semibold text-[var(--color-espresso)]'
                      : 'border-transparent font-normal text-[var(--color-text-primary)] hover:bg-[var(--color-surface-muted)]'
                  }`}
                >
                  <span className="min-w-0 truncate">{option.label}</span>
                  {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--color-walnut)]" aria-hidden="true" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function BankDurationFilter({
  id,
  label,
  labelClassName,
  mode,
  value,
  customDraft,
  error,
  onSelectPreset,
  onSelectCustom,
  onCustomDraftChange,
}) {
  const customInputRef = useRef(null);
  const durationOptions = useMemo(
    () => [
      ...BANK_DURATION_PRESETS.map((minutes) => ({ value: String(minutes), label: `${minutes} phút` })),
      { value: CUSTOM_DURATION_VALUE, label: 'Tùy chỉnh', dividerBefore: true },
    ],
    [],
  );

  const validCustom = mode === 'custom' ? validateCustomDuration(customDraft) : null;
  const triggerDisplayLabel = mode === 'custom'
    ? (validCustom.valid ? `Tùy chỉnh · ${validCustom.value} phút` : 'Tùy chỉnh')
    : undefined;

  return (
    <div className="space-y-1.5">
      <BankFilterDropdown
        id={id}
        label={label}
        labelClassName={labelClassName}
        value={mode === 'custom' ? CUSTOM_DURATION_VALUE : String(value ?? '')}
        displayLabelOverride={triggerDisplayLabel}
        options={durationOptions}
        onChange={(selected) => {
          if (selected === CUSTOM_DURATION_VALUE) {
            onSelectCustom();
            setTimeout(() => customInputRef.current?.focus(), 0);
          } else {
            onSelectPreset(selected);
          }
        }}
      />

      {mode === 'custom' && (
        <div>
          <div className="relative">
            <input
              ref={customInputRef}
              id={`${id}-custom-input`}
              type="text"
              inputMode="numeric"
              aria-label="Nhập thời lượng tùy chỉnh (phút)"
              aria-invalid={Boolean(error)}
              aria-describedby={error ? `${id}-custom-error` : undefined}
              value={customDraft}
              placeholder="Nhập số phút (vd: 20, 35, 75)"
              onChange={(event) => onCustomDraftChange(event.target.value)}
              className={`bank-input !pr-14 ${error ? '!border-[var(--color-status-error)] !bg-[var(--color-status-error-bg)]' : ''}`}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-[var(--color-text-secondary)]"
            >
              phút
            </span>
          </div>
          {error && (
            <p id={`${id}-custom-error`} role="alert" className="mt-1 text-xs font-semibold text-[var(--color-status-error)]">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function BankFiltersForm({ applied, knownOptions = EMPTY_KNOWN_OPTIONS, setFilters, onClear }) {
  const initialDuration = String(applied.duration_minutes ?? '').trim();
  const isPresetDuration = BANK_DURATION_PRESETS.some((minutes) => String(minutes) === initialDuration);
  const startsInCustomDuration = Boolean(initialDuration && !isPresetDuration);

  const [form, setForm] = useState(applied);
  const [durationMode, setDurationMode] = useState(startsInCustomDuration ? 'custom' : 'preset');
  const [customDurationDraft, setCustomDurationDraft] = useState(startsInCustomDuration ? initialDuration : '');
  const [durationError, setDurationError] = useState('');
  const [advancedOpen, setAdvancedOpen] = useState(() => Boolean(
    applied.semester
    || applied.academic_year
    || applied.duration_minutes
    || applied.exam_date_from
    || applied.exam_date_to
    || applied.created_from
    || applied.created_to,
  ));

  const schoolOptions = useMemo(
    () => mergeTextFilterOptions(knownOptions.school, ALL_SCHOOL_PRESETS, form.school),
    [knownOptions.school, form.school],
  );
  const examTypeOptions = useMemo(
    () => mergeTextFilterOptions(knownOptions.exam_type, EXAM_TYPE_PRESETS, form.exam_type),
    [knownOptions.exam_type, form.exam_type],
  );
  const academicYearOptions = useMemo(
    () => mergeTextFilterOptions(knownOptions.academic_year, ACADEMIC_YEAR_PRESETS, form.academic_year),
    [knownOptions.academic_year, form.academic_year],
  );

  function handleSelectDurationPreset(nextValue) {
    setDurationMode('preset');
    setDurationError('');
    setForm((prev) => ({ ...prev, duration_minutes: nextValue }));
  }

  function handleSelectDurationCustom() {
    setDurationMode('custom');
    setDurationError('');
    const check = validateCustomDuration(customDurationDraft);
    setForm((prev) => ({ ...prev, duration_minutes: check.valid ? check.value : '' }));
  }

  function handleCustomDurationDraftChange(nextRaw) {
    setCustomDurationDraft(nextRaw);
    const check = validateCustomDuration(nextRaw);
    if (check.valid) {
      setDurationError('');
      setForm((prev) => ({ ...prev, duration_minutes: check.value }));
    } else {
      setDurationError(check.error);
      setForm((prev) => ({ ...prev, duration_minutes: '' }));
    }
  }

  const advancedFilterCount = [
    form.semester,
    form.academic_year,
    form.duration_minutes,
    form.exam_date_from,
    form.exam_date_to,
    form.created_from,
    form.created_to,
  ].filter((val) => String(val ?? '').trim() !== '').length;

  return (
    <form
      className="bank-paper-raised space-y-3.5 p-4 sm:p-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (durationMode === 'custom') {
          const check = validateCustomDuration(customDurationDraft);
          if (!check.valid) {
            setDurationError(check.error);
            return;
          }
          setDurationError('');
          setFilters({ ...form, duration_minutes: check.value, tags: cleanTags(form.tags ?? []), page: 1, page_size: LIST_PAGE_SIZE });
          return;
        }
        setDurationError('');
        setFilters({ ...form, tags: cleanTags(form.tags ?? []), page: 1, page_size: LIST_PAGE_SIZE });
      }}
    >
      <div className="bank-search-row">
        <Search className="h-5 w-5 shrink-0 text-[var(--color-caramel)]" aria-hidden="true" />
        <label className="min-w-0 flex-1">
          <span className="sr-only">Tìm tên, môn, khối hoặc ngày</span>
          <input
            className="bank-search-input"
            type="search"
            value={form.q ?? ''}
            placeholder="Tìm theo tên bộ đề, môn học, trường, khối hoặc ngày…"
            onChange={(event) => setForm({ ...form, q: event.target.value })}
          />
        </label>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1.45fr)_minmax(0,1.25fr)_minmax(0,0.85fr)]">
        <BankFilterDropdown
          id="bank-filter-generation_mode"
          label="Chế độ sinh"
          labelClassName="text-xs font-bold uppercase tracking-wide text-[var(--color-text-secondary)]"
          value={form.generation_mode ?? ''}
          options={GENERATION_MODE_OPTIONS}
          onChange={(generation_mode) => setForm({ ...form, generation_mode })}
        />

        <BankFilterDropdown
          id="bank-filter-school"
          label="Trường"
          labelClassName="text-xs font-bold uppercase tracking-wide text-[var(--color-text-secondary)]"
          value={form.school ?? ''}
          options={schoolOptions}
          onChange={(school) => setForm({ ...form, school })}
        />

        <BankFilterDropdown
          id="bank-filter-exam_type"
          label="Loại bài thi"
          labelClassName="text-xs font-bold uppercase tracking-wide text-[var(--color-text-secondary)]"
          value={form.exam_type ?? ''}
          options={examTypeOptions}
          onChange={(exam_type) => setForm({ ...form, exam_type })}
        />

        <BankFilterDropdown
          id="bank-filter-grade"
          label="Khối"
          labelClassName="text-xs font-bold uppercase tracking-wide text-[var(--color-text-secondary)]"
          value={form.grade ?? ''}
          options={ALL_GRADE_OPTIONS}
          onChange={(grade) => setForm({ ...form, grade })}
        />
      </div>

      <details
        open={advancedOpen}
        onToggle={(event) => setAdvancedOpen(event.currentTarget.open)}
        className="bank-advanced-box"
      >
        <summary className="flex cursor-pointer items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--color-espresso)]">
          <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--color-caramel)]" aria-hidden="true" />
          <span>Bộ lọc nâng cao &amp; mốc thời gian</span>
          {advancedFilterCount > 0 && (
            <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[var(--color-selection-soft)] px-1.5 font-mono text-[11px] font-bold tabular-nums text-[var(--color-walnut)]">
              {advancedFilterCount}
            </span>
          )}
        </summary>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <BankFilterDropdown
            id="bank-filter-semester"
            label="Học kỳ"
            labelClassName="text-xs font-semibold text-[var(--color-text-secondary)]"
            value={form.semester ?? ''}
            options={SEMESTER_OPTIONS}
            onChange={(semester) => setForm({ ...form, semester })}
          />

          <BankFilterDropdown
            id="bank-filter-academic_year"
            label="Năm học (YYYY-YYYY)"
            labelClassName="text-xs font-semibold text-[var(--color-text-secondary)]"
            value={form.academic_year ?? ''}
            options={academicYearOptions}
            onChange={(academic_year) => setForm({ ...form, academic_year })}
          />

          <BankDurationFilter
            id="bank-filter-duration_minutes"
            label="Thời lượng (phút)"
            labelClassName="text-xs font-semibold text-[var(--color-text-secondary)]"
            mode={durationMode}
            value={form.duration_minutes ?? ''}
            customDraft={customDurationDraft}
            error={durationError}
            onSelectPreset={handleSelectDurationPreset}
            onSelectCustom={handleSelectDurationCustom}
            onCustomDraftChange={handleCustomDurationDraftChange}
          />

          {dateFields.map(([key, label, type]) => (
            <label key={key} className="block space-y-1 text-xs font-semibold text-[var(--color-text-secondary)]">
              <span>{label}</span>
              <input
                className="bank-input"
                type={type}
                value={form[key] ?? ''}
                onChange={(event) => setForm({ ...form, [key]: event.target.value })}
              />
            </label>
          ))}
        </div>
      </details>

      <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--color-border-subtle)] pt-3.5">
        <button
          type="button"
          className="bank-btn-secondary w-full sm:w-auto"
          onClick={() => {
            setForm({});
            setDurationMode('preset');
            setCustomDurationDraft('');
            setDurationError('');
            onClear();
          }}
        >
          Xóa bộ lọc
        </button>
        <button type="submit" className="bank-btn-primary w-full !px-6 sm:w-auto">
          Áp dụng bộ lọc
        </button>
      </div>
    </form>
  );
}

function BankDetailPage({ bankId, client, makeKey, accountScope, storage, gradingEnabled, exportEnabled, resolveBankPath, resolveExportPath }) {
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
    <main className="paper-ui bank-route min-h-full pb-12 [overflow-wrap:anywhere]">
      <div className="mx-auto max-w-[1200px] space-y-5 px-5 pt-7 sm:px-8 sm:pt-9">
        <div>
          <h1 className="bank-eyebrow">Chi tiết bộ đề</h1>
        </div>

        {read.error && (
          <p role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[rgba(175,73,58,0.3)] bg-[var(--color-status-error-bg)] p-4 text-sm font-medium text-[var(--color-status-error)]">
            <span>{read.error}</span>
            <button className="bank-btn-secondary !min-h-[38px] !border-[rgba(175,73,58,0.35)] !px-4 !text-[var(--color-status-error)]" onClick={reload}>
              Tải lại chi tiết
            </button>
          </p>
        )}

        {!read.detail && !read.error && (
          <div className="bank-paper-sheet flex min-h-[220px] items-center justify-center p-8 text-center">
            <p role="status" className="text-base font-semibold text-[var(--color-heading)]">
              Đang tải bộ đề…
            </p>
          </div>
        )}

        {read.detail && (
          <BankDetail
            detail={read.detail}
            {...{ client, makeKey, navigate, accountScope, storage, gradingEnabled, exportEnabled, reload, resolveBankPath, resolveExportPath }}
            bankSearch={state?.bankSearch}
          />
        )}
      </div>
    </main>
  );
}

function BankDetail({ detail, client, makeKey, navigate, reload, accountScope, storage, gradingEnabled, exportEnabled, bankSearch, resolveBankPath, resolveExportPath }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [exportNotice, setExportNotice] = useState('');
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
  const metadataEntries = Object.entries(detail.metadata ?? {});
  const populatedMetadata = metadataEntries.filter(([, value]) => value != null && String(value).trim() !== '');
  const hasMissingMetadata = populatedMetadata.length < metadataEntries.length;

  return (
    <div className="space-y-6">
      <div className="bank-paper-raised p-6 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--color-border-subtle)] pb-4">
          <div className="min-w-0 flex-1">
            <h2
              ref={heading}
              tabIndex={-1}
              className="break-words [overflow-wrap:anywhere] text-[24px] font-extrabold leading-tight tracking-[-0.02em] text-[var(--color-heading)] focus:outline-none sm:text-[30px]"
            >
              {detail.display_name}
            </h2>
            <p className="mt-1.5 font-mono text-xs tabular-nums text-[var(--color-text-secondary)]">
              {new Date(detail.created_at).toLocaleString('vi-VN')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {detail.tags.length > 0 && (
              <p className="rounded-full border border-[var(--color-border-medium)] bg-[var(--color-surface-muted)] px-3.5 py-1 text-xs font-semibold text-[var(--color-espresso)]">
                Thẻ: {detail.tags.join(', ')}
              </p>
            )}
            {exportEnabled && (
              <button
                type="button"
                data-testid="bank-detail-export-btn"
                disabled={signingOut || busy}
                onClick={() => {
                  const target = resolveBankExportTarget(detail, viewSource);
                  if (!target.valid) {
                    setExportNotice(target.reason);
                    return;
                  }
                  setExportNotice('');
                  navigate(resolveExportPath(target.sessionId), {
                    state: {
                      bankItemId: detail.bank_item_id,
                      bankSearch,
                      returnPath: resolveBankPath(detail.bank_item_id),
                    },
                  });
                }}
                className="bank-btn-espresso !min-h-[42px] !px-5 text-sm"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Xuất tài liệu</span>
              </button>
            )}
          </div>
        </div>

        {exportNotice && (
          <p
            role="alert"
            data-testid="bank-detail-export-error"
            className="mt-3 rounded-xl border border-[rgba(175,73,58,0.3)] bg-[var(--color-status-error-bg)] px-3.5 py-2.5 text-xs font-semibold text-[var(--color-status-error)]"
          >
            {exportNotice}
          </p>
        )}

        {populatedMetadata.length === 0 ? (
          <p
            data-testid="bank-empty-metadata"
            className="mt-4 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-4 py-3 text-xs leading-relaxed text-[var(--color-text-secondary)]"
          >
            Một số thông tin bộ đề chưa được điền (môn, khối, kỳ thi, trường…). Bạn có thể{' '}
            <Link
              to="/settings"
              className="font-semibold text-[var(--color-link)] underline underline-offset-2 hover:text-[var(--color-link-hover)]"
            >
              thiết lập mặc định trong Cài đặt tài khoản
            </Link>{' '}
            hoặc bổ sung khi tạo và phê duyệt lượt mới.
          </p>
        ) : (
          <>
            <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
              {populatedMetadata.map(([key, value]) => (
                <div key={key} className="break-words border-t border-[var(--color-border-subtle)] pt-2.5">
                  <dt className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-caramel)]">{metadataLabels[key] ?? key}</dt>
                  <dd className="mt-0.5 text-sm font-semibold text-[var(--color-heading)]">{value}</dd>
                </div>
              ))}
            </dl>
            {hasMissingMetadata && (
              <p className="mt-3 text-xs text-[var(--color-text-secondary)]">
                Một số thông tin khác chưa được điền. Bạn có thể{' '}
                <Link
                  to="/settings"
                  className="font-semibold text-[var(--color-link)] underline underline-offset-2 hover:text-[var(--color-link-hover)]"
                >
                  thiết lập mặc định trong Cài đặt tài khoản
                </Link>{' '}
                hoặc bổ sung khi tạo và phê duyệt lượt mới.
              </p>
            )}
          </>
        )}
      </div>

      {/* 2-Column Body: Timeline Folios + Reader | Sticky Reuse Console */}
      <div className="grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_336px]">
        <div className="min-w-0 space-y-6">
          <div className="space-y-3">
            <h3 className="text-xl font-extrabold text-[var(--color-heading)]">Các lượt đã lưu</h3>
            <div className="bank-timeline space-y-3">
              {rounds.map(({ session_id: sessionId, round_number: number, created_at: created, versions }) => {
                const firstVersion = detail.versions.find((version) => version.session_id === sessionId);
                return (
                  <section
                    key={sessionId}
                    className="bank-paper-sheet bank-timeline-card space-y-2.5 p-4 sm:p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-bold text-[var(--color-heading)]">Lượt tạo đề {number}</h4>
                      <time dateTime={created} className="font-mono text-xs tabular-nums text-[var(--color-text-secondary)]">
                        {new Date(created).toLocaleString('vi-VN')}
                      </time>
                    </div>
                    <p className="text-sm text-[var(--color-text-secondary)]">
                      <span className="font-semibold text-[var(--color-espresso)]">{versions.length} mã đề</span>
                      {versions.length > 0 && ` — ${versions.map(({ code, question_count: count }) => `${code} (${count} câu)`).join(', ')}`}
                    </p>
                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      {firstVersion ? (
                        <a
                          className="bank-btn-ghost !min-h-[38px] !px-3 text-xs font-bold underline underline-offset-4"
                          href="#noi-dung-bo-de"
                          onClick={() => setViewSource(firstVersion.version_id)}
                        >
                          Xem lại
                        </a>
                      ) : (
                        <span className="text-xs italic text-[var(--color-text-secondary)]">Chưa có mã đề để xem</span>
                      )}
                      {exportEnabled && (
                        <Link
                          className="bank-btn-secondary !min-h-[38px] !px-4 text-xs"
                          to={resolveExportPath(sessionId)}
                          state={{
                            bankItemId: detail.bank_item_id,
                            bankSearch,
                            returnPath: resolveBankPath(detail.bank_item_id),
                          }}
                        >
                          Xuất bộ đề
                        </Link>
                      )}
                      {gradingEnabled && (
                        <Link
                          className="bank-btn-espresso !min-h-[38px] !px-4 text-xs"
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
              <h3 id="noi-dung-bo-de" className="text-xl font-extrabold text-[var(--color-heading)]">
                Nội dung bộ đề
              </h3>
              <label className="block space-y-1 text-xs font-bold uppercase tracking-wide text-[var(--color-text-secondary)] sm:w-64">
                <span>Mã đề cần xem</span>
                <select className="bank-input" value={viewSource} onChange={(e) => setViewSource(e.target.value)}>
                  <option value="original">Đề gốc</option>
                  {versionOptions}
                </select>
              </label>
            </div>

            <div
              className="bank-paper-sheet divide-y divide-[var(--color-border-subtle)] p-6 sm:p-7 [&_.katex-display]:overflow-x-auto"
              aria-label="Nội dung nguồn"
            >
              {viewed?.questions.map((q) => (
                <article key={q.question_no} className="break-words py-6 first:pt-0 last:pb-0">
                  <div className="mb-2.5 flex items-center gap-2.5">
                    <span className="inline-flex h-7 items-center rounded-full bg-[var(--color-espresso)] px-3 font-mono text-xs font-bold tabular-nums text-[var(--color-honey-gold)]">
                      Câu {q.question_no}
                    </span>
                    <h4 className="sr-only font-bold">Câu {q.question_no}</h4>
                  </div>
                  <div className="text-base leading-relaxed text-[var(--color-heading)]">
                    <MathRenderer content={q.content} />
                  </div>
                  <div className="mt-3.5 grid gap-2 sm:grid-cols-2">
                    {optionEntries(q.options).map(([key, value]) => {
                      const isCorrect = Boolean(
                        q.correct_key
                        && String(q.correct_key).trim().toUpperCase() === String(key).trim().toUpperCase(),
                      );
                      return (
                        <div key={key} className={`bank-option ${isCorrect ? 'bank-option-correct' : ''}`}>
                          <span className="shrink-0 font-bold text-[var(--color-espresso)]">{key}. </span>
                          <div className="min-w-0 flex-1">
                            <MathRenderer inline content={value} />
                          </div>
                          {isCorrect && (
                            <span className="ml-auto shrink-0 rounded-full bg-white/85 px-2 py-0.5 text-[11px] font-bold text-[var(--color-status-success)]">
                              Đáp án
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-3.5 space-y-1.5 rounded-xl border border-[rgba(50,101,79,0.22)] bg-[var(--color-paper)] px-4 py-3 text-sm">
                    <p className="font-bold text-[var(--color-status-success)]">Đáp án: {q.correct_key ?? 'Chưa có'}</p>
                    <div className="text-[var(--color-text-primary)]">
                      <span className="mb-1 block font-semibold text-[var(--color-text-secondary)]">Lời giải:</span>
                      <MathRenderer content={q.solution_md ?? 'Chưa có lời giải'} />
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>

        {/* Sticky Reuse Console (no <form> tag per BankPage test contract) */}
        <aside className="bank-paper-raised space-y-4 p-5 sm:p-6 lg:sticky lg:top-24">
          <div className="flex items-center justify-between border-b border-[var(--color-border-subtle)] pb-3">
            <h3 className="text-lg font-extrabold text-[var(--color-heading)]">Tái sử dụng bộ đề</h3>
            <Sparkles className="h-4 w-4 text-[var(--color-caramel)]" aria-hidden="true" />
          </div>

          <label className="block space-y-1 text-xs font-bold uppercase tracking-wide text-[var(--color-text-secondary)]">
            <span>Nguồn tái sử dụng</span>
            <select
              className="bank-input"
              disabled={busy || !!reuseAttempt.current}
              value={source}
              onChange={(e) => setSource(e.target.value)}
            >
              <option value="original">Đề gốc</option>
              {versionOptions}
              {source !== 'original' && !chosen && <option value={source}>Nguồn của yêu cầu đang kiểm tra</option>}
            </select>
          </label>

          <label className="block space-y-1 text-xs font-bold uppercase tracking-wide text-[var(--color-text-secondary)]">
            <span>Chế độ lượt mới</span>
            <select
              className="bank-input"
              value={mode}
              disabled={busy || !!reuseAttempt.current}
              onChange={(e) => setMode(e.target.value)}
            >
              <option value="ai_generation">Tạo đề tương đương</option>
              <option value="shuffle_only">Chỉ xáo trộn đề</option>
            </select>
          </label>

          {savedAttempt.error && (
            <p role="alert" className="rounded-xl border border-[rgba(175,73,58,0.3)] bg-[var(--color-status-error-bg)] p-3 text-xs font-medium text-[var(--color-status-error)]">
              Không đọc được yêu cầu tái sử dụng đề đã lưu. Hãy kiểm tra Tổng quan trước khi tiếp tục; chưa gửi yêu cầu mới.
            </p>
          )}

          <button
            className="bank-btn-primary w-full text-center"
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
            <div className="space-y-2.5 rounded-2xl border border-[rgba(166,107,50,0.34)] bg-[var(--color-status-warning-bg)] p-3.5 text-xs leading-relaxed text-[var(--color-espresso)]">
              <p>
                Giữ nguyên yêu cầu khi kiểm tra lại để tránh tạo trùng. Nguồn:{' '}
                {reuseAttempt.current.body.source_type === 'original' ? 'đề gốc' : reuseAttempt.current.body.source_version_id};{' '}
                chế độ: {reuseAttempt.current.body.generation_mode === 'ai_generation' ? 'tạo đề tương đương' : 'chỉ xáo trộn đề'}.
                Hãy kiểm tra Tổng quan trước khi tạo từ tab khác.
              </p>
              <button className="bank-btn-secondary w-full" disabled={signingOut || busy} onClick={reload}>
                Đọc lại bộ đề để xác minh
              </button>
            </div>
          )}

          {error && (
            <p role="alert" className="rounded-xl border border-[rgba(175,73,58,0.3)] bg-[var(--color-status-error-bg)] p-3 text-xs font-medium text-[var(--color-status-error)]">
              {error}
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
