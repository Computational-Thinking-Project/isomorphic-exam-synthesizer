import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getVariantWarningFlags, optionReviewWarning, reviewPairPresentation, summarizeReviewQuestion } from './stage3ReviewPresentation.js';

test('snapshot candidate evidence retains missing, warning, clone and recovery distinctions', () => {
  assert.equal(reviewPairPresentation(null).state, 'missing');
  assert.equal(reviewPairPresentation({ candidate_id: 'new', status: 'pending_review' }).state, 'pending');
  assert.equal(reviewPairPresentation({ status: 'regenerating' }, { approved: true }).state, 'busy');
  assert.equal(reviewPairPresentation({ status: 'approved', has_warning: true }).state, 'approved');
  assert.equal(reviewPairPresentation({ status: 'rejected' }).state, 'error');
  assert.equal(reviewPairPresentation({ validation_report: { is_valid: false } }).state, 'warning');
  assert.equal(getVariantWarningFlags({ origin: 'confirmed_source_fallback' }).isFallback, true);
  assert.equal(getVariantWarningFlags({ origin: 'original_clone', attempts: 4 }).isFallback, false);
  assert.equal(reviewPairPresentation({ origin: 'unknown' }).state, 'pending');
  assert.equal(reviewPairPresentation({ origin: 'reverted', is_reverted: true }).state, 'pending');
});

test('question tick requires every current version, without converting it into server readiness', () => {
  const approved = reviewPairPresentation({ status: 'approved' });
  const missing = reviewPairPresentation(null);
  assert.equal(summarizeReviewQuestion([]).fullyApproved, false);
  assert.deepEqual(summarizeReviewQuestion([approved, missing]), {
    fullyApproved: false, hasMissing: true, hasWarning: false, busy: false,
  });
  assert.equal(summarizeReviewQuestion([approved, approved]).fullyApproved, true);
  assert.equal(summarizeReviewQuestion([reviewPairPresentation({ status: 'regenerating' })]).busy, true);
  assert.equal('ready' in summarizeReviewQuestion([approved]), false);
});

test('an unverified answer names what the teacher has to check', () => {
  const detail = 'Hệ thống chưa tự kiểm được ý c). Hãy kiểm tra trước khi duyệt.';
  const variant = { validation_report: { checks: [{ check_name: 'answer_unverified', passed: false, status: 'inconclusive', detail }] } };
  assert.equal(optionReviewWarning(variant), detail);
});
