// Presentation only: snapshot identity, mutations and readiness remain with the controller.
const IGNORABLE_FAILED_CHECKS = new Set([
  'solution_reasoning:unknown',
  'blueprint_equivalence:unknown',
  'parameter_coverage:unknown',
  'validation_confidence:unknown',
  'answer_verified:unsupported',
  'answer_verified:timeout',
]);

function hasOnlyIgnorableCheckFailures(variant) {
  const checks = variant?.validation_report?.checks;
  if (!Array.isArray(checks) || checks.length === 0) return false;
  let sawIgnorableFailure = false;
  for (const check of checks) {
    if (
      !check ||
      typeof check !== 'object' ||
      typeof check.passed !== 'boolean' ||
      typeof check.check_name !== 'string' ||
      !check.check_name.trim()
    ) {
      return false;
    }
    if (check.passed === true) continue;
    if (typeof check.status !== 'string') {
      return false;
    }
    if (!IGNORABLE_FAILED_CHECKS.has(`${check.check_name}:${check.status}`)) {
      return false;
    }
    sawIgnorableFailure = true;
  }
  return sawIgnorableFailure;
}

export function optionReviewWarning(variant) {
  const checks = variant?.validation_report?.checks;
  // Names the statements or the short answer that no solver could confirm.
  const unverified = Array.isArray(checks) && checks.find(check =>
    check?.check_name === 'answer_unverified' && check.passed === false && typeof check.detail === 'string');
  if (unverified) return unverified.detail;
  const uncertain = Array.isArray(checks) && checks.some(check =>
    check?.check_name === 'no_duplicates' && check.passed === false && check.status === 'inconclusive'
  );
  if (uncertain && variant.validation_report.warnings?.some?.(warning =>
    typeof warning === 'string' && warning.startsWith('Các phương án dùng cả khoảng và bất phương trình.')
  )) {
    return 'Các phương án dùng cả khoảng và bất phương trình. Hãy kiểm tra miền xét và các đầu mút trước khi duyệt.';
  }
  return uncertain
    ? 'Chưa xác minh được các phương án có trùng nhau trên miền đã cho hay không. Vui lòng kiểm tra từng phương án trước khi duyệt.'
    : null;
}

export function getVariantWarningFlags(variant) {
  const isFallback = Boolean(
    variant?.is_fallback || variant?.source_fallback || variant?.warning_flag === 'fallback' ||
    variant?.origin === 'confirmed_source_fallback' ||
    (variant?.attempts >= 4 && variant?.is_fallback !== false)
  ) && variant?.origin !== 'original_clone';
  const hasReportWarning = [
    variant?.validation_report?.warning,
    variant?.validation_report?.message,
  ].some(value => typeof value === 'string' && value.trim().length > 0);
  const hasExplicitWarningSignal = Boolean(
    variant?.warning_flag || variant?.status === 'warning' ||
    variant?.status === 'needs_review' || variant?.warning_message ||
    variant?.validation_report?.is_valid === false || optionReviewWarning(variant) ||
    hasReportWarning
  );
  const suppressAggregateWarning = !isFallback && hasOnlyIgnorableCheckFailures(variant);
  const hasWarning = Boolean(
    hasExplicitWarningSignal || (variant?.has_warning && !suppressAggregateWarning)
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
