import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Clock,
  Download,
  FileArchive,
  FileText,
  GraduationCap,
  Layers,
  Loader2,
  Lock,
  RefreshCw,
  Sliders,
  X,
} from 'lucide-react';
import { bankPath, stage3PreviewPath } from '../../sessionPaths.js';
import { useAuthStore } from '../auth/authStore.js';
import { getSessionDetail } from '../../services/sessions.js';
import {
  getExportStatus,
  triggerExport as defaultTriggerExport,
  issueDownloadUrl as defaultIssueDownloadUrl,
  fetchAnswerKey as defaultFetchAnswerKey,
} from '../../services/exportService.js';
import ExportFiles from './ExportFiles.jsx';
import {
  ExamPdfPreview,
  OmrSheetPreview,
  resolveQuestionCount,
  resolveVersionCodes,
  selectRepresentativeCode,
} from './ExamPdfPreview.jsx';
import {
  areExportConfigsEqual,
  createExportController,
  DEFAULT_DOCUMENTS,
  DEFAULT_EXPORT_CONFIG,
  HEADER_VISIBLE_FIELDS,
  isAttemptDifferentFromConfirmed,
  STUDENT_VISIBLE_FIELDS,
} from './exportController.js';

const PRIVATE_EXPORT_ENABLED = import.meta.env?.VITE_PRIVATE_EXPORT_ENABLED === 'true';
export const G5_CONFIGURED_EXPORT_ENABLED = import.meta.env?.VITE_EXT03_CONFIGURED_EXPORT_ENABLED === 'true';
export const OMR_EXPORT_ENABLED = import.meta.env?.VITE_EXT03_OMR_EXPORT_ENABLED === 'true';

const buttonClass =
  'inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2 text-sm font-semibold text-strong hover:bg-rail disabled:cursor-not-allowed disabled:opacity-50 transition-colors shadow-sm';
const primaryButtonClass =
  'inline-flex items-center gap-2 rounded-xl bg-highlight px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#253b57] disabled:cursor-not-allowed disabled:opacity-50 transition-all shadow-soft';

const HEADER_FIELD_OPTIONS = [
  { id: 'title', label: 'Tiêu đề đề' },
  { id: 'school', label: 'Trường' },
  { id: 'subject', label: 'Môn học' },
  { id: 'exam_type', label: 'Loại kỳ thi' },
  { id: 'grade', label: 'Khối lớp' },
  { id: 'semester', label: 'Học kỳ' },
  { id: 'academic_year', label: 'Năm học' },
  { id: 'exam_date', label: 'Ngày thi' },
  { id: 'duration_minutes', label: 'Thời gian làm bài' },
];

const STUDENT_FIELD_OPTIONS = [
  { id: 'student_name', label: 'Họ và tên' },
  { id: 'student_id', label: 'Số báo danh' },
  { id: 'student_class', label: 'Lớp thí sinh' },
];

function formatBundleSize(sizeBytes) {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) return '';
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  const kb = sizeBytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function defaultOpenDownload(url, filename) {
  if (typeof document === 'undefined') return;
  const link = document.createElement('a');
  link.href = url;
  link.download = filename || 'exam_bundle.zip';
  link.rel = 'noopener noreferrer';
  link.click();
}

function buildCustomSummary(
  config,
  purpose,
  selectedDocuments = DEFAULT_DOCUMENTS,
  configuredExportEnabled = G5_CONFIGURED_EXPORT_ENABLED,
) {
  if (!configuredExportEnabled) {
    return 'Bố cục mặc định · Tùy chỉnh bản in & lọc tài liệu hiện đang tạm khóa';
  }
  const headerCount = HEADER_VISIBLE_FIELDS.filter((f) => config.visible_fields.includes(f)).length;
  const headerLabel = headerCount === HEADER_VISIBLE_FIELDS.length
    ? 'Đầu đề: Đầy đủ (tất cả)'
    : headerCount === 0
      ? 'Đầu đề: Tối giản (chỉ mã đề & số câu)'
      : `Đầu đề: Tùy chọn (${headerCount} mục)`;

  const studentCount = STUDENT_VISIBLE_FIELDS.filter((f) => config.visible_fields.includes(f)).length;
  const studentLabel = purpose === 'omr'
    ? 'Thí sinh ghi trên phiếu OMR'
    : studentCount > 0
      ? `Khung thí sinh (${studentCount})`
      : 'Không in khung thí sinh';

  const sheetLabel = purpose === 'standard' && config.answer_sheet === 'written_boxes'
    ? ' · Có bảng ô điền A/B/C/D'
    : '';

  const docs = Array.isArray(selectedDocuments) ? selectedDocuments : DEFAULT_DOCUMENTS;
  const docParts = ['Đề thi'];
  if (docs.includes('answer_key')) docParts.push('Đáp án');
  if (docs.includes('solutions')) docParts.push('Lời giải');
  if (purpose === 'omr') docParts.push('Phiếu OMR');

  return `${headerLabel} · ${studentLabel}${sheetLabel} · Tài liệu: ${docParts.join(' + ')}`;
}

function describeBuiltPackage(effectiveConfig, identityKind) {
  if (effectiveConfig && typeof effectiveConfig === 'object') {
    const visible = Array.isArray(effectiveConfig.visible_fields) ? effectiveConfig.visible_fields : [];
    const headerCount = HEADER_VISIBLE_FIELDS.filter((f) => visible.includes(f)).length;
    const studentCount = STUDENT_VISIBLE_FIELDS.filter((f) => visible.includes(f)).length;
    const sheetText = effectiveConfig.answer_sheet === 'written_boxes'
      ? 'có bảng ô điền A/B/C/D'
      : effectiveConfig.answer_sheet === 'omr_bubbles'
        ? 'kèm phiếu tô OMR riêng'
        : 'không kèm ô điền đầu đề';
    const formats = Array.isArray(effectiveConfig.formats) && effectiveConfig.formats.length > 0
      ? effectiveConfig.formats.join(', ').toUpperCase()
      : 'PDF';
    const docs = Array.isArray(effectiveConfig.documents) && effectiveConfig.documents.length > 0
      ? effectiveConfig.documents
      : DEFAULT_DOCUMENTS;
    const docLabels = [];
    if (docs.includes('exam')) docLabels.push('Đề thi');
    if (docs.includes('answer_key')) docLabels.push('Đáp án');
    if (docs.includes('solutions')) docLabels.push('Lời giải');
    if (effectiveConfig.answer_sheet === 'omr_bubbles') docLabels.push('Phiếu OMR');
    const docsText = identityKind === 'configured' && formats.includes('PDF') && docLabels.length > 0
      ? ` · Tài liệu PDF: ${docLabels.join(' + ')}`
      : '';
    return `Cấu hình gói đã đóng: ${formats} · Đầu đề (${headerCount}/${HEADER_VISIBLE_FIELDS.length} mục) · Khung thí sinh (${studentCount}) · ${sheetText}${docsText}.`;
  }
  if (identityKind === 'legacy_default') {
    return 'Cấu hình gói đã đóng: Gói chuẩn mặc định.';
  }
  if (identityKind === 'ext_default') {
    return 'Cấu hình gói đã đóng: Gói mặc định (mã 101, 102...).';
  }
  return 'Cấu hình gói đã đóng: Mặc định theo lượt đã duyệt.';
}

export default function SessionExportPage({
  loadSession = getSessionDetail,
  getStatus = getExportStatus,
  triggerExport = defaultTriggerExport,
  issueDownloadUrl = defaultIssueDownloadUrl,
  fetchAnswerKey = defaultFetchAnswerKey,
  openDownload = defaultOpenDownload,
  listExportFiles,
  downloadExportFile,
  privateExportEnabled = PRIVATE_EXPORT_ENABLED,
  configuredExportEnabled = G5_CONFIGURED_EXPORT_ENABLED,
  omrExportEnabled = OMR_EXPORT_ENABLED,
}) {
  const { sessionId } = useParams();
  const userId = useAuthStore((state) => state.user?.id ?? '');
  const sessionVersion = useAuthStore((state) => state.sessionVersion);
  const authKey = `${userId}:${sessionVersion}`;

  return (
    <SessionExportView
      key={`${authKey}:${sessionId}`}
      sessionId={sessionId}
      accountKey={userId}
      authKey={authKey}
      loadSession={loadSession}
      getStatus={privateExportEnabled ? getStatus : null}
      triggerExport={triggerExport}
      issueDownloadUrl={issueDownloadUrl}
      fetchAnswerKey={fetchAnswerKey}
      openDownload={openDownload}
      listExportFiles={listExportFiles}
      downloadExportFile={downloadExportFile}
      privateExportEnabled={privateExportEnabled}
      configuredExportEnabled={privateExportEnabled && configuredExportEnabled}
      omrExportEnabled={privateExportEnabled && configuredExportEnabled && omrExportEnabled}
    />
  );
}

function SessionExportView({
  sessionId,
  accountKey,
  authKey,
  loadSession,
  getStatus,
  triggerExport,
  issueDownloadUrl,
  fetchAnswerKey,
  openDownload,
  listExportFiles,
  downloadExportFile,
  privateExportEnabled,
  configuredExportEnabled = G5_CONFIGURED_EXPORT_ENABLED,
  omrExportEnabled = OMR_EXPORT_ENABLED,
}) {
  const { state: origin } = useLocation();
  const isCurrent = useCallback(() => {
    const auth = useAuthStore.getState();
    return auth.status === 'authenticated' && `${auth.user?.id ?? ''}:${auth.sessionVersion}` === authKey;
  }, [authKey]);

  const [controller] = useState(() =>
    createExportController({
      loadSession,
      getStatus,
      triggerExport,
      issueDownloadUrl,
      fetchAnswerKey,
      openDownload,
      configuredExportEnabled,
      omrExportEnabled,
      isCurrent,
    }),
  );

  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  );

  const [customOpen, setCustomOpen] = useState(false);
  const [otherFormatsOpen, setOtherFormatsOpen] = useState(false);
  const [omrPreviewTab, setOmrPreviewTab] = useState('exam');

  useEffect(() => {
    void controller.load(sessionId, { accountKey });
    return () => controller.cancel();
  }, [controller, sessionId, accountKey]);

  const isBusy = state.busyAction !== null;
  const previewLink = sessionId ? stage3PreviewPath(sessionId) : '/dashboard';
  const showExportWorkspace = ['ready_to_export', 'preparing', 'poll_timeout', 'ready_to_download', 'failed'].includes(state.phase);
  const statusLabel = state.detail?.status === 'exported'
    ? 'Đã xuất gói đề'
    : state.detail?.status === 'approved'
      ? 'Đã phê duyệt cuối'
      : state.detail?.status;
  const artifactSizeText = formatBundleSize(state.artifact?.size_bytes ?? state.artifact?.size);

  const selectedConfig = state.selectedConfig;
  const purpose = state.purpose || 'standard';
  const isOmrMode = purpose === 'omr';

  const questionCount = resolveQuestionCount(state.detail);
  const tierCount = questionCount ? Math.ceil(questionCount / 10) : null;
  const versionCodes = resolveVersionCodes(state.detail);
  const repCode = selectRepresentativeCode(state.detail);

  const hasBuiltPackage = state.phase === 'ready_to_download';
  const hasEffectiveConfig = Boolean(state.effectiveConfig);
  const effectivePreviewConfig = configuredExportEnabled ? selectedConfig : DEFAULT_EXPORT_CONFIG;
  const draftCompareConfig = {
    ...selectedConfig,
    documents: (state.selectedDocuments || DEFAULT_DOCUMENTS).filter((doc) => doc !== 'omr_sheet'),
  };
  const isDefaultPackage = state.identityKind === 'legacy_default' || state.identityKind === 'ext_default';
  const isDraftDirty = hasBuiltPackage && configuredExportEnabled && (
    isDefaultPackage || !areExportConfigsEqual(
      draftCompareConfig,
      hasEffectiveConfig ? state.effectiveConfig : DEFAULT_EXPORT_CONFIG,
    )
  );

  const selectedHeaderCount = HEADER_VISIBLE_FIELDS.filter((f) => effectivePreviewConfig.visible_fields.includes(f)).length;
  const isAllHeadersSelected = selectedHeaderCount === HEADER_VISIBLE_FIELDS.length;
  const isNoHeadersSelected = selectedHeaderCount === 0;

  const handleToggleVisibleField = (fieldId) => {
    const current = new Set(selectedConfig.visible_fields);
    if (current.has(fieldId)) {
      current.delete(fieldId);
    } else {
      current.add(fieldId);
    }
    controller.setConfig({ visible_fields: Array.from(current) });
  };

  const handleSelectAllHeaders = () => {
    const merged = new Set([...selectedConfig.visible_fields, ...HEADER_VISIBLE_FIELDS]);
    controller.setConfig({ visible_fields: Array.from(merged) });
  };

  const handleClearAllHeaders = () => {
    const headerSet = new Set(HEADER_VISIBLE_FIELDS);
    controller.setConfig({
      visible_fields: selectedConfig.visible_fields.filter((f) => !headerSet.has(f)),
    });
  };

  const handleSelectPurpose = (nextPurpose) => {
    controller.setPurpose(nextPurpose);
    setOmrPreviewTab(nextPurpose === 'omr' ? 'sheet' : 'exam');
  };

  const handleToggleAdvancedFormat = (fmt) => {
    const current = new Set(
      Array.isArray(selectedConfig.formats) && selectedConfig.formats.length > 0
        ? selectedConfig.formats
        : ['pdf'],
    );
    current.add('pdf');
    if (current.has(fmt)) {
      current.delete(fmt);
    } else {
      current.add(fmt);
    }
    controller.setConfig({ formats: Array.from(current) });
  };

  const getIdentityBadge = () => {
    if (state.identityKind === 'configured') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-highlight/10 px-2.5 py-0.5 text-xs font-semibold text-highlight border border-highlight/20">
          <Sliders className="w-3 h-3" />
          Gói xuất tùy chỉnh
        </span>
      );
    }
    if (state.identityKind === 'ext_default') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-support-bg px-2.5 py-0.5 text-xs font-semibold text-highlight border border-support-line">
          <Layers className="w-3 h-3" />
          Gói mặc định (mã 101, 102...)
        </span>
      );
    }
    if (state.identityKind === 'legacy_default') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-0.5 text-xs font-semibold text-muted border border-line">
          Gói chuẩn mặc định
        </span>
      );
    }
    return null;
  };

  const FORMAT_META = {
    pdf: { folder: 'pdf', ext: 'pdf', label: 'PDF tổng hợp' },
    tex: { folder: 'latex', ext: 'tex', label: 'Mã nguồn XeLaTeX' },
    md: { folder: 'markdown', ext: 'md', label: 'Văn bản Markdown' },
  };
  const activeBundleFormats = (
    hasBuiltPackage && Array.isArray(state.effectiveConfig?.formats) && state.effectiveConfig.formats.length > 0
  )
    ? state.effectiveConfig.formats
    : ['pdf'];
  const isDefaultAllFormatsPackage = hasBuiltPackage
    && (state.identityKind === 'legacy_default' || state.identityKind === 'ext_default');
  const displayFormats = isDefaultAllFormatsPackage ? ['pdf', 'tex', 'md'] : activeBundleFormats;
  const formatFileEntries = displayFormats.map((fmt) => {
    const meta = FORMAT_META[fmt] || FORMAT_META.pdf;
    const sampleNames = versionCodes.length > 0
      ? versionCodes.map((c) => `${meta.folder}/exam_${c}.${meta.ext}`).join(', ')
      : `${meta.folder}/exam_<mã>.${meta.ext}`;
    return `${meta.label}: ${sampleNames}`;
  });
  const hasFailedAlternativeAttempt = state.phase === 'failed'
    && Boolean(state.lastAttemptedExport && state.packagingKey && isAttemptDifferentFromConfirmed(state.lastAttemptedExport, state));
  const hasUncertainAlternativeAttempt = state.phase === 'error'
    && state.lastAttemptedExport?.outcome === 'uncertain'
    && Boolean(state.packagingKey && isAttemptDifferentFromConfirmed(state.lastAttemptedExport, state));

  return (
    <div className="session-export paper-ui min-h-screen bg-canvas text-strong font-sans py-6 sm:py-8 px-4 sm:px-6 lg:px-8">
      <main className="mx-auto max-w-4xl space-y-6">
        <header className="space-y-3 border-b border-line pb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to={origin?.returnPath || (origin?.bankItemId ? bankPath(origin.bankItemId) : '/dashboard')}
                state={origin?.bankItemId ? { bankSearch: origin.bankSearch } : undefined}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-highlight hover:bg-support-bg transition-colors"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{origin?.bankItemId ? 'Về chi tiết bộ đề' : 'Tổng quan'}</span>
              </Link>
            </div>
            <Link
              to={previewLink}
              data-testid="export-link-preview"
              className="inline-flex items-center gap-1.5 rounded-lg border border-support-line bg-support-bg px-3 py-1 text-xs font-semibold text-highlight hover:bg-highlight hover:text-white transition-colors"
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Xem bản đã duyệt</span>
            </Link>
          </div>

          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-strong">Xuất tài liệu</h1>
            <p className="mt-1 text-sm text-muted leading-relaxed">
              Chọn mục đích in, xem trước bản PDF đại diện và tải trọn bộ đề thi đã phê duyệt.
            </p>
          </div>
        </header>

        {state.phase === 'loading' && (
          <div role="status" className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-6 text-muted shadow-soft">
            <Loader2 className="w-5 h-5 animate-spin text-highlight" />
            <p className="text-sm">Đang tải thông tin xuất đề…</p>
          </div>
        )}

        {state.detail && (
          <section className="rounded-2xl border border-line bg-surface p-5 sm:p-7 shadow-paper space-y-6">
            {/* 1. Snapshot Exam Summary (Read-only) */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
              <div className="min-w-0 flex-1">
                <h2 className="break-words text-xl font-bold text-strong">{state.detail.title}</h2>
                <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                  {typeof state.detail.school === 'string' && state.detail.school.trim() !== '' && (
                    <span className="inline-flex items-center rounded-full border border-line bg-canvas px-2.5 py-0.5 font-medium text-strong">
                      {state.detail.school.trim()}
                    </span>
                  )}
                  {typeof state.detail.subject === 'string' && state.detail.subject.trim() !== '' && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-support-line bg-support-bg px-2.5 py-0.5 font-medium text-highlight">
                      <BookOpen className="h-3 w-3" aria-hidden="true" />
                      Môn: {state.detail.subject.trim()}
                    </span>
                  )}
                  {state.detail.grade !== null && state.detail.grade !== undefined && String(state.detail.grade).trim() !== '' && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-support-line bg-support-bg px-2.5 py-0.5 font-medium text-highlight">
                      <GraduationCap className="h-3 w-3" aria-hidden="true" />
                      Khối {state.detail.grade}
                    </span>
                  )}
                  {Number.isFinite(Number(state.detail.duration_minutes)) && Number(state.detail.duration_minutes) > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-line bg-canvas px-2.5 py-0.5 font-medium text-strong">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {Number(state.detail.duration_minutes)} phút
                    </span>
                  )}
                  {versionCodes.length > 0 && (
                    <span className="inline-flex items-center rounded-full border border-line bg-canvas px-2.5 py-0.5 font-semibold text-strong">
                      {versionCodes.length} mã đề: {versionCodes.join(', ')}
                    </span>
                  )}
                  {getIdentityBadge()}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-approved-bg px-3 py-1 text-xs font-semibold text-approved-ink border border-approved-border">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  {statusLabel}
                </span>
              </div>
            </div>

            {showExportWorkspace && (
              <>
                {/* 2. Purpose Switcher: In đề kiểm tra vs In đề và chấm tự động (OMR) */}
                <div className="space-y-2.5">
                  <span className="block text-xs font-semibold text-muted uppercase tracking-wider">
                    Mục đích xuất đề
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <button
                      type="button"
                      data-testid="purpose-standard"
                      onClick={() => handleSelectPurpose('standard')}
                      className={`text-left rounded-xl border p-4 flex flex-col justify-between gap-3 transition-all ${!isOmrMode
                          ? 'border-highlight bg-highlight/5 ring-1 ring-highlight text-strong'
                          : 'border-line bg-canvas/50 text-ink hover:bg-rail'
                        }`}
                    >
                      <div className="space-y-1.5 w-full">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-sm text-strong">In đề kiểm tra</span>
                          <span
                            className={`w-4 h-4 rounded-full border flex items-center justify-center ${!isOmrMode ? 'border-highlight bg-highlight' : 'border-muted'
                              }`}
                          >
                            {!isOmrMode && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted leading-relaxed">
                          Phát đề cho học sinh làm trực tiếp và chấm thủ công. Trên đề có khung thông tin thí sinh và tùy chọn bảng ô điền A/B/C/D.
                        </p>
                      </div>
                      <span className="inline-flex items-center rounded-md border border-approved-border bg-approved-bg px-2 py-0.5 text-[10px] font-semibold text-approved-ink w-fit">
                        Sẵn sàng xuất PDF
                      </span>
                    </button>

                    <button
                      type="button"
                      data-testid="purpose-omr"
                      disabled={!omrExportEnabled}
                      onClick={() => handleSelectPurpose('omr')}
                      className={`text-left rounded-xl border p-4 flex flex-col justify-between gap-3 transition-all ${isOmrMode
                          ? 'border-highlight bg-highlight/5 ring-1 ring-highlight text-strong'
                          : 'border-line bg-canvas/50 text-ink hover:bg-rail'
                        }`}
                    >
                      <div className="space-y-1.5 w-full">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-sm text-strong">In đề và chấm tự động (OMR)</span>
                          <span
                            className={`w-4 h-4 rounded-full border flex items-center justify-center ${isOmrMode ? 'border-highlight bg-highlight' : 'border-muted'
                              }`}
                          >
                            {isOmrMode && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted leading-relaxed">
                          Tách riêng 1 tờ phiếu tô tròn A4 dùng chung để scan chấm trên web. Đề thi gọn hơn, không lặp khung thí sinh.
                        </p>
                      </div>
                    </button>
                  </div>
                </div>

                {/* 3. Collapsible Customization Panel (Collapsed by default) */}
                <div
                  data-testid="export-config-panel"
                  className="rounded-xl border border-line bg-canvas/60 overflow-hidden"
                >
                  <button
                    type="button"
                    data-testid="toggle-custom-panel"
                    onClick={() => setCustomOpen((prev) => !prev)}
                    aria-expanded={customOpen}
                    className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-rail transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs font-bold text-strong">
                        <Sliders className="h-4 w-4 text-highlight shrink-0" aria-hidden="true" />
                        <span>Tùy chỉnh bản in &amp; tài liệu</span>
                      </div>
                      <p className="text-[11px] text-muted mt-0.5 truncate">
                        {buildCustomSummary(selectedConfig, purpose, state.selectedDocuments, configuredExportEnabled)}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-highlight shrink-0">
                      <span>{customOpen ? 'Thu gọn' : 'Tùy chỉnh'}</span>
                      {customOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </span>
                  </button>

                  {customOpen && (
                    <div className="border-t border-line p-4 space-y-5 bg-canvas/30">
                      {!configuredExportEnabled && (
                        <div
                          data-testid="g5-config-lock-notice"
                          role="status"
                          className="rounded-xl border border-accent-border bg-accent-soft p-3 text-xs text-accent-ink flex items-start gap-2.5"
                        >
                          <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                          <p>
                            Tùy chỉnh đầu đề PDF, khung thí sinh, bảng ô điền và lọc tài liệu hiện đang tạm khóa. Hệ thống sẽ xuất đề theo bố cục mặc định.
                          </p>
                        </div>
                      )}

                      {/* Header Toggles + Quick Buttons */}
                      <div className="space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                          <div>
                            <h3 className="text-xs font-bold text-strong">Mẫu đầu đề PDF</h3>
                            <p className="text-[11px] text-muted">
                              Giá trị lấy từ bản đã duyệt — trường thiếu dữ liệu tự bỏ qua. Mã đề và số câu luôn in.
                            </p>
                          </div>
                          <div className="inline-flex rounded-lg border border-line bg-surface p-0.5 text-xs shrink-0 self-start">
                            <button
                              type="button"
                              data-testid="preset-select-all"
                              disabled={!configuredExportEnabled}
                              onClick={handleSelectAllHeaders}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${isAllHeadersSelected ? 'bg-highlight text-white' : 'text-muted hover:text-strong'
                                }`}
                            >
                              <CheckSquare className="w-3.5 h-3.5 shrink-0" />
                              <span>Chọn tất cả</span>
                            </button>
                            <button
                              type="button"
                              data-testid="preset-clear-all"
                              disabled={!configuredExportEnabled}
                              onClick={handleClearAllHeaders}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${isNoHeadersSelected ? 'bg-highlight text-white' : 'text-muted hover:text-strong'
                                }`}
                            >
                              <X className="w-3.5 h-3.5 shrink-0" />
                              <span>Bỏ chọn nhanh</span>
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                          {HEADER_FIELD_OPTIONS.map((field) => {
                            const isChecked = (configuredExportEnabled ? selectedConfig.visible_fields : DEFAULT_EXPORT_CONFIG.visible_fields).includes(field.id);
                            return (
                              <label
                                key={field.id}
                                className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 transition-colors ${!configuredExportEnabled
                                    ? 'border-line bg-surface/40 text-muted opacity-65 cursor-not-allowed'
                                    : isChecked
                                      ? 'border-highlight bg-surface text-strong cursor-pointer'
                                      : 'border-line bg-surface/70 text-ink hover:bg-rail cursor-pointer'
                                  }`}
                              >
                                <input
                                  type="checkbox"
                                  data-testid={`toggle-field-${field.id}`}
                                  disabled={!configuredExportEnabled}
                                  checked={isChecked}
                                  onChange={() => handleToggleVisibleField(field.id)}
                                  className="rounded border-line text-highlight focus:ring-highlight h-3.5 w-3.5 disabled:cursor-not-allowed"
                                />
                                <span className="font-medium truncate">{field.label}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>

                      {/* Student Box Toggles */}
                      <div className="pt-4 border-t border-line space-y-2">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                          <h3 className="text-xs font-bold text-strong">Khung thông tin thí sinh trên đề</h3>
                          {isOmrMode && (
                            <span className="text-[11px] text-highlight">
                              Mặc định tắt khi dùng phiếu OMR (thí sinh ghi trên phiếu).
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                          {STUDENT_FIELD_OPTIONS.map((field) => {
                            const isChecked = !isOmrMode && (configuredExportEnabled ? selectedConfig.visible_fields : DEFAULT_EXPORT_CONFIG.visible_fields).includes(field.id);
                            const fieldDisabled = !configuredExportEnabled || isOmrMode;
                            return (
                              <label
                                key={field.id}
                                className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 transition-colors ${fieldDisabled
                                    ? 'border-line bg-surface/40 text-muted opacity-60 cursor-not-allowed'
                                    : isChecked
                                      ? 'border-highlight bg-surface text-strong cursor-pointer'
                                      : 'border-line bg-surface/70 text-ink hover:bg-rail cursor-pointer'
                                  }`}
                              >
                                <input
                                  type="checkbox"
                                  data-testid={`toggle-field-${field.id}`}
                                  disabled={fieldDisabled}
                                  checked={isChecked}
                                  onChange={() => handleToggleVisibleField(field.id)}
                                  className="rounded border-line text-highlight focus:ring-highlight h-3.5 w-3.5 disabled:cursor-not-allowed"
                                />
                                <span className="font-medium truncate">{field.label}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>

                      {/* Dynamic Written Boxes Toggle */}
                      <div className="pt-4 border-t border-line space-y-2">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                          <h3 className="text-xs font-bold text-strong">Bảng ghi đáp án thủ công</h3>
                          {isOmrMode && (
                            <span className="text-[11px] text-highlight">
                              Không dùng khi đã tách phiếu tô OMR riêng.
                            </span>
                          )}
                        </div>
                        <label
                          className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${!configuredExportEnabled || isOmrMode
                              ? 'border-line bg-surface/40 text-muted opacity-60 cursor-not-allowed'
                              : selectedConfig.answer_sheet === 'written_boxes'
                                ? 'border-highlight bg-surface text-strong cursor-pointer'
                                : 'border-line bg-surface/70 text-ink hover:bg-rail cursor-pointer'
                            }`}
                        >
                          <input
                            type="checkbox"
                            data-testid="toggle-written-boxes"
                            disabled={!configuredExportEnabled || isOmrMode}
                            checked={configuredExportEnabled && !isOmrMode && selectedConfig.answer_sheet === 'written_boxes'}
                            onChange={(e) => controller.setConfig({
                              answer_sheet: e.target.checked ? 'written_boxes' : 'none',
                            })}
                            className="rounded border-line text-highlight focus:ring-highlight h-3.5 w-3.5 disabled:cursor-not-allowed"
                          />
                          <span className="font-medium">
                            {questionCount && tierCount
                              ? `Thêm bảng ô vuông A/B/C/D (lưới 10 cột · ${tierCount} tầng theo đề ${questionCount} câu) ở đầu đề`
                              : 'Thêm bảng ô vuông A/B/C/D (lưới 10 cột theo số câu của đề) ở đầu đề'}
                          </span>
                        </label>
                      </div>

                      {/* Teacher Documents Toggles (G5 split documents support) */}
                      <div className="pt-4 border-t border-line space-y-2">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                          <h3 className="text-xs font-bold text-strong">Tách tài liệu giáo viên</h3>
                        </div>
                        <p className="text-[11px] text-muted">
                          Chọn các tài liệu giáo viên đi kèm trong gói tải về (tách riêng <code>answer_key.pdf</code> và <code>solutions.pdf</code> khỏi đề thi <code>exam_&lt;mã&gt;.pdf</code>).
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          <label className="flex items-center gap-2 rounded-lg border border-line bg-surface/50 px-3 py-2 text-ink cursor-pointer">
                            <input
                              type="checkbox"
                              data-testid="toggle-doc-answer-key"
                              checked={(state.selectedDocuments || DEFAULT_DOCUMENTS).includes('answer_key')}
                              disabled={isBusy || !configuredExportEnabled}
                              onChange={(e) => {
                                const current = new Set(state.selectedDocuments || DEFAULT_DOCUMENTS);
                                current.add('exam');
                                if (e.target.checked) current.add('answer_key');
                                else current.delete('answer_key');
                                controller.setDocuments(Array.from(current));
                              }}
                              className="rounded border-line text-highlight focus:ring-highlight h-3.5 w-3.5"
                            />
                            <span className="font-medium">Kèm bảng đáp án (answer_key.pdf)</span>
                          </label>
                          <label className="flex items-center gap-2 rounded-lg border border-line bg-surface/50 px-3 py-2 text-ink cursor-pointer">
                            <input
                              type="checkbox"
                              data-testid="toggle-doc-solutions"
                              checked={(state.selectedDocuments || DEFAULT_DOCUMENTS).includes('solutions')}
                              disabled={isBusy || !configuredExportEnabled}
                              onChange={(e) => {
                                const current = new Set(state.selectedDocuments || DEFAULT_DOCUMENTS);
                                current.add('exam');
                                if (e.target.checked) current.add('solutions');
                                else current.delete('solutions');
                                controller.setDocuments(Array.from(current));
                              }}
                              className="rounded border-line text-highlight focus:ring-highlight h-3.5 w-3.5"
                            />
                            <span className="font-medium">Kèm lời giải chi tiết (solutions.pdf)</span>
                          </label>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* 4. Representative PDF Preview (code 101 or first public code, NO dropdown) */}
                <div
                  data-testid="export-pdf-preview"
                  className="rounded-xl border border-line bg-canvas/60 p-4 sm:p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-line pb-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-xs font-bold text-strong">
                          {isOmrMode && omrPreviewTab === 'sheet'
                            ? 'Xem trước Phiếu tô OMR độc lập · omr_sheet.pdf'
                            : repCode
                              ? `Xem trước bản PDF đại diện · Mã đề ${repCode}`
                              : 'Xem trước bản PDF đại diện'}
                        </h3>
                        {isDraftDirty && (
                          <span
                            data-testid="preview-draft-badge"
                            className="inline-flex items-center rounded-full border border-accent-border bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent-ink"
                          >
                            Đang xem cấu hình nháp mới
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-muted">
                        {isOmrMode && omrPreviewTab === 'sheet'
                          ? 'Một trang A4 riêng dùng chung cho mọi mã đề; thí sinh tự tô SBD và Mã đề.'
                          : versionCodes.length > 0
                            ? `Gói tải về gồm đầy đủ ${versionCodes.length} mã đã duyệt (${versionCodes.join(', ')}) theo cùng bố cục này.`
                            : 'Bản xem trước bố cục đề thi — tệp PDF chính thức sẽ được tạo khi bấm tải gói đề.'}
                      </p>
                    </div>

                    {isOmrMode && (
                      <div className="inline-flex items-center rounded-lg border border-line bg-surface p-0.5 text-xs shrink-0 self-start">
                        <button
                          type="button"
                          data-testid="omr-tab-exam"
                          onClick={() => setOmrPreviewTab('exam')}
                          className={`px-2.5 py-1 rounded-md font-medium transition-colors ${omrPreviewTab === 'exam' ? 'bg-highlight text-white' : 'text-muted hover:text-strong'
                            }`}
                        >
                          {repCode ? `Đề thi (exam_${repCode}.pdf)` : 'Đề thi (PDF đại diện)'}
                        </button>
                        <button
                          type="button"
                          data-testid="omr-tab-sheet"
                          onClick={() => setOmrPreviewTab('sheet')}
                          className={`px-2.5 py-1 rounded-md font-medium transition-colors ${omrPreviewTab === 'sheet' ? 'bg-highlight text-white' : 'text-muted hover:text-strong'
                            }`}
                        >
                          Phiếu tô OMR (omr_sheet.pdf)
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="overflow-x-auto pb-1">
                    {isOmrMode && omrPreviewTab === 'sheet' ? (
                      <OmrSheetPreview detail={state.detail} />
                    ) : (
                      <ExamPdfPreview
                        detail={state.detail}
                        config={configuredExportEnabled ? selectedConfig : DEFAULT_EXPORT_CONFIG}
                        purpose={purpose}
                      />
                    )}
                  </div>
                </div>
              </>
            )}

            {/* 5. Package Output Document List + Primary Actions */}
            <div data-testid="export-package-section" className="rounded-xl border border-line bg-canvas/60 p-4 sm:p-5 space-y-4">
              {showExportWorkspace && (() => {
                const draftDocs = (state.selectedDocuments || DEFAULT_DOCUMENTS).filter(
                  (doc) => doc !== 'omr_sheet',
                );
                const draftFormats = Array.isArray(selectedConfig.formats) && selectedConfig.formats.length > 0
                  ? selectedConfig.formats
                  : ['pdf'];
                const samplePdfNames = versionCodes.length > 0
                  ? versionCodes.map((c) => `pdf/exam_${c}.pdf`).join(', ')
                  : 'pdf/exam_<mã>.pdf';
                const sampleTexNames = versionCodes.length > 0
                  ? versionCodes.map((c) => `latex/exam_${c}.tex`).join(', ')
                  : 'latex/exam_<mã>.tex';
                const sampleMdNames = versionCodes.length > 0
                  ? versionCodes.map((c) => `markdown/exam_${c}.md`).join(', ')
                  : 'markdown/exam_<mã>.md';
                const omrBlocked = isOmrMode && !omrExportEnabled;

                return (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-strong uppercase tracking-wider">
                      <FileArchive className="w-4 h-4 text-highlight shrink-0" aria-hidden="true" />
                      <span>Gói tài liệu sẽ tải</span>
                    </div>
                    <span className="text-[11px] text-muted">
                      {configuredExportEnabled
                        ? 'Tách đề thi học sinh & tài liệu giáo viên theo cấu hình'
                        : 'Gói đề thi chuẩn mặc định'}
                    </span>
                  </div>

                  {configuredExportEnabled ? (
                    <div
                      data-testid="output-documents-list"
                      className="rounded-lg border border-line bg-surface p-3.5 space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="text-[11px] font-bold uppercase tracking-wide text-highlight">
                          Cấu trúc gói tài liệu
                        </span>
                        <span className="inline-flex items-center rounded border border-approved-border bg-approved-bg px-1.5 py-0.5 text-[10px] font-semibold text-approved-ink">
                          Trong ZIP theo cấu hình
                        </span>
                      </div>
                      <ul className="space-y-1 text-ink">
                        {draftFormats.includes('pdf') && draftDocs.includes('exam') && (
                          <li>
                            • <code>{samplePdfNames}</code> — Đề thi cho học sinh (không kèm đáp án hay lời giải)
                          </li>
                        )}
                        {draftFormats.includes('pdf') && draftDocs.includes('answer_key') && (
                          <li>
                            • <code>pdf/answer_key.pdf</code> — Bảng đáp án tổng hợp tất cả mã đề
                          </li>
                        )}
                        {draftFormats.includes('pdf') && draftDocs.includes('solutions') && (
                          <li>
                            • <code>pdf/solutions.pdf</code> — Lời giải chi tiết tổng hợp theo từng mã đề
                          </li>
                        )}
                        {draftFormats.includes('pdf') && isOmrMode && (
                          <li>
                            • <code>pdf/omr_sheet.pdf</code> — {omrExportEnabled
                              ? 'Phiếu tô OMR độc lập (1 trang A4 dùng chung)'
                              : 'Phiếu tô OMR hiện chưa khả dụng'}
                          </li>
                        )}
                        {draftFormats.includes('tex') && (
                          <li>• <code>{sampleTexNames}</code> &amp; <code>latex/README_huong_dan_bien_dich.txt</code></li>
                        )}
                        {draftFormats.includes('md') && (
                          <li>• <code>{sampleMdNames}</code></li>
                        )}
                        <li>• Kèm <code>README.txt</code></li>
                      </ul>
                      {hasBuiltPackage && isDefaultAllFormatsPackage && (
                        <p className="text-[11px] text-muted">
                          Gói đã tạo hiện tại là gói mặc định: {formatFileEntries.join(' · ')}.
                        </p>
                      )}
                      {hasBuiltPackage && !isDefaultAllFormatsPackage && state.effectiveConfig && (
                        <p className="text-[11px] text-muted">
                          Gói đã tạo gần nhất: định dạng{' '}
                          <code>{(state.effectiveConfig.formats || ['pdf']).join(', ')}</code>.
                        </p>
                      )}
                      {omrBlocked && (
                        <div
                          data-testid="omr-lock-notice"
                          role="status"
                          className="rounded-md border border-accent-border bg-accent-soft px-2.5 py-1.5 text-[11px] text-accent-ink leading-snug"
                        >
                          Chế độ xuất phiếu OMR hiện chưa khả dụng. Vui lòng chọn &ldquo;In đề kiểm tra&rdquo; để tiếp tục.
                        </div>
                      )}
                    </div>
                  ) : (
                    <div
                      data-testid="output-documents-list"
                      className="grid grid-cols-1 gap-3 text-xs"
                    >
                      <div
                        data-testid="current-bundle-structure"
                        className="rounded-lg border border-line bg-surface p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-[11px] font-bold uppercase tracking-wide text-highlight">
                            Cấu trúc gói tải về
                          </span>
                          <span className="inline-flex items-center rounded border border-approved-border bg-approved-bg px-1.5 py-0.5 text-[10px] font-semibold text-approved-ink">
                            Trong ZIP tải về
                          </span>
                        </div>
                        <ul className="space-y-1 text-ink">
                          {formatFileEntries.map((entry, idx) => (
                            <li key={idx}>• <code>{entry}</code></li>
                          ))}
                          <li>• Kèm <code>README.txt</code></li>
                        </ul>
                        <p className="text-[11px] text-ink leading-relaxed">
                          Mỗi file <code>exam_&lt;mã&gt;.*</code> hiện chứa trọn bộ theo thứ tự: <strong>Đề thi → Bảng đáp án của mã đó → Lời giải chi tiết</strong> (chưa tách file <code>answer_key.pdf</code> / <code>solutions.pdf</code> riêng).
                        </p>
                        <div
                          data-testid="current-bundle-print-warning"
                          className="rounded-md border border-accent-border bg-accent-soft px-2.5 py-1.5 text-[11px] text-accent-ink leading-snug"
                        >
                          Lưu ý khi in phát thí sinh: bản PDF hiện tại vẫn chứa kèm đáp án và lời giải ở các trang sau; hãy chọn đúng dải trang phần đề thi trước khi in phát.
                        </div>
                      </div>
                    </div>
                  )}
                </>
                );
              })()}

              {state.phase === 'blocked' && (
                <div role="alert" className="rounded-xl border border-accent-border bg-accent-soft p-4 text-xs text-accent-ink flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-accent-ink mt-0.5" />
                  <p>{state.error}</p>
                </div>
              )}

              {state.phase === 'unwired' && (
                <div role="status" className="rounded-xl border border-support-line bg-support-bg p-4 text-xs text-highlight flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-highlight mt-0.5" />
                  <p>
                    {privateExportEnabled
                      ? 'Lượt tạo đề đã sẵn sàng để xuất đề, nhưng tính năng xuất tài liệu chưa được kết nối.'
                      : 'Tính năng xuất đề đang tắt trong môi trường này.'}
                  </p>
                </div>
              )}

              {state.phase === 'ready_to_export' && (
                <div className="space-y-3 pt-1">
                  {state.error && <p role="alert" className="text-xs text-danger">{state.error}</p>}
                  <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        data-testid="primary-export-btn"
                        disabled={isBusy || (isOmrMode && !omrExportEnabled)}
                        onClick={() => void controller.startExport()}
                        className={primaryButtonClass}
                      >
                      {state.busyAction === 'export' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Đang chuẩn bị tài liệu…</span>
                        </>
                      ) : (
                        <>
                          <Download className="w-4 h-4" />
                          <span>Tải gói PDF in ấn (ZIP)</span>
                        </>
                      )}
                    </button>
                    <span className="text-xs text-muted">
                      Gồm PDF chuẩn in ấn theo đúng bản xem trước ở trên.
                    </span>
                  </div>
                </div>
              )}

              {state.phase === 'preparing' && (
                <div className="space-y-4">
                  <div role="status" className="rounded-xl border border-support-line bg-support-bg p-4 text-xs text-highlight flex items-center gap-3">
                    <Loader2 className="w-4 h-4 animate-spin text-highlight shrink-0" />
                    <p>
                      Đang biên dịch PDF và chuẩn bị tài liệu… Vui lòng giữ nguyên trang hoặc quay lại sau.
                    </p>
                  </div>
                  <div>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void controller.refreshStatus()}
                      className={buttonClass}
                    >
                      {state.busyAction === 'refresh' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Đang kiểm tra…</span>
                        </>
                      ) : (
                        <>
                          <RefreshCw className="w-4 h-4" />
                          <span>Kiểm tra trạng thái</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {state.phase === 'poll_timeout' && (
                <div className="space-y-4">
                  <div role="status" className="rounded-xl border border-accent-border bg-accent-soft p-4 text-xs text-accent-ink flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-accent-ink mt-0.5" />
                    <p>{state.error}</p>
                  </div>
                  <div>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void controller.refreshStatus()}
                      className={buttonClass}
                    >
                      {state.busyAction === 'refresh' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Đang kiểm tra…</span>
                        </>
                      ) : (
                        <>
                          <RefreshCw className="w-4 h-4" />
                          <span>Kiểm tra trạng thái</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {state.phase === 'ready_to_download' && (
                <div className="space-y-4">
                  <div
                    data-testid="ready-package-card"
                    role="status"
                    className="rounded-xl border border-approved-border bg-approved-bg p-4 text-xs text-approved-ink flex items-start gap-2.5"
                  >
                    <CheckCircle2 className="w-5 h-5 text-approved-ink shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-semibold">
                        Gói đề thi đã sẵn sàng để tải xuống ({state.artifact?.filename}).
                      </p>
                      <p className="text-[11px] text-approved-ink">
                        {describeBuiltPackage(state.effectiveConfig, state.identityKind)}
                      </p>
                      {artifactSizeText && (
                        <p className="text-[11px] text-approved-ink">
                          Dung lượng gói ZIP: <strong>{artifactSizeText}</strong>
                        </p>
                      )}
                      {state.packagingKey && (
                        <p className="text-[11px] text-muted">
                          Mã gói: <code className="font-mono text-strong">{state.packagingKey}</code>
                        </p>
                      )}
                    </div>
                  </div>

                  {isDraftDirty && (
                    <div
                      data-testid="draft-differs-banner"
                      role="status"
                      className="rounded-xl border border-accent-border bg-accent-soft p-3.5 text-xs text-accent-ink flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                    >
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <p>
                          Cấu hình bạn đang xem trước khác với gói đã tạo (<code>{state.artifact?.filename}</code>). Tải ZIP hiện tại sẽ tải gói cũ; hãy bấm tạo gói mới để áp dụng thay đổi.
                        </p>
                      </div>
                      <button
                        type="button"
                        data-testid="rebuild-draft-export-btn"
                        disabled={isBusy || (isOmrMode && !omrExportEnabled)}
                        onClick={() => void controller.startExport()}
                        className={`${primaryButtonClass} shrink-0 text-xs px-3.5 py-2`}
                      >
                        {state.busyAction === 'export' ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Đang tạo gói mới…</span>
                          </>
                        ) : (
                          <>
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Tạo gói mới theo cấu hình đang chọn</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void controller.download()}
                      className={primaryButtonClass}
                    >
                      {state.busyAction === 'download' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Đang lấy liên kết tải…</span>
                        </>
                      ) : (
                        <>
                          <Download className="w-4 h-4" />
                          <span>{isDraftDirty ? 'Tải gói đã tạo (ZIP)' : 'Tải gói ZIP'}</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void controller.refreshStatus()}
                      className={buttonClass}
                    >
                      <RefreshCw className="w-4 h-4" />
                      <span>Làm mới trạng thái</span>
                    </button>
                  </div>
                  <div className="border-t border-line pt-4">
                    <ExportFiles
                      key={state.packagingKey ?? 'legacy'}
                      sessionId={sessionId}
                      packagingKey={state.packagingKey}
                      isCurrent={isCurrent}
                      checkPackage={controller.inspectConfirmedPackage}
                      listFiles={listExportFiles}
                      downloadFile={downloadExportFile}
                    />
                  </div>
                </div>
              )}

              {state.phase === 'failed' && (
                <div className="space-y-4">
                  <div role="alert" className="rounded-xl border border-danger-border bg-danger-soft p-4 text-xs text-danger flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 shrink-0 text-danger mt-0.5" />
                    <div className="space-y-1">
                      <p>{state.error}</p>
                      {hasFailedAlternativeAttempt && (
                        <p className="text-[11px] text-danger/90">
                          Bấm <strong>Thử đóng gói lại</strong> sẽ gửi lại đúng cấu hình yêu cầu vừa thất bại; hoặc bạn có thể kiểm tra lại gói đã tạo trước đó (<code>{state.packagingKey}</code>).
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void controller.replayExport()}
                      className={primaryButtonClass}
                    >
                      {state.busyAction === 'export' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Đang thử lại…</span>
                        </>
                      ) : (
                        <>
                          <RefreshCw className="w-4 h-4" />
                          <span>Thử đóng gói lại</span>
                        </>
                      )}
                    </button>
                    {hasFailedAlternativeAttempt && (
                      <button
                        type="button"
                        data-testid="return-confirmed-package-btn"
                        disabled={isBusy}
                        onClick={() => void controller.inspectConfirmedPackage()}
                        className={buttonClass}
                      >
                        <RefreshCw className="w-4 h-4" />
                        <span>Quay lại kiểm tra gói trước đó</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {state.phase === 'error' && (
                <div className="space-y-4">
                  <div role="alert" className="rounded-xl border border-danger-border bg-danger-soft p-4 text-xs text-danger flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 shrink-0 text-danger mt-0.5" />
                    <div className="space-y-1">
                      <p>{state.error}</p>
                      {hasUncertainAlternativeAttempt && (
                        <p className="text-[11px] text-danger/90">
                          Yêu cầu đóng gói mới chưa rõ kết quả; nút đối soát bên dưới sẽ kiểm tra đúng yêu cầu vừa gửi thay vì đọc nhầm gói cũ (<code>{state.packagingKey}</code>).
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void controller.refreshStatus()}
                      className={buttonClass}
                    >
                      <RefreshCw className="w-4 h-4" />
                      <span>{hasUncertainAlternativeAttempt ? 'Đối soát yêu cầu vừa gửi' : 'Kiểm tra trạng thái'}</span>
                    </button>
                    {hasUncertainAlternativeAttempt && (
                      <button
                        type="button"
                        data-testid="return-confirmed-package-btn"
                        disabled={isBusy}
                        onClick={() => void controller.inspectConfirmedPackage()}
                        className={buttonClass}
                      >
                        <RefreshCw className="w-4 h-4" />
                        <span>Quay lại kiểm tra gói trước đó</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {state.phase === 'ready_to_download' && state.error && (
                <div role="alert" className="rounded-xl border border-danger-border bg-danger-soft p-4 text-xs text-danger flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-danger mt-0.5" />
                  <p>{state.error}</p>
                </div>
              )}
            </div>

            {/* 6. Secondary Drawer: Định dạng nâng cao (LaTeX, Markdown) */}
            {showExportWorkspace && (
              <div
                data-testid="other-formats-drawer"
                className="rounded-xl border border-line bg-canvas/60 overflow-hidden"
              >
                <button
                  type="button"
                  data-testid="toggle-other-formats"
                  onClick={() => setOtherFormatsOpen((prev) => !prev)}
                  aria-expanded={otherFormatsOpen}
                  className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-semibold text-muted hover:text-strong hover:bg-rail transition-colors"
                >
                  <span>Định dạng nâng cao</span>
                  <span className="inline-flex items-center gap-1 shrink-0">
                    <span>{otherFormatsOpen ? 'Thu gọn' : 'Mở rộng'}</span>
                    {otherFormatsOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </span>
                </button>

                {otherFormatsOpen && (
                  <div className="border-t border-line p-4 space-y-3 bg-surface/60">
                    {!configuredExportEnabled && (
                      <div
                        data-testid="g5-other-formats-lock-notice"
                        role="status"
                        className="rounded-xl border border-accent-border bg-accent-soft p-3 text-xs text-accent-ink flex items-start gap-2.5"
                      >
                        <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                        <p>
                          Tùy chọn thêm định dạng nâng cao hiện chưa khả dụng. Sau khi tải gói PDF ở trên, thầy cô vẫn có thể tải từng tệp LaTeX hoặc Markdown riêng lẻ tại mục <strong>Định dạng tài liệu</strong>.
                        </p>
                      </div>
                    )}
                    <p className="text-[11px] text-muted">
                      Chọn thêm định dạng nguồn để đóng gói cùng bản PDF mặc định khi tải về:
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      {[
                        {
                          id: 'tex',
                          label: 'LaTeX (.tex)',
                          description: 'Phục vụ chỉnh sửa công thức và bố cục đề thi.',
                        },
                        {
                          id: 'md',
                          label: 'Markdown (.md)',
                          description: 'Phục vụ chỉnh sửa nội dung dưới dạng văn bản.',
                        },
                      ].map((fmt) => {
                        const checked = (Array.isArray(selectedConfig.formats) ? selectedConfig.formats : ['pdf']).includes(fmt.id);
                        return (
                          <label
                            key={fmt.id}
                            className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 transition-colors ${!configuredExportEnabled
                                ? 'border-line bg-surface/40 text-muted opacity-60 cursor-not-allowed'
                                : checked
                                  ? 'border-highlight bg-surface text-strong cursor-pointer'
                                  : 'border-line bg-surface/70 text-ink hover:bg-rail cursor-pointer'
                              }`}
                          >
                            <input
                              type="checkbox"
                              data-testid={`toggle-format-${fmt.id}`}
                              disabled={!configuredExportEnabled || isBusy}
                              checked={checked}
                              onChange={() => handleToggleAdvancedFormat(fmt.id)}
                              className="mt-0.5 rounded border-line text-highlight focus:ring-highlight h-3.5 w-3.5 disabled:cursor-not-allowed"
                            />
                            <span className="space-y-0.5">
                              <span className="block font-semibold text-strong">{fmt.label}</span>
                              <span className="block text-[11px] text-muted">{fmt.description}</span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {!state.detail && state.phase === 'error' && (
          <div className="space-y-4">
            <div role="alert" className="rounded-xl border border-danger-border bg-danger-soft p-4 text-xs text-danger flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 text-danger mt-0.5" />
              <p>{state.error}</p>
            </div>
            <div>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void controller.load(sessionId, { accountKey })}
                className={buttonClass}
              >
                <RefreshCw className="w-4 h-4" />
                <span>Thử tải lại</span>
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
