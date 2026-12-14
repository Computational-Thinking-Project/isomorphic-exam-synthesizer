import { memo, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  BarChart2,
  FileText,
  Filter,
  RefreshCw,
} from 'lucide-react';
import { useAuthStore } from '../auth/authStore.js';
import { getMyStatistics } from '../../services/statistics.js';
import {
  PIPELINE_PHASES,
  STATISTICS_STATUSES,
  getStatusMeta,
} from './statisticsConfig.js';
import {
  PhaseArchitectureSection,
  StatisticsOverviewSection,
  StatusDonutSection,
} from './StatisticsVisuals.jsx';

const number = new Intl.NumberFormat('vi-VN');

/**
 * Section 4: Editorial Data Ledger with phase filtering & inline comparison bars.
 * Reserved exclusively as the sole <section> landmark matching status-chart-title.
 */
const StatusLedgerSection = memo(function StatusLedgerSection({
  counts,
  total,
  selectedPhase,
  onSelectPhase,
}) {
  const [hoveredKey, setHoveredKey] = useState(null);
  const largest = Math.max(1, ...Object.values(counts));
  const chartColumns = `minmax(0,1fr) auto`;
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

  const filterChips = useMemo(() => {
    const base = [
      { id: 'all', label: `Tất cả (${visibleStatuses.length})` },
      { id: 'active_only', label: 'Đang có lượt (> 0)' },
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
  const hoveredEntry = filteredStatuses.find(([key]) => key === hoveredKey) ?? null;

  return (
    <section
      aria-labelledby="status-chart-title"
      className="mx-auto max-w-[1280px] px-4 py-9 pb-14 sm:px-8 sm:py-11 sm:pb-16"
    >
      <div className="ws-crop-marks">
        <div className="ws-paper-sheet p-5 sm:p-7">
          <div className="flex flex-col gap-4 border-b border-[#8c5828]/20 pb-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="ws-medallion h-8 w-8">
                  <BarChart2 className="h-4 w-4 text-[#3d291a]" aria-hidden="true" />
                </span>
                <h2 id="status-chart-title" className="text-xl font-extrabold text-[#1d1813]">
                  Chi tiết trạng thái
                </h2>
              </div>
            </div>

            {total > 0 && (
              <div className="flex min-h-[30px] flex-wrap items-center justify-end gap-2">
                <span
                  role="status"
                  className={`rounded-full border border-[#8c5828]/25 bg-[#f7f3e8] px-3 py-1 font-mono text-xs font-semibold text-[#1d1813] transition-opacity duration-100 ${
                    hoveredEntry ? 'opacity-100' : 'pointer-events-none opacity-0'
                  }`}
                >
                  {hoveredEntry
                    ? `${hoveredEntry[1]}: ${number.format(counts[hoveredEntry[0]] ?? 0)} lượt (${Math.round(((counts[hoveredEntry[0]] ?? 0) / total) * 100)}%)`
                    : '\u00A0'}
                </span>
                <span className="rounded-full border border-[#8c5828]/25 bg-[#efe8d9] px-3 py-1 font-mono text-xs font-bold tabular-nums text-[#3d291a]">
                  {visibleStatuses.length} trạng thái
                </span>
              </div>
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
            <div className="mt-5 space-y-4">
              {/* Phase & Activity Filter Pills */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc bảng trạng thái">
                  <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#5b5145]">
                    <Filter className="h-3 w-3 text-[#9a5b13]" aria-hidden="true" />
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
                        className={`inline-flex min-h-[36px] items-center rounded-full border px-3 py-1 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#304c9d] ${
                          active
                            ? 'border-[#3d291a] bg-[#3d291a] text-[#fbf7ee] hover:bg-[#503725] hover:text-[#fbf7ee]'
                            : 'border-[#8c5828]/25 bg-[#f7f3e8] text-[#5b5145] hover:bg-[#efe8d9] hover:text-[#1d1813]'
                        }`}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </div>
                <span className="font-mono text-xs text-[#5b5145]">
                  {selectedPhase !== 'all' && activeFilterLabel ? `Đang lọc: ${activeFilterLabel} — ` : ''}
                  Hiển thị {filteredStatuses.length} / {visibleStatuses.length} mục
                </span>
              </div>

              {filteredStatuses.length === 0 ? (
                <div className="rounded-xl border border-[#8c5828]/20 bg-[#f7f3e8]/80 px-4 py-8 text-center">
                  <p className="text-sm font-semibold text-[#1d1813]">
                    Không có trạng thái nào có lượt ở nhóm đang lọc.
                  </p>
                  <button
                    type="button"
                    onClick={() => onSelectPhase('all')}
                    className="ws-pill-btn mt-3 !min-h-[38px] !text-xs"
                  >
                    Hiển thị tất cả trạng thái
                  </button>
                </div>
              ) : (
                <dl className="divide-y divide-[#8c5828]/15">
                  {filteredStatuses.map(([key, label]) => {
                    const meta = getStatusMeta(key);
                    const Icon = meta.icon;
                    const count = counts[key] ?? 0;
                    const barWidth = count > 0 ? Math.max(4, (count / largest) * 100) : 0;
                    const sharePct = total > 0 ? Math.round((count / total) * 100) : 0;
                    const isZero = count === 0;

                    return (
                      <div
                        key={key}
                        onMouseEnter={() => setHoveredKey(key)}
                        onMouseLeave={() => setHoveredKey(null)}
                        className="group grid items-center gap-x-4 gap-y-2 rounded-xl px-2.5 py-2.5 transition-colors hover:bg-[#efe8d9]/55 sm:grid-cols-[minmax(0,19.5rem)_minmax(0,1fr)]"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            aria-hidden="true"
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border"
                            style={
                              isZero
                                ? { backgroundColor: '#f7f3e8', borderColor: 'rgba(140, 88, 40, 0.2)', color: 'rgba(91, 81, 69, 0.45)' }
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
                          <dt
                            title={meta.hint}
                            className={`break-words text-sm font-semibold ${isZero ? 'text-[#5b5145]/75' : 'text-[#1d1813]'}`}
                          >
                            {label}
                          </dt>
                        </div>

                        <dd className="grid items-center gap-3.5" style={{ gridTemplateColumns: chartColumns }}>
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
                          <span className="flex min-w-[7.25rem] items-baseline justify-end gap-1.5 font-mono text-sm tabular-nums">
                            <span className={isZero ? 'text-[#5b5145]/55' : 'font-extrabold text-[#1d1813]'}>
                              {number.format(count)}
                            </span>
                            <span className={`w-[3.25ch] text-right text-xs ${isZero ? 'text-[#5b5145]/45' : 'text-[#5b5145]'}`}>
                              {sharePct}%
                            </span>
                          </span>
                        </dd>
                        {meta.hint && (
                          <p className="col-span-full text-[11px] leading-snug text-[#5b5145]/80 sm:pl-11">
                            {meta.hint}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </dl>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
});

/**
 * Editorial Walnut Header Band (used across Loading, Error, Empty, and Ready states).
 */
function EditorialMasthead({ children }) {
  return (
    <div
      role="region"
      aria-label="Tổng quan số liệu"
      className="ws-band-linen"
    >
      <div className="mx-auto max-w-[1280px] px-4 py-8 sm:px-8 sm:py-10">
        <div className="flex flex-col gap-4 border-b border-[#8c5828]/20 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-[#1d1813] sm:text-[40px] sm:leading-[1.1]">
              Thống kê
            </h1>
            <p className="mt-1.5 text-sm text-[#5b5145]">
              Theo dõi số lượt tạo đề theo từng bước trong tài khoản của bạn.
            </p>
          </div>

          <div className="flex flex-col items-start gap-1.5 sm:items-end">
            <span className="rounded-full border border-[#8c5828]/25 bg-[#efe8d9] px-3.5 py-1 font-mono text-xs font-semibold text-[#3d291a]">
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
  const [selectedPhase, setSelectedPhase] = useState('all');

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
            className="ws-paper-sheet flex min-h-[340px] flex-col items-center justify-center p-10 text-center"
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
        </div>
      </>
    );
  }

  if (result.state === 'error') {
    return (
      <>
        <EditorialMasthead />
        <div className="mx-auto max-w-[1280px] px-4 py-10 sm:px-8">
          <div
            className="rounded-[24px] border p-8 text-center shadow-sm"
            style={{ backgroundColor: '#fff1f2', borderColor: '#f4bec3' }}
          >
            <div className="ws-medallion mx-auto mb-3 h-12 w-12 !border-[#f4bec3] !bg-white !text-[#7f1d23]">
              <AlertCircle className="h-6 w-6" aria-hidden="true" />
            </div>
            <p role="alert" className="text-base font-bold text-[#7f1d23]">
              Không tải được thống kê.
            </p>
            <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-[#7f1d23]/90">
              Không thể lấy dữ liệu thống kê từ hệ thống. Kiểm tra kết nối mạng và thử lại.
            </p>
            <button
              type="button"
              className="ws-pill-btn mt-5 min-h-[44px] !border-[#a32b32] !bg-[#a32b32] !text-white hover:!bg-[#8c2329]"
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
      {/* Section 1: Deep Walnut Editorial Focal Overview + Concentric Orbital Rings */}
      <EditorialMasthead>
        <StatisticsOverviewSection data={data} />
      </EditorialMasthead>

      {/* Section 2 (Cream): Geometric Phase Architecture */}
      {total > 0 && (
        <PhaseArchitectureSection
          data={data}
          selectedPhase={selectedPhase}
          onSelectPhase={setSelectedPhase}
          remainder={remainder}
        />
      )}

      {/* Section 3 (Warm Linen): Interactive Donut Spotlight & Toggle Legend */}
      {total > 0 && (
        <div className="ws-band-linen border-t border-[#8c5828]/20">
          <StatusDonutSection counts={data.by_status} total={total} />
        </div>
      )}

      {/* Section 4 (Cream + Paper Ledger): Detailed Searchable/Filterable Status Ledger */}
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
    <div className="paper-ui ws-canvas min-h-full">
      <main className="w-full">
        <StatisticsData key={accountKey} />
      </main>
    </div>
  );
}
