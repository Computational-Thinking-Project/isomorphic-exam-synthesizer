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
    accent: '#8c5828',
    softBg: '#f5ede0',
    border: 'rgba(140, 88, 40, 0.30)',
    gaugeBg: 'linear-gradient(180deg, #b1753d 0%, #8c5828 100%)',
  },
  {
    id: 'production',
    label: 'Tạo mã & Kiểm duyệt',
    shortLabel: 'Tạo mã & Duyệt',
    description: 'Đang tạo mã đề và duyệt từng câu',
    keys: ['generating', 'partial_generated', 'generated', 'reviewed'],
    accent: '#c8832b',
    softBg: '#fef7dd',
    border: 'rgba(200, 131, 43, 0.38)',
    gaugeBg: 'linear-gradient(180deg, #e6ad5c 0%, #c8832b 100%)',
  },
  {
    id: 'delivery',
    label: 'Phê duyệt & Xuất bộ đề',
    shortLabel: 'Hoàn tất',
    description: 'Đã phê duyệt và sẵn sàng hoặc đã xuất PDF',
    keys: ['approved', 'exported'],
    accent: '#304c9d',
    softBg: '#edf1f7',
    border: 'rgba(48, 76, 157, 0.30)',
    gaugeBg: 'linear-gradient(180deg, #4b69bd 0%, #304c9d 100%)',
  },
  {
    id: 'exceptions',
    label: 'Cần kiểm tra',
    shortLabel: 'Cần kiểm tra',
    description: 'Lượt gặp lỗi hoặc chưa rõ trạng thái',
    keys: ['failed', 'unknown'],
    accent: '#a32b32',
    softBg: '#fff1f2',
    border: 'rgba(163, 43, 50, 0.30)',
    gaugeBg: 'linear-gradient(180deg, #c24148 0%, #a32b32 100%)',
  },
];

/**
 * Paper Atelier Semantic Color System for all 11 exam pipeline states.
 * Preserves clear hue separation, WCAG AA text contrast, and paired Lucide iconography.
 */
export const STATUS_THEME = {
  draft: {
    hex: '#665c52',
    bgHex: '#f3efe7',
    borderHex: '#d7cec0',
    textHex: '#3f3730',
    barBg: 'linear-gradient(90deg, #7e7368 0%, #665c52 100%)',
    phase: 'setup',
    icon: FileEdit,
    shortLabel: 'Chuẩn bị gốc',
    hint: 'Đề mới tạo, đang nhập hoặc chờ xác nhận đề gốc.',
    pulse: false,
  },
  blueprinted: {
    hex: '#304c70',
    bgHex: '#edf1f7',
    borderHex: '#c5d2e3',
    textHex: '#233a57',
    barBg: 'linear-gradient(90deg, #43648e 0%, #304c70 100%)',
    phase: 'setup',
    icon: FileCheck2,
    shortLabel: 'Xác nhận gốc',
    hint: 'Đã xác nhận đề gốc, chờ chọn số mã đề.',
    pulse: false,
  },
  configured: {
    hex: '#8c5828',
    bgHex: '#f7eee3',
    borderHex: '#dfc7ab',
    textHex: '#633b18',
    barBg: 'linear-gradient(90deg, #ab713b 0%, #8c5828 100%)',
    phase: 'setup',
    icon: SlidersHorizontal,
    shortLabel: 'Đã cấu hình',
    hint: 'Đã chọn cấu hình sinh đề, chưa bắt đầu tạo mã.',
    pulse: false,
  },
  generating: {
    hex: '#c8832b',
    bgHex: '#fef7dd',
    borderHex: '#ebd08b',
    textHex: '#7d4b0f',
    barBg: 'linear-gradient(90deg, #e6ad5c 0%, #c8832b 100%)',
    phase: 'production',
    icon: Sparkles,
    shortLabel: 'Đang sinh đề',
    hint: 'Hệ thống đang tạo câu hỏi cho các mã đề.',
    pulse: true,
  },
  partial_generated: {
    hex: '#b8562b',
    bgHex: '#fdf0e8',
    borderHex: '#e8bfa8',
    textHex: '#803616',
    barBg: 'linear-gradient(90deg, #d46d40 0%, #b8562b 100%)',
    phase: 'production',
    icon: PieChart,
    shortLabel: 'Sinh một phần',
    hint: 'Đã tạo được một số câu, còn câu thiếu cần sinh bù.',
    pulse: false,
  },
  generated: {
    hex: '#6d4575',
    bgHex: '#f5eef7',
    borderHex: '#d6bedb',
    textHex: '#4d2d54',
    barBg: 'linear-gradient(90deg, #875b90 0%, #6d4575 100%)',
    phase: 'production',
    icon: Wand2,
    shortLabel: 'Đã sinh đề',
    hint: 'Đã có đủ các mã đề, sẵn sàng kiểm duyệt từng câu.',
    pulse: false,
  },
  reviewed: {
    hex: '#1f6b64',
    bgHex: '#e8f5f3',
    borderHex: '#acd6d0',
    textHex: '#144b46',
    barBg: 'linear-gradient(90deg, #2b877f 0%, #1f6b64 100%)',
    phase: 'production',
    icon: ListChecks,
    shortLabel: 'Chờ chốt',
    hint: 'Đã duyệt xong từng câu, chờ rà soát & phê duyệt cuối.',
    pulse: false,
  },
  approved: {
    hex: '#255c3b',
    bgHex: '#eaf5ed',
    borderHex: '#b7d8c1',
    textHex: '#1c472d',
    barBg: 'linear-gradient(90deg, #337950 0%, #255c3b 100%)',
    phase: 'delivery',
    icon: CheckCircle2,
    shortLabel: 'Đã duyệt',
    hint: 'Đã khóa nội dung và lưu Ngân hàng đề, sẵn sàng xuất PDF.',
    pulse: false,
  },
  exported: {
    hex: '#304c9d',
    bgHex: '#eaf0fb',
    borderHex: '#b9caf0',
    textHex: '#1f3573',
    barBg: 'linear-gradient(90deg, #4967bd 0%, #304c9d 100%)',
    phase: 'delivery',
    icon: PackageCheck,
    shortLabel: 'Đã xuất',
    hint: 'Đã hoàn tất xuất bộ đề.',
    pulse: false,
  },
  failed: {
    hex: '#a32b32',
    bgHex: '#fff1f2',
    borderHex: '#f4bec3',
    textHex: '#7f1d23',
    barBg: 'linear-gradient(90deg, #c24148 0%, #a32b32 100%)',
    phase: 'exceptions',
    icon: AlertTriangle,
    shortLabel: 'Gặp lỗi',
    hint: 'Quá trình sinh đề gặp sự cố cần kiểm tra lại.',
    pulse: false,
  },
  unknown: {
    hex: '#78716c',
    bgHex: '#f4f2ee',
    borderHex: '#d6d1ca',
    textHex: '#4a4541',
    barBg: 'linear-gradient(90deg, #918a84 0%, #78716c 100%)',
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
