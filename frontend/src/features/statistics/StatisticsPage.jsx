import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  BarChart2,
  CheckCircle2,
  Clock,
  FileCheck2,
  FileEdit,
  FileText,
  HelpCircle,
  Layers,
  ListChecks,
  PackageCheck,
  PieChart,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { useAuthStore } from '../auth/authStore.js';
import { getMyStatistics } from '../../services/statistics.js';

const cards = [
  ['total_sessions', 'Tổng số lượt tạo đề'],
  ['in_progress_sessions', 'Đang thực hiện'],
  ['approved_not_exported_sessions', 'Đã duyệt, chưa xuất'],
  ['exported_sessions', 'Đã xuất'],
];

const statuses = [
  ['draft', 'Đang chuẩn bị đề gốc'],
  ['blueprinted', 'Đã xác nhận đề gốc'],
  ['configured', 'Đã cấu hình sinh đề'],
  ['generating', 'Đang sinh đề'],
  ['partial_generated', 'Đã sinh một phần'],
  ['generated', 'Đã sinh đề'],
  ['reviewed', 'Đã duyệt các câu, chờ chốt'],
  ['approved', 'Đã duyệt, chưa xuất'],
  ['exported', 'Đã tạo gói xuất'],
  ['failed', 'Sinh đề gặp lỗi'],
  ['unknown', 'Chưa xác định'],
];

const number = new Intl.NumberFormat('vi-VN');

/**
 * Canonical Semantic Color System for all 11 exam pipeline states.
 * Guarantees wide hue separation, WCAG AA text contrast, and paired Lucide iconography.
 */
const STATUS_THEME = {
  draft: {
    hex: '#64748B',
    bgHex: '#F1F5F9',
    borderHex: '#CBD5E1',
    textHex: '#334155',
    barBg: 'linear-gradient(180deg, #78889e 0%, #64748b 100%)',
    gaugeBg: 'linear-gradient(180deg, #78889e 0%, #64748b 100%)',
    icon: FileEdit,
    shortLabel: 'Chuẩn bị gốc',
    pulse: false,
  },
  blueprinted: {
    hex: '#0284C7',
    bgHex: '#E0F2FE',
    borderHex: '#7DD3FC',
    textHex: '#075985',
    barBg: 'linear-gradient(180deg, #0ea5e9 0%, #0284c7 100%)',
    gaugeBg: 'linear-gradient(180deg, #0ea5e9 0%, #0284c7 100%)',
    icon: FileCheck2,
    shortLabel: 'Xác nhận gốc',
    pulse: false,
  },
  configured: {
    hex: '#4F46E5',
    bgHex: '#EEF2FF',
    borderHex: '#A5B4FC',
    textHex: '#3730A3',
    barBg: 'linear-gradient(180deg, #6366f1 0%, #4f46e5 100%)',
    gaugeBg: 'linear-gradient(180deg, #6366f1 0%, #4f46e5 100%)',
    icon: SlidersHorizontal,
    shortLabel: 'Đã cấu hình',
    pulse: false,
  },
  generating: {
    hex: '#D97706',
    bgHex: '#FEF3C7',
    borderHex: '#FCD34D',
    textHex: '#92400E',
    barBg: 'linear-gradient(180deg, #f59e0b 0%, #d97706 100%)',
    gaugeBg: 'linear-gradient(180deg, #f59e0b 0%, #d97706 100%)',
    icon: Sparkles,
    shortLabel: 'Đang sinh đề',
    pulse: true,
  },
  partial_generated: {
    hex: '#C2410C',
    bgHex: '#FFEDD5',
    borderHex: '#FDBA74',
    textHex: '#9A3412',
    barBg: 'linear-gradient(180deg, #ea580c 0%, #c2410c 100%)',
    gaugeBg: 'linear-gradient(180deg, #ea580c 0%, #c2410c 100%)',
    icon: PieChart,
    shortLabel: 'Sinh một phần',
    pulse: false,
  },
  generated: {
    hex: '#7C3AED',
    bgHex: '#F3E8FF',
    borderHex: '#D8B4FE',
    textHex: '#5B21B6',
    barBg: 'linear-gradient(180deg, #8b5cf6 0%, #7c3aed 100%)',
    gaugeBg: 'linear-gradient(180deg, #8b5cf6 0%, #7c3aed 100%)',
    icon: Wand2,
    shortLabel: 'Đã sinh đề',
    pulse: false,
  },
  reviewed: {
    hex: '#0F766E',
    bgHex: '#CCFBF1',
    borderHex: '#5EEAD4',
    textHex: '#115E59',
    barBg: 'linear-gradient(180deg, #14b8a6 0%, #0f766e 100%)',
    gaugeBg: 'linear-gradient(180deg, #14b8a6 0%, #0f766e 100%)',
    icon: ListChecks,
    shortLabel: 'Chờ chốt',
    pulse: false,
  },
  approved: {
    hex: '#15803D',
    bgHex: '#DCFCE7',
    borderHex: '#86EFAC',
    textHex: '#166534',
    barBg: 'linear-gradient(180deg, #22c55e 0%, #15803d 100%)',
    gaugeBg: 'linear-gradient(180deg, #22c55e 0%, #15803d 100%)',
    icon: CheckCircle2,
    shortLabel: 'Đã duyệt',
    pulse: false,
  },
  exported: {
    hex: '#1E3A8A',
    bgHex: '#DBEAFE',
    borderHex: '#93C5FD',
    textHex: '#1E3A8A',
    barBg: 'linear-gradient(180deg, #2563eb 0%, #1e3a8a 100%)',
    gaugeBg: 'linear-gradient(180deg, #2563eb 0%, #1e3a8a 100%)',
    icon: PackageCheck,
    shortLabel: 'Đã xuất',
    pulse: false,
  },
  failed: {
    hex: '#B91C1C',
    bgHex: '#FEE2E2',
    borderHex: '#FCA5A5',
    textHex: '#991B1B',
    barBg: 'linear-gradient(180deg, #dc2626 0%, #b91c1c 100%)',
    gaugeBg: 'linear-gradient(180deg, #dc2626 0%, #b91c1c 100%)',
    icon: AlertTriangle,
    shortLabel: 'Gặp lỗi',
    pulse: false,
  },
  unknown: {
    hex: '#78716C',
    bgHex: '#F5F5F4',
    borderHex: '#D6D3D1',
    textHex: '#44403C',
    barBg: 'linear-gradient(180deg, #8c8580 0%, #78716c 100%)',
    gaugeBg: 'linear-gradient(180deg, #8c8580 0%, #78716c 100%)',
    icon: HelpCircle,
    shortLabel: 'Chưa rõ',
    pulse: false,
  },
};

const IN_PROGRESS_KPI_THEME = {
  ...STATUS_THEME.generating,
  icon: Clock,
  badgeText: 'Đang xử lý',
};

function getStatusMeta(key) {
  return STATUS_THEME[key] ?? STATUS_THEME.unknown;
}

function getCardConfig(key) {
  switch (key) {
    case 'total_sessions':
      return { icon: Layers, subtitle: 'Toàn bộ lượt tạo đề lưu trữ', theme: null };
    case 'in_progress_sessions':
      return { icon: Clock, subtitle: 'Khởi tạo đến chờ chốt', theme: IN_PROGRESS_KPI_THEME };
    case 'approved_not_exported_sessions':
      return {
        icon: CheckCircle2,
        subtitle: 'Sẵn sàng đóng gói xuất',
        theme: { ...STATUS_THEME.approved, badgeText: 'Sẵn sàng xuất' },
      };
    case 'exported_sessions':
      return {
        icon: PackageCheck,
        subtitle: 'Đã hoàn tất gói đề',
        theme: { ...STATUS_THEME.exported, badgeText: 'Hoàn tất xuất' },
      };
    default:
      return { icon: FileText, subtitle: '', theme: null };
  }
}

/**
 * Phân bố chi tiết trạng thái phiên đề (Semantic Color System Infographic)
 */
function StatusChart({ counts, total }) {
  const largest = Math.max(1, ...Object.values(counts));
  const chartColumns = `minmax(0,1fr) ${number.format(largest).length + 1}ch`;
  const visibleStatuses = statuses.filter(([key]) => key !== 'unknown' || counts.unknown > 0);
  const activeSegments = visibleStatuses.filter(([key]) => (counts[key] ?? 0) > 0);
  const bucketSum = Math.max(1, activeSegments.reduce((acc, [key]) => acc + (counts[key] ?? 0), 0));

  return (
    <section
      aria-labelledby="status-chart-title"
      className="rounded-[28px] border border-[#8c5828]/25 bg-[#efe8d9]/80 p-3 shadow-[0_10px_28px_rgba(42,28,18,0.05)] sm:p-5"
    >
      <div className="ws-paper-sheet p-5 sm:p-7">
        <div className="flex flex-col gap-3 border-b border-[#8c5828]/20 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="ws-medallion h-8 w-8">
                <BarChart2 className="h-4 w-4 text-[#3d291a]" aria-hidden="true" />
              </span>
              <h2 id="status-chart-title" className="text-lg font-extrabold text-[#1d1813]">
                Phân bố trạng thái lượt tạo đề
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#5b5145]">
              Chi tiết các trạng thái dọc theo chuỗi nghiệp vụ sinh đề đẳng cấu
            </p>
          </div>

          {total > 0 && (
            <span className="self-start rounded-full border border-[#8c5828]/25 bg-[#efe8d9] px-3 py-1 font-mono text-xs font-bold tabular-nums text-[#3d291a] sm:self-auto">
              {visibleStatuses.length} trạng thái
            </span>
          )}
        </div>

        {total === 0 ? (
          <div className="px-4 py-12 text-center">
            <div className="ws-medallion mx-auto mb-4 h-14 w-14">
              <FileText className="h-6 w-6 text-[#3d291a]" aria-hidden="true" />
            </div>
            <p className="text-base font-bold text-[#1d1813]">
              Bạn chưa có lượt tạo đề nào trong tài khoản.
            </p>
            <p className="mx-auto mt-1 max-w-sm text-xs text-[#5b5145]">
              Chưa có dữ liệu thống kê.
            </p>
            <div className="mt-5">
              <Link
                to="/dashboard"
                className="ws-pill-btn ws-pill-btn--primary min-h-[44px]"
              >
                <span>Về Tổng quan</span>
              </Link>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            {/* Per-Status Active Legend + Proportional Stacked Capsule Bar (1:1 color & icon mapping) */}
            <div aria-hidden="true" className="space-y-3 rounded-2xl border border-[#8c5828]/18 bg-[#f7f3e8]/90 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#5b5145]">
                  Tỷ trọng từng trạng thái đang có
                </span>
                <span className="font-mono text-xs font-bold tabular-nums text-[#3d291a]">
                  {number.format(total)} lượt
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {activeSegments.map(([key]) => {
                  const meta = getStatusMeta(key);
                  const Icon = meta.icon;
                  return (
                    <span
                      key={key}
                      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold"
                      style={{
                        backgroundColor: meta.bgHex,
                        borderColor: meta.borderHex,
                        color: meta.textHex,
                      }}
                    >
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: meta.hex }}
                      />
                      <Icon className="h-3 w-3 shrink-0" />
                      <span>{meta.shortLabel}</span>
                      <span className="font-mono opacity-80">({number.format(counts[key] ?? 0)})</span>
                    </span>
                  );
                })}
              </div>

              <div className="ws-cylinder-track flex h-4 w-full gap-0.5 p-0.5">
                {activeSegments.map(([key]) => {
                  const meta = getStatusMeta(key);
                  const pct = ((counts[key] ?? 0) / bucketSum) * 100;
                  return (
                    <span
                      key={key}
                      className="ws-cylinder-fill block h-full"
                      style={{ width: `${pct}%`, background: meta.barBg }}
                    />
                  );
                })}
              </div>
            </div>

            <dl className="divide-y divide-[#8c5828]/15">
              {visibleStatuses.map(([key, label]) => {
                const meta = getStatusMeta(key);
                const Icon = meta.icon;
                const count = counts[key] ?? 0;
                const barWidth = count > 0 ? Math.max(4, (count / largest) * 100) : 0;
                const isZero = count === 0;

                return (
                  <div
                    key={key}
                    className="group grid items-center gap-x-4 gap-y-2 rounded-xl px-2.5 py-2.5 transition-colors hover:bg-[#efe8d9]/55 sm:grid-cols-[minmax(0,18.5rem)_minmax(0,1fr)]"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border"
                        style={
                          isZero
                            ? { backgroundColor: '#F7F3E8', borderColor: 'rgba(140, 88, 40, 0.2)', color: 'rgba(91, 81, 69, 0.45)' }
                            : { backgroundColor: meta.bgHex, borderColor: meta.borderHex, color: meta.textHex }
                        }
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <span
                        className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${meta.pulse && !isZero ? 'animate-pulse' : ''}`}
                        style={{ backgroundColor: isZero ? 'rgba(120, 113, 108, 0.28)' : meta.hex }}
                        aria-hidden="true"
                      />
                      <dt className={`break-words text-sm font-semibold ${isZero ? 'text-[#5b5145]/75' : 'text-[#1d1813]'}`}>
                        {label}
                      </dt>
                    </div>

                    <dd className="grid items-center gap-3.5" style={{ gridTemplateColumns: chartColumns }}>
                      <span aria-hidden="true" className="ws-cylinder-track block h-3">
                        <span
                          className="ws-cylinder-fill block h-full transition-all duration-500 ease-out"
                          style={{ width: `${barWidth}%`, background: meta.barBg }}
                        />
                      </span>
                      <span className={`text-right font-mono text-sm tabular-nums ${isZero ? 'text-[#5b5145]/55' : 'font-extrabold text-[#1d1813]'}`}>
                        {number.format(count)}
                      </span>
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>
        )}
      </div>
    </section>
  );
}

function StatisticsData() {
  const [requestKey, setRequestKey] = useState(0);
  const [result, setResult] = useState({ state: 'loading' });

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

  if (result.state === 'loading') {
    return (
      <div
        className="ws-paper-sheet flex min-h-[380px] flex-col items-center justify-center p-10 text-center"
        aria-busy="true"
        aria-live="polite"
      >
        <div className="ws-medallion mb-3 h-14 w-14 animate-pulse">
          <RefreshCw className="h-5 w-5 animate-spin text-[#3d291a]" aria-hidden="true" />
        </div>
        <p role="status" className="text-base font-bold text-[#1d1813]">
          Đang tải thống kê…
        </p>
        <p className="mx-auto mt-1 max-w-sm text-xs text-[#5b5145]">
          Đang truy vấn số liệu các lượt tạo đề từ hệ thống…
        </p>
      </div>
    );
  }

  if (result.state === 'error') {
    const failTheme = STATUS_THEME.failed;
    return (
      <div
        className="rounded-[24px] border p-8 text-center shadow-sm"
        style={{ backgroundColor: failTheme.bgHex, borderColor: failTheme.borderHex }}
      >
        <div
          className="ws-medallion mx-auto mb-3 h-12 w-12 !bg-white"
          style={{ borderColor: failTheme.borderHex, color: failTheme.textHex }}
        >
          <AlertCircle className="h-6 w-6" aria-hidden="true" />
        </div>
        <p role="alert" className="text-base font-bold" style={{ color: failTheme.textHex }}>
          Không tải được thống kê.
        </p>
        <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed opacity-90" style={{ color: failTheme.textHex }}>
          Không thể lấy dữ liệu thống kê từ hệ thống. Kiểm tra kết nối mạng và thử lại.
        </p>
        <button
          type="button"
          className="ws-pill-btn mt-5 min-h-[44px] !text-white"
          style={{ backgroundColor: failTheme.hex, borderColor: failTheme.hex }}
          onClick={() => {
            setResult({ state: 'loading' });
            setRequestKey((key) => key + 1);
          }}
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Thử lại</span>
        </button>
      </div>
    );
  }

  const { data } = result;
  const { failed = 0, unknown = 0 } = data.by_status;
  const remainder = [
    failed > 0 && `${number.format(failed)} lượt sinh đề gặp lỗi`,
    unknown > 0 && `${number.format(unknown)} lượt chưa xác định trạng thái`,
  ].filter(Boolean);

  const total = data.total_sessions || 0;
  const exportedPct = total > 0 ? Math.round(((data.exported_sessions || 0) / total) * 100) : 0;
  const failTheme = STATUS_THEME.failed;
  const exportedTheme = STATUS_THEME.exported;

  return (
    <div className="space-y-6">
      {/* Asymmetric 4-Unit Telemetry Bento: 1 Brand Walnut Monolith + 3 Distinct Semantic Pedestals */}
      <div className="ws-crop-marks">
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-[1.55fr_1fr_1fr_1fr]">
          {cards.map(([key, label]) => {
            const cfg = getCardConfig(key);
            const count = data[key] || 0;
            const sharePct = total > 0
              ? (key === 'total_sessions' ? 100 : Math.round((count / total) * 100))
              : null;
            const isHero = key === 'total_sessions';

            if (isHero) {
              return (
                <div key={key} className="ws-hero-monolith relative flex flex-col justify-between overflow-hidden p-6">
                  <svg viewBox="0 0 120 120" className="pointer-events-none absolute -right-6 -top-6 h-36 w-36 opacity-20" aria-hidden="true">
                    <circle cx="60" cy="60" r="52" stroke="#fbf7ee" strokeWidth="1" fill="none" />
                    <circle cx="60" cy="60" r="36" stroke="#fbf7ee" strokeWidth="1" strokeDasharray="3 3" fill="none" />
                  </svg>

                  <div className="relative z-10 flex items-start justify-between gap-3">
                    <div>
                      <span className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#fbf7ee]/90" aria-hidden="true">
                        <Layers className="h-3 w-3" />
                        Tổng quan tài khoản
                      </span>
                      <dt className="text-xs font-bold uppercase tracking-[0.12em] text-[#fbf7ee]/85">
                        {label}
                      </dt>
                      <dd className="mt-2.5 flex items-baseline gap-2.5">
                        <span className="font-mono text-5xl font-extrabold tracking-tight tabular-nums text-[#fbf7ee]">
                          {number.format(count)}
                        </span>
                        <span className="text-xs font-semibold text-[#fbf7ee]/80">lượt tạo đề</span>
                      </dd>
                    </div>

                    {total > 0 && (
                      <div
                        aria-hidden="true"
                        className="inline-flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-full border-2 bg-[#2a1c12] text-[#fbf7ee] shadow-inner"
                        style={{ borderColor: exportedTheme.borderHex }}
                      >
                        <span className="font-mono text-sm font-extrabold leading-none">{exportedPct}%</span>
                        <span className="mt-1 text-[9px] font-bold uppercase tracking-wider" style={{ color: exportedTheme.bgHex }}>
                          đã xuất
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="relative z-10 mt-5 flex items-center justify-between border-t border-white/15 pt-3 text-xs text-[#fbf7ee]/80">
                    <span>{cfg.subtitle}</span>
                    {sharePct !== null && (
                      <span className="font-mono font-bold tabular-nums text-[#fbf7ee]">{sharePct}%</span>
                    )}
                  </div>
                </div>
              );
            }

            const theme = cfg.theme;
            const ThemeIcon = theme.icon;
            const barFill = total > 0 ? Math.max(8, Math.round((count / total) * 100)) : 8;

            return (
              <div
                key={key}
                className="ws-pedestal-arch flex flex-col justify-between border-t-[3.5px] p-5 transition-shadow hover:shadow-[0_10px_24px_rgba(42,28,18,0.08)]"
                style={{ borderTopColor: theme.hex }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span
                      aria-hidden="true"
                      className="mb-2 inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                      style={{
                        backgroundColor: theme.bgHex,
                        borderColor: theme.borderHex,
                        color: theme.textHex,
                      }}
                    >
                      <ThemeIcon className="h-3 w-3" />
                      <span>{theme.badgeText}</span>
                    </span>
                    <dt className="text-xs font-bold uppercase tracking-wider text-[#5b5145]">
                      {label}
                    </dt>
                    <dd className="mt-2.5 flex items-baseline gap-1.5">
                      <span className="font-mono text-4xl font-extrabold tracking-tight tabular-nums text-[#1d1813]">
                        {number.format(count)}
                      </span>
                      <span className="text-xs font-medium text-[#5b5145]">lượt tạo đề</span>
                    </dd>
                  </div>

                  {/* Sculptural Vertical Cylindrical Proportion Gauge aligned to Semantic Hex */}
                  <div className="ws-cylinder-vertical-track shrink-0" aria-hidden="true">
                    <div
                      className="ws-cylinder-vertical-fill"
                      style={{ height: `${count > 0 ? barFill : 4}%`, background: theme.gaugeBg }}
                    />
                  </div>
                </div>

                {total > 0 && (
                  <div className="mt-4 flex items-center justify-between border-t border-[#8c5828]/15 pt-3 text-xs text-[#5b5145]">
                    <span className="truncate">{cfg.subtitle}</span>
                    {sharePct !== null && (
                      <span className="font-mono font-bold tabular-nums" style={{ color: theme.textHex }}>
                        {sharePct}%
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </dl>
      </div>

      {/* Incident Alert Banner matching failed Crimson (#B91C1C) 1:1 */}
      {remainder.length > 0 && (
        <div
          className="relative flex items-start gap-3.5 overflow-hidden rounded-2xl border p-4 pl-6 text-sm shadow-sm sm:p-5 sm:pl-6"
          style={{ backgroundColor: failTheme.bgHex, borderColor: failTheme.borderHex, color: failTheme.textHex }}
        >
          <span aria-hidden="true" className="absolute bottom-0 left-0 top-0 w-1.5" style={{ backgroundColor: failTheme.hex }} />
          <div
            className="ws-medallion h-10 w-10 shrink-0 !bg-white"
            style={{ borderColor: failTheme.borderHex, color: failTheme.textHex }}
          >
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: failTheme.textHex }}>
              Lưu ý trạng thái lượt tạo đề
            </h3>
            <p className="mt-1 text-sm font-semibold leading-relaxed" style={{ color: failTheme.textHex }}>
              Tổng số lượt tạo đề bao gồm {remainder.join(' và ')}.
            </p>
            <p className="mt-1 text-xs opacity-90" style={{ color: failTheme.textHex }}>
              Mở Tổng quan để kiểm tra các lượt gặp sự cố.
            </p>
          </div>
        </div>
      )}

      {/* Status Distribution Infographic */}
      <StatusChart counts={data.by_status} total={data.total_sessions} />
    </div>
  );
}

export default function StatisticsPage() {
  const accountKey = useAuthStore((state) => `${state.user?.id ?? ''}:${state.sessionVersion}`);

  return (
    <div className="paper-ui ws-canvas min-h-full">
      <main className="mx-auto max-w-[1160px] px-4 py-7 sm:px-8 sm:py-10">
        {/* Editorial Masthead */}
        <div className="mb-8 flex flex-col gap-4 border-b border-[#8c5828]/25 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <span className="ws-eyebrow">Nhật ký khối lượng đề thi</span>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[#1d1813] sm:text-[40px] sm:leading-[1.1]">
              Thống kê
            </h1>
            <p className="mt-2 text-sm text-[#5b5145]">
              Các lượt tạo đề hiện đang lưu trong tài khoản của bạn.
            </p>
          </div>

          <div className="flex flex-col items-start gap-1.5 sm:items-end">
            <span className="rounded-full border border-[#8c5828]/25 bg-[#fbf7ee] px-3.5 py-1 font-mono text-xs font-semibold text-[#3d291a]">
              Số liệu tại thời điểm tải trang
            </span>
            <span className="font-mono text-xs text-[#5b5145]">
              Cập nhật theo tài khoản cá nhân
            </span>
          </div>
        </div>

        {/* Dynamic Statistics Telemetry */}
        <StatisticsData key={accountKey} />
      </main>
    </div>
  );
}
