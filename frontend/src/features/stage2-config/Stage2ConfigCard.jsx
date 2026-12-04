import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import S04ConfirmDialog from './S04ConfirmDialog.jsx';
import { configSummary, normalizeVersions } from './s04ConfigModel.js';

/**
 * Stage2ConfigCard: Màn S04 cấu hình số mã đề Đại số theo chuẩn Paper Atelier.
 * Tích hợp EXT-02: chọn "Sinh đề tương tự" (ai_generation) hoặc "Chỉ xáo trộn" (shuffle_only),
 * gửi generation_mode và cảnh báo khi chỉ xáo trộn với N > 1 khi hai cờ xáo trộn đều tắt.
 */
export default function Stage2ConfigCard({
  session,
  initialConfig = null,
  initialNumVersions = undefined,
  onSubmit,
  isSubmitting = false,
  error = null,
  onBack = null,
  onReturnToStage1 = null,
  configArrival = false,
  onOpenConfirmModal = null,
}) {
  const isBlueprintReady = Boolean(
    session?.status !== 'draft' &&
      session?.blueprint_summary?.is_ready === true &&
      Array.isArray(session?.blueprint_summary?.supported_modes)
  );
  const totalQuestions =
    session?.source_questions?.length || session?.blueprint_summary?.total_questions || 0;
  const fileName =
    session?.title ||
    session?.source_filename ||
    session?.filename ||
    'Đề Đại số đã xác nhận';
  const hadShuffleOptions = Boolean(initialConfig?.ordering_preferences?.shuffle_options);

  const [numVersions, setNumVersions] = useState(() =>
    normalizeVersions(initialNumVersions ?? initialConfig?.n_versions ?? 2)
  );
  // EXT-02: explicit mode; a saved draft reopens with the mode it was saved with.
  const [generationMode, setGenerationMode] = useState(
    initialConfig?.generation_mode === 'shuffle_only' ? 'shuffle_only' : 'ai_generation'
  );
  const isShuffleOnly = generationMode === 'shuffle_only';
  // Both flags off in shuffle-only mode: every code would be an identical copy.
  const identicalVersionsWarning =
    isShuffleOnly &&
    numVersions > 1 &&
    !initialConfig?.ordering_preferences?.shuffle_questions &&
    !initialConfig?.ordering_preferences?.shuffle_options;

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitError, setSubmitError] = useState(null);

  const headingRef = useRef(null);
  const triggerRef = useRef(null);

  const summary = configSummary(numVersions, totalQuestions);
  const displayError = submitError || error;

  useLayoutEffect(() => {
    const heading = headingRef.current;
    const docHidden = typeof document !== 'undefined' && Boolean(document.hidden);
    const isInert = typeof heading?.closest === 'function' && Boolean(heading.closest('[inert]'));
    if (!docHidden && !isInert) {
      heading?.focus?.({ preventScroll: true });
    }
  }, []);

  const selectVersion = useCallback(
    (nextVersions) => {
      if (!isBlueprintReady || isSubmitting) return;
      setSubmitError(null);
      setNumVersions(normalizeVersions(nextVersions));
    },
    [isBlueprintReady, isSubmitting]
  );

  const handleCloseConfirm = useCallback(() => {
    setConfirmOpen(false);
  }, []);

  const handleOpenConfirm = useCallback(() => {
    if (!isBlueprintReady || isSubmitting) return;
    setSubmitError(null);
    onOpenConfirmModal?.();
    setConfirmOpen(true);
  }, [isBlueprintReady, isSubmitting, onOpenConfirmModal]);

  const handleConfirmGeneration = useCallback(
    async (confirmedVersions) => {
      setConfirmOpen(false);
      if (typeof onSubmit !== 'function') return;
      try {
        await onSubmit({
          n_versions: normalizeVersions(confirmedVersions ?? summary.n),
          active_variation_modes: [],
          generation_mode: generationMode,
          ordering_preferences: {
            shuffle_questions: Boolean(
              initialConfig?.ordering_preferences?.shuffle_questions ?? false
            ),
            shuffle_options: Boolean(
              initialConfig?.ordering_preferences?.shuffle_options ?? false
            ),
          },
        });
      } catch (err) {
        setSubmitError(
          err?.message || 'Không thể khởi tạo phiên sinh đề. Vui lòng thử lại.'
        );
      }
    },
    [onSubmit, summary.n, initialConfig, generationMode]
  );

  return (
    <section className="s04-screen" data-config-screen="true" aria-labelledby="config-heading">
      <div className="s04-content">
        <div className="s04-flow-header">
          <button
            type="button"
            className="s04-header-back"
            disabled={isSubmitting || !onReturnToStage1}
            onClick={onReturnToStage1 || undefined}
          >
            <ArrowLeft size={14} strokeWidth={2} aria-hidden="true" />
            <span>Xem đề gốc</span>
          </button>

          <ol className="s04-stepper" aria-label="Tiến trình tạo đề">
            <li className="s04-stepper-item is-completed">
              <span className="s04-stepper-check" aria-hidden="true">
                <Check size={12} strokeWidth={2.5} />
              </span>
              <span className="s04-sr-only">01 </span>
              <span>Nhập đề gốc</span>
            </li>
            <li className="s04-stepper-line" role="presentation" aria-hidden="true" />
            <li className="s04-stepper-item" aria-current="step">
              <span className="s04-stepper-pill">
                <span className="s04-stepper-pill-num">02</span>
                <span>Cấu hình và sinh đề</span>
              </span>
            </li>
            <li className="s04-stepper-line" role="presentation" aria-hidden="true" />
            <li className="s04-stepper-item">
              <span className="s04-stepper-upcoming-num">
                03
              </span>
              <span>Kiểm duyệt</span>
            </li>
            <li className="s04-stepper-line" role="presentation" aria-hidden="true" />
            <li className="s04-stepper-item">
              <span className="s04-stepper-upcoming-num">04</span>
              <span>Rà soát và phê duyệt</span>
            </li>
          </ol>
        </div>

        <div
          className="s04-tray"
          data-config-reveal={configArrival ? 'true' : 'false'}
          data-max-versions={String(summary.n === 4)}
        >
          <form
            className="s04-inner"
            onSubmit={(event) => {
              event.preventDefault();
              handleOpenConfirm();
            }}
          >
            <div className="s04-sheet-header">
              <div className="s04-title-row">
                <h1 id="config-heading" ref={headingRef} tabIndex={-1}>
                  Bước 2/4 Cấu hình và sinh đề
                </h1>
                <div className="s04-source-pill">
                  <span className="s04-source-dot" aria-hidden="true" />
                  <span className="s04-source-name" title={fileName}>
                    {fileName}
                  </span>
                </div>
              </div>
            </div>

            <div className="s04-divider" />

            {!isBlueprintReady && (
              <div className="s04-notice is-error" role="alert">
                <div>
                  <p className="m-0 font-semibold">
                    Đề nguồn chưa hoàn tất phân tích cấu trúc đề.
                  </p>
                  <p className="mt-1 mb-0">
                    Cấu trúc đề chưa sẵn sàng. Vui lòng quay lại bước Nhập đề gốc để xác nhận đề trước khi tạo mã.
                  </p>
                  {onReturnToStage1 && (
                    <button
                      type="button"
                      className="s04-inline-link-btn"
                      onClick={onReturnToStage1}
                    >
                      Quay về Nhập đề gốc
                    </button>
                  )}
                </div>
              </div>
            )}

            {displayError && (
              <div className="s04-notice is-error" role="alert">
                <div>
                  <p className="m-0 font-semibold">Không thể bắt đầu sinh mã đề</p>
                  <p className="mt-1 mb-0">{displayError}</p>
                </div>
              </div>
            )}

            <fieldset
              className="s04-mode-fieldset"
              disabled={!isBlueprintReady || isSubmitting}
              aria-describedby="generation-mode-hint"
            >
              <legend>Cách tạo mã đề</legend>
              <div className="s04-mode-options">
                <label className="s04-mode-option">
                  <input
                    type="radio"
                    name="generation_mode"
                    value="ai_generation"
                    data-generation-mode="ai_generation"
                    checked={!isShuffleOnly}
                    disabled={!isBlueprintReady || isSubmitting}
                    onChange={() => setGenerationMode('ai_generation')}
                  />
                  <span>Sinh đề tương tự</span>
                </label>
                <label className="s04-mode-option">
                  <input
                    type="radio"
                    name="generation_mode"
                    value="shuffle_only"
                    data-generation-mode="shuffle_only"
                    checked={isShuffleOnly}
                    disabled={!isBlueprintReady || isSubmitting}
                    onChange={() => setGenerationMode('shuffle_only')}
                  />
                  <span>Chỉ xáo trộn</span>
                </label>
              </div>
              <p id="generation-mode-hint" className="s04-mode-hint">
                {isShuffleOnly
                  ? 'Mỗi mã đề giữ nguyên câu hỏi gốc; thứ tự theo tùy chọn xáo trộn đã lưu. Không dùng AI.'
                  : 'AI tạo câu hỏi tương tự cho từng mã đề; bạn duyệt từng câu ở bước sau.'}
              </p>
            </fieldset>

            <fieldset className="s04-selector" disabled={!isBlueprintReady || isSubmitting}>
              <legend>Số mã đề cần tạo (1 – 4 mã)</legend>
              <div className="s04-selector-row">
                <div className="s04-number-tile" aria-live="polite" aria-atomic="true">
                  <span>Đã chọn</span>
                  <strong>{String(summary.n).padStart(2, '0')}</strong>
                  <small>{summary.range}</small>
                </div>
                <div
                  className="s04-quick-select"
                  onKeyDown={(event) => {
                    if (event.key !== 'Home' && event.key !== 'End') return;
                    event.preventDefault();
                    const targetVersion = event.key === 'Home' ? 1 : 4;
                    selectVersion(targetVersion);
                    const radios = event.currentTarget?.querySelectorAll?.('input');
                    radios?.[targetVersion - 1]?.focus?.();
                  }}
                >
                  {[1, 2, 3, 4].map((n) => (
                    <label key={n} className="s04-choice">
                      <input
                        type="radio"
                        name="s04-versions"
                        value={n}
                        checked={summary.n === n}
                        disabled={!isBlueprintReady || isSubmitting}
                        aria-label={`${n} mã đề, ${configSummary(n, summary.questions).range}`}
                        onChange={() => selectVersion(n)}
                        onClick={() => selectVersion(n)}
                      />
                      <span className="s04-choice-body">
                        <span className="s04-choice-top">
                          <strong>{n}</strong>
                          <span className="s04-radio-mark" aria-hidden="true" />
                        </span>
                        <span className="s04-choice-meta">
                          <span>mã đề</span>
                          <small>{configSummary(n, summary.questions).range}</small>
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
              {summary.n === 4 && (
                <p className="s04-max-note">
                  Đã chọn mức tối đa 4 mã đề cho một lượt tạo.
                </p>
              )}
            </fieldset>

            {identicalVersionsWarning && (
              <div className="s04-notice is-readonly" role="note" data-identical-versions-warning>
                <span>
                  <strong>Các mã đề sẽ giống nhau:</strong> xáo trộn câu hỏi và xáo trộn đáp án đang tắt, nên {summary.n} mã đề có cùng thứ tự câu và phương án. Bạn có thể bật xáo trộn ở bước Rà bộ đề trước khi chốt.
                </span>
              </div>
            )}

            {hadShuffleOptions && (
              <div className="s04-notice is-readonly" role="status">
                <span>
                  Phiên này đang giữ tùy chọn xáo trộn đáp án đã lưu trước đó và tiếp tục áp dụng ở bước đóng gói.
                </span>
              </div>
            )}

            <div className="s04-workload">
              <div className="s04-workload-label">
                <span>{isShuffleOnly ? 'Khối lượng tạo bản sao' : 'Khối lượng sinh tự động'}</span>
                <small>{isShuffleOnly ? 'Giữ nguyên câu hỏi gốc, không dùng AI' : 'Tổng số câu biến thể dự kiến'}</small>
              </div>
              <p>
                <span>
                  {summary.questions} câu gốc × {summary.n} mã đề =
                </span>
                <strong>{summary.total} {isShuffleOnly ? 'câu trong các bản sao' : 'biến thể'}</strong>
              </p>
            </div>

            <div className="s04-footer">
              <button
                type="button"
                className="s04-back"
                disabled={isSubmitting || !onBack}
                onClick={onBack || undefined}
              >
                Quay về Tổng quan
              </button>
              <button
                ref={triggerRef}
                type="submit"
                className="atelier-btn-cobalt s04-primary"
                disabled={!isBlueprintReady || isSubmitting}
              >
                <span>{isSubmitting ? 'Đang khởi tạo...' : `Tạo ${summary.n} mã đề`}</span>
                <span className="s04-arrow">
                  <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
                </span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {confirmOpen && (
        <S04ConfirmDialog
          summary={summary}
          fileName={fileName}
          isShuffleOnly={isShuffleOnly}
          restoreTarget={triggerRef.current ? triggerRef : headingRef}
          isSubmitting={isSubmitting}
          onCancel={handleCloseConfirm}
          onConfirm={handleConfirmGeneration}
        />
      )}
    </section>
  );
}
