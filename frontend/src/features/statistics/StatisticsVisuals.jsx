import { memo, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  TrendingUp,
} from 'lucide-react';
import {
  buildDonutSlices,
  buildProductivityInsights,
} from './statisticsConfig.js';

const number = new Intl.NumberFormat('vi-VN');

/**
 * Tier 1: Hero Productivity Overview on light paper.
 * Highlights the completion rate as the focal metric paired with 3 action-oriented cards.
 */
export const StatisticsOverviewSection = memo(function StatisticsOverviewSection({
  data,
  insights,
}) {
  const resolved = useMemo(
    () => insights ?? buildProductivityInsights(data),
    [data, insights],
  );

  const actionableParts = [
    resolved.readyToExport > 0
      && `${number.format(resolved.readyToExport)} đề đã duyệt chờ xuất`,
    resolved.waitingReview > 0
      && `${number.format(resolved.waitingReview)} đề chờ kiểm duyệt`,
  ].filter(Boolean);

  const actionableSubtitle = actionableParts.length > 0
    ? actionableParts.join(', ')
    : 'Không có bộ đề chờ xử lý';

  const progressWidth = resolved.total > 0
    ? Math.max(resolved.completionRate, resolved.exported > 0 ? 4 : 0)
    : 0;

  return (
    <div className="atelier-sheet mt-6 p-5 sm:p-7">
      <dl className="grid grid-cols-1 items-center gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.3fr)] lg:gap-8">
        {/* Left: Hero Completion Rate Metric */}
        <div className="space-y-4 border-b border-[var(--atelier-seam)] pb-5 lg:border-b-0 lg:border-r lg:pb-0 lg:pr-8">
          <div>
            <dt className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--atelier-ink-muted)]">
              Tỷ lệ hoàn tất xuất bản
            </dt>
            <dd
              data-testid="hero-completion-rate"
              className="mt-2 flex flex-wrap items-baseline gap-2.5"
            >
              <span className="font-mono text-6xl font-extrabold leading-none tracking-tight tabular-nums text-[var(--atelier-ink-strong)] sm:text-7xl">
                {resolved.completionRate}%
              </span>
            </dd>
          </div>

          <div className="stat-progress-track" aria-hidden="true">
            <span
              className="stat-progress-fill"
              style={{ width: `${progressWidth}%` }}
            />
          </div>

          <p className="text-sm leading-relaxed text-[var(--atelier-ink-muted)]">
            {resolved.total === 0 ? (
              'Chưa có lượt tạo đề nào. Tạo bộ đề mới từ Tổng quan để bắt đầu.'
            ) : (
              <>
                Đã xuất hoàn chỉnh{' '}
                <strong className="font-mono text-[var(--atelier-ink-strong)]">
                  {number.format(resolved.exported)} / {number.format(resolved.total)} bộ đề
                </strong>{' '}
                ({number.format(resolved.total)} lượt tạo đề).
              </>
            )}
          </p>
        </div>

        {/* Right: 3 Action-Oriented Productivity Cards */}
        <div className="grid grid-cols-1 gap-3">
          {/* Card 1: Exported */}
          <div className="stat-kpi-card stat-kpi-card--exported">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-xs font-bold uppercase tracking-wider text-[var(--atelier-ink-strong)]">
                Đã xuất bản
              </dt>
              <span className="stat-kpi-pill stat-kpi-pill--exported">
                {resolved.exportedPct}%
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-2">
              <dd className="flex items-baseline gap-1.5">
                <span className="font-mono text-2xl font-extrabold tracking-tight tabular-nums text-[var(--atelier-ink-strong)]">
                  {number.format(resolved.exported)}
                </span>
                <span className="text-xs font-medium text-[var(--atelier-ink-muted)]">
                  bộ đề
                </span>
              </dd>
              <span className="text-xs text-[var(--atelier-ink-muted)]">
                Sẵn sàng in và phát cho học sinh
              </span>
            </div>
          </div>

          {/* Card 2: Actionable by Teacher */}
          <div className="stat-kpi-card stat-kpi-card--action">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-xs font-bold uppercase tracking-wider text-[var(--atelier-ink-strong)]">
                Chờ bạn chốt &amp; xuất
              </dt>
              <span className="stat-kpi-pill stat-kpi-pill--action">
                {resolved.actionablePct}%
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-2">
              <dd className="flex items-baseline gap-1.5">
                <span className="font-mono text-2xl font-extrabold tracking-tight tabular-nums text-[var(--atelier-ink-strong)]">
                  {number.format(resolved.actionableTotal)}
                </span>
                <span className="text-xs font-medium text-[var(--atelier-ink-muted)]">
                  bộ đề
                </span>
              </dd>
              <span className="text-xs text-[var(--atelier-ink-muted)]">
                {actionableSubtitle}
              </span>
            </div>
          </div>

          {/* Card 3: Preparing / Generating */}
          <div className="stat-kpi-card stat-kpi-card--prep">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-xs font-bold uppercase tracking-wider text-[var(--atelier-ink-strong)]">
                Đang chuẩn bị &amp; sinh đề
              </dt>
              <div className="flex flex-wrap items-center gap-1.5">
                {resolved.exceptionTotal > 0 && (
                  <span className="stat-kpi-pill stat-kpi-pill--danger">
                    {number.format(resolved.exceptionTotal)} cần kiểm tra
                  </span>
                )}
                <span className="stat-kpi-pill stat-kpi-pill--prep">
                  {resolved.preparingPct}%
                </span>
              </div>
            </div>
            <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-2">
              <dd className="flex items-baseline gap-1.5">
                <span className="font-mono text-2xl font-extrabold tracking-tight tabular-nums text-[var(--atelier-ink-strong)]">
                  {number.format(resolved.preparingTotal)}
                </span>
                <span className="text-xs font-medium text-[var(--atelier-ink-muted)]">
                  bộ đề
                </span>
              </dd>
              <span className="text-xs text-[var(--atelier-ink-muted)]">
                Từ nhập đề gốc đến tạo mã đề
              </span>
            </div>
          </div>
        </div>
      </dl>
    </div>
  );
});

/**
 * Tier 2 Strip: Highlights the primary workflow bottleneck computed from real counts
 * and provides a 1-click filter shortcut into the status ledger below.
 */
export const BottleneckInsightBanner = memo(function BottleneckInsightBanner({
  insights,
  onSelectPhase,
}) {
  if (!insights || insights.total === 0) return null;

  if (insights.allCompleted) {
    return (
      <div
        role="region"
        aria-label="Nhận định năng suất"
        className="atelier-inset mt-4 flex flex-col gap-3 rounded-[18px] border border-[var(--atelier-success-border)] border-l-[4px] border-l-[var(--atelier-success)] bg-[var(--atelier-success-bg)] p-4 pl-5 text-sm sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-center gap-3">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--atelier-success)]" aria-hidden="true" />
          <p className="font-semibold text-[var(--atelier-success)]">
            Toàn bộ {number.format(insights.total)} bộ đề trong tài khoản đã hoàn tất xuất bản.
          </p>
        </div>
      </div>
    );
  }

  if (!insights.bottleneck) return null;

  const { bottleneck, projectedCompletionRate } = insights;

  return (
    <div
      role="region"
      aria-label="Nhận định năng suất"
      className="atelier-inset mt-4 flex flex-col gap-3 rounded-[18px] border border-[var(--atelier-warning-border)] border-l-[4px] border-l-[var(--atelier-selection-accent)] bg-[var(--atelier-warning-bg)] p-4 pl-5 text-sm sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-3 sm:items-center">
        <TrendingUp className="mt-0.5 h-5 w-5 shrink-0 text-[var(--atelier-ink-emphasis)] sm:mt-0" aria-hidden="true" />
        <p className="leading-relaxed text-[var(--atelier-ink-strong)]">
          Điểm nghẽn lớn nhất:{' '}
          <strong className="font-mono">{number.format(bottleneck.count)} bộ đề</strong>{' '}
          đang ở nhóm <strong>{bottleneck.label}</strong>.
          {bottleneck.id !== 'exceptions' && (
            <>
              {' '}Hoàn tất nhóm này sẽ nâng tỷ lệ xuất bản lên{' '}
              <strong className="font-mono text-[var(--atelier-ink-emphasis)]">
                {projectedCompletionRate}%
              </strong>
              .
            </>
          )}
        </p>
      </div>

      {typeof onSelectPhase === 'function' && (
        <button
          type="button"
          onClick={() => onSelectPhase(bottleneck.filterPhase)}
          className="atelier-btn atelier-btn--secondary shrink-0 !min-h-[38px] !px-3.5 !text-xs"
        >
          <span>Xem nhóm này</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
});

/**
 * Integrated alert callout rendered below Tier 1 when failed or unknown sessions > 0.
 */
export const IncidentBanner = memo(function IncidentBanner({ remainder }) {
  if (!remainder || remainder.length === 0) return null;

  return (
    <div className="atelier-inset atelier-inset--danger relative mt-4 flex flex-col gap-3 rounded-[18px] border-l-[4px] p-4 pl-5 text-sm sm:flex-row sm:items-center sm:justify-between sm:p-5 sm:pl-6">
      <div className="flex items-start gap-3.5">
        <div className="ws-medallion h-10 w-10 shrink-0 !border-[var(--atelier-danger-border)] !bg-[var(--atelier-paper-raised)] !text-[var(--atelier-danger)]">
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--atelier-danger)]">
            Lưu ý trạng thái lượt tạo đề
          </h2>
          <p className="mt-1 text-sm font-semibold leading-relaxed text-[var(--atelier-danger)]">
            Tổng số lượt tạo đề bao gồm {remainder.join(' và ')}.
          </p>
          <p className="mt-0.5 text-xs text-[var(--atelier-danger)]">
            Mở Tổng quan để kiểm tra các lượt gặp sự cố.
          </p>
        </div>
      </div>
      <Link
        to="/dashboard"
        className="atelier-btn atelier-btn--danger-soft shrink-0 !min-h-[40px] !text-xs"
      >
        <span>Kiểm tra ở Tổng quan</span>
      </Link>
    </div>
  );
});

/**
 * Interactive SVG Donut paired with the status ledger.
 * Synchronizes hover and click-pin state bidirectionally with the ledger rows.
 */
export const StatusDonutChart = memo(function StatusDonutChart({
  counts,
  hoveredKey,
  selectedKey,
  onHoverKey,
  onTogglePin,
}) {
  const { visibleTotal, slices } = useMemo(() => buildDonutSlices(counts), [counts]);

  const displayKey = hoveredKey ?? selectedKey;
  const activeSlice = slices.find((slice) => slice.key === displayKey) ?? null;
  const topSlice = slices.reduce(
    (best, slice) => (!best || slice.count > best.count ? slice : best),
    null,
  );
  const centerSlice = activeSlice ?? topSlice;
  const centerRatio = centerSlice
    ? `${number.format(centerSlice.count)} / ${number.format(visibleTotal)}`
    : '';

  return (
    <div className="flex flex-col items-center justify-center">
      <div className="relative flex h-[236px] w-[236px] items-center justify-center sm:h-[252px] sm:w-[252px]">
        <svg
          viewBox="0 0 280 280"
          className="h-full w-full select-none"
          role="img"
          aria-label={`Biểu đồ tròn phân bố ${slices.length} trạng thái đang hiển thị trên tổng ${visibleTotal} lượt`}
        >
          <circle
            cx="140"
            cy="140"
            r="112"
            fill="none"
            stroke="var(--atelier-seam)"
            strokeWidth="1"
          />
          <circle
            cx="140"
            cy="140"
            r="64"
            fill="var(--atelier-paper)"
            stroke="var(--atelier-seam-medium)"
            strokeWidth="1"
          />

          {slices.length === 0 ? (
            <circle
              cx="140"
              cy="140"
              r="90"
              fill="none"
              stroke="var(--atelier-seam-medium)"
              strokeWidth="36"
              strokeDasharray="6 6"
            />
          ) : (
            slices.map((slice) => {
              const isActive = displayKey === slice.key;
              const isDimmed = displayKey !== null && !isActive;
              const commonProps = {
                className: 'ws-donut-slice cursor-pointer',
                style: { opacity: isDimmed ? 0.34 : 1 },
                role: 'button',
                'aria-label': `${slice.label}: ${slice.count} lượt (${slice.pct}%)`,
                'aria-pressed': selectedKey === slice.key,
                tabIndex: 0,
                'data-slice-key': slice.key,
                onMouseEnter: () => onHoverKey(slice.key),
                onMouseLeave: () => onHoverKey(null),
                onFocus: () => onHoverKey(slice.key),
                onBlur: () => onHoverKey(null),
                onClick: () => onTogglePin(slice.key),
                onKeyDown: (event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onTogglePin(slice.key);
                  }
                },
              };

              if (slice.isFullCircle) {
                return (
                  <circle
                    key={slice.key}
                    cx="140"
                    cy="140"
                    r="90"
                    fill="none"
                    stroke={slice.meta.hex}
                    strokeWidth={42}
                    {...commonProps}
                  />
                );
              }

              if (!slice.path) return null;

              return (
                <path
                  key={slice.key}
                  d={slice.path}
                  fill={slice.meta.hex}
                  stroke="var(--atelier-paper)"
                  strokeWidth={isActive ? 2.5 : 0}
                  {...commonProps}
                />
              );
            })
          )}
        </svg>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
          {centerSlice ? (
            <>
              <span className="font-mono text-3xl font-extrabold leading-none tabular-nums text-[var(--atelier-ink-strong)]">
                {centerSlice.pct}%
              </span>
              <span className="mt-1 line-clamp-2 max-w-[106px] text-xs font-bold leading-snug text-[var(--atelier-structural)]">
                {centerSlice.meta.shortLabel}
              </span>
              <span className={centerRatio.length > 14 ? 'sr-only' : 'mt-0.5 font-mono text-[11px] font-semibold text-[var(--atelier-ink-muted)]'}>
                {centerRatio}
              </span>
            </>
          ) : (
            <>
              <span className="font-mono text-lg font-extrabold text-[var(--atelier-ink-strong)]">0</span>
              <span className="mt-1 max-w-[100px] text-xs font-medium text-[var(--atelier-ink-muted)]">
                Không có lượt nào
              </span>
            </>
          )}
        </div>
      </div>

      <p className="mt-3 text-center text-xs text-[var(--atelier-ink-muted)]">
        Di chuột hoặc chọn một lát để ghim trạng thái tương ứng.
      </p>
    </div>
  );
});
