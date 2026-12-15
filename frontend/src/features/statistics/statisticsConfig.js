import {
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  FileEdit,
  HelpCircle,
  ListChecks,
  PackageCheck,
  PieChart,
  SlidersHorizontal,
  Sparkles,
  Wand2,
} from 'lucide-react';

export const STATISTICS_CARDS = [
  ['total_sessions', 'Tổng số lượt tạo đề'],
  ['in_progress_sessions', 'Đang thực hiện'],
  ['approved_not_exported_sessions', 'Đã duyệt, chưa xuất'],
  ['exported_sessions', 'Đã xuất'],
];

export const STATISTICS_STATUSES = [
  ['draft', 'Đang chuẩn bị đề gốc'],
  ['blueprinted', 'Đã xác nhận đề gốc'],
  ['configured', 'Đã cấu hình sinh đề'],
  ['generating', 'Đang sinh đề'],
  ['partial_generated', 'Đã sinh một phần'],
  ['generated', 'Đã sinh đề'],
  ['reviewed', 'Đã duyệt các câu, chờ chốt'],
  ['approved', 'Đã duyệt, chưa xuất'],
  ['exported', 'Đã xuất bộ đề'],
  ['failed', 'Sinh đề gặp lỗi'],
  ['unknown', 'Chưa xác định'],
];

export const PIPELINE_PHASES = [
  {
    id: 'setup',
    label: 'Chuẩn bị đề gốc',
    shortLabel: 'Chuẩn bị',
    description: 'Nhập đề gốc và cấu hình tạo mã đề',
    keys: ['draft', 'blueprinted', 'configured'],
    accent: 'var(--stat-phase-setup)',
    softBg: 'var(--stat-phase-setup-bg)',
    border: 'var(--stat-phase-setup-border)',
    gaugeBg: 'var(--stat-phase-setup-gauge)',
  },
  {
    id: 'production',
    label: 'Tạo mã & Kiểm duyệt',
    shortLabel: 'Tạo mã & Duyệt',
    description: 'Đang tạo mã đề và duyệt từng câu',
    keys: ['generating', 'partial_generated', 'generated', 'reviewed'],
    accent: 'var(--stat-phase-production)',
    softBg: 'var(--stat-phase-production-bg)',
    border: 'var(--stat-phase-production-border)',
    gaugeBg: 'var(--stat-phase-production-gauge)',
  },
  {
    id: 'delivery',
    label: 'Phê duyệt & Xuất bộ đề',
    shortLabel: 'Hoàn tất',
    description: 'Đã phê duyệt và sẵn sàng hoặc đã xuất PDF',
    keys: ['approved', 'exported'],
    accent: 'var(--stat-phase-delivery)',
    softBg: 'var(--stat-phase-delivery-bg)',
    border: 'var(--stat-phase-delivery-border)',
    gaugeBg: 'var(--stat-phase-delivery-gauge)',
  },
  {
    id: 'exceptions',
    label: 'Cần kiểm tra',
    shortLabel: 'Cần kiểm tra',
    description: 'Lượt gặp lỗi hoặc chưa rõ trạng thái',
    keys: ['failed', 'unknown'],
    accent: 'var(--stat-phase-exceptions)',
    softBg: 'var(--stat-phase-exceptions-bg)',
    border: 'var(--stat-phase-exceptions-border)',
    gaugeBg: 'var(--stat-phase-exceptions-gauge)',
  },
];

/**
 * Paper Atelier Semantic Color System for all 11 exam pipeline states.
 * Preserves clear hue separation, WCAG AA text contrast, and paired Lucide iconography.
 */
export const STATUS_THEME = {
  draft: {
    hex: 'var(--stat-tone-draft)',
    bgHex: 'var(--stat-tone-draft-bg)',
    borderHex: 'var(--stat-tone-draft-border)',
    textHex: 'var(--stat-tone-draft-ink)',
    barBg: 'var(--stat-tone-draft-bar)',
    phase: 'setup',
    icon: FileEdit,
    shortLabel: 'Chuẩn bị gốc',
    hint: 'Đề mới tạo, đang nhập hoặc chờ xác nhận đề gốc.',
    pulse: false,
  },
  blueprinted: {
    hex: 'var(--stat-tone-blueprinted)',
    bgHex: 'var(--stat-tone-blueprinted-bg)',
    borderHex: 'var(--stat-tone-blueprinted-border)',
    textHex: 'var(--stat-tone-blueprinted-ink)',
    barBg: 'var(--stat-tone-blueprinted-bar)',
    phase: 'setup',
    icon: FileCheck2,
    shortLabel: 'Xác nhận gốc',
    hint: 'Đã xác nhận đề gốc, chờ chọn số mã đề.',
    pulse: false,
  },
  configured: {
    hex: 'var(--stat-tone-configured)',
    bgHex: 'var(--stat-tone-configured-bg)',
    borderHex: 'var(--stat-tone-configured-border)',
    textHex: 'var(--stat-tone-configured-ink)',
    barBg: 'var(--stat-tone-configured-bar)',
    phase: 'setup',
    icon: SlidersHorizontal,
    shortLabel: 'Đã cấu hình',
    hint: 'Đã chọn cấu hình sinh đề, chưa bắt đầu tạo mã.',
    pulse: false,
  },
  generating: {
    hex: 'var(--stat-tone-generating)',
    bgHex: 'var(--stat-tone-generating-bg)',
    borderHex: 'var(--stat-tone-generating-border)',
    textHex: 'var(--stat-tone-generating-ink)',
    barBg: 'var(--stat-tone-generating-bar)',
    phase: 'production',
    icon: Sparkles,
    shortLabel: 'Đang sinh đề',
    hint: 'Hệ thống đang tạo câu hỏi cho các mã đề.',
    pulse: true,
  },
  partial_generated: {
    hex: 'var(--stat-tone-partial_generated)',
    bgHex: 'var(--stat-tone-partial_generated-bg)',
    borderHex: 'var(--stat-tone-partial_generated-border)',
    textHex: 'var(--stat-tone-partial_generated-ink)',
    barBg: 'var(--stat-tone-partial_generated-bar)',
    phase: 'production',
    icon: PieChart,
    shortLabel: 'Sinh một phần',
    hint: 'Đã tạo được một số câu, còn câu thiếu cần sinh bù.',
    pulse: false,
  },
  generated: {
    hex: 'var(--stat-tone-generated)',
    bgHex: 'var(--stat-tone-generated-bg)',
    borderHex: 'var(--stat-tone-generated-border)',
    textHex: 'var(--stat-tone-generated-ink)',
    barBg: 'var(--stat-tone-generated-bar)',
    phase: 'production',
    icon: Wand2,
    shortLabel: 'Đã sinh đề',
    hint: 'Đã có đủ các mã đề, sẵn sàng kiểm duyệt từng câu.',
    pulse: false,
  },
  reviewed: {
    hex: 'var(--stat-tone-reviewed)',
    bgHex: 'var(--stat-tone-reviewed-bg)',
    borderHex: 'var(--stat-tone-reviewed-border)',
    textHex: 'var(--stat-tone-reviewed-ink)',
    barBg: 'var(--stat-tone-reviewed-bar)',
    phase: 'production',
    icon: ListChecks,
    shortLabel: 'Chờ chốt',
    hint: 'Đã duyệt xong từng câu, chờ rà soát & phê duyệt cuối.',
    pulse: false,
  },
  approved: {
    hex: 'var(--stat-tone-approved)',
    bgHex: 'var(--stat-tone-approved-bg)',
    borderHex: 'var(--stat-tone-approved-border)',
    textHex: 'var(--stat-tone-approved-ink)',
    barBg: 'var(--stat-tone-approved-bar)',
    phase: 'delivery',
    icon: CheckCircle2,
    shortLabel: 'Đã duyệt',
    hint: 'Đã khóa nội dung và lưu Ngân hàng đề, sẵn sàng xuất PDF.',
    pulse: false,
  },
  exported: {
    hex: 'var(--stat-tone-exported)',
    bgHex: 'var(--stat-tone-exported-bg)',
    borderHex: 'var(--stat-tone-exported-border)',
    textHex: 'var(--stat-tone-exported-ink)',
    barBg: 'var(--stat-tone-exported-bar)',
    phase: 'delivery',
    icon: PackageCheck,
    shortLabel: 'Đã xuất',
    hint: 'Đã hoàn tất xuất bộ đề.',
    pulse: false,
  },
  failed: {
    hex: 'var(--stat-tone-failed)',
    bgHex: 'var(--stat-tone-failed-bg)',
    borderHex: 'var(--stat-tone-failed-border)',
    textHex: 'var(--stat-tone-failed-ink)',
    barBg: 'var(--stat-tone-failed-bar)',
    phase: 'exceptions',
    icon: AlertTriangle,
    shortLabel: 'Gặp lỗi',
    hint: 'Quá trình sinh đề gặp sự cố cần kiểm tra lại.',
    pulse: false,
  },
  unknown: {
    hex: 'var(--stat-tone-unknown)',
    bgHex: 'var(--stat-tone-unknown-bg)',
    borderHex: 'var(--stat-tone-unknown-border)',
    textHex: 'var(--stat-tone-unknown-ink)',
    barBg: 'var(--stat-tone-unknown-bar)',
    phase: 'exceptions',
    icon: HelpCircle,
    shortLabel: 'Chưa rõ',
    hint: 'Trạng thái chưa xác định từ hệ thống.',
    pulse: false,
  },
};

const LABEL_BY_KEY = Object.fromEntries(STATISTICS_STATUSES);

export function getStatusMeta(key) {
  return STATUS_THEME[key] ?? STATUS_THEME.unknown;
}

export function buildPhaseSummary(byStatus = {}, total = 0) {
  const safeTotal = total > 0
    ? total
    : STATISTICS_STATUSES.reduce((acc, [key]) => acc + (byStatus[key] ?? 0), 0);

  return PIPELINE_PHASES
    .map((phase) => {
      const items = phase.keys
        .filter((key) => key !== 'unknown' || (byStatus.unknown ?? 0) > 0)
        .map((key) => {
          const count = byStatus[key] ?? 0;
          return {
            key,
            label: LABEL_BY_KEY[key] ?? key,
            shortLabel: getStatusMeta(key).shortLabel,
            count,
            pct: safeTotal > 0 ? Math.round((count / safeTotal) * 100) : 0,
          };
        });

      const count = items.reduce((sum, item) => sum + item.count, 0);
      return {
        ...phase,
        count,
        pct: safeTotal > 0 ? Math.round((count / safeTotal) * 100) : 0,
        items,
      };
    })
    .filter((phase) => phase.id !== 'exceptions' || phase.count > 0);
}

export function buildDonutSlices(byStatus = {}, hiddenKeys = []) {
  const hiddenSet = new Set(hiddenKeys);
  const allActive = STATISTICS_STATUSES
    .filter(([key]) => (byStatus[key] ?? 0) > 0)
    .map(([key, label]) => ({
      key,
      label,
      count: byStatus[key] ?? 0,
      meta: getStatusMeta(key),
    }));

  const visibleItems = allActive.filter((item) => !hiddenSet.has(item.key));
  const visibleTotal = visibleItems.reduce((sum, item) => sum + item.count, 0);

  if (visibleTotal <= 0) {
    return { allActive, visibleTotal: 0, slices: [] };
  }

  let cursor = -90;
  const gapDeg = visibleItems.length > 1 ? 2.2 : 0;
  const slices = visibleItems.map((item) => {
    const rawSpan = (item.count / visibleTotal) * 360;
    const span = Math.max(0.8, rawSpan - gapDeg);
    const startAngle = cursor + gapDeg / 2;
    const endAngle = startAngle + span;
    cursor += rawSpan;
    const isFullCircle = visibleItems.length === 1;

    return {
      ...item,
      pct: Math.round((item.count / visibleTotal) * 100),
      exactPct: (item.count / visibleTotal) * 100,
      startAngle,
      endAngle,
      isFullCircle,
      path: isFullCircle ? null : describeDonutArc(140, 140, 111, 68, startAngle, endAngle),
    };
  });

  return { allActive, visibleTotal, slices };
}

function polarToCartesian(cx, cy, radius, angleDeg) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

export function describeDonutArc(cx, cy, outerR, innerR, startAngle, endAngle) {
  const span = endAngle - startAngle;
  if (span >= 359.9) {
    return null;
  }

  const outerStart = polarToCartesian(cx, cy, outerR, startAngle);
  const outerEnd = polarToCartesian(cx, cy, outerR, endAngle);
  const innerEnd = polarToCartesian(cx, cy, innerR, endAngle);
  const innerStart = polarToCartesian(cx, cy, innerR, startAngle);
  const largeArc = span > 180 ? 1 : 0;

  return [
    `M ${outerStart.x.toFixed(2)} ${outerStart.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${outerEnd.x.toFixed(2)} ${outerEnd.y.toFixed(2)}`,
    `L ${innerEnd.x.toFixed(2)} ${innerEnd.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${innerStart.x.toFixed(2)} ${innerStart.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

/**
 * Derive teacher-facing productivity metrics and primary workflow bottleneck strictly
 * from real backend counts without fabricating estimates or missing fields.
 */
export function buildProductivityInsights(data = {}) {
  const safeData = data ?? {};
  const byStatus = safeData.by_status ?? {};

  const total = safeData.total_sessions || 0;
  const exported = safeData.exported_sessions || 0;
  const completionRate = total > 0 ? Math.round((exported / total) * 100) : 0;

  const readyToExport = byStatus.approved ?? safeData.approved_not_exported_sessions ?? 0;
  const waitingReview = (byStatus.generated ?? 0) + (byStatus.reviewed ?? 0);
  const actionableTotal = readyToExport + waitingReview;

  const preparingTotal =
    (byStatus.draft ?? 0) +
    (byStatus.blueprinted ?? 0) +
    (byStatus.configured ?? 0) +
    (byStatus.generating ?? 0) +
    (byStatus.partial_generated ?? 0);

  const exceptionTotal = (byStatus.failed ?? 0) + (byStatus.unknown ?? 0);
  const allCompleted = total > 0 && exported === total;

  const candidates = [
    { id: 'ready_export', label: 'Đã duyệt, chờ xuất PDF', count: readyToExport, filterPhase: 'delivery' },
    { id: 'waiting_review', label: 'Chờ kiểm duyệt và chốt', count: waitingReview, filterPhase: 'production' },
    { id: 'preparing', label: 'Chuẩn bị và sinh đề', count: preparingTotal, filterPhase: 'setup' },
    { id: 'exceptions', label: 'Gặp lỗi cần kiểm tra', count: exceptionTotal, filterPhase: 'exceptions' },
  ];

  let bottleneck = null;
  if (!allCompleted && total > 0) {
    for (const candidate of candidates) {
      if (candidate.count > 0 && (!bottleneck || candidate.count > bottleneck.count)) {
        bottleneck = candidate;
      }
    }
  }

  const projectedCompletionRate = bottleneck && total > 0
    ? Math.min(100, Math.round(((exported + bottleneck.count) / total) * 100))
    : completionRate;

  const pct = (count) => (total > 0 ? Math.round((count / total) * 100) : 0);

  return {
    total,
    exported,
    completionRate,
    exportedPct: pct(exported),
    readyToExport,
    waitingReview,
    actionableTotal,
    actionablePct: pct(actionableTotal),
    preparingTotal,
    preparingPct: pct(preparingTotal),
    exceptionTotal,
    exceptionPct: pct(exceptionTotal),
    allCompleted,
    bottleneck,
    projectedCompletionRate,
  };
}
