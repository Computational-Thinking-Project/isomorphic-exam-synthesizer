import S04PreparationStatus from './S04PreparationStatus.jsx';
import { blueprintReady } from './usePreparation.js';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Shuffle, CopyPlus, Check } from 'lucide-react';
import { AtelierToast, AtelierToastStack } from '../../components/AtelierToast.jsx';
import ExamFlowStepper from '../../components/ExamFlowStepper.jsx';
import S04ConfirmDialog from './S04ConfirmDialog.jsx';
import S04FolioDeskPreview from './S04FolioDeskPreview.jsx';
import { configSummary, normalizeVersions } from './s04ConfigModel.js';
import './s04FolioDesk.css';

/**
 * Stage2ConfigCard: Màn S04 cấu hình số mã đề Đại số theo chuẩn Paper Atelier.
 * Tích hợp EXT-02: chọn "Sinh đề tương tự" (ai_generation) hoặc "Chỉ xáo trộn" (shuffle_only),
 * gửi generation_mode và luôn xáo trộn thứ tự câu hỏi khi chọn Chỉ xáo trộn.
 */
export default function Stage2ConfigCard({
  session,
  preparation = null,
  onBack = null,
  initialConfig = null,
  initialNumVersions = undefined,
  onSubmit,
  onDraftChange,
  isSubmitting = false,
  handoffStamping = false,
  onStampComplete = null,
  error = null,
  onReturnToStage1 = null,
  configArrival = false,
  onOpenConfirmModal = null,
}) {
  const isBlueprintReady = blueprintReady(session);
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
  const [shuffleQuestions, setShuffleQuestions] = useState(
    Boolean(initialConfig?.ordering_preferences?.shuffle_questions ?? false)
  );
  const isShuffleOnly = generationMode === 'shuffle_only';
  const effectiveShuffleQuestions = isShuffleOnly || shuffleQuestions;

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

  const locked = isSubmitting || handoffStamping || preparation?.unavailable
    || (!isBlueprintReady && session?.status !== 'blueprinted');
  const remember = useCallback((change) => {
    onDraftChange?.({
      n_versions: numVersions, generation_mode: generationMode,
      shuffle_questions: shuffleQuestions, ...change,
    });
  }, [onDraftChange, numVersions, generationMode, shuffleQuestions]);

  const selectVersion = useCallback(
    (nextVersions) => {
      if (locked) return;
      setSubmitError(null);
      setNumVersions(normalizeVersions(nextVersions));
      remember({ n_versions: nextVersions });
    },
    [locked, remember]
  );

  const handleCloseConfirm = useCallback(() => {
    setConfirmOpen(false);
  }, []);

  const handleOpenConfirm = useCallback(() => {
    if (!isBlueprintReady || locked) return;
    setSubmitError(null);
    onOpenConfirmModal?.();
    setConfirmOpen(true);
  }, [isBlueprintReady, locked, onOpenConfirmModal]);

  const handleConfirmGeneration = useCallback(
    async (confirmedVersions) => {
      setConfirmOpen(false);
      if (!isBlueprintReady || locked || typeof onSubmit !== 'function') return;
      try {
        await onSubmit({
          n_versions: normalizeVersions(confirmedVersions ?? summary.n),
          active_variation_modes: [],
          generation_mode: generationMode,
          ordering_preferences: {
            shuffle_questions: effectiveShuffleQuestions,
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
    [isBlueprintReady, locked, onSubmit, summary.n, initialConfig, generationMode, effectiveShuffleQuestions]
  );

  return (
    <section className="s04-screen" data-config-screen="true" aria-labelledby="config-heading">
      <div className="s04-content">
        <div className="s04-flow-header">
          <button
            type="button"
            className="s04-header-back"
            disabled={locked || !onReturnToStage1}
            onClick={onReturnToStage1 || undefined}
          >
            <ArrowLeft size={14} strokeWidth={2} aria-hidden="true" />
            <span>Xem đề gốc</span>
          </button>

          <ExamFlowStepper currentStep={2} />
        </div>

        <div className="s04-workspace-grid">
          <div className="s04-desk">
            <header className="s04-source-pill">
              <h2 className="s04-source-name" title={fileName} tabIndex={0}>{fileName}</h2>
              <p>{session?.grade && <span>Toán {session.grade}</span>}<span>{summary.questions} câu gốc</span></p>
            </header>
            <S04FolioDeskPreview
              numVersions={summary.n}
              generationMode={generationMode}
              shuffleQuestions={effectiveShuffleQuestions}
              totalQuestions={summary.questions}
              handoffStamping={handoffStamping}
              onStampComplete={onStampComplete}
            />
            <S04PreparationStatus ready={isBlueprintReady} state={preparation} onBack={onBack}
              locked={isSubmitting || handoffStamping} />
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
                  Cấu hình mã đề
                </h1>
              </div>
            </div>

            <fieldset
              className="s04-mode-fieldset"
              disabled={locked}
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
                    disabled={locked}
                    onChange={() => { setGenerationMode('ai_generation'); remember({ generation_mode: 'ai_generation' }); }}
                  />
                  <CopyPlus size={19} aria-hidden="true" /><span>Sinh đề tương tự</span>
                  <span className="s04-mode-check" aria-hidden="true"><Check size={13} strokeWidth={2.5} /></span>
                </label>
                <label className="s04-mode-option">
                  <input
                    type="radio"
                    name="generation_mode"
                    value="shuffle_only"
                    data-generation-mode="shuffle_only"
                    checked={isShuffleOnly}
                    disabled={locked}
                    onChange={() => { setGenerationMode('shuffle_only'); remember({ generation_mode: 'shuffle_only' }); }}
                  />
                  <Shuffle size={19} aria-hidden="true" /><span>Chỉ xáo trộn</span>
                  <span className="s04-mode-check" aria-hidden="true"><Check size={13} strokeWidth={2.5} /></span>
                </label>
              </div>
              <p id="generation-mode-hint" className="s04-mode-hint">
                {isShuffleOnly
                  ? 'Giữ nguyên nội dung, chỉ đổi thứ tự câu hỏi.'
                  : 'AI tạo câu hỏi cùng dạng để bạn duyệt ở bước sau.'}
              </p>
            </fieldset>

            <fieldset className="s04-selector" disabled={locked}>
              <legend>Số mã đề</legend>
              <div className="s04-selector-row">
                <span className="s04-range" aria-live="polite">{summary.range}</span>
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
                        disabled={locked}
                        aria-label={`${n} mã đề, ${configSummary(n, summary.questions).range}`}
                        onChange={() => selectVersion(n)}
                        onClick={() => selectVersion(n)}
                      />
                      <span className="s04-choice-body">{n}</span>
                    </label>
                  ))}
                </div>
              </div>
            </fieldset>

            <div className="s04-ordering">
              {isShuffleOnly ? (
                <p>Tự động xáo trộn thứ tự câu hỏi <Check size={20} aria-hidden="true" /></p>
              ) : (
                <label>
                  Xáo trộn thứ tự câu hỏi giữa các mã đề
                  <input type="checkbox" role="switch" data-testid="s04-shuffle-questions"
                    checked={shuffleQuestions} disabled={locked}
                    onChange={(event) => {
                      setShuffleQuestions(event.target.checked);
                      remember({ shuffle_questions: event.target.checked });
                    }}
                  />
                </label>
              )}
            </div>

            {hadShuffleOptions && (
              <div className="s04-notice is-readonly" role="status">
                <span>
                  Phiên này đang giữ tùy chọn xáo trộn đáp án đã lưu trước đó và tiếp tục áp dụng ở bước đóng gói.
                </span>
              </div>
            )}

            <div className="s04-footer">
              <div className="s04-workload" aria-live="polite">
                <strong>{summary.total} {isShuffleOnly ? 'câu trong các bản sao' : 'biến thể dự kiến'}</strong>
                <span>{summary.n} mã đề, mỗi mã {summary.questions} câu</span>
              </div>
              <button
                aria-describedby={!isBlueprintReady ? 's04-wait-hint' : undefined}
                title={!isBlueprintReady ? 'Có thể tạo mã khi phân tích đề hoàn tất' : undefined}
                ref={triggerRef}
                type="submit"
                className="atelier-btn-cobalt s04-primary"
                disabled={!isBlueprintReady || locked}
              >
                <span>{isSubmitting ? 'Đang khởi tạo...' : 'Xem lại và tạo'}</span>
                <span className="s04-arrow">
                  <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
                </span>
              </button>
            </div>
          </form>
        </div>
        </div>
      </div>

      <AtelierToastStack>
        {displayError && (
          <AtelierToast tone="error" role="alert" title="Không thể bắt đầu sinh mã đề" resetKey={displayError}>
            <p>{displayError}</p>
          </AtelierToast>
        )}
      </AtelierToastStack>

      {confirmOpen && (
        <S04ConfirmDialog
          summary={summary}
          fileName={fileName}
          isShuffleOnly={isShuffleOnly}
          shuffleQuestions={effectiveShuffleQuestions}
          restoreTarget={triggerRef.current ? triggerRef : headingRef}
          isSubmitting={isSubmitting}
          onCancel={handleCloseConfirm}
          onConfirm={handleConfirmGeneration}
        />
      )}
    </section>
  );
}
