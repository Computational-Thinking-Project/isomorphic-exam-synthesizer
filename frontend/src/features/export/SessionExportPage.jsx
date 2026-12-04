import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { Link, useParams } from 'react-router-dom';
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
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Layers,
  Loader2,
  Lock,
  RefreshCw,
  Sliders,
  X,
} from 'lucide-react';
import { stage3PreviewPath } from '../../sessionPaths.js';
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
  createExportController,
  HEADER_VISIBLE_FIELDS,
  STUDENT_VISIBLE_FIELDS,
} from './exportController.js';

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

function buildCustomSummary(config, documents, purpose) {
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

  const teacherParts = [];
  if (documents.includes('answer_key')) teacherParts.push('Đáp án');
  if (documents.includes('solutions')) teacherParts.push('Lời giải');
  const teacherLabel = teacherParts.length > 0
    ? `Kèm ${teacherParts.join(' & ')}`
    : 'Không kèm đáp án/lời giải';

  return `${headerLabel} · ${studentLabel}${sheetLabel} · ${teacherLabel}`;
}

export default function SessionExportPage({
  loadSession = getSessionDetail,
  getStatus = getExportStatus,
  triggerExport = defaultTriggerExport,
  issueDownloadUrl = defaultIssueDownloadUrl,
  fetchAnswerKey = defaultFetchAnswerKey,
  openDownload = defaultOpenDownload,
}) {
  const { sessionId } = useParams();
  const accountKey = useAuthStore((state) => `${state.user?.id ?? ''}:${state.sessionVersion}`);

  return (
    <SessionExportView
      key={`${accountKey}:${sessionId}`}
      sessionId={sessionId}
      accountKey={accountKey}
      loadSession={loadSession}
      getStatus={getStatus}
      triggerExport={triggerExport}
      issueDownloadUrl={issueDownloadUrl}
      fetchAnswerKey={fetchAnswerKey}
      openDownload={openDownload}
    />
  );
}

function SessionExportView({
  sessionId,
  accountKey,
  loadSession,
  getStatus,
  triggerExport,
  issueDownloadUrl,
  fetchAnswerKey,
  openDownload,
}) {
  const isCurrent = useCallback(() => {
    const auth = useAuthStore.getState();
    return auth.status === 'authenticated' && `${auth.user?.id ?? ''}:${auth.sessionVersion}` === accountKey;
  }, [accountKey]);

  const [controller] = useState(() =>
    createExportController({
      loadSession,
      getStatus,
      triggerExport,
      issueDownloadUrl,
      fetchAnswerKey,
      openDownload,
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
  const selectedDocuments = state.selectedDocuments || ['exam', 'answer_key', 'solutions'];
  const purpose = state.purpose || 'standard';
  const isOmrMode = purpose === 'omr';

  const questionCount = resolveQuestionCount(state.detail);
  const tierCount = Math.ceil(questionCount / 10);
  const versionCodes = resolveVersionCodes(state.detail);
  const repCode = selectRepresentativeCode(state.detail);

  const selectedHeaderCount = HEADER_VISIBLE_FIELDS.filter((f) => selectedConfig.visible_fields.includes(f)).length;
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

  const handleToggleTeacherDoc = (docKey) => {
    const next = new Set(selectedDocuments);
    if (next.has(docKey)) {
      next.delete(docKey);
    } else {
      next.add(docKey);
    }
    controller.setDocuments(Array.from(next));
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
          Gói EXT v3.1 mặc định (mã 101, 102...)
        </span>
      );
    }
    if (state.identityKind === 'legacy_default') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-0.5 text-xs font-semibold text-muted border border-line">
          Gói chuẩn MVP
        </span>
      );
    }
    return null;
  };

  const examFileDescription = versionCodes.length > 0
    ? `Đề thi PDF (${versionCodes.length} mã: ${versionCodes.map((c) => `exam_${c}.pdf`).join(', ')})`
    : 'Đề thi PDF theo từng mã đề (pdf/exam_<mã>.pdf)';
  const includeAnswerKey = selectedDocuments.includes('answer_key');
  const includeSolutions = selectedDocuments.includes('solutions');

  return (
    <div className="session-export paper-ui min-h-screen bg-canvas text-strong font-sans py-6 sm:py-8 px-4 sm:px-6 lg:px-8">
      <main className="mx-auto max-w-4xl space-y-6">
        {/* Top Navigation & Step Badge */}
        <header className="space-y-3 border-b border-line pb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/dashboard"
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-highlight hover:bg-support-bg transition-colors"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Thư viện đề</span>
              </Link>
              <span className="text-line" aria-hidden="true">/</span>
              <span className="inline-flex shrink-0 items-center rounded-full border border-support-line bg-support-bg px-2.5 py-0.5 text-xs font-semibold text-highlight">
                Bước 3/3 · Xuất đề &amp; In ấn
              </span>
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
            <h1 className="text-2xl sm:text-3xl font-bold text-strong">Xuất đề &amp; In ấn</h1>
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
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-approved-bg px-3 py-1 text-xs font-semibold text-approved-ink border border-approved-border">
                <Lock className="h-3 w-3" aria-hidden="true" />
                {statusLabel}
              </span>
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
                      className={`text-left rounded-xl border p-4 flex flex-col justify-between gap-3 transition-all ${
                        !isOmrMode
                          ? 'border-highlight bg-highlight/5 ring-1 ring-highlight text-strong'
                          : 'border-line bg-canvas/50 text-ink hover:bg-rail'
                      }`}
                    >
                      <div className="space-y-1.5 w-full">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-sm text-strong">In đề kiểm tra</span>
                          <span
                            className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                              !isOmrMode ? 'border-highlight bg-highlight' : 'border-muted'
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
                      onClick={() => handleSelectPurpose('omr')}
                      className={`text-left rounded-xl border p-4 flex flex-col justify-between gap-3 transition-all ${
                        isOmrMode
                          ? 'border-highlight bg-highlight/5 ring-1 ring-highlight text-strong'
                          : 'border-line bg-canvas/50 text-ink hover:bg-rail'
                      }`}
                    >
                      <div className="space-y-1.5 w-full">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-sm text-strong">In đề và chấm tự động (OMR)</span>
                          <span
                            className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                              isOmrMode ? 'border-highlight bg-highlight' : 'border-muted'
                            }`}
                          >
                            {isOmrMode && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted leading-relaxed">
                          Tách riêng 1 tờ phiếu tô tròn A4 dùng chung để scan chấm trên web (#123). Đề thi gọn hơn, không lặp khung thí sinh.
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-md border border-accent-border bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent-ink w-fit">
                        <Lock className="w-3 h-3" />
                        Đang kiểm định bản in (I-EXT-04)
                      </span>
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
                        {buildCustomSummary(selectedConfig, selectedDocuments, purpose)}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-highlight shrink-0">
                      <span>{customOpen ? 'Thu gọn' : 'Tùy chỉnh'}</span>
                      {customOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </span>
                  </button>

                  {customOpen && (
                    <div className="border-t border-line p-4 space-y-5 bg-canvas/30">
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
                              onClick={handleSelectAllHeaders}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-medium transition-colors ${
                                isAllHeadersSelected ? 'bg-highlight text-white' : 'text-muted hover:text-strong'
                              }`}
                            >
                              <CheckSquare className="w-3.5 h-3.5 shrink-0" />
                              <span>Chọn tất cả</span>
                            </button>
                            <button
                              type="button"
                              data-testid="preset-clear-all"
                              onClick={handleClearAllHeaders}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-medium transition-colors ${
                                isNoHeadersSelected ? 'bg-highlight text-white' : 'text-muted hover:text-strong'
                              }`}
                            >
                              <X className="w-3.5 h-3.5 shrink-0" />
                              <span>Bỏ chọn nhanh</span>
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                          {HEADER_FIELD_OPTIONS.map((field) => {
                            const isChecked = selectedConfig.visible_fields.includes(field.id);
                            return (
                              <label
                                key={field.id}
                                className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 cursor-pointer transition-colors ${
                                  isChecked
                                    ? 'border-highlight bg-surface text-strong'
                                    : 'border-line bg-surface/70 text-ink hover:bg-rail'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  data-testid={`toggle-field-${field.id}`}
                                  checked={isChecked}
                                  onChange={() => handleToggleVisibleField(field.id)}
                                  className="rounded border-line text-highlight focus:ring-highlight h-3.5 w-3.5"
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
                            const isChecked = !isOmrMode && selectedConfig.visible_fields.includes(field.id);
                            return (
                              <label
                                key={field.id}
                                className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 transition-colors ${
                                  isOmrMode
                                    ? 'border-line bg-surface/40 text-muted opacity-60 cursor-not-allowed'
                                    : isChecked
                                      ? 'border-highlight bg-surface text-strong cursor-pointer'
                                      : 'border-line bg-surface/70 text-ink hover:bg-rail cursor-pointer'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  data-testid={`toggle-field-${field.id}`}
                                  disabled={isOmrMode}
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
                          className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                            isOmrMode
                              ? 'border-line bg-surface/40 text-muted opacity-60 cursor-not-allowed'
                              : selectedConfig.answer_sheet === 'written_boxes'
                                ? 'border-highlight bg-surface text-strong cursor-pointer'
                                : 'border-line bg-surface/70 text-ink hover:bg-rail cursor-pointer'
                          }`}
                        >
                          <input
                            type="checkbox"
                            data-testid="toggle-written-boxes"
                            disabled={isOmrMode}
                            checked={!isOmrMode && selectedConfig.answer_sheet === 'written_boxes'}
                            onChange={(e) => controller.setConfig({
                              answer_sheet: e.target.checked ? 'written_boxes' : 'none',
                            })}
                            className="rounded border-line text-highlight focus:ring-highlight h-3.5 w-3.5 disabled:cursor-not-allowed"
                          />
                          <span className="font-medium">
                            Thêm bảng ô vuông A/B/C/D (lưới 10 cột · {tierCount} tầng theo đề {questionCount} câu) ở đầu đề
                          </span>
                        </label>
                      </div>

                      {/* Teacher Documents Toggles */}
                      <div className="pt-4 border-t border-line space-y-2">
                        <h3 className="text-xs font-bold text-strong">Tài liệu giáo viên đi kèm</h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          <label
                            className={`flex items-center gap-2 rounded-lg border px-3 py-2 cursor-pointer transition-colors ${
                              includeAnswerKey
                                ? 'border-highlight bg-surface text-strong'
                                : 'border-line bg-surface/70 text-ink hover:bg-rail'
                            }`}
                          >
                            <input
                              type="checkbox"
                              data-testid="toggle-doc-answer-key"
                              checked={includeAnswerKey}
                              onChange={() => handleToggleTeacherDoc('answer_key')}
                              className="rounded border-line text-highlight focus:ring-highlight h-3.5 w-3.5"
                            />
                            <span className="font-medium">Kèm bảng đáp án (answer_key.pdf)</span>
                          </label>
                          <label
                            className={`flex items-center gap-2 rounded-lg border px-3 py-2 cursor-pointer transition-colors ${
                              includeSolutions
                                ? 'border-highlight bg-surface text-strong'
                                : 'border-line bg-surface/70 text-ink hover:bg-rail'
                            }`}
                          >
                            <input
                              type="checkbox"
                              data-testid="toggle-doc-solutions"
                              checked={includeSolutions}
                              onChange={() => handleToggleTeacherDoc('solutions')}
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
                    <div>
                      <h3 className="text-xs font-bold text-strong">
                        {isOmrMode && omrPreviewTab === 'sheet'
                          ? 'Xem trước Phiếu tô OMR độc lập · omr_sheet.pdf'
                          : `Xem trước bản PDF đại diện · Mã đề ${repCode}`}
                      </h3>
                      <p className="text-[11px] text-muted mt-0.5">
                        {isOmrMode && omrPreviewTab === 'sheet'
                          ? 'Một trang A4 riêng dùng chung cho mọi mã đề; thí sinh tự tô SBD và Mã đề.'
                          : versionCodes.length > 0
                            ? `Gói tải về gồm đầy đủ ${versionCodes.length} mã đã duyệt (${versionCodes.join(', ')}) theo cùng bố cục này.`
                            : 'Gói tải về áp dụng bố cục này cho toàn bộ mã đề đã phê duyệt.'}
                      </p>
                    </div>

                    {isOmrMode && (
                      <div className="inline-flex items-center rounded-lg border border-line bg-surface p-0.5 text-xs shrink-0 self-start">
                        <button
                          type="button"
                          data-testid="omr-tab-exam"
                          onClick={() => setOmrPreviewTab('exam')}
                          className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                            omrPreviewTab === 'exam' ? 'bg-highlight text-white' : 'text-muted hover:text-strong'
                          }`}
                        >
                          Đề thi (exam_{repCode}.pdf)
                        </button>
                        <button
                          type="button"
                          data-testid="omr-tab-sheet"
                          onClick={() => setOmrPreviewTab('sheet')}
                          className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                            omrPreviewTab === 'sheet' ? 'bg-highlight text-white' : 'text-muted hover:text-strong'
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
                      <ExamPdfPreview detail={state.detail} config={selectedConfig} purpose={purpose} />
                    )}
                  </div>
                </div>
              </>
            )}

            {/* 5. Package Output Document List + Primary Actions */}
            <div data-testid="export-package-section" className="rounded-xl border border-line bg-canvas/60 p-4 sm:p-5 space-y-4">
              {showExportWorkspace && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-strong uppercase tracking-wider">
                      <FileArchive className="w-4 h-4 text-highlight shrink-0" aria-hidden="true" />
                      <span>Gói tài liệu sẽ tải</span>
                    </div>
                    <span className="text-[11px] text-muted">Tách riêng tài liệu thí sinh &amp; giáo viên</span>
                  </div>

                  <div
                    data-testid="output-documents-list"
                    className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs"
                  >
                    <div className="rounded-lg border border-line bg-surface p-3 space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-highlight">
                        Phát cho thí sinh
                      </div>
                      <ul className="space-y-1 text-ink">
                        <li>• {examFileDescription}</li>
                        {isOmrMode && (
                          <li>
                            • Phiếu tô OMR dùng chung (<code className="text-strong">omr_sheet.pdf</code> · 1 trang A4)
                          </li>
                        )}
                      </ul>
                    </div>

                    <div className="rounded-lg border border-line bg-surface p-3 space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-accent-ink">
                        Dành riêng cho giáo viên
                      </div>
                      {includeAnswerKey || includeSolutions ? (
                        <ul className="space-y-1 text-ink">
                          {includeAnswerKey && (
                            <li>
                              • Bảng đáp án tổng hợp (<code className="text-strong">answer_key.pdf</code>)
                            </li>
                          )}
                          {includeSolutions && (
                            <li>
                              • Lời giải chi tiết (<code className="text-strong">solutions.pdf</code>)
                            </li>
                          )}
                        </ul>
                      ) : (
                        <p className="text-muted italic">Chỉ xuất đề thi (không kèm đáp án hay lời giải).</p>
                      )}
                    </div>
                  </div>
                </>
              )}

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
                    Phiên đã sẵn sàng để xuất đề, nhưng tính năng xuất file hoàn chỉnh chưa được nối vào giao diện.
                  </p>
                </div>
              )}

              {state.phase === 'ready_to_export' && (
                <div className="space-y-3 pt-1">
                  {isOmrMode && (
                    <div
                      data-testid="omr-lock-notice"
                      role="status"
                      className="rounded-xl border border-accent-border bg-accent-soft p-3.5 text-xs text-accent-ink flex items-start gap-2.5"
                    >
                      <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="font-semibold">
                          Chế độ OMR đang chờ hoàn tất kiểm định bản in (I-EXT-04)
                        </p>
                        <p>
                          Mẫu phiếu tô <code>ext03-omr-a4-v2</code> đã có bản xem trước; API tạm khóa (<code>ERR_EXPORT_OMR_UNAVAILABLE</code>) tới khi hoàn tất lượt in, tô và scan thử qua bộ đọc web (#123).
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      data-testid="primary-export-btn"
                      disabled={isBusy || isOmrMode}
                      onClick={() => void controller.startExport()}
                      className={primaryButtonClass}
                    >
                      {state.busyAction === 'export' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Đang chuẩn bị tài liệu…</span>
                        </>
                      ) : isOmrMode ? (
                        <>
                          <Lock className="w-4 h-4" />
                          <span>Tạm khóa xuất OMR (chờ I-EXT-04)</span>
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
                  <div role="status" className="rounded-xl border border-approved-border bg-approved-bg p-4 text-xs text-approved-ink flex items-start gap-2.5">
                    <CheckCircle2 className="w-5 h-5 text-approved-ink shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-semibold">
                        Gói đề thi đã sẵn sàng để tải xuống ({state.artifact?.filename}).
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
                          <span>Tải gói ZIP</span>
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
                    <ExportFiles sessionId={sessionId} isCurrent={isCurrent} />
                  </div>
                </div>
              )}

              {state.phase === 'failed' && (
                <div className="space-y-4">
                  <div role="alert" className="rounded-xl border border-danger-border bg-danger-soft p-4 text-xs text-danger flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 shrink-0 text-danger mt-0.5" />
                    <p>{state.error}</p>
                  </div>
                  <div>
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
                  </div>
                </div>
              )}

              {state.phase === 'error' && (
                <div className="space-y-4">
                  <div role="alert" className="rounded-xl border border-danger-border bg-danger-soft p-4 text-xs text-danger flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 shrink-0 text-danger mt-0.5" />
                    <p>{state.error}</p>
                  </div>
                  <div>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void controller.refreshStatus()}
                      className={buttonClass}
                    >
                      <RefreshCw className="w-4 h-4" />
                      <span>Kiểm tra trạng thái</span>
                    </button>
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

            {/* 6. Secondary Drawer: Download Other Formats (LaTeX, Markdown, Answer Keys) */}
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
                  <span>Tải định dạng khác (LaTeX, Markdown, Đáp án CSV / JSON)</span>
                  <span className="inline-flex items-center gap-1 shrink-0">
                    <span>{otherFormatsOpen ? 'Thu gọn' : 'Mở rộng'}</span>
                    {otherFormatsOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </span>
                </button>

                {otherFormatsOpen && (
                  <div className="border-t border-line p-4 space-y-3 bg-surface/60">
                    <p className="text-[11px] text-muted">
                      Mã nguồn XeLaTeX (<code>.tex</code>) và Markdown (<code>.md</code>) giữ bố cục chuẩn MVP để thầy cô tự biên tập; bảng đáp án CSV / JSON tải riêng không cần giải nén ZIP.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        data-testid="export-other-tex"
                        disabled={isBusy}
                        onClick={() => void controller.startOtherFormatExport('tex')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-strong hover:bg-rail disabled:opacity-50 transition-colors shadow-sm"
                      >
                        <FileText className="w-3.5 h-3.5 text-highlight" />
                        <span>Tải mã nguồn XeLaTeX (.tex)</span>
                      </button>
                      <button
                        type="button"
                        data-testid="export-other-md"
                        disabled={isBusy}
                        onClick={() => void controller.startOtherFormatExport('md')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-strong hover:bg-rail disabled:opacity-50 transition-colors shadow-sm"
                      >
                        <FileText className="w-3.5 h-3.5 text-highlight" />
                        <span>Tải văn bản Markdown (.md)</span>
                      </button>
                      <button
                        type="button"
                        data-testid="download-answer-key-csv"
                        disabled={isBusy}
                        onClick={() => void controller.downloadAnswerKey({ target: 'session', format: 'csv' })}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-strong hover:bg-rail disabled:opacity-50 transition-colors shadow-sm"
                      >
                        {state.busyAction === 'answer_key' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <FileSpreadsheet className="w-3.5 h-3.5 text-highlight" />
                        )}
                        <span>Tải đáp án (CSV)</span>
                      </button>
                      <button
                        type="button"
                        data-testid="download-answer-key-json"
                        disabled={isBusy}
                        onClick={() => void controller.downloadAnswerKey({ target: 'session', format: 'json' })}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-strong hover:bg-rail disabled:opacity-50 transition-colors shadow-sm"
                      >
                        {state.busyAction === 'answer_key' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <FileText className="w-3.5 h-3.5 text-highlight" />
                        )}
                        <span>Tải đáp án (JSON)</span>
                      </button>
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
