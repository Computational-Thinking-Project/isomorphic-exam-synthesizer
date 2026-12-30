// This bounds UI observation only; it does not cancel or time out production.
const RETRY_OBSERVATION_MS = 30_000;
const RETRY_UNRESOLVED = 'Chưa xác định được kết quả tạo lại. Bạn có thể thử lại an toàn; tiến độ vẫn tự cập nhật.';
export const isUnavailable = (status) => [401, 403, 404].includes(status);

export function canonicalFailureCode(artifact) {
  const failed = Array.isArray(artifact?.production)
    ? artifact.production.filter((item) => item?.status === 'failed') : [];
  return artifact?.canonical_status === 'failed' && failed.length > 0
    && failed.every((item) => item.error_code === 'API_SERVICE_UNAVAILABLE')
    ? 'API_SERVICE_UNAVAILABLE' : null;
}

export function createPreparationMonitor({
  id, begin, busy, isCurrent, getState, publish, readArtifacts, retryArtifacts, now = Date.now,
}) {
  let retryStartedAt = null;
  let retryTargets = null;
  let retryObservedRunning = false;

  function reset() {
    retryStartedAt = null;
    retryTargets = null;
    retryObservedRunning = false;
  }

  function observedRetry(artifact) {
    if (artifact?.ready === true && artifact.canonical_status === 'ready') return true;
    if (retryTargets?.length) {
      return retryTargets.every(id => artifact.production?.some(item => item.source_question_id === id
        && ['running', 'ready'].includes(item.status)));
    }
    return artifact?.canonical_status === 'running' && retryObservedRunning;
  }

  async function checkCanonicalStatus() {
    if (busy() || !isCurrent() || !readArtifacts) return;
    const state = getState();
    const operation = begin();
    publish({ phase: 'checking_status', canonicalError: '' });
    try {
      const artifact = await readArtifacts(id, { signal: operation.signal });
      if (!operation.current()) return;
      const isReady = artifact.ready === true && artifact.canonical_status === 'ready';
      const waiting = state.retryAccepted || state.retryOutcomeUnknown;
      const observed = observedRetry(artifact);
      const unresolved = waiting && !observed;
      const expired = unresolved && retryStartedAt !== null && now() - retryStartedAt >= RETRY_OBSERVATION_MS;
      const nextPendingCycles = unresolved && !expired ? (state.retryPendingCycles ?? 0) + 1 : 0;

      const hasMeasuredCounts = Number.isInteger(artifact.completed_count)
        && Number.isInteger(artifact.total_questions);

      publish({
        phase: 'idle',
        canonicalStatus: artifact.canonical_status,
        canonicalFailureCode: canonicalFailureCode(artifact),
        ...(hasMeasuredCounts
          ? { canonicalProgress: { completed: artifact.completed_count, total: artifact.total_questions } }
          : {}),
        canonicalReady: isReady,
        canonicalError: expired || (state.retryUnresolved && !observed) ? RETRY_UNRESOLVED : '',
        retryUnresolved: Boolean((expired || state.retryUnresolved) && !observed),
        retryAccepted: nextPendingCycles > 0 && state.retryAccepted,
        retryOutcomeUnknown: nextPendingCycles > 0 && state.retryOutcomeUnknown,
        retryPendingCycles: nextPendingCycles,
        ...(isReady ? {
          detail: {
            ...state.detail,
            blueprint_summary: {
              ...(state.detail.blueprint_summary || {}),
              is_ready: true,
              supported_modes: artifact.supported_modes,
              total_questions: artifact.total_questions,
            },
          },
        } : {}),
      });
    } catch (cause) {
      if (!operation.current()) return;
      publish({
        phase: 'idle',
        canonicalReady: false,
        unavailable: isUnavailable(cause?.response?.status),
        canonicalError: 'Chưa cập nhật được tiến độ. Hệ thống sẽ tự kết nối lại.',
        ...((state.retryAccepted || state.retryOutcomeUnknown) && retryStartedAt !== null && now() - retryStartedAt >= RETRY_OBSERVATION_MS
          ? { retryAccepted: false, retryOutcomeUnknown: false, retryUnresolved: true } : {}),
      });
    }
  }

  async function retryCanonical() {
    const state = getState();
    if (busy() || !isCurrent() || !retryArtifacts || state.retryAccepted || state.retryOutcomeUnknown) return;
    const operation = begin();
    retryStartedAt = now();
    publish({ phase: 'retrying_canonical', canonicalError: '', retryUnresolved: false, message: '' });
    let outcomeUnknown = false;
    let retryResponse;
    try {
      retryResponse = await retryArtifacts(id, { signal: operation.signal });
    } catch (cause) {
      if (!operation.current()) return;
      if (cause?.response?.status) {
        publish({
          phase: 'idle',
          canonicalError: 'Không thể thử lại tạo Blueprint. Vui lòng kiểm tra lại.',
        });
        return;
      }
      outcomeUnknown = true;
    }
    if (!operation.current()) return;
    retryTargets = Array.isArray(retryResponse?.production)
      ? retryResponse.production.filter(item => ['pending', 'failed'].includes(item.status)).map(item => item.source_question_id)
      : null;
    retryObservedRunning = Array.isArray(retryResponse?.production) && retryTargets.length === 0;
    let artifact = retryResponse;
    let canonicalError = '';
    if (readArtifacts && retryResponse?.canonical_status !== 'ready' && retryResponse?.canonical_status !== 'running') {
      try {
        artifact = await readArtifacts(id, { signal: operation.signal });
      } catch {
        canonicalError = outcomeUnknown
          ? 'Chưa đọc được trạng thái chuẩn bị đề. Hệ thống sẽ tự kết nối lại.'
          : 'Đã tiếp nhận yêu cầu tạo lại nhưng chưa đọc được trạng thái. Vui lòng kiểm tra lại.';
      }
    }
    if (!operation.current()) return;
    const isReady = artifact?.canonical_status === 'ready' && artifact.ready === true;
    // Without a per-source snapshot, a later transition from non-running to running
    // is the best available evidence; the POST aggregate alone may include old work.
    if (!retryTargets && retryResponse?.canonical_status !== 'running') retryObservedRunning = true;
    const awaitingProducer = !observedRetry(artifact);
    publish({
      phase: 'idle',
      canonicalStatus: artifact?.canonical_status ?? state.canonicalStatus,
      canonicalFailureCode: artifact ? canonicalFailureCode(artifact) : state.canonicalFailureCode,
      canonicalReady: isReady,
      canonicalError,
      retryAccepted: awaitingProducer && !outcomeUnknown,
      retryOutcomeUnknown: awaitingProducer && outcomeUnknown,
      retryPendingCycles: 0,
      ...(awaitingProducer && !outcomeUnknown ? { message: 'Đã tiếp nhận yêu cầu tạo lại Blueprint.' } : {}),
      ...(artifact && Number.isInteger(artifact.completed_count) && Number.isInteger(artifact.total_questions) ? {
        canonicalProgress: { completed: artifact.completed_count, total: artifact.total_questions },
      } : {}),
      ...(isReady ? {
        detail: {
          ...state.detail,
          blueprint_summary: {
            ...(state.detail.blueprint_summary || {}),
            is_ready: true,
            supported_modes: artifact.supported_modes,
            total_questions: artifact.total_questions,
          },
        },
      } : {}),
    });
  }

  return { checkCanonicalStatus, retryCanonical, reset };
}
