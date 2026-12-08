import { memo, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  Layers,
  RotateCcw,
} from 'lucide-react';
import {
  STATISTICS_STATUSES,
  buildDonutSlices,
  buildPhaseSummary,
  getStatusMeta,
} from './statisticsConfig.js';
import { OVERVIEW_RING_COLORS } from './chartTokens.js';

const number = new Intl.NumberFormat('vi-VN');

export const OVERVIEW_RING_SPECS = [
  {
    key: 'in_progress_sessions',
    label: 'Đang thực hiện',
    shortLabel: 'Đang xử lý',
    subtitle: 'Khởi tạo đến chờ chốt',
    radius: 88,
    color: OVERVIEW_RING_COLORS.in_progress_sessions.color,
    trackColor: OVERVIEW_RING_COLORS.in_progress_sessions.track,
    textAccent: OVERVIEW_RING_COLORS.in_progress_sessions.text,
  },
  {
    key: 'approved_not_exported_sessions',
    label: 'Đã duyệt, chưa xuất',
    shortLabel: 'Sẵn sàng xuất',
    subtitle: 'Sẵn sàng đóng gói xuất',
    radius: 65,
    color: OVERVIEW_RING_COLORS.approved_not_exported_sessions.color,
    trackColor: OVERVIEW_RING_COLORS.approved_not_exported_sessions.track,
    textAccent: OVERVIEW_RING_COLORS.approved_not_exported_sessions.text,
  },
  {
    key: 'exported_sessions',
    label: 'Đã xuất',
    shortLabel: 'Đã xuất gói',
    subtitle: 'Đã hoàn tất gói đề',
    radius: 42,
    color: OVERVIEW_RING_COLORS.exported_sessions.color,
    trackColor: OVERVIEW_RING_COLORS.exported_sessions.track,
    textAccent: OVERVIEW_RING_COLORS.exported_sessions.text,
  },
];

/**
 * SVG 3-ring concentric orbital visualization anchored in Section 1 (Deep Walnut).
 * Uses a reserved fixed-height tooltip slot and transparent hit bands for zero-reflow interaction.
 */
function ConcentricOverviewVisual({
  data,
  activeRing,
  selectedRing,
  onHoverRing,
  onToggleRing,
}) {
  const total = data.total_sessions || 0;
  const activeSpec = OVERVIEW_RING_SPECS.find((item) => item.key === activeRing) ?? null;
  const fallbackSpec = OVERVIEW_RING_SPECS[2];
  const centerSpec = activeSpec ?? fallbackSpec;
  const centerCount = data[centerSpec.key] || 0;
  const centerPct = total > 0 ? Math.round((centerCount / total) * 100) : 0;
  const isPinned = Boolean(selectedRing && activeRing === selectedRing);

  return (
    <div className="relative flex flex-col items-center justify-center">
      {/* Fixed-height tooltip slot prevents vertical layout shift on hover/select */}
      <div className="mb-2 flex h-7 w-full items-center justify-center">
        <div
          role="status"
          aria-live="polite"
          className={`pointer-events-none inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#8c5828]/35 bg-[#fbf7ee] px-2.5 py-1 text-[11px] font-semibold text-[#3d291a] shadow-sm transition-opacity duration-100 ${
            activeSpec && total > 0 ? 'opacity-100' : 'opacity-0'
          }`}
        >
          {activeSpec && total > 0 ? (
            <>
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: activeSpec.color }}
              />
              <span>{activeSpec.shortLabel}:</span>
              <span className="font-mono font-bold tabular-nums text-[#7A5200]">
                {number.format(centerCount)} ({centerPct}%)
              </span>
              {isPinned && <span className="text-[10px] text-[#5b5145]">· Đã ghim</span>}
            </>
          ) : (
            <span aria-hidden="true">&nbsp;</span>
          )}
        </div>
      </div>

      <div className="relative flex h-[220px] w-[220px] items-center justify-center">
        <svg
          viewBox="0 0 220 220"
          className="h-full w-full select-none"
          role="img"
          aria-label={
            total > 0
              ? `Biểu đồ vòng tròn đồng tâm: Đang thực hiện ${data.in_progress_sessions || 0}, Đã duyệt chưa xuất ${data.approved_not_exported_sessions || 0}, Đã xuất ${data.exported_sessions || 0}`
              : 'Chưa có dữ liệu tỷ trọng vòng tròn đồng tâm'
          }
        >
          {OVERVIEW_RING_SPECS.map((spec) => {
            const count = data[spec.key] || 0;
            const circumference = 2 * Math.PI * spec.radius;
            const ratio = total > 0 ? Math.min(1, Math.max(count > 0 ? 0.04 : 0, count / total)) : 0;
            const dashOffset = circumference * (1 - ratio);
            const isHighlighted = activeRing === spec.key;
            const isDimmed = activeRing !== null && !isHighlighted;

            return (
              <g
                key={spec.key}
                transform="rotate(-90 110 110)"
                className={total > 0 ? 'cursor-pointer outline-none' : 'outline-none'}
                tabIndex={total > 0 ? 0 : -1}
                onMouseEnter={total > 0 ? () => onHoverRing(spec.key) : undefined}
                onMouseLeave={total > 0 ? () => onHoverRing(null) : undefined}
                onFocus={total > 0 ? () => onHoverRing(spec.key) : undefined}
                onBlur={total > 0 ? () => onHoverRing(null) : undefined}
                onClick={total > 0 ? () => onToggleRing(spec.key) : undefined}
                onKeyDown={
                  total > 0
                    ? (event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        onToggleRing(spec.key);
                      }
                    }
                    : undefined
                }
              >
                {/* Wide transparent hit band eliminates 12px dead gaps between concentric rings */}
                <circle
                  cx="110"
                  cy="110"
                  r={spec.radius}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={22}
                />
                <circle
                  cx="110"
                  cy="110"
                  r={spec.radius}
                  fill="none"
                  stroke={spec.trackColor}
                  strokeWidth={total > 0 ? 11 : 2}
                  strokeDasharray={total > 0 ? undefined : '4 5'}
                  style={{ opacity: isDimmed ? 0.7 : 1, transition: 'opacity 120ms ease' }}
                />
                {total > 0 && count > 0 && (
                  <circle
                    cx="110"
                    cy="110"
                    r={spec.radius}
                    fill="none"
                    stroke={spec.color}
                    strokeWidth={11}
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                    className="ws-stat-ring-arc"
                    style={{ opacity: isDimmed ? 0.5 : 1 }}
                  />
                )}
              </g>
            );
          })}
        </svg>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-mono text-xl font-extrabold leading-none tabular-nums text-[#fbf7ee]">
            {centerPct}%
          </span>
          <span
            className="mt-1 max-w-[74px] text-[10px] font-bold uppercase tracking-wider leading-tight"
            style={{ color: total > 0 ? centerSpec.textAccent : 'rgba(251, 247, 238, 0.55)' }}
          >
            {centerSpec.shortLabel}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Isolated Section 1 (Deep Walnut) owning hover & click-pin ring state locally
 * so interacting with rings never re-renders Sections 2, 3, or 4.
 */
export const StatisticsOverviewSection = memo(function StatisticsOverviewSection({ data }) {
  const [hoveredRing, setHoveredRing] = useState(null);
  const [selectedRing, setSelectedRing] = useState(null);

  const total = data.total_sessions || 0;
  const exportedPct = total > 0 ? Math.round(((data.exported_sessions || 0) / total) * 100) : 0;
  const approvedPct = total > 0 ? Math.round(((data.approved_not_exported_sessions || 0) / total) * 100) : 0;
  const activeStatusCount = useMemo(
    () => STATISTICS_STATUSES.filter(([key]) => (data.by_status?.[key] ?? 0) > 0).length,
    [data.by_status],
  );

  const displayRing = hoveredRing ?? selectedRing;

  function handleToggleRing(key) {
    if (total <= 0) return;
    setSelectedRing((prev) => (prev === key ? null : key));
  }

  return (
    <dl className="mt-7 grid grid-cols-1 items-center gap-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1.15fr)]">
      {/* Focal Typography Anchor (total_sessions) */}
      <div className="space-y-4">
        <div className="inline-flex items-center gap-2 rounded-full border border-[#e6ad5c]/25 bg-white/5 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#e6ad5c]">
          <Layers className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Tổng quan tài khoản</span>
        </div>

        <div>
          <dt className="text-xs font-bold uppercase tracking-[0.14em] text-[#fbf7ee]/75">
            Tổng số lượt tạo đề
          </dt>
          <dd className="mt-2 flex flex-wrap items-baseline gap-3">
            <span className="font-mono text-6xl font-extrabold leading-none tracking-tight tabular-nums text-[#fbf7ee] sm:text-7xl">
              {number.format(total)}
            </span>
            <span className="text-base font-semibold text-[#fbf7ee]/80">
              lượt tạo đề
            </span>
          </dd>
        </div>

        <p className="max-w-md text-sm leading-relaxed text-[#fbf7ee]/75">
          {total === 0 ? (
            'Tài khoản chưa ghi nhận lượt tạo đề nào. Khởi tạo phiên mới để bắt đầu theo dõi.'
          ) : (
            <>
              Trong đó{' '}
              <span className="ws-serif-italic text-[#e6ad5c]">
                {exportedPct}% đã xuất gói hoàn chỉnh
              </span>{' '}
              và {approvedPct}% đang sẵn sàng đóng gói xuất.
            </>
          )}
        </p>

        {total > 0 && (
          <div className="flex flex-wrap items-center gap-4 border-t border-white/15 pt-4 text-xs text-[#fbf7ee]/80">
            <span>
              Trạng thái đang hoạt động:{' '}
              <strong className="font-mono text-[#fbf7ee]">{activeStatusCount} nhóm</strong>
            </span>
            <span aria-hidden="true" className="text-white/25">|</span>
            <span>
              Tỷ lệ hoàn tất:{' '}
              <strong className="font-mono text-[#e6ad5c]">{exportedPct}%</strong>
            </span>
          </div>
        )}
      </div>

      {/* Concentric Orbital Rings + Interactive Satellite Metrics */}
      <div className="grid grid-cols-1 items-center gap-6 rounded-3xl border border-[#e6ad5c]/20 bg-[#2a1c12]/65 p-5 sm:grid-cols-[220px_minmax(0,1fr)] sm:p-6">
        <ConcentricOverviewVisual
          data={data}
          activeRing={displayRing}
          selectedRing={selectedRing}
          onHoverRing={setHoveredRing}
          onToggleRing={handleToggleRing}
        />

        <div className="divide-y divide-white/10">
          {OVERVIEW_RING_SPECS.map((spec) => {
            const count = data[spec.key] || 0;
            const pct = total > 0 ? Math.round((count / total) * 100) : 0;
            const isHighlighted = displayRing === spec.key;
            const isSelected = selectedRing === spec.key;
            return (
              <div
                key={spec.key}
                role={total > 0 ? 'button' : undefined}
                tabIndex={total > 0 ? 0 : undefined}
                aria-pressed={total > 0 ? isSelected : undefined}
                onMouseEnter={total > 0 ? () => setHoveredRing(spec.key) : undefined}
                onMouseLeave={total > 0 ? () => setHoveredRing(null) : undefined}
                onFocus={total > 0 ? () => setHoveredRing(spec.key) : undefined}
                onBlur={total > 0 ? () => setHoveredRing(null) : undefined}
                onClick={total > 0 ? () => handleToggleRing(spec.key) : undefined}
                onKeyDown={
                  total > 0
                    ? (event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        handleToggleRing(spec.key);
                      }
                    }
                    : undefined
                }
                className={`rounded-xl px-3 py-3 transition-colors duration-100 ${
                  total > 0 ? 'cursor-pointer' : 'cursor-default'
                } ${
                  isSelected
                    ? 'bg-white/15 ring-1 ring-[#e6ad5c]/45'
                    : isHighlighted
                      ? 'bg-white/10'
                      : total > 0
                        ? 'hover:bg-white/5'
                        : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: spec.color }}
                    />
                    <dt className="truncate text-xs font-bold uppercase tracking-wider text-[#fbf7ee]/90">
                      {spec.label}
                    </dt>
                  </div>
                  <span
                    className="font-mono text-xs font-bold tabular-nums"
                    style={{ color: spec.textAccent }}
                  >
                    {pct}%
                  </span>
                </div>

                <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2 pl-[18px]">
                  <dd className="flex items-baseline gap-1.5">
                    <span className="font-mono text-2xl font-extrabold tracking-tight tabular-nums text-[#fbf7ee]">
                      {number.format(count)}
                    </span>
                    <span className="text-xs font-medium text-[#fbf7ee]/75">lượt tạo đề</span>
                  </dd>
                  <span className="text-[11px] text-[#fbf7ee]/60">{spec.subtitle}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </dl>
  );
});

/**
 * Section 2: Geometric Phase Architecture (Cream band) — proportional phase bar + cylindrical gauges.
 */
export const PhaseArchitectureSection = memo(function PhaseArchitectureSection({
  data,
  selectedPhase,
  onSelectPhase,
  remainder,
}) {
  const [hoveredPhase, setHoveredPhase] = useState(null);
  const total = data.total_sessions || 0;
  const phases = useMemo(() => buildPhaseSummary(data.by_status, total), [data.by_status, total]);
  const maxPhaseCount = Math.max(1, ...phases.map((phase) => phase.count));
  const activePhases = useMemo(() => phases.filter((phase) => phase.count > 0), [phases]);
  const rankById = useMemo(() => {
    const sorted = [...phases].sort((a, b) => b.count - a.count);
    return new Map(sorted.map((phase, index) => [phase.id, index]));
  }, [phases]);

  const hoveredPhaseObj = phases.find((phase) => phase.id === hoveredPhase) ?? null;

  return (
    <div
      role="region"
      aria-labelledby="phase-architecture-heading"
      className="mx-auto max-w-[1280px] px-4 py-9 sm:px-8 sm:py-11"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="ws-eyebrow">01 · Cấu trúc giai đoạn nghiệp vụ</span>
          <h2 id="phase-architecture-heading" className="mt-1.5 text-2xl font-extrabold tracking-tight text-[#1d1813]">
            Khối lượng theo từng chặng xử lý
          </h2>
          <p className="mt-1 text-sm text-[#5b5145]">
            Gom {total > 0 ? `${number.format(total)} lượt` : 'các lượt'} theo {phases.length} nhóm trạng thái. Nhấn vào từng chặng để lọc nhanh bảng chi tiết bên dưới.
          </p>
        </div>

        <div className="flex min-h-[38px] flex-wrap items-center justify-end gap-2">
          <span
            role="status"
            className={`rounded-full border border-[#8c5828]/30 bg-[#fbf7ee] px-3 py-1 font-mono text-xs font-semibold text-[#1d1813] shadow-sm transition-opacity duration-100 ${
              hoveredPhaseObj ? 'opacity-100' : 'pointer-events-none opacity-0'
            }`}
          >
            {hoveredPhaseObj
              ? `${hoveredPhaseObj.shortLabel}: ${number.format(hoveredPhaseObj.count)} lượt (${hoveredPhaseObj.pct}%)`
              : '\u00A0'}
          </span>
          {selectedPhase !== 'all' && (
            <button
              type="button"
              onClick={() => onSelectPhase('all')}
              className="ws-pill-btn !min-h-[38px] !px-3.5 !text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Bỏ lọc chặng</span>
            </button>
          )}
        </div>
      </div>

      {/* Segmented Geometric Proportion Bar */}
      {activePhases.length > 0 && (
        <div className="mt-6 space-y-2">
          <div className="flex h-[52px] w-full items-stretch gap-1 overflow-hidden rounded-2xl border border-[#8c5828]/25 bg-[#efe8d9] p-1">
            {activePhases.map((phase) => {
              const widthPct = Math.max(6, (phase.count / Math.max(1, total)) * 100);
              const isSelected = selectedPhase === phase.id;
              return (
                <button
                  key={phase.id}
                  type="button"
                  onClick={() => onSelectPhase(isSelected ? 'all' : phase.id)}
                  onMouseEnter={() => setHoveredPhase(phase.id)}
                  onMouseLeave={() => setHoveredPhase(null)}
                  onFocus={() => setHoveredPhase(phase.id)}
                  onBlur={() => setHoveredPhase(null)}
                  aria-pressed={isSelected}
                  aria-label={`${phase.label}: ${number.format(phase.count)} lượt (${phase.pct}%)`}
                  title={`${phase.label}: ${number.format(phase.count)} lượt (${phase.pct}%)`}
                  className={`flex h-full !min-h-0 min-w-[2.75rem] items-center justify-center rounded-xl px-2 font-mono text-xs font-bold leading-none transition duration-100 ${
                    selectedPhase !== 'all' && !isSelected ? 'opacity-60' : 'opacity-100 hover:brightness-110'
                  }`}
                  style={{ width: `${widthPct}%`, backgroundColor: phase.accent, color: phase.onAccent }}
                >
                  <span className="truncate">
                    {phase.pct >= 12 ? `${phase.shortLabel} · ${phase.pct}%` : `${phase.pct}%`}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5b5145]">
            <div className="flex flex-wrap items-center gap-4">
              {phases.map((phase) => (
                <span key={phase.id} className="inline-flex items-center gap-1.5 font-medium">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: phase.accent }} />
                  <span>{phase.label}</span>
                  <span className="font-mono font-bold text-[#1d1813]">({number.format(phase.count)})</span>
                </span>
              ))}
            </div>
            <span className="font-mono text-[11px] text-[#5b5145]">Tỷ trọng trên {number.format(total)} lượt</span>
          </div>
        </div>
      )}

      {/* Asymmetric Modular Geometric Cards with Vertical Cylinders */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-12">
        {phases.map((phase) => {
          const rank = rankById.get(phase.id) ?? 2;
          const colSpanClass = phases.length >= 4
            ? (rank === 0 ? 'lg:col-span-4' : rank <= 2 ? 'lg:col-span-3' : 'lg:col-span-2')
            : (rank === 0 ? 'lg:col-span-5' : rank === 1 ? 'lg:col-span-4' : 'lg:col-span-3');
          const gaugeHeightPct = phase.count > 0 ? Math.max(10, Math.round((phase.count / maxPhaseCount) * 100)) : 4;
          const isSelected = selectedPhase === phase.id;
          const populatedItems = phase.items.filter((item) => item.count > 0);

          return (
            <button
              key={phase.id}
              type="button"
              onClick={() => onSelectPhase(isSelected ? 'all' : phase.id)}
              onMouseEnter={() => setHoveredPhase(phase.id)}
              onMouseLeave={() => setHoveredPhase(null)}
              aria-pressed={isSelected}
              className={`ws-phase-module ${colSpanClass} flex flex-col justify-between rounded-[22px] border-t-[3.5px] p-5 text-left ${
                isSelected ? 'ws-phase-module--active' : ''
              }`}
              style={{
                borderRightColor: isSelected ? phase.accent : phase.border,
                borderBottomColor: isSelected ? phase.accent : phase.border,
                borderLeftColor: isSelected ? phase.accent : phase.border,
                borderTopColor: phase.accent,
              }}
            >
              <div className="flex w-full items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                    style={{ backgroundColor: phase.softBg, color: phase.textHex }}
                  >
                    {phase.shortLabel}
                  </span>
                  <h3 className="mt-2.5 text-base font-extrabold text-[#1d1813]">
                    {phase.label}
                  </h3>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="font-mono text-3xl font-extrabold tracking-tight tabular-nums text-[#1d1813]">
                      {number.format(phase.count)}
                    </span>
                    <span className="font-mono text-xs font-bold tabular-nums" style={{ color: phase.textHex }}>
                      {phase.pct}%
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#5b5145]">
                    {phase.description}
                  </p>
                </div>

                {/* Vertical Cylindrical Proportion Gauge */}
                <div className="ws-cylinder-vertical-track shrink-0" aria-hidden="true">
                  <div
                    className="ws-cylinder-vertical-fill"
                    style={{ height: `${gaugeHeightPct}%`, background: phase.gaugeBg }}
                  />
                </div>
              </div>

              <div className="mt-4 flex w-full flex-wrap items-center gap-1.5 border-t border-[#8c5828]/15 pt-3">
                {populatedItems.length > 0 ? (
                  populatedItems.map((item) => {
                    const meta = getStatusMeta(item.key);
                    return (
                      <span
                        key={item.key}
                        className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                        style={{
                          backgroundColor: meta.bgHex,
                          borderColor: meta.borderHex,
                          color: meta.textHex,
                        }}
                      >
                        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: meta.hex }} />
                        <span>{item.shortLabel}</span>
                        <span className="font-mono">{number.format(item.count)}</span>
                      </span>
                    );
                  })
                ) : (
                  <span className="text-[11px] font-medium text-[#5b5145]/75">
                    Chưa có lượt ở chặng này
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Integrated Carmine Incident Callout when failed or unknown > 0 */}
      {remainder.length > 0 && (
        <div
          className="relative mt-6 flex flex-col gap-3 overflow-hidden rounded-2xl border p-4 pl-6 text-sm shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-5 sm:pl-6"
          style={{
            backgroundColor: '#FBE5DB',
            borderColor: '#EDB6A5',
            color: '#86250D',
          }}
        >
          <span aria-hidden="true" className="absolute bottom-0 left-0 top-0 w-1.5 bg-[#B03A1A]" />
          <div className="flex items-start gap-3.5">
            <div className="ws-medallion h-10 w-10 shrink-0 !border-[#EDB6A5] !bg-white !text-[#86250D]">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#86250D]">
                Lưu ý trạng thái lượt tạo đề
              </h3>
              <p className="mt-1 text-sm font-semibold leading-relaxed text-[#86250D]">
                Tổng số lượt tạo đề bao gồm {remainder.join(' và ')}.
              </p>
              <p className="mt-0.5 text-xs text-[#86250D]/90">
                Mở Tổng quan để kiểm tra các lượt gặp sự cố.
              </p>
            </div>
          </div>
          <Link
            to="/dashboard"
            className="ws-pill-btn shrink-0 !min-h-[40px] !border-[#EDB6A5] !bg-white !text-xs !text-[#86250D] hover:!bg-[#FDF1EC]"
          >
            <span>Kiểm tra ở Tổng quan</span>
          </Link>
        </div>
      )}
    </div>
  );
});

/**
 * Section 3: Interactive Donut Spotlight + Toggleable Legend (Warm Linen band).
 * Uses precomputed SVG paths + reserved fixed-height tooltip slot for zero-reflow interaction.
 */
export const StatusDonutSection = memo(function StatusDonutSection({ counts, total }) {
  const [hiddenKeys, setHiddenKeys] = useState([]);
  const [hoveredKey, setHoveredKey] = useState(null);
  const [selectedKey, setSelectedKey] = useState(null);

  const { allActive, visibleTotal, slices } = useMemo(
    () => buildDonutSlices(counts, hiddenKeys),
    [counts, hiddenKeys],
  );

  const activeSelectedKey = selectedKey && !hiddenKeys.includes(selectedKey) ? selectedKey : null;
  const displayKey = hoveredKey ?? activeSelectedKey;
  const activeSlice = slices.find((slice) => slice.key === displayKey) ?? null;
  const topSlice = slices.reduce(
    (best, slice) => (!best || slice.count > best.count ? slice : best),
    null,
  );
  const centerSlice = activeSlice ?? topSlice;

  function toggleStatusVisibility(key) {
    setHoveredKey((prev) => (prev === key ? null : prev));
    setSelectedKey((prev) => (prev === key ? null : prev));
    setHiddenKeys((prev) => (prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]));
  }

  function toggleSlicePin(key) {
    setSelectedKey((prev) => (prev === key ? null : key));
  }

  return (
    <div
      role="region"
      aria-labelledby="status-donut-heading"
      className="mx-auto max-w-[1280px] px-4 py-10 sm:px-8 sm:py-12"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="ws-eyebrow">02 · Cơ cấu trạng thái hoạt động</span>
          <h2 id="status-donut-heading" className="mt-1.5 text-2xl font-extrabold tracking-tight text-[#1d1813]">
            Tỷ trọng các trạng thái đang có lượt
          </h2>
          <p className="mt-1 text-sm text-[#5b5145]">
            Rê chuột hoặc chạm từng lát cắt để xem chi tiết; nhấn vào chú thích để ẩn hoặc hiện nhóm trạng thái trên biểu đồ.
          </p>
        </div>

        {hiddenKeys.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setHiddenKeys([]);
              setHoveredKey(null);
            }}
            className="ws-pill-btn self-start !min-h-[40px] !text-xs sm:self-auto"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Hiện tất cả ({allActive.length})</span>
          </button>
        )}
      </div>

      <div className="mt-7 grid grid-cols-1 items-center gap-8 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.25fr)]">
        {/* Left: Free-standing SVG Donut directly on Warm Linen */}
        <div className="relative flex flex-col items-center justify-center">
          {/* Fixed-height tooltip slot prevents Donut SVG vertical jump on hover/select */}
          <div className="mb-3 flex h-8 w-full items-center justify-center">
            <div
              role="status"
              aria-live="polite"
              className={`pointer-events-none inline-flex items-center gap-2 rounded-full border border-[#8c5828]/30 bg-[#fbf7ee] px-3.5 py-1 text-xs font-semibold text-[#1d1813] shadow-sm transition-opacity duration-100 ${
                activeSlice ? 'opacity-100' : 'opacity-0'
              }`}
            >
              {activeSlice ? (
                <>
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: activeSlice.meta.hex }}
                  />
                  <span>{activeSlice.label}:</span>
                  <span className="font-mono font-bold tabular-nums text-[#3d291a]">
                    {number.format(activeSlice.count)} lượt ({activeSlice.pct}%)
                  </span>
                </>
              ) : (
                <span aria-hidden="true">&nbsp;</span>
              )}
            </div>
          </div>

          <div className="relative flex h-[256px] w-[256px] items-center justify-center sm:h-[280px] sm:w-[280px]">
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
                stroke="rgba(140, 88, 40, 0.14)"
                strokeWidth="1"
              />
              <circle
                cx="140"
                cy="140"
                r="64"
                fill="#fbf7ee"
                stroke="rgba(140, 88, 40, 0.18)"
                strokeWidth="1"
              />

              {slices.length === 0 ? (
                <circle
                  cx="140"
                  cy="140"
                  r="90"
                  fill="none"
                  stroke="rgba(140, 88, 40, 0.25)"
                  strokeWidth="36"
                  strokeDasharray="6 6"
                />
              ) : (
                slices.map((slice) => {
                  const isActive = displayKey === slice.key;
                  const isDimmed = displayKey !== null && !isActive;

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
                        className="ws-donut-slice cursor-pointer outline-none"
                        style={{ opacity: isDimmed ? 0.55 : 1 }}
                        tabIndex={0}
                        onMouseEnter={() => setHoveredKey(slice.key)}
                        onMouseLeave={() => setHoveredKey(null)}
                        onFocus={() => setHoveredKey(slice.key)}
                        onBlur={() => setHoveredKey(null)}
                        onClick={() => toggleSlicePin(slice.key)}
                      />
                    );
                  }

                  if (!slice.path) return null;

                  return (
                    <path
                      key={slice.key}
                      d={slice.path}
                      fill={slice.meta.hex}
                      stroke="#fbf7ee"
                      strokeWidth={isActive ? 2.5 : 0}
                      className="ws-donut-slice cursor-pointer outline-none"
                      style={{ opacity: isDimmed ? 0.55 : 1 }}
                      tabIndex={0}
                      onMouseEnter={() => setHoveredKey(slice.key)}
                      onMouseLeave={() => setHoveredKey(null)}
                      onFocus={() => setHoveredKey(slice.key)}
                      onBlur={() => setHoveredKey(null)}
                      onClick={() => toggleSlicePin(slice.key)}
                    />
                  );
                })
              )}
            </svg>

            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
              {centerSlice ? (
                <>
                  <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#5b5145]">
                    {activeSlice ? 'Đang chọn' : 'Chiếm nhiều nhất'}
                  </span>
                  <span className="mt-1 font-mono text-3xl font-extrabold leading-none tabular-nums text-[#1d1813]">
                    {centerSlice.pct}%
                  </span>
                  <span className="mt-1 line-clamp-2 max-w-[106px] text-xs font-bold leading-snug text-[#3d291a]">
                    {centerSlice.meta.shortLabel}
                  </span>
                  <span className="mt-0.5 font-mono text-[11px] font-semibold text-[#5b5145]">
                    {number.format(centerSlice.count)} / {number.format(visibleTotal)}
                  </span>
                </>
              ) : (
                <>
                  <span className="font-mono text-lg font-extrabold text-[#1d1813]">0</span>
                  <span className="mt-1 max-w-[100px] text-xs font-medium text-[#5b5145]">
                    Đã ẩn toàn bộ nhóm
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Right: Interactive Toggle Legend Panel */}
        <div className="ws-paper-sheet p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#8c5828]/15 pb-3">
            <span className="text-xs font-bold uppercase tracking-[0.12em] text-[#3d291a]">
              Chú thích tương tác ({allActive.length - hiddenKeys.length}/{allActive.length} nhóm)
            </span>
            <span className="font-mono text-xs font-semibold tabular-nums text-[#5b5145]">
              Đang tính: {number.format(visibleTotal)} / {number.format(total)} lượt
            </span>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {allActive.map((item) => {
              const Icon = item.meta.icon;
              const isHidden = hiddenKeys.includes(item.key);
              const sliceMatch = slices.find((s) => s.key === item.key);
              const visiblePct = sliceMatch ? sliceMatch.pct : 0;
              const isHighlighted = displayKey === item.key;

              return (
                <button
                  key={item.key}
                  type="button"
                  aria-pressed={!isHidden}
                  onClick={() => toggleStatusVisibility(item.key)}
                  onMouseEnter={() => {
                    if (!isHidden) setHoveredKey(item.key);
                  }}
                  onMouseLeave={() => setHoveredKey(null)}
                  className={`flex min-h-[44px] items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors duration-100 ${
                    isHidden
                      ? 'border-[#8c5828]/15 bg-[#f7f3e8]/65 opacity-55 hover:opacity-85'
                      : isHighlighted
                        ? 'border-[#3d291a]/45 bg-[#efe8d9]/80'
                        : 'border-[#8c5828]/20 bg-[#fbf7ee] hover:bg-[#efe8d9]/50'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: item.meta.hex }}
                    />
                    <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: item.meta.textHex }} aria-hidden="true" />
                    <span className={`truncate text-xs font-semibold text-[#1d1813] ${isHidden ? 'line-through' : ''}`}>
                      {item.label}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5 font-mono text-xs tabular-nums">
                    <span className="font-bold text-[#1d1813]">{number.format(item.count)}</span>
                    <span className="text-[#5b5145]">({isHidden ? 'ẩn' : `${visiblePct}%`})</span>
                    {isHidden ? (
                      <EyeOff className="h-3.5 w-3.5 text-[#5b5145]" aria-hidden="true" />
                    ) : (
                      <Eye className="h-3.5 w-3.5 text-[#9a5b13]" aria-hidden="true" />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
});
