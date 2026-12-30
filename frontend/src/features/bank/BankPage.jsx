import { isSignOutPending, registerBeforeSignOut, useAuthStore } from '../auth/authStore.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, BookOpen, Calendar, Check, ChevronDown, Download, Layers, RefreshCw, Search, SlidersHorizontal, Sparkles, Tag } from 'lucide-react';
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
import TrueFalseStatements from '../../components/TrueFalseStatements.jsx';
import { displayKey, optionValues, questionNames, questionType } from '../../services/questionTypes.js';
import { reuseAttemptStore } from './reuseAttemptStore.js';
import { reuseModeIntent } from './reuseModeIntent.js';
import S07ApprovalSeal from '../stage3-preview/S07ApprovalSeal.jsx';
import BankBookshelf, { BankBookshelfEmpty, BankBookshelfSkeleton } from './BankBookshelf.jsx';
import BankDossierOpenOverlay from './BankDossierOpenOverlay.jsx';
import BankMiniPaperFan from './BankMiniPaperFan.jsx';
import BankReuseDiagram from './BankReuseDiagram.jsx';
import {
  BANK_SHELF_PAGE_SIZE,
  resolveBinderAppearance,
  summarizeActiveFilters,
} from './bankShelfModel.js';
import ListPagination from '../../components/ListPagination.jsx';
import '../../styles/bank.css';

export const BANK_DOSSIER_NAVIGATE_MS = 340;
export const BANK_DOSSIER_TOTAL_MS = 600;

const consumedDossierTokens = new Set();

function nowMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
}

function markDossierTokenConsumed(token) {
  if (!token) return;
  consumedDossierTokens.add(token);
  if (consumedDossierTokens.size > 24) {
    const oldest = consumedDossierTokens.values().next().value;
    if (oldest) consumedDossierTokens.delete(oldest);
  }
}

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
  { value: 'ai_generation', label: 'Tạo đề tương đương' },
  { value: 'shuffle_only', label: 'Chỉ xáo trộn' },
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
  const navigate = useNavigate();
  const [openingDossier, setOpeningDossier] = useState(null);
  const openingTimerRef = useRef(0);
  const finishTimerRef = useRef(0);

  const cancelOpeningDossier = useCallback(() => {
    if (openingTimerRef.current) {
      clearTimeout(openingTimerRef.current);
      openingTimerRef.current = 0;
    }
    if (finishTimerRef.current) {
      clearTimeout(finishTimerRef.current);
      finishTimerRef.current = 0;
    }
    setOpeningDossier(null);
  }, []);

  useEffect(() => {
    if (signingOut) cancelOpeningDossier();
  }, [signingOut, cancelOpeningDossier]);

  useEffect(() => () => {
    if (openingTimerRef.current) clearTimeout(openingTimerRef.current);
    if (finishTimerRef.current) clearTimeout(finishTimerRef.current);
  }, []);

  const handleOpenFromShelf = useCallback(({ item, originRect, targetPath, bankSearch }) => {
    const canAnimate = !prefersReducedMotion()
      && Boolean(item)
      && Boolean(originRect && originRect.width > 0 && originRect.height > 0)
      && typeof document !== 'undefined'
      && Boolean(document.body);

    if (!canAnimate) {
      navigate(targetPath, { state: { bankSearch } });
      return;
    }

    if (openingDossier || openingTimerRef.current) return;

    const appearance = resolveBinderAppearance(item);
    const startedAt = nowMs();
    const token = `${item.bank_item_id}:${startedAt}`;
    const dossierPayload = {
      token,
      bankItemId: item.bank_item_id,
      displayName: item.display_name,
      versionCount: item.version_count,
      tone: appearance.tone,
      originRect,
      startedAt,
      totalMs: BANK_DOSSIER_TOTAL_MS,
    };

    setOpeningDossier(dossierPayload);
    openingTimerRef.current = setTimeout(() => {
      openingTimerRef.current = 0;
      navigate(targetPath, {
        state: {
          bankSearch,
          bankDossierOpen: dossierPayload,
        },
      });
    }, BANK_DOSSIER_NAVIGATE_MS);

    finishTimerRef.current = setTimeout(() => {
      finishTimerRef.current = 0;
      setOpeningDossier(null);
    }, BANK_DOSSIER_TOTAL_MS);
  }, [navigate, openingDossier]);

  let content;
  if (bankItemId) {
    content = (
      <BankDetailPage
        key={bankItemId}
        {...{ bankId: bankItemId, client, makeKey, accountScope, storage, gradingEnabled, exportEnabled, resolveBankPath, resolveExportPath }}
        hasParentOverlay={Boolean(openingDossier)}
      />
    );
  } else if (signingOut && params.has('bank_item_id')) {
    content = null;
  } else if (params.has('bank_item_id')) {
    content = <Navigate to={resolveBankPath(params.get('bank_item_id'))} replace />;
  } else {
    content = (
      <BankList
        client={client}
        resolveBankPath={resolveBankPath}
        onOpenFromShelf={handleOpenFromShelf}
      />
    );
  }

  return (
    <>
      {content}
      <BankDossierOpenOverlay
        key={openingDossier?.token ?? 'idle'}
        dossier={openingDossier}
        onDone={cancelOpeningDossier}
      />
    </>
  );
}

function BankList({ client, resolveBankPath, onOpenFromShelf }) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const filterKey = JSON.stringify({
    ...Object.fromEntries(allFields.filter(([key]) => params.has(key)).map(([key]) => [key, params.get(key)])),
    generation_mode: params.get('generation_mode') || '',
    tags: params.getAll('tags'),
  });
  const applied = useMemo(() => JSON.parse(filterKey), [filterKey]);
  const page = Math.max(1, Math.min(1000000, Number.parseInt(params.get('page'), 10) || 1));
  const filters = useMemo(() => ({ ...applied, page, page_size: BANK_SHELF_PAGE_SIZE }), [applied, page]);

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
  const [viewMode, setViewMode] = useState('shelf');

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
  const openListItemDetail = (bankItemId) => navigate(
    resolveBankPath(bankItemId),
    { state: { bankSearch: params.toString() } },
  );
  const openShelfItemDetail = (bankItemId, originRect) => {
    const targetItem = list?.items?.find((entry) => entry.bank_item_id === bankItemId) ?? null;
    if (!onOpenFromShelf) {
      openListItemDetail(bankItemId);
      return;
    }
    onOpenFromShelf({
      item: targetItem,
      originRect,
      targetPath: resolveBankPath(bankItemId),
      bankSearch: params.toString(),
    });
  };

  return (
    <main className="paper-ui bank-route min-h-full pb-20 [overflow-wrap:anywhere]">
      <div className="mx-auto max-w-[1160px] space-y-6 px-5 pt-7 sm:px-8 sm:pt-9">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <h1 className="text-[30px] font-extrabold leading-[1.12] tracking-[-0.025em] text-[var(--atelier-ink-strong)] sm:text-[38px]">
              Ngân hàng đề
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--atelier-ink-muted)] sm:text-[15px]">
              Tìm, xem lại các bộ đề đã phê duyệt và tạo lượt mới khi cần.
            </p>
          </div>

          <div className="bank-header-meta self-start sm:self-auto">
            <div className="atelier-mirror-medallion bank-index-medallion">
              <svg viewBox="0 0 36 36" className="h-9 w-9 shrink-0" aria-hidden="true">
                <rect x="4" y="6" width="11" height="24" rx="2" fill="var(--atelier-paper-raised)" stroke="var(--atelier-ink-emphasis)" strokeOpacity="0.6" strokeWidth="1.2" />
                <line x1="6.5" y1="12" x2="12.5" y2="12" stroke="var(--atelier-ink-emphasis)" strokeOpacity="0.45" strokeWidth="1.1" strokeLinecap="round" />
                <line x1="6.5" y1="16" x2="11.5" y2="16" stroke="var(--atelier-ink-emphasis)" strokeOpacity="0.35" strokeWidth="1.1" strokeLinecap="round" />
                <line x1="18" y1="3" x2="18" y2="33" stroke="var(--atelier-ink-emphasis)" strokeWidth="1.5" strokeDasharray="2.5 2" />
                <rect x="21" y="6" width="11" height="24" rx="2" fill="var(--atelier-selection-soft)" stroke="var(--atelier-ink-emphasis)" strokeOpacity="0.85" strokeWidth="1.2" />
                <line x1="23.5" y1="12" x2="29.5" y2="12" stroke="var(--atelier-ink-emphasis)" strokeOpacity="0.7" strokeWidth="1.1" strokeLinecap="round" />
                <line x1="24.5" y1="16" x2="29.5" y2="16" stroke="var(--atelier-ink-emphasis)" strokeOpacity="0.5" strokeWidth="1.1" strokeLinecap="round" />
              </svg>
              <span className="bank-index-medallion-count">
                {list ? list.total : '—'}
              </span>
              <div className="text-xs leading-tight text-[var(--atelier-ink-muted)]">
                <p className="font-bold uppercase tracking-wider text-[var(--atelier-ink-emphasis)]">Bộ đề đã lưu</p>
                <p className="font-mono tabular-nums">
                  {list ? `Trang ${list.page}/${totalPages}` : 'Đang tải…'}
                </p>
              </div>
            </div>

            <div className="bank-view-toggle" role="group" aria-label="Chế độ hiển thị Ngân hàng đề">
              <button
                type="button"
                data-testid="bank-view-shelf"
                aria-pressed={viewMode === 'shelf'}
                onClick={() => setViewMode('shelf')}
                className={`bank-view-toggle-btn${viewMode === 'shelf' ? ' is-active' : ''}`}
              >
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Kệ hồ sơ</span>
              </button>
              <button
                type="button"
                data-testid="bank-view-list"
                aria-pressed={viewMode === 'list'}
                onClick={() => setViewMode('list')}
                className={`bank-view-toggle-btn${viewMode === 'list' ? ' is-active' : ''}`}
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Danh mục</span>
              </button>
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

        {listError && (
          <div
            role="alert"
            className="atelier-inset atelier-inset--danger flex flex-wrap items-center justify-between gap-3 rounded-[18px] p-4 text-sm font-medium"
          >
            <span>{listError}</span>
            <button
              className="atelier-btn atelier-btn--danger-soft !min-h-[38px] !px-4"
              onClick={() => setRefresh((v) => v + 1)}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Tải lại
            </button>
          </div>
        )}
      </div>

      <div className="mt-6 space-y-4">
        {!list && !listError && (
          viewMode === 'shelf' ? (
            <BankBookshelfSkeleton />
          ) : (
            <div className="mx-auto max-w-[1160px] px-5 sm:px-8">
              <div className="atelier-sheet flex min-h-[240px] flex-col items-center justify-center p-8 text-center">
                <div className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-[var(--atelier-seam-medium)] bg-[var(--atelier-canvas-band)]">
                  <Layers className="h-5 w-5 text-[var(--atelier-selection-accent)]" aria-hidden="true" />
                </div>
                <p role="status" className="mt-3 text-base font-bold text-[var(--atelier-ink-strong)]">
                  Đang tải Ngân hàng đề…
                </p>
              </div>
            </div>
          )
        )}

        {list && (
          <section aria-label="Các bộ đề" className="space-y-4">
            <div className="mx-auto max-w-[1160px] px-5 sm:px-8">
              <div className="flex flex-wrap items-center justify-end gap-2 border-b border-[var(--atelier-seam)] pb-2.5 text-xs font-semibold text-[var(--atelier-ink-muted)]">
                <span className="font-mono tabular-nums">
                  Hiển thị {list.items.length} / {list.total} bộ đề
                </span>
              </div>
            </div>

            {list.items.length === 0 ? (
              <BankBookshelfEmpty
                hasFilters={Boolean(params.size)}
                onClearFilters={params.size ? () => {
                  setFilters({ page: 1 });
                  setRefresh((value) => value + 1);
                } : undefined}
              />
            ) : viewMode === 'shelf' ? (
              <BankBookshelf
                items={list.items}
                onOpenItem={openShelfItemDetail}
                hasPrevPage={list.page > 1}
                hasNextPage={list.page < totalPages}
                onPrevPage={() => setFilters({ ...filters, page: Math.max(1, list.page - 1) })}
                onNextPage={() => setFilters({ ...filters, page: Math.min(totalPages, list.page + 1) })}
              />
            ) : (
              <div className="mx-auto max-w-[1160px] px-5 sm:px-8">
                <div className="space-y-3" data-testid="bank-list-view">
                  {list.items.map((item, index) => {
                    const appearance = resolveBinderAppearance(item, index);
                    return (
                      <article
                        key={item.bank_item_id}
                        data-binder-tone={appearance.tone}
                        style={{ '--atelier-row-accent': 'var(--bank-tone-accent)' }}
                        className="atelier-row bank-row-stagger grid grid-cols-1 items-center gap-4 px-5 py-4 md:grid-cols-[88px_minmax(0,1fr)_auto]"
                      >
                        <div className="hidden md:flex md:flex-col md:items-center md:justify-center md:gap-1" aria-hidden="true">
                          <BankMiniPaperFan count={item.version_count} tone={appearance.tone} compact />
                          <span className="font-mono text-[11px] font-bold tabular-nums text-[var(--atelier-structural)]">
                            {item.version_count} mã đề
                          </span>
                        </div>

                        <div className="min-w-0 space-y-2 pl-2 md:pl-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex h-6 items-center rounded-full bg-[var(--atelier-walnut-band)] px-2.5 font-mono text-[11px] font-bold tabular-nums text-[var(--atelier-gold-on-dark)] md:hidden">
                              {item.version_count} mã đề
                            </span>
                            <time className="inline-flex items-center gap-1.5 font-mono text-xs font-medium tabular-nums text-[var(--atelier-ink-muted)]">
                              <Calendar className="h-3.5 w-3.5 text-[var(--atelier-selection-accent)]" aria-hidden="true" />
                              {new Date(item.created_at).toLocaleDateString('vi-VN')}
                            </time>
                            {item.metadata?.grade && (
                              <span className="atelier-chip atelier-chip--neutral">Khối {item.metadata.grade}</span>
                            )}
                            {item.metadata?.school && (
                              <span className="atelier-chip atelier-chip--neutral">{item.metadata.school}</span>
                            )}
                            {item.metadata?.exam_type && (
                              <span className="atelier-chip atelier-chip--neutral">{item.metadata.exam_type}</span>
                            )}
                          </div>

                          <h2 className="min-w-0 max-w-full text-lg font-bold leading-snug text-[var(--atelier-ink-strong)] sm:text-[19px]">
                            <button
                              type="button"
                              className="max-w-full break-words [overflow-wrap:anywhere] text-left font-bold text-[var(--atelier-ink-strong)] underline-offset-4 transition-colors hover:text-[var(--atelier-ink-emphasis)] hover:underline"
                              onClick={() => openListItemDetail(item.bank_item_id)}
                            >
                              {item.display_name}
                            </button>
                          </h2>

                          {item.tags.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {item.tags.map((tag) => (
                                <span key={tag} className="atelier-chip atelier-chip--primary !py-0.5 !text-[11px]">
                                  <Tag className="h-2.5 w-2.5 text-[var(--atelier-selection-accent)]" aria-hidden="true" />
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
                            onClick={() => openListItemDetail(item.bank_item_id)}
                            className="bank-row-arrow"
                          >
                            <ArrowRight className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="mx-auto max-w-[1160px] px-5 sm:px-8">
              <ListPagination
                page={list.page}
                totalPages={totalPages}
                total={list.total}
                unit="bộ"
                label="Phân trang Ngân hàng đề"
                onPageChange={(next) => setFilters({ ...filters, page: next })}
              />
            </div>
          </section>
        )}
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
    <div ref={containerRef} className={`relative space-y-1 ${open ? 'z-30' : 'z-auto'}`}>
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
        className="atelier-input relative flex w-full items-center justify-between gap-2 !pr-10 text-left font-medium"
      >
        <span className={`min-w-0 truncate ${currentValue ? 'text-[var(--atelier-ink)]' : 'text-[var(--atelier-ink-muted)]'}`}>
          {displayLabel}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--atelier-ink-muted)] transition-transform duration-150 ${
            open ? 'rotate-180 text-[var(--atelier-structural)]' : ''
          }`}
        />
      </button>

      {open && (
        <ul
          ref={listboxRef}
          id={`${id}-listbox`}
          role="listbox"
          aria-label={label}
          className="absolute left-0 right-0 top-full z-30 mt-1.5 max-h-64 overflow-y-auto rounded-[12px] border border-[var(--atelier-seam-medium)] bg-[var(--atelier-paper-raised)] p-1 shadow-[var(--atelier-shadow-overlay)]"
        >
          {allOptions.map((option, index) => {
            const selected = option.value === currentValue;
            return (
              <li
                key={option.value || '__all__'}
                role="presentation"
                className={option.dividerBefore ? 'mt-1 border-t border-[var(--atelier-seam-subtle)] pt-1' : undefined}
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
                  className={`flex min-h-[38px] w-full items-center justify-between gap-2 rounded-[12px] border px-3 py-1.5 text-left text-sm transition-colors ${
                    selected
                      ? 'border-[var(--atelier-ink-emphasis)] bg-[var(--atelier-selection-soft)] font-semibold text-[var(--atelier-structural)]'
                      : 'border-transparent font-normal text-[var(--atelier-ink)] hover:bg-[var(--atelier-canvas-band)]'
                  }`}
                >
                  <span className="min-w-0 truncate">{option.label}</span>
                  {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--atelier-ink-emphasis)]" aria-hidden="true" />}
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
    ? (validCustom.valid ? `Tùy chỉnh (${validCustom.value} phút)` : 'Tùy chỉnh')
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
              className={`atelier-input !pr-14 ${error ? '!border-[var(--atelier-danger)] !bg-[var(--atelier-danger-bg)]' : ''}`}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-[var(--atelier-ink-muted)]"
            >
              phút
            </span>
          </div>
          {error && (
            <p id={`${id}-custom-error`} role="alert" className="mt-1 text-xs font-semibold text-[var(--atelier-danger)]">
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

  const activeFilterChips = useMemo(() => summarizeActiveFilters(applied), [applied]);

  return (
    <form
      className="atelier-mirror-console bank-filter-band space-y-3.5"
      onSubmit={(event) => {
        event.preventDefault();
        if (durationMode === 'custom') {
          const check = validateCustomDuration(customDurationDraft);
          if (!check.valid) {
            setDurationError(check.error);
            return;
          }
          setDurationError('');
          setFilters({ ...form, duration_minutes: check.value, tags: cleanTags(form.tags ?? []), page: 1, page_size: BANK_SHELF_PAGE_SIZE });
          return;
        }
        setDurationError('');
        setFilters({ ...form, tags: cleanTags(form.tags ?? []), page: 1, page_size: BANK_SHELF_PAGE_SIZE });
      }}
    >
      <div className="atelier-mirror-eyebrow">
        <span className="atelier-mirror-eyebrow-title">
          <svg viewBox="0 0 16 16" className="atelier-mirror-axis-mark" aria-hidden="true">
            <rect x="1.5" y="2.5" width="4.75" height="11" rx="1" fill="none" stroke="currentColor" strokeWidth="1.2" opacity="0.65" />
            <line x1="8" y1="1" x2="8" y2="15" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2 1.5" />
            <rect x="9.75" y="2.5" width="4.75" height="11" rx="1" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.2" />
          </svg>
          <span>Mục lục lọc hồ sơ</span>
        </span>
        <span className="rounded-full border border-[rgba(140,88,40,0.28)] bg-[rgba(255,253,248,0.82)] px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--atelier-ink-emphasis)]">
          {activeFilterChips.length > 0 ? `${activeFilterChips.length} điều kiện đang bật` : 'Toàn bộ ngân hàng'}
        </span>
      </div>

      <div className="atelier-search-console">
        <Search className="h-5 w-5 shrink-0 text-[var(--atelier-ink-emphasis)]" aria-hidden="true" />
        <label className="min-w-0 flex-1">
          <span className="sr-only">Tìm tên, môn, khối hoặc ngày</span>
          <input
            className="atelier-search-input"
            type="search"
            value={form.q ?? ''}
            placeholder="Tìm theo tên bộ đề, môn học, trường, khối hoặc ngày…"
            onChange={(event) => setForm({ ...form, q: event.target.value })}
          />
        </label>
      </div>

      <div className="atelier-mirror-compartment bank-filter-compartment grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1.45fr)_minmax(0,1.25fr)_minmax(0,0.85fr)]">
        <div className="bank-filter-cell">
          <BankFilterDropdown
            id="bank-filter-generation_mode"
            label="Chế độ sinh"
            labelClassName="text-xs font-bold uppercase tracking-wide text-[var(--atelier-ink-emphasis)]"
            value={form.generation_mode ?? ''}
            options={GENERATION_MODE_OPTIONS}
            onChange={(generation_mode) => setForm({ ...form, generation_mode })}
          />
        </div>

        <div className="bank-filter-cell">
          <BankFilterDropdown
            id="bank-filter-school"
            label="Trường"
            labelClassName="text-xs font-bold uppercase tracking-wide text-[var(--atelier-ink-emphasis)]"
            value={form.school ?? ''}
            options={schoolOptions}
            onChange={(school) => setForm({ ...form, school })}
          />
        </div>

        <div className="bank-filter-cell">
          <BankFilterDropdown
            id="bank-filter-exam_type"
            label="Loại bài thi"
            labelClassName="text-xs font-bold uppercase tracking-wide text-[var(--atelier-ink-emphasis)]"
            value={form.exam_type ?? ''}
            options={examTypeOptions}
            onChange={(exam_type) => setForm({ ...form, exam_type })}
          />
        </div>

        <div className="bank-filter-cell">
          <BankFilterDropdown
            id="bank-filter-grade"
            label="Khối"
            labelClassName="text-xs font-bold uppercase tracking-wide text-[var(--atelier-ink-emphasis)]"
            value={form.grade ?? ''}
            options={ALL_GRADE_OPTIONS}
            onChange={(grade) => setForm({ ...form, grade })}
          />
        </div>
      </div>

      <details
        open={advancedOpen}
        onToggle={(event) => setAdvancedOpen(event.currentTarget.open)}
        className="atelier-inset atelier-inset--neutral border-[rgba(140,88,40,0.22)] bg-[var(--atelier-paper)]"
      >
        <summary className="flex cursor-default items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--atelier-structural)]">
          <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--atelier-ink-emphasis)]" aria-hidden="true" />
          <span>Bộ lọc nâng cao &amp; mốc thời gian</span>
          {advancedFilterCount > 0 && (
            <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[var(--atelier-selection-soft)] px-1.5 font-mono text-[11px] font-bold tabular-nums text-[var(--atelier-ink-emphasis)]">
              {advancedFilterCount}
            </span>
          )}
        </summary>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <BankFilterDropdown
            id="bank-filter-semester"
            label="Học kỳ"
            labelClassName="text-xs font-semibold text-[var(--atelier-ink-muted)]"
            value={form.semester ?? ''}
            options={SEMESTER_OPTIONS}
            onChange={(semester) => setForm({ ...form, semester })}
          />

          <BankFilterDropdown
            id="bank-filter-academic_year"
            label="Năm học (YYYY-YYYY)"
            labelClassName="text-xs font-semibold text-[var(--atelier-ink-muted)]"
            value={form.academic_year ?? ''}
            options={academicYearOptions}
            onChange={(academic_year) => setForm({ ...form, academic_year })}
          />

          <BankDurationFilter
            id="bank-filter-duration_minutes"
            label="Thời lượng (phút)"
            labelClassName="text-xs font-semibold text-[var(--atelier-ink-muted)]"
            mode={durationMode}
            value={form.duration_minutes ?? ''}
            customDraft={customDurationDraft}
            error={durationError}
            onSelectPreset={handleSelectDurationPreset}
            onSelectCustom={handleSelectDurationCustom}
            onCustomDraftChange={handleCustomDurationDraftChange}
          />

          {dateFields.map(([key, label, type]) => (
            <label key={key} className="block space-y-1 text-xs font-semibold text-[var(--atelier-ink-muted)]">
              <span>{label}</span>
              <input
                className="atelier-input"
                type={type}
                value={form[key] ?? ''}
                onChange={(event) => setForm({ ...form, [key]: event.target.value })}
              />
            </label>
          ))}
        </div>
      </details>

      {activeFilterChips.length > 0 && (
        <div className="bank-active-filters" aria-label="Bộ lọc đang áp dụng">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--atelier-ink-muted)]">
            Đang lọc:
          </span>
          {activeFilterChips.map((chip) => (
            <span key={chip.key} className="atelier-chip atelier-chip--primary !py-0.5 !text-[11px]">
              {chip.label}
            </span>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--atelier-seam)] pt-3.5">
        <button
          type="button"
          className="atelier-btn atelier-btn--secondary w-full sm:w-auto"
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
        <button type="submit" className="atelier-btn atelier-btn--primary w-full !px-6 sm:w-auto">
          Áp dụng bộ lọc
        </button>
      </div>
    </form>
  );
}

function BankDetailPage({
  bankId,
  client,
  makeKey,
  accountScope,
  storage,
  gradingEnabled,
  exportEnabled,
  resolveBankPath,
  resolveExportPath,
  hasParentOverlay = false,
}) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const [read, setRead] = useState({});
  const [refresh, setRefresh] = useState(0);
  const signingOut = useAuthStore((authState) => authState.signOutStatus === 'pending');

  const arrivalPayload = state?.bankDossierOpen ?? null;
  const arrivedFromBookOpen = Boolean(arrivalPayload && arrivalPayload.bankItemId === bankId);
  const arrivalToken = arrivedFromBookOpen ? arrivalPayload.token : null;
  const [continuingDossier, setContinuingDossier] = useState(() => {
    if (!arrivedFromBookOpen || hasParentOverlay || prefersReducedMotion()) return null;
    if (arrivalPayload.token && consumedDossierTokens.has(arrivalPayload.token)) return null;
    const elapsed = typeof arrivalPayload.startedAt === 'number'
      ? nowMs() - arrivalPayload.startedAt
      : 0;
    const total = arrivalPayload.totalMs ?? BANK_DOSSIER_TOTAL_MS;
    if (elapsed >= total) return null;
    return arrivalPayload;
  });

  useEffect(() => {
    if (arrivalToken) {
      markDossierTokenConsumed(arrivalToken);
    }
  }, [arrivalToken]);

  useEffect(() => {
    if (signingOut || hasParentOverlay) setContinuingDossier(null);
  }, [hasParentOverlay, signingOut]);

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

  const shellTone = read.detail
    ? resolveBinderAppearance({
      ...read.detail,
      version_count: read.detail.versions?.length ?? 0,
    }).tone
    : (arrivalPayload?.tone || '');
  const backSearch = typeof state?.bankSearch === 'string' && state.bankSearch.trim()
    ? state.bankSearch.trim().replace(/^\?/, '')
    : '';
  const backToShelfPath = backSearch ? `/bank?${backSearch}` : '/bank';

  return (
    <main className="paper-ui bank-route bank-route--detail min-h-full pb-12 [overflow-wrap:anywhere]">
      {!hasParentOverlay && (
        <BankDossierOpenOverlay
          key={continuingDossier?.token ?? 'arrived'}
          dossier={continuingDossier}
          onDone={() => setContinuingDossier(null)}
        />
      )}
      <div className="mx-auto max-w-[1200px] px-5 pt-6 sm:px-8 sm:pt-8">
        <div
          data-binder-tone={shellTone || undefined}
          data-dossier-arrival={arrivedFromBookOpen ? 'book-open' : undefined}
          className={`bank-dossier-folio${arrivedFromBookOpen ? ' bank-detail-enter' : ''}`}
        >
          <div className="bank-dossier-topbar">
            <Link
              to={backToShelfPath}
              data-testid="bank-detail-back-btn"
              className="bank-dossier-back-btn"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Kệ hồ sơ</span>
            </Link>
            <h1 className="bank-eyebrow">Chi tiết bộ đề</h1>
          </div>

          {read.error && (
            <div className="bank-dossier-section">
              <p role="alert" className="atelier-inset atelier-inset--danger flex flex-wrap items-center justify-between gap-3 rounded-[18px] p-4 text-sm font-medium">
                <span>{read.error}</span>
                <button className="atelier-btn atelier-btn--danger-soft !min-h-[38px] !px-4" onClick={reload}>
                  Tải lại chi tiết
                </button>
              </p>
            </div>
          )}

          {!read.detail && !read.error && (
            <div data-testid="bank-dossier-loading-shell" className="bank-dossier-loading-shell bank-dossier-section">
              {arrivalPayload?.displayName ? (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--atelier-seam)] pb-4">
                    <div className="flex min-w-0 flex-1 items-start gap-3.5">
                      <S07ApprovalSeal className="bank-approval-seal mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--atelier-success)]">
                          Đã phê duyệt lưu kho
                        </p>
                        <h2 className="mt-0.5 break-words [overflow-wrap:anywhere] text-[24px] font-extrabold leading-tight tracking-[-0.02em] text-[var(--atelier-ink-strong)] sm:text-[30px]">
                          {arrivalPayload.displayName}
                        </h2>
                        <p className="mt-1.5 font-mono text-xs tabular-nums text-[var(--atelier-ink-muted)]">
                          {arrivalPayload.versionCount ?? 0} mã đề
                        </p>
                      </div>
                    </div>
                    <p role="status" className="atelier-chip atelier-chip--neutral font-semibold text-[var(--atelier-ink-strong)]">
                      Đang tải bộ đề…
                    </p>
                  </div>
                  <div className="mt-6 grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_336px]">
                    <div className="space-y-4">
                      <span className="bank-dossier-skeleton-line" style={{ width: '42%' }} />
                      <span className="bank-dossier-skeleton-line" style={{ width: '88%' }} />
                      <span className="bank-dossier-skeleton-line" style={{ width: '76%' }} />
                      <span className="bank-dossier-skeleton-line" style={{ width: '92%' }} />
                      <span className="bank-dossier-skeleton-line" style={{ width: '64%' }} />
                    </div>
                    <div className="bank-reuse-clip-card space-y-3 p-5" aria-hidden="true">
                      <span className="bank-dossier-skeleton-line" style={{ width: '58%' }} />
                      <span className="bank-dossier-skeleton-line" style={{ width: '100%', height: '38px' }} />
                      <span className="bank-dossier-skeleton-line" style={{ width: '100%', height: '38px' }} />
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--atelier-seam)] pb-4">
                    <div className="min-w-0 flex-1 space-y-2.5">
                      <span className="bank-dossier-skeleton-line" style={{ width: '140px', height: '10px' }} />
                      <span className="bank-dossier-skeleton-line" style={{ width: '62%', height: '24px' }} />
                    </div>
                    <p role="status" className="atelier-chip atelier-chip--neutral font-semibold text-[var(--atelier-ink-strong)]">
                      Đang tải bộ đề…
                    </p>
                  </div>
                  <div className="mt-6 space-y-3.5">
                    <span className="bank-dossier-skeleton-line" style={{ width: '48%' }} />
                    <span className="bank-dossier-skeleton-line" style={{ width: '90%' }} />
                    <span className="bank-dossier-skeleton-line" style={{ width: '74%' }} />
                    <span className="bank-dossier-skeleton-line" style={{ width: '82%' }} />
                  </div>
                </>
              )}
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
  const names = questionNames(viewed?.questions);
  const rounds = detail.rounds ?? [];
  const numberBySession = new Map(rounds.map((round) => [round.session_id, round.round_number]));
  const appearance = resolveBinderAppearance({
    ...detail,
    version_count: detail.versions?.length ?? 0,
  });
  const viewedLabel = viewSource === 'original'
    ? 'Đề gốc'
    : (viewed?.public_version_code ? `Mã đề ${viewed.public_version_code}` : 'Mã đề đã chọn');
  const sourceLabel = source === 'original'
    ? 'Đề gốc'
    : (chosen?.public_version_code ? `Mã đề ${chosen.public_version_code}` : 'Nguồn đang chọn');
  const versionOptions = detail.versions.map((version) => {
    const round = numberBySession.get(version.session_id);
    const label = `Mã đề ${version.public_version_code}`;
    return (
      <option key={version.version_id} value={version.version_id}>
        {round == null ? label : `${label} — Lượt ${round}`}
      </option>
    );
  });
  const metadataEntries = Object.entries(detail.metadata ?? {});
  const populatedMetadata = metadataEntries.filter(([, value]) => value != null && String(value).trim() !== '');
  const hasMissingMetadata = populatedMetadata.length < metadataEntries.length;

  return (
    <div className="bank-dossier-content">
      <div
        data-binder-tone={appearance.tone}
        className="bank-detail-header bank-dossier-section border-b border-[var(--atelier-seam)]"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--atelier-seam)] pb-4">
          <div className="flex min-w-0 flex-1 items-start gap-3.5">
            <S07ApprovalSeal className="bank-approval-seal mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--atelier-success)]">
                Đã phê duyệt lưu kho
              </p>
              <h2
                ref={heading}
                tabIndex={-1}
                className="mt-0.5 break-words [overflow-wrap:anywhere] text-[24px] font-extrabold leading-tight tracking-[-0.02em] text-[var(--atelier-ink-strong)] focus:outline-none sm:text-[30px]"
              >
                {detail.display_name}
              </h2>
              <p className="mt-1.5 font-mono text-xs tabular-nums text-[var(--atelier-ink-muted)]">
                {new Date(detail.created_at).toLocaleString('vi-VN')}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {detail.tags.length > 0 && (
              <p className="atelier-chip atelier-chip--neutral !px-3.5 !py-1 !text-[var(--atelier-structural)]">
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
                className="atelier-btn atelier-btn--structural !min-h-[42px] !px-5 text-sm"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Xuất bộ đề</span>
              </button>
            )}
          </div>
        </div>

        {exportNotice && (
          <p
            role="alert"
            data-testid="bank-detail-export-error"
            className="atelier-inset atelier-inset--danger mt-3 px-3.5 py-2.5 text-xs font-semibold"
          >
            {exportNotice}
          </p>
        )}

        {populatedMetadata.length === 0 ? (
          <p
            data-testid="bank-empty-metadata"
            className="atelier-inset atelier-inset--neutral mt-4 px-4 py-3 text-xs leading-relaxed text-[var(--atelier-ink-muted)]"
          >
            Một số thông tin bộ đề chưa được điền (môn, khối, kỳ thi, trường…). Bạn có thể{' '}
            <Link
              to="/settings"
              className="font-semibold text-[var(--atelier-ink-emphasis)] underline underline-offset-2 hover:text-[var(--atelier-ink-emphasis-hover)]"
            >
              thiết lập mặc định trong Cài đặt tài khoản
            </Link>{' '}
            hoặc bổ sung khi tạo và phê duyệt lượt mới.
          </p>
        ) : (
          <>
            <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
              {populatedMetadata.map(([key, value]) => (
                <div key={key} className="break-words border-t border-[var(--atelier-seam)] pt-2.5">
                  <dt className="text-[11px] font-bold uppercase tracking-wider text-[var(--atelier-selection-accent)]">{metadataLabels[key] ?? key}</dt>
                  <dd className="mt-0.5 text-sm font-semibold text-[var(--atelier-ink-strong)]">{value}</dd>
                </div>
              ))}
            </dl>
            {hasMissingMetadata && (
              <p className="mt-3 text-xs text-[var(--atelier-ink-muted)]">
                Một số thông tin khác chưa được điền. Bạn có thể{' '}
                <Link
                  to="/settings"
                  className="font-semibold text-[var(--atelier-ink-emphasis)] underline underline-offset-2 hover:text-[var(--atelier-ink-emphasis-hover)]"
                >
                  thiết lập mặc định trong Cài đặt tài khoản
                </Link>{' '}
                hoặc bổ sung khi tạo và phê duyệt lượt mới.
              </p>
            )}
          </>
        )}
      </div>

      {/* 2-Column Body: Timeline Folios + Unified Reader | Sticky Reuse Clip Card */}
      <div className="bank-dossier-body grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_336px]">
        <div className="bank-dossier-main min-w-0 space-y-7">
          <div className="space-y-3">
            <h3 className="text-xl font-extrabold text-[var(--atelier-ink-strong)]">Các lượt đã lưu</h3>
            <div className="bank-timeline space-y-3">
              {rounds.map(({ session_id: sessionId, round_number: number, created_at: created, versions }) => {
                const firstVersion = detail.versions.find((version) => version.session_id === sessionId);
                return (
                  <section
                    key={sessionId}
                    className="bank-timeline-card bank-dossier-round space-y-2.5 p-4 sm:p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <BankMiniPaperFan count={versions.length} tone={appearance.tone} compact />
                        <h4 className="font-bold text-[var(--atelier-ink-strong)]">Lượt tạo đề {number}</h4>
                      </div>
                      <time dateTime={created} className="font-mono text-xs tabular-nums text-[var(--atelier-ink-muted)]">
                        {new Date(created).toLocaleString('vi-VN')}
                      </time>
                    </div>
                    <p className="text-sm text-[var(--atelier-ink-muted)]">
                      <span className="font-semibold text-[var(--atelier-structural)]">{versions.length} mã đề</span>
                      {versions.length > 0 && ` — ${versions.map(({ code, question_count: count }) => `${code} (${count} câu)`).join(', ')}`}
                    </p>
                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      {firstVersion ? (
                        <a
                          className="atelier-btn atelier-btn--ghost !min-h-[38px] !px-3 text-xs font-bold underline underline-offset-4"
                          href="#noi-dung-bo-de"
                          onClick={() => setViewSource(firstVersion.version_id)}
                        >
                          Xem lại
                        </a>
                      ) : (
                        <span className="text-xs text-[var(--atelier-ink-muted)]">Chưa có mã đề để xem</span>
                      )}
                      {exportEnabled && (
                        <Link
                          className="atelier-btn atelier-btn--secondary !min-h-[38px] !px-4 text-xs"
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
                          className="atelier-btn atelier-btn--structural !min-h-[38px] !px-4 text-xs"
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
              <h3 id="noi-dung-bo-de" className="text-xl font-extrabold text-[var(--atelier-ink-strong)]">
                Nội dung bộ đề
              </h3>
              <label className="block space-y-1 text-xs font-bold uppercase tracking-wide text-[var(--atelier-ink-muted)] sm:w-64">
                <span>Mã đề cần xem</span>
                <select className="atelier-input" value={viewSource} onChange={(e) => setViewSource(e.target.value)}>
                  <option value="original">Đề gốc</option>
                  {versionOptions}
                </select>
              </label>
            </div>

            <div
              className="bank-dossier-reader [&_.katex-display]:overflow-x-auto"
              aria-label="Nội dung nguồn"
            >
              <div className="bank-reader-folio-head">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--atelier-ink-emphasis)]">
                  Đang xem: {viewedLabel}
                </span>
                <span className="font-mono text-xs font-semibold tabular-nums text-[var(--atelier-ink-muted)]">
                  {viewed?.questions?.length ?? 0} câu hỏi
                </span>
              </div>
              <div className="divide-y divide-[var(--atelier-seam)]">
                {viewed?.questions.map((q) => (
                <article key={q.question_no} className="break-words py-6 first:pt-0 last:pb-0">
                  <div className="mb-2.5 flex items-center gap-2.5">
                    <span className="inline-flex h-7 items-center rounded-full bg-[var(--atelier-walnut-band)] px-3 font-mono text-xs font-bold tabular-nums text-[var(--atelier-gold-on-dark)]">
                      {names.get(q.question_no)?.name ?? `Câu ${q.question_no}`}
                    </span>
                    <h4 className="sr-only font-bold">{names.get(q.question_no)?.name ?? `Câu ${q.question_no}`}</h4>
                  </div>
                  <div className="text-base leading-relaxed text-[var(--atelier-ink-strong)]">
                    <MathRenderer content={q.content} />
                  </div>
                  {questionType(q.options, q.correct_key) === 'true_false' ? (
                    <div className="mt-3.5">
                      <TrueFalseStatements statements={optionValues(q.options)} answerKey={q.correct_key} />
                    </div>
                  ) : (
                  <div className="mt-3.5 grid gap-2 sm:grid-cols-2">
                    {optionEntries(q.options).map(([key, value]) => {
                      const isCorrect = Boolean(
                        q.correct_key
                        && String(q.correct_key).trim().toUpperCase() === String(key).trim().toUpperCase(),
                      );
                      return (
                        <div key={key} className={`bank-option ${isCorrect ? 'bank-option-correct' : ''}`}>
                          <span className="shrink-0 font-bold text-[var(--atelier-structural)]">{key}. </span>
                          <div className="min-w-0 flex-1">
                            <MathRenderer inline content={value} />
                          </div>
                          {isCorrect && (
                            <span className="ml-auto shrink-0 rounded-full border border-[var(--atelier-success-border)] bg-[var(--atelier-paper-raised)] px-2 py-0.5 text-[11px] font-bold text-[var(--atelier-success)]">
                              Đáp án
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  )}
                  <div className="atelier-inset atelier-inset--success mt-3.5 space-y-1.5 px-4 py-3 text-sm">
                    <p className="font-bold text-[var(--atelier-success)]">Đáp án: {displayKey(q.correct_key) ?? 'Chưa có'}</p>
                    <div className="text-[var(--atelier-ink)]">
                      <span className="mb-1 block font-semibold text-[var(--atelier-ink-muted)]">Lời giải:</span>
                      <MathRenderer content={q.solution_md ?? 'Chưa có lời giải'} />
                    </div>
                  </div>
                </article>
              ))}
              </div>
            </div>
          </div>
        </div>

        {/* Sticky Reuse Clip Card (no <form> tag per BankPage test contract) */}
        <aside className="bank-reuse-clip-card space-y-4 p-5 sm:p-6 lg:sticky lg:top-24">
          <div className="flex items-center justify-between border-b border-[var(--atelier-seam)] pb-3">
            <h3 className="text-lg font-extrabold text-[var(--atelier-ink-strong)]">Tái sử dụng bộ đề</h3>
            <Sparkles className="h-4 w-4 text-[var(--atelier-selection-accent)]" aria-hidden="true" />
          </div>

          <label className="block space-y-1 text-xs font-bold uppercase tracking-wide text-[var(--atelier-ink-muted)]">
            <span>Nguồn tái sử dụng</span>
            <select
              className="atelier-input"
              disabled={busy || !!reuseAttempt.current}
              value={source}
              onChange={(e) => setSource(e.target.value)}
            >
              <option value="original">Đề gốc</option>
              {versionOptions}
              {source !== 'original' && !chosen && <option value={source}>Nguồn của yêu cầu đang kiểm tra</option>}
            </select>
          </label>

          <label className="block space-y-1 text-xs font-bold uppercase tracking-wide text-[var(--atelier-ink-muted)]">
            <span>Chế độ lượt mới</span>
            <select
              className="atelier-input"
              value={mode}
              disabled={busy || !!reuseAttempt.current}
              onChange={(e) => setMode(e.target.value)}
            >
              <option value="ai_generation">Tạo đề tương đương</option>
              <option value="shuffle_only">Chỉ xáo trộn</option>
            </select>
          </label>

          <BankReuseDiagram sourceLabel={sourceLabel} mode={mode} />

          {savedAttempt.error && (
            <p role="alert" className="atelier-inset atelier-inset--danger p-3 text-xs font-medium">
              Không đọc được yêu cầu tái sử dụng đề đã lưu. Hãy kiểm tra Tổng quan trước khi tiếp tục; chưa gửi yêu cầu mới.
            </p>
          )}

          <button
            className="atelier-btn atelier-btn--primary w-full text-center"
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
            <div className="atelier-inset atelier-inset--warning space-y-2.5 p-3.5 text-xs leading-relaxed text-[var(--atelier-structural)]">
              <p>
                Giữ nguyên yêu cầu khi kiểm tra lại để tránh tạo trùng. Nguồn:{' '}
                {reuseAttempt.current.body.source_type === 'original' ? 'đề gốc' : reuseAttempt.current.body.source_version_id};{' '}
                chế độ: {reuseAttempt.current.body.generation_mode === 'ai_generation' ? 'tạo đề tương đương' : 'chỉ xáo trộn'}.
                Hãy kiểm tra Tổng quan trước khi tạo từ tab khác.
              </p>
              <button className="atelier-btn atelier-btn--secondary w-full" disabled={signingOut || busy} onClick={reload}>
                Đọc lại bộ đề để xác minh
              </button>
            </div>
          )}

          {error && (
            <p role="alert" className="atelier-inset atelier-inset--danger p-3 text-xs font-medium">
              {error}
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
