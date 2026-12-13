import { ArrowLeft, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import BlueprintStatusCard from './BlueprintStatusCard.jsx';

/**
 * Left sidebar for S03C — Preparation Desk (28–32% desktop column).
 * Keeps measured Blueprint preparation status and navigation fixed in the viewport
 * while the right column remains a steady read-only source paper.
 */
export default function S03PreparationSidebar({
  headerSlot = null,
  state,
  questionCount = 0,
  busy = false,
  shouldShowReload = false,
  viewSourceOnly = false,
  controller,
}) {
  return (
    <div data-source-controls className="s03-preparation-sidebar flex flex-col gap-3.5 min-h-0">
      {headerSlot}

      <div data-s03-paper-swap="" className="flex flex-col gap-3.5 min-h-0">
        <BlueprintStatusCard
          status={state.canonicalStatus}
          failureCode={state.canonicalFailureCode}
          ready={state.canonicalReady}
          retryAccepted={state.retryAccepted}
          retryOutcomeUnresolved={state.retryUnresolved}
          retrySending={state.phase === 'retrying_canonical'}
          retryOutcomeUnknown={state.retryOutcomeUnknown}
          progress={state.canonicalProgress}
          questionCount={questionCount}
          busy={busy}
          onRetry={() => void controller.retryCanonical()}
          showContinue={viewSourceOnly && !state.unavailable}
          onProceed={(event) => controller.proceedToStage2(event)}
        />

        {shouldShowReload && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void controller.reload()}
              className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full border border-[#b43c2e]/35 bg-[#b43c2e] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#993024] disabled:opacity-50 transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {state.pdfPending
                  ? 'Đối soát lượt nạp PDF'
                  : state.confirmationPending
                    ? 'Đọc lại trạng thái phiên'
                    : 'Thử lại'}
              </span>
            </button>
          </div>
        )}

        <div className="flex items-center pt-1">
          <Link
            to="/dashboard"
            className="s03-back-link"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Làm việc khác</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
