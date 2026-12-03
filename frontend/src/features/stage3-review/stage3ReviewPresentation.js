// Presentation only: snapshot identity, mutations and readiness remain with the controller.
export function getVariantWarningFlags(variant) {
  const isFallback = Boolean(
    variant?.is_fallback || variant?.source_fallback || variant?.warning_flag === 'fallback' ||
    variant?.origin === 'confirmed_source_fallback' ||
    (variant?.attempts >= 4 && variant?.is_fallback !== false)
  ) && variant?.origin !== 'original_clone';
  const hasWarning = Boolean(
    variant?.has_warning || variant?.warning_flag || variant?.status === 'warning' ||
    variant?.status === 'needs_review' || variant?.warning_message ||
    variant?.validation_report?.is_valid === false
  );
  return { isFallback, hasWarning };
}

export function reviewPairPresentation(variant, { approved = false, busy = false } = {}) {
  const { isFallback, hasWarning } = getVariantWarningFlags(variant);
  const state = !variant ? 'missing' : busy || variant.status === 'regenerating' ? 'busy'
    : approved || variant.status === 'approved' ? 'approved'
    : ['rejected', 'error'].includes(variant.status) ? 'error'
    : isFallback || hasWarning ? 'warning' : 'pending';
  const label = { missing: 'Thiếu câu', busy: 'Đang xử lý', approved: 'Đã duyệt',
    error: 'Cần xử lý', warning: 'Có cảnh báo', pending: 'Chờ duyệt' }[state];
  return { state, label, isFallback, hasWarning };
}

export function summarizeReviewQuestion(pairs) {
  return {
    fullyApproved: pairs.length > 0 && pairs.every(pair => pair.state === 'approved'),
    hasMissing: pairs.some(pair => pair.state === 'missing'),
    hasWarning: pairs.some(pair => ['warning', 'error'].includes(pair.state)),
    busy: pairs.some(pair => pair.state === 'busy'),
  };
}
