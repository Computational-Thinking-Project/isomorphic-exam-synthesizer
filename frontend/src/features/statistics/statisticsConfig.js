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
import { CHART_TOKENS as T } from './chartTokens.js';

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
  ['exported', 'Đã tạo gói xuất'],
  ['failed', 'Sinh đề gặp lỗi'],
  ['unknown', 'Chưa xác định'],
];

export const PIPELINE_PHASES = [
  {
    id: 'setup',
    label: 'Chuẩn bị đề gốc',
    shortLabel: 'Chuẩn bị',
    description: 'Khởi tạo, lập ma trận và cấu hình sinh đề',
    keys: ['draft', 'blueprinted', 'configured'],
    accent: '#7A5A40',
    onAccent: '#ffffff',
    textHex: T.earth,
    softBg: '#F1E9DF',
    border: 'rgba(122, 90, 64, 0.38)',
    gaugeBg: 'linear-gradient(180deg, #A07E62 0%, #7A5A40 100%)',
  },
  {
    id: 'production',
    label: 'Sinh & Duyệt câu hỏi',
    shortLabel: 'Sinh & Duyệt',
    description: 'Đang sinh đề và rà soát từng câu trước khi chốt',
    keys: ['generating', 'partial_generated', 'generated', 'reviewed'],
    accent: T.yellow,
    onAccent: T.nearBlack,
    textHex: '#7A5200',
    softBg: T.butter,
    border: 'rgba(246, 184, 0, 0.55)',
    gaugeBg: `linear-gradient(180deg, ${T.yellowLight} 0%, ${T.yellow} 100%)`,
  },
  {
    id: 'delivery',
    label: 'Hoàn tất & Xuất gói',
    shortLabel: 'Hoàn tất',
    description: 'Đã duyệt nội dung và đóng gói xuất đề hoàn chỉnh',
    keys: ['approved', 'exported'],
    accent: T.charcoal,
    onAccent: '#ffffff',
    textHex: T.charcoal,
    softBg: '#ECE7E1',
    border: 'rgba(43, 38, 34, 0.38)',
    gaugeBg: 'linear-gradient(180deg, #5A524A 0%, #2B2622 100%)',
  },
  {
    id: 'exceptions',
    label: 'Cần kiểm tra',
    shortLabel: 'Cần kiểm tra',
    description: 'Lượt gặp lỗi trong quá trình sinh hoặc trạng thái chưa rõ',
    keys: ['failed', 'unknown'],
    accent: T.brick,
    onAccent: '#ffffff',
    textHex: '#86250D',
    softBg: '#FBE5DB',
    border: 'rgba(176, 58, 26, 0.42)',
    gaugeBg: 'linear-gradient(180deg, #C85A3A 0%, #B03A1A 100%)',
  },
];

const S = (hex, light, bgHex, borderHex, textHex, phase, icon, shortLabel, pulse = false) => ({
  hex,
  bgHex,
  borderHex,
  textHex,
  barBg: `linear-gradient(90deg, ${light} 0%, ${hex} 100%)`,
  phase,
  icon,
  shortLabel,
  pulse,
});

export const STATUS_THEME = {
  draft: S(T.grayLight, '#CCC3B7', '#F3EFE9', '#DDD5CA', '#5E554B', 'setup', FileEdit, 'Chuẩn bị gốc'),
  blueprinted: S(T.grayDark, '#938A7E', '#ECE8E2', '#CFC8BE', '#4A423A', 'setup', FileCheck2, 'Xác nhận gốc'),
  configured: S(T.earth, '#7A5640', '#F1E7DE', '#D9C3B0', '#4A2E1B', 'setup', SlidersHorizontal, 'Đã cấu hình'),
  generating: S(T.yellow, T.yellowLight, '#FFF4CC', '#F3D56B', '#7A5200', 'production', Sparkles, 'Đang sinh đề', true),
  partial_generated: S(T.yellowLight, '#FFE48F', '#FFF8DB', '#F5E199', '#7A5E00', 'production', PieChart, 'Sinh một phần'),
  generated: S(T.caramel, '#DBA24A', '#F9ECD6', '#E8CC9C', '#7A4E0C', 'production', Wand2, 'Đã sinh đề'),
  reviewed: S(T.brown, '#A4764F', '#F2E7DC', '#D8BFA6', '#5E3A1C', 'production', ListChecks, 'Chờ chốt'),
  approved: S(T.terracotta, '#E8804D', '#FCE6DA', '#F0BFA4', '#8E3A12', 'delivery', CheckCircle2, 'Đã duyệt'),
  exported: S(T.charcoal, '#4A423B', '#E9E5E0', '#BDB5AB', T.nearBlack, 'delivery', PackageCheck, 'Đã xuất'),
  failed: S(T.brick, '#C85A3A', '#FBE3DB', '#EDB6A5', '#86250D', 'exceptions', AlertTriangle, 'Gặp lỗi'),
  unknown: S(T.sand, '#DBCBA9', '#F7F1E3', '#E3D6B8', '#6B5A33', 'exceptions', HelpCircle, 'Chưa rõ'),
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
