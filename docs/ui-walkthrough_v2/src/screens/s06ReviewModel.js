import { normalizeVersions } from './s04ConfigModel.js';
import {
  LONG_REVIEW_PAIR,
  SOURCE_REVIEW_QUESTIONS,
  VARIANT_REVIEW_MATRIX,
} from '../data/reviewFixtures.js';

export const S06_VALID_SCENARIOS = Object.freeze([
  'default',
  'approved',
  'regenerating',
  'error',
  'long',
  'all-approved',
]);

export function pairKey(qNo, versionIndex) {
  return `${qNo}:${versionIndex}`;
}

export function normalizeS06Scenario(raw) {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (S06_VALID_SCENARIOS.includes(value)) return value;
  return 'default';
}

export function createInitialReviewState({ numVersions = 2, scenario = 'default' } = {}) {
  const normalizedVersions = normalizeVersions(numVersions);
  const normalizedScenario = normalizeS06Scenario(scenario);
  const sources = SOURCE_REVIEW_QUESTIONS.map((q) => ({ ...q }));

  if (normalizedScenario === 'long') {
    sources[0] = { ...LONG_REVIEW_PAIR.source };
  }

  const entries = {};
  for (const source of sources) {
    const qNo = source.number;
    for (let vIdx = 1; vIdx <= normalizedVersions; vIdx += 1) {
      const slot = VARIANT_REVIEW_MATRIX[qNo]?.[vIdx] || VARIANT_REVIEW_MATRIX[1][1];
      const useLongVariant = normalizedScenario === 'long' && qNo === 1 && vIdx === 1;
      const primary = useLongVariant ? LONG_REVIEW_PAIR.variant : slot.primary;
      const alt = slot.alt;

      let status = 'pending';
      let approvedRevision = null;
      if (normalizedScenario === 'all-approved') {
        status = 'approved';
        approvedRevision = 1;
      } else if (qNo === 1 && vIdx === 1) {
        if (normalizedScenario === 'approved') {
          status = 'approved';
          approvedRevision = 1;
        } else if (normalizedScenario === 'regenerating') {
          status = 'regenerating';
        } else if (normalizedScenario === 'error') {
          status = 'error';
        }
      }

      entries[pairKey(qNo, vIdx)] = {
        qNo,
        versionIndex: vIdx,
        code: `Mã ${100 + vIdx}`,
        revision: 1,
        status,
        approvedRevision,
        variant: primary,
        altVariant: alt,
      };
    }
  }

  return {
    numVersions: normalizedVersions,
    scenario: normalizedScenario,
    sources,
    entries,
  };
}

/**
 * Finds the next unreviewed pair following question-first, version-next order:
 * current question's remaining versions (v+1..N), then subsequent questions wrapping around.
 */
export function findNextPendingPair(state, currentQNo, currentVersionIndex) {
  const totalQuestions = state.sources.length;
  const totalVersions = state.numVersions;

  for (let dq = 0; dq < totalQuestions; dq += 1) {
    const qNo = ((currentQNo - 1 + dq) % totalQuestions) + 1;
    const startVersion = dq === 0 ? currentVersionIndex + 1 : 1;
    for (let vIdx = startVersion; vIdx <= totalVersions; vIdx += 1) {
      if (qNo === currentQNo && vIdx === currentVersionIndex) continue;
      const entry = state.entries[pairKey(qNo, vIdx)];
      if (!entry) continue;
      const isApprovedCurrent =
        entry.status === 'approved' && entry.approvedRevision === entry.revision;
      if (!isApprovedCurrent) {
        return { qNo, versionIndex: vIdx };
      }
    }
  }

  // Also check earlier versions on the starting question (1..currentVersionIndex-1)
  for (let vIdx = 1; vIdx < currentVersionIndex; vIdx += 1) {
    const entry = state.entries[pairKey(currentQNo, vIdx)];
    if (!entry) continue;
    const isApprovedCurrent =
      entry.status === 'approved' && entry.approvedRevision === entry.revision;
    if (!isApprovedCurrent) {
      return { qNo: currentQNo, versionIndex: vIdx };
    }
  }

  return null;
}

export function approveReviewPair(state, qNo, versionIndex) {
  const key = pairKey(qNo, versionIndex);
  const existing = state.entries[key];
  if (!existing || existing.status !== 'pending') {
    return { nextState: state, nextSelection: null };
  }

  const nextEntries = {
    ...state.entries,
    [key]: {
      ...existing,
      status: 'approved',
      approvedRevision: existing.revision,
    },
  };
  const nextState = { ...state, entries: nextEntries };
  const nextSelection = findNextPendingPair(nextState, qNo, versionIndex);
  return { nextState, nextSelection };
}

export function startRegeneratePair(state, qNo, versionIndex) {
  const key = pairKey(qNo, versionIndex);
  const existing = state.entries[key];
  if (!existing || existing.status === 'regenerating') return state;

  return {
    ...state,
    entries: {
      ...state.entries,
      [key]: {
        ...existing,
        status: 'regenerating',
        approvedRevision: null,
      },
    },
  };
}

export function completeRegeneratePair(state, qNo, versionIndex) {
  const key = pairKey(qNo, versionIndex);
  const existing = state.entries[key];
  if (!existing) return state;

  const swappedVariant = existing.altVariant || existing.variant;
  const previousVariant = existing.variant;

  return {
    ...state,
    entries: {
      ...state.entries,
      [key]: {
        ...existing,
        revision: existing.revision + 1,
        status: 'pending',
        approvedRevision: null,
        variant: swappedVariant,
        altVariant: previousVariant,
      },
    },
  };
}

export function failRegeneratePair(state, qNo, versionIndex) {
  const key = pairKey(qNo, versionIndex);
  const existing = state.entries[key];
  if (!existing) return state;

  return {
    ...state,
    entries: {
      ...state.entries,
      [key]: {
        ...existing,
        status: 'error',
        approvedRevision: null,
      },
    },
  };
}

export function computeReviewProgress(state) {
  const allEntries = Object.values(state.entries || {});
  const totalSlots = allEntries.length;
  let approvedCount = 0;
  let hasBlockingIssue = false;

  for (const entry of allEntries) {
    if (entry.status === 'approved' && entry.approvedRevision === entry.revision) {
      approvedCount += 1;
    } else if (entry.status === 'error' || entry.status === 'regenerating') {
      hasBlockingIssue = true;
    }
  }

  const remainingCount = Math.max(0, totalSlots - approvedCount);
  const canProceedToPreview = totalSlots > 0 && approvedCount === totalSlots && !hasBlockingIssue;

  return {
    approvedCount,
    totalSlots,
    remainingCount,
    hasBlockingIssue,
    canProceedToPreview,
  };
}

export function isQuestionFullyApproved(state, qNo) {
  for (let vIdx = 1; vIdx <= state.numVersions; vIdx += 1) {
    const entry = state.entries[pairKey(qNo, vIdx)];
    if (!entry || entry.status !== 'approved' || entry.approvedRevision !== entry.revision) {
      return false;
    }
  }
  return state.numVersions > 0;
}
