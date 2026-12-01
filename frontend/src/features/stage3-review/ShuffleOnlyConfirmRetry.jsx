import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, RefreshCw } from 'lucide-react';
import { stage3PreviewPath } from '../../sessionPaths.js';
import { getSessionDetail } from '../../services/sessions.js';
import { confirmShuffleOnlyCopies } from '../../services/stage2Service.js';

/**
 * EXT-02 (PR #112): retry the backend confirmation of shuffle-only copies.
 *
 * The worker confirms automatically after a shuffle-only job finishes. If that step was
 * deferred, the session stays 'generated' while Review is read-only, so this button lets the
 * owner retry POST /sessions/{id}/shuffle-only/confirm. It only re-checks stored copies.
 * The review snapshot is readable only by the session owner, so rendering on that page
 * already implies the owner.
 */

/** Every version has a current copy for every source question. */
export function hasAllCopies(session) {
  const sources = Array.isArray(session?.source_questions) ? session.source_questions.length : 0;
  const versions = Array.isArray(session?.exam_versions) ? session.exam_versions : [];
  const expectedVersions = Number(session?.config?.n_versions) || versions.length;
  if (!sources || !versions.length || versions.length !== expectedVersions) return false;
  return versions.every((version) => Array.isArray(version.questions) && version.questions.length === sources);
}

export function shouldOfferConfirmRetry(session, generationMode) {
  const status = session?.session_status || session?.status;
  return generationMode === 'shuffle_only' && status === 'generated' && hasAllCopies(session);
}

function reasonFrom(error) {
  const detail = error?.response?.data?.detail;
  if (detail && typeof detail === 'object' && typeof detail.message === 'string') return detail.message;
  if (typeof detail === 'string') return detail;
  return 'Chưa xác nhận được bản sao. Vui lòng thử lại sau.';
}

export default function ShuffleOnlyConfirmRetry({
  session,
  sessionId,
  onConfirmed,
  confirmFn = confirmShuffleOnlyCopies,
  loadDetail = getSessionDetail,
  // F06/F07: the owning page's current Review visit (session plus a counter that changes on every
  // session switch, null once the page is gone). A confirm response is applied only while the
  // visit that sent it is still current, so A -> B and A -> B -> A ignore it, while a reload that
  // remounts this component on the same visit does not. Without it, this instance's own visit is used.
  currentVisit,
}) {
  const navigate = useNavigate();
  // Prefer the review snapshot's generation_mode (EXT-01 029b, kept by adaptReviewSnapshot).
  // Only when the snapshot lacks it, read the saved Stage 2 config from the session detail.
  const snapshotMode = session?.generation_mode ?? null;
  const [detail, setDetail] = useState({ sessionId: null, mode: null });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [reason, setReason] = useState('');
  const inFlight = useRef(false);
  // Fallback visit for use without a page: this instance, bumped on every session change.
  const localVisit = useRef(0);
  const status = session?.session_status || session?.status;

  useEffect(() => {
    // A new session drops any pending retry state of the previous one.
    localVisit.current += 1;
    setIsSubmitting(false);
    setReason('');
    inFlight.current = false;
    return () => { localVisit.current += 1; };
  }, [sessionId]);

  useEffect(() => {
    let active = true;
    if (snapshotMode || !sessionId || status !== 'generated' || !hasAllCopies(session)) return undefined;
    Promise.resolve()
      .then(() => loadDetail(sessionId))
      .then((data) => {
        const config = data?.generation_config || data?.config;
        if (active) setDetail({ sessionId, mode: config?.generation_mode ?? null });
      })
      .catch(() => { if (active) setDetail({ sessionId, mode: null }); });
    return () => { active = false; };
  }, [snapshotMode, sessionId, status, session, loadDetail]);

  // A detail read for another session never decides this one.
  const mode = snapshotMode ?? (detail.sessionId === sessionId ? detail.mode : null);
  if (!shouldOfferConfirmRetry(session, mode)) return null;

  async function handleRetry() {
    if (inFlight.current) return;
    const requested = sessionId;
    const visitOf = currentVisit || (() => localVisit.current);
    const visit = visitOf();
    const stillHere = () => visit !== null && visitOf() === visit;
    inFlight.current = true;
    setIsSubmitting(true);
    setReason('');
    try {
      const result = await confirmFn(requested);
      // A late response must not move the owner back to a session they already left.
      if (!stillHere()) return;
      if (onConfirmed) await onConfirmed(result);
      if (stillHere() && result?.session_status === 'reviewed' && result?.progress?.ready === true) {
        navigate(stage3PreviewPath(requested));
      }
    } catch (error) {
      if (stillHere()) setReason(reasonFrom(error));
    } finally {
      if (stillHere()) {
        inFlight.current = false;
        setIsSubmitting(false);
      }
    }
  }

  return (
    <div role="status" data-testid="shuffle-only-confirm-retry" className="stage3-session-notice">
      <span>Đã tạo đủ bản sao. Phiên chưa hoàn tất xác nhận.</span>{' '}
      <button
        type="button"
        data-shuffle-only-confirm
        disabled={isSubmitting}
        onClick={() => void handleRetry()}
        className="inline-flex items-center gap-1 text-highlight underline disabled:opacity-60"
      >
        {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
        {isSubmitting ? 'Đang xác nhận…' : 'Thử xác nhận lại'}
      </button>
      {reason && <p role="alert" data-shuffle-only-confirm-error>{reason}</p>}
    </div>
  );
}
