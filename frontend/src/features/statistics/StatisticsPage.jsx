import { memo, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  BarChart2,
  FileText,
  Filter,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import '../../styles/statistics.css';
import { useAuthStore } from '../auth/authStore.js';
import { getMyStatistics } from '../../services/statistics.js';
import {
  PIPELINE_PHASES,
  STATISTICS_STATUSES,
  buildProductivityInsights,
  getStatusMeta,
} from './statisticsConfig.js';
import {
  BottleneckInsightBanner,
  IncidentBanner,
  StatisticsOverviewSection,
  StatusDonutChart,
} from './StatisticsVisuals.jsx';

const number = new Intl.NumberFormat('vi-VN');

/**
 * Tier 2: Unified Status Breakdown Sheet combining Phase Filter Bar,
 * synchronized Donut visualization, and scannable status ledger.
 * Reserved exclusively as the sole <section> landmark matching status-chart-title.
 */
const StatusLedgerSection = memo(function StatusLedgerSection({
  counts,
  total,
  selectedPhase,
  onSelectPhase,
}) {
  const [hoveredKey, setHoveredKey] = useState(null);
  const [pinnedKey, setPinnedKey] = useState(null);

  const visibleStatuses = useMemo(
    () => STATISTICS_STATUSES.filter(([key]) => key !== 'unknown' || counts.unknown > 0),
    [counts.unknown],
  );

  const filteredStatuses = useMemo(() => {
    if (selectedPhase === 'active_only') {
      return visibleStatuses.filter(([key]) => (counts[key] ?? 0) > 0);
    }
    if (selectedPhase === 'all') {
      return visibleStatuses;
    }
    const phase = PIPELINE_PHASES.find((item) => item.id === selectedPhase);
    if (!phase) return visibleStatuses;
    return visibleStatuses.filter(([key]) => phase.keys.includes(key));
  }, [counts, selectedPhase, visibleStatuses]);

  const filteredCounts = useMemo(() => {
    const next = {};
    for (const [key] of filteredStatuses) {
      next[key] = counts[key] ?? 0;
    }
    return next;
  }, [counts, filteredStatuses]);

  const largest = Math.max(1, ...filteredStatuses.map(([key]) => counts[key] ?? 0));

  const filterChips = useMemo(() => {
    const base = [
      { id: 'active_only', label: 'Đang có lượt (> 0)' },
      { id: 'all', label: `Tất cả (${visibleStatuses.length})` },
    ];
    for (const phase of PIPELINE_PHASES) {
      if (phase.id === 'exceptions') {
        const excCount = (counts.failed ?? 0) + (counts.unknown ?? 0);
        if (excCount === 0) continue;
      }
      base.push({ id: phase.id, label: phase.shortLabel });
    }
    return base;
  }, [counts.failed, counts.unknown, visibleStatuses.length]);

  const activeFilterLabel = filterChips.find((chip) => chip.id === selectedPhase)?.label;
  const activePinnedKey = filteredStatuses.some(([key]) => key === pinnedKey) ? pinnedKey : null;
  const activeDisplayKey = hoveredKey ?? activePinnedKey;
  const activeEntry = filteredStatuses.find(([key]) => key === activeDisplayKey) ?? null;
  const activeMeta = activeEntry ? getStatusMeta(activeEntry[0]) : null;

  function handleTogglePin(key) {
    if ((counts[key] ?? 0) <= 0) return;
    setPinnedKey((prev) => (prev === key ? null : key));
  }

  return (
    <section
      aria-labelledby="status-chart-title"
      className="mx-auto max-w-[1280px] px-4 py-8 pb-14 sm:px-8 sm:py-10 sm:pb-16"
    >
      <div className="atelier-sheet p-5 sm:p-7">
        {/* Sheet Header */}
        <div className="flex flex-col gap-3 border-b border-[var(--atelier-seam)] pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2.5">
            <span className="ws-medallion h-8 w-8">
              <BarChart2 className="h-4 w-4 text-[var(--atelier-structural)]" aria-hidden="true" />
            </span>
            <h2 id="status-chart-title" className="text-xl font-extrabold text-[var(--atelier-ink-strong)]">
              Chi tiết trạng thái
            </h2>
          </div>

          {total > 0 && (
            <div className="flex min-h-[30px] flex-wrap items-center justify-end gap-2">
              <span
                role="status"
                aria-live="polite"
                className={`rounded-full border border-[var(--atelier-seam)] bg-[var(--atelier-canvas)] px-3 py-1 font-mono text-xs font-semibold text-[var(--atelier-ink-strong)] transition-opacity duration-100 ${
                  activeEntry ? 'opacity-100' : 'pointer-events-none opacity-0'
                }`}
              >
                {activeEntry
                  ? `${activeEntry[1]}: ${number.format(counts[activeEntry[0]] ?? 0)} lượt (${Math.round(((counts[activeEntry[0]] ?? 0) / total) * 100)}%)`
                  : '\u00A0'}
              </span>
              <span className="atelier-chip atelier-chip--neutral !px-3 !py-1 font-mono font-bold tabular-nums !text-[var(--atelier-structural)]">
                {visibleStatuses.length} trạng thái
              </span>
            </div>
          )}
        </div>

        {total === 0 ? (
          <div className="px-4 py-12 text-center">
            <div className="ws-medallion mx-auto mb-4 h-14 w-14">
              <FileText className="h-6 w-6 text-[var(--atelier-structural)]" aria-hidden="true" />
            </div>
            <p className="text-base font-bold text-[var(--atelier-ink-strong)]">
              Bạn chưa có lượt tạo đề nào trong tài khoản.
            </p>
            <p className="mx-auto mt-1 max-w-sm text-xs text-[var(--atelier-ink-muted)]">
              Chưa có dữ liệu thống kê.
            </p>
            <div className="mt-5">
              <Link
                to="/dashboard"
                className="atelier-btn atelier-btn--primary min-h-[44px]"
              >
                <span>Về Tổng quan</span>
              </Link>
            </div>
          </div>
        ) : (
          <div>
            {/* Filter Controls directly on Sheet separated by 1px seam (No Box-in-Box) */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--atelier-seam)] py-3.5">
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc bảng trạng thái">
                <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[var(--atelier-ink-muted)]">
                  <Filter className="h-3 w-3 text-[var(--atelier-ochre)]" aria-hidden="true" />
                  <span>Lọc nhanh:</span>
                </span>
                {filterChips.map((chip) => {
                  const active = selectedPhase === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSelectPhase(chip.id)}
                      className={`inline-flex min-h-[36px] items-center rounded-full border px-3 py-1 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--atelier-action-primary)] ${
                        active
                          ? 'border-[var(--atelier-structural)] bg-[var(--atelier-structural)] text-[var(--atelier-paper)] hover:bg-[var(--atelier-structural-hover)] hover:text-[var(--atelier-paper)]'
                          : 'border-[var(--atelier-seam)] bg-[var(--atelier-canvas)] text-[var(--atelier-ink-muted)] hover:bg-[var(--atelier-canvas-band)] hover:text-[var(--atelier-ink-strong)]'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono text-xs text-[var(--atelier-ink-muted)]">
                  {selectedPhase !== 'all' && activeFilterLabel ? `Đang lọc: ${activeFilterLabel} — ` : ''}
                  Hiển thị {filteredStatuses.length} / {visibleStatuses.length} mục
                </span>
                {selectedPhase !== 'all' && selectedPhase !== 'active_only' && (
                  <button
                    type="button"
                    onClick={() => onSelectPhase('active_only')}
                    className="atelier-btn atelier-btn--secondary !min-h-[34px] !px-3 !text-xs"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>Bỏ lọc</span>
                  </button>
                )}
              </div>
            </div>

            {filteredStatuses.length === 0 ? (
              <div className="mt-5 atelier-inset atelier-inset--neutral bg-[var(--atelier-canvas)] px-4 py-8 text-center">
                <p className="text-sm font-semibold text-[var(--atelier-ink-strong)]">
                  Không có trạng thái nào có lượt ở nhóm đang lọc.
                </p>
                <button
                  type="button"
                  onClick={() => onSelectPhase('all')}
                  className="atelier-btn atelier-btn--secondary mt-3 !min-h-[38px] !text-xs"
                >
                  Hiển thị tất cả trạng thái
                </button>
              </div>
            ) : (
              <div className="mt-5 grid grid-cols-1 items-start gap-7 lg:grid-cols-[276px_minmax(0,1fr)] lg:gap-8">
                {/* Left Column: Synchronized Donut Spotlight */}
                <div className="lg:sticky lg:top-24">
                  <StatusDonutChart
                    counts={filteredCounts}
                    hoveredKey={hoveredKey}
                    selectedKey={activePinnedKey}
                    onHoverKey={setHoveredKey}
                    onTogglePin={handleTogglePin}
                  />
                  <div className="mt-3 min-h-[2.25rem] border-t border-[var(--atelier-seam)] pt-2.5 text-center text-xs leading-snug text-[var(--atelier-ink-muted)]">
                    {activeMeta ? activeMeta.hint : 'Rê chuột lên một trạng thái để xem mô tả chi tiết.'}
                  </div>
                </div>

                {/* Right Column: Compact Bidirectional Status Ledger */}
                <dl className="divide-y divide-[var(--atelier-seam)]">
                  {filteredStatuses.map(([key, label]) => {
                    const meta = getStatusMeta(key);
                    const Icon = meta.icon;
                    const count = counts[key] ?? 0;
                    const barWidth = count > 0 ? Math.max(4, (count / largest) * 100) : 0;
                    const sharePct = total > 0 ? Math.round((count / total) * 100) : 0;
                    const isZero = count === 0;
                    const isPinned = activePinnedKey === key;
                    const isRowActive = activeDisplayKey === key;

                    return (
                      <div
                        key={key}
                        data-status-key={key}
                        data-active={isRowActive ? 'true' : 'false'}
                        data-pinned={isPinned ? 'true' : 'false'}
                        onMouseEnter={() => setHoveredKey(key)}
                        onMouseLeave={() => setHoveredKey(null)}
                        onClick={isZero ? undefined : () => handleTogglePin(key)}
                        className={`group grid items-center gap-x-4 gap-y-2 rounded-[12px] px-2.5 py-2.5 transition-colors sm:grid-cols-[minmax(0,17.5rem)_minmax(0,1fr)] ${
                          isZero ? 'cursor-default' : 'cursor-pointer'
                        } ${
                          isRowActive
                            ? 'bg-[var(--atelier-canvas-band)]'
                            : 'hover:bg-[var(--atelier-canvas-band)]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            aria-hidden="true"
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border"
                            style={
                              isZero
                                ? {
                                  backgroundColor: 'var(--atelier-canvas)',
                                  borderColor: 'var(--atelier-seam)',
                                  color: 'var(--atelier-ink-muted)',
                                }
                                : { backgroundColor: meta.bgHex, borderColor: meta.borderHex, color: meta.textHex }
                            }
                          >
                            <Icon className="h-3.5 w-3.5" />
                          </span>
                          <span
                            className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${meta.pulse && !isZero ? 'animate-pulse' : ''}`}
                            style={{ backgroundColor: isZero ? 'var(--atelier-seam-medium)' : meta.hex }}
                            aria-hidden="true"
                          />
                          <dt
                            title={meta.hint}
                            className={`break-words text-sm ${
                              isRowActive ? 'font-bold text-[var(--atelier-ink-strong)]' : 'font-semibold'
                            } ${isZero ? 'text-[var(--atelier-ink-muted)]' : 'text-[var(--atelier-ink-strong)]'}`}
                          >
                            {label}
                          </dt>
                        </div>

                        <dd className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3.5">
                          <span
                            aria-hidden="true"
                            title={`${label}: ${number.format(count)} lượt (${sharePct}%)`}
                            className="ws-cylinder-track block h-3"
                          >
                            <span
                              className="ws-cylinder-fill block h-full transition-[width] duration-200 ease-out"
                              style={{ width: `${barWidth}%`, background: meta.barBg }}
                            />
                          </span>
                          <span className="flex min-w-[6.75rem] items-baseline justify-end gap-1.5 font-mono text-sm tabular-nums">
                            <span className={isZero ? 'text-[var(--atelier-ink-muted)]' : 'font-extrabold text-[var(--atelier-ink-strong)]'}>
                              {number.format(count)}
                            </span>
                            <span className="w-[3.25ch] text-right text-xs text-[var(--atelier-ink-muted)]">
                              {sharePct}%
                            </span>
                          </span>
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
});

/**
 * Tier 1 Header Band (used across Loading, Error, Empty, and Ready states).
 */
function EditorialMasthead({ children }) {
  return (
    <div
      role="region"
      aria-label="Tổng quan số liệu"
      className="atelier-band atelier-band--linen"
    >
      <div className="mx-auto max-w-[1280px] px-4 py-8 sm:px-8 sm:py-10">
        <div className="flex flex-col gap-4 border-b border-[var(--atelier-seam)] pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-[var(--atelier-ink-strong)] sm:text-[40px] sm:leading-[1.1]">
              Thống kê
            </h1>
            <p className="mt-1.5 text-sm text-[var(--atelier-ink-muted)]">
              Theo dõi số lượt tạo đề theo từng bước trong tài khoản của bạn.
            </p>
          </div>

          <div className="flex flex-col items-start gap-1.5 sm:items-end">
            <span className="atelier-chip atelier-chip--neutral !px-3.5 !py-1 font-mono !text-[var(--atelier-structural)]">
              Số liệu tại thời điểm tải trang
            </span>
          </div>
        </div>

        {children}
      </div>
    </div>
  );
}

function StatisticsData() {
  const [requestKey, setRequestKey] = useState(0);
  const [result, setResult] = useState({ state: 'loading' });
  const [selectedPhase, setSelectedPhase] = useState('active_only');

  useEffect(() => {
    const controller = new AbortController();
    getMyStatistics({ signal: controller.signal }).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ state: 'ready', data });
      },
      () => {
        if (!controller.signal.aborted) setResult({ state: 'error' });
      },
    );
    return () => controller.abort();
  }, [requestKey]);

  const readyData = result.state === 'ready' ? result.data : null;
  const insights = useMemo(() => buildProductivityInsights(readyData), [readyData]);
  const failedCount = readyData?.by_status?.failed ?? 0;
  const unknownCount = readyData?.by_status?.unknown ?? 0;
  const remainder = useMemo(
    () => [
      failedCount > 0 && `${number.format(failedCount)} lượt sinh đề gặp lỗi`,
      unknownCount > 0 && `${number.format(unknownCount)} lượt chưa xác định trạng thái`,
    ].filter(Boolean),
    [failedCount, unknownCount],
  );

  if (result.state === 'loading') {
    return (
      <>
        <EditorialMasthead />
        <div className="mx-auto max-w-[1280px] px-4 py-10 sm:px-8">
          <div
            className="atelier-sheet flex min-h-[340px] flex-col items-center justify-center p-10 text-center"
            aria-busy="true"
            aria-live="polite"
          >
            <div className="ws-medallion mb-3 h-14 w-14 animate-pulse">
              <RefreshCw className="h-5 w-5 animate-spin text-[var(--atelier-structural)]" aria-hidden="true" />
            </div>
            <p role="status" className="text-base font-bold text-[var(--atelier-ink-strong)]">
              Đang tải thống kê…
            </p>
            <p className="mx-auto mt-1 max-w-sm text-xs text-[var(--atelier-ink-muted)]">
              Đang truy vấn số liệu các lượt tạo đề từ hệ thống…
            </p>
          </div>
        </div>
      </>
    );
  }

  if (result.state === 'error') {
    return (
      <>
        <EditorialMasthead />
        <div className="mx-auto max-w-[1280px] px-4 py-10 sm:px-8">
          <div className="atelier-inset atelier-inset--danger rounded-[24px] p-8 text-center">
            <div className="ws-medallion mx-auto mb-3 h-12 w-12 !border-[var(--atelier-danger-border)] !bg-[var(--atelier-paper-raised)] !text-[var(--atelier-danger)]">
              <AlertCircle className="h-6 w-6" aria-hidden="true" />
            </div>
            <p role="alert" className="text-base font-bold text-[var(--atelier-danger)]">
              Không tải được thống kê.
            </p>
            <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-[var(--atelier-danger)]">
              Không thể lấy dữ liệu thống kê từ hệ thống. Kiểm tra kết nối mạng và thử lại.
            </p>
            <button
              type="button"
              className="atelier-btn atelier-btn--danger mt-5"
              onClick={() => {
                setResult({ state: 'loading' });
                setRequestKey((key) => key + 1);
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Thử lại</span>
            </button>
          </div>
        </div>
      </>
    );
  }

  const { data } = result;
  const total = data.total_sessions || 0;

  return (
    <div>
      {/* Tier 1: Hero Productivity Overview + Bottleneck Insight + Optional Incident Alert */}
      <EditorialMasthead>
        <StatisticsOverviewSection data={data} insights={insights} />
        {total > 0 && (
          <BottleneckInsightBanner insights={insights} onSelectPhase={setSelectedPhase} />
        )}
        {total > 0 && <IncidentBanner remainder={remainder} />}
      </EditorialMasthead>

      {/* Tier 2: Unified Status Filter + Donut Spotlight + Scannable Ledger */}
      <StatusLedgerSection
        counts={data.by_status}
        total={total}
        selectedPhase={selectedPhase}
        onSelectPhase={setSelectedPhase}
      />
    </div>
  );
}

export default function StatisticsPage() {
  const accountKey = useAuthStore((state) => `${state.user?.id ?? ''}:${state.sessionVersion}`);

  return (
    <div className="paper-ui atelier-canvas atelier-canvas--sunlit min-h-full">
      <main className="w-full">
        <StatisticsData key={accountKey} />
      </main>
    </div>
  );
}
