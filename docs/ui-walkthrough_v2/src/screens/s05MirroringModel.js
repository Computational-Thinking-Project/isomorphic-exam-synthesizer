export const S05_TIMING = Object.freeze({
  dotIntervalMs: 400,
  stepRunningMs: 2400,
  stepCompleteHoldMs: 720,
  stepFadeMs: 200,
  waitingLongMinHoldMs: 3000,
  mockReadinessDelayMs: 6000,
});

export const S05_SCRIPT_STEPS = Object.freeze([
  Object.freeze({
    id: 'analyze',
    running: 'Đang phân tích cấu trúc',
    complete: 'Đã phân tích cấu trúc',
  }),
  Object.freeze({
    id: 'substitute',
    running: 'Đang thế số thử',
    complete: 'Đã thế số thử',
  }),
  Object.freeze({
    id: 'verify',
    running: 'Đang đối chiếu đáp án',
    complete: 'Đã đối chiếu đáp án',
  }),
]);

export const S05_COPY = Object.freeze({
  headingBase: 'Mirroring',
  heading: 'Mirroring...',
  backLink: 'Quay về Thư viện đề',
  runningSample: 'Đang thế số thử',
  stepCompleteSample: 'Đã phân tích cấu trúc',
  waitingLong: 'Đang chuẩn bị các câu đầu tiên',
  errorSample: 'Chưa thể tiếp tục tạo đề',
});

export function normalizeS05Scenario(raw) {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (value === 'running') return 'running';
  if (value === 'step-complete' || value === 'complete') return 'step-complete';
  if (value === 'waiting-long') return 'waiting-long';
  if (value === 'error' || value === 'partial') return 'error';
  if (value === 'script' || value === 'auto' || value === 'streaming' || value === 'starter') {
    return 'script';
  }
  return 'script';
}

export function formatRunningDots(dotCount) {
  const count = Number(dotCount);
  if (count <= 1) return '.';
  if (count === 2) return '..';
  return '...';
}

export function nextDotCount(dotCount) {
  if (dotCount === 1) return 2;
  if (dotCount === 2) return 3;
  return 1;
}

export function getInitialS05Presentation(scenario, reducedMotion = false) {
  const normalized = normalizeS05Scenario(scenario);
  if (normalized === 'running') {
    return {
      phase: 'running',
      stepIndex: 1,
      dotCount: 3,
      message: S05_COPY.runningSample,
    };
  }
  if (normalized === 'step-complete') {
    return {
      phase: 'step-complete',
      stepIndex: 0,
      dotCount: 0,
      message: S05_COPY.stepCompleteSample,
    };
  }
  if (normalized === 'waiting-long') {
    return {
      phase: 'waiting-long',
      stepIndex: S05_SCRIPT_STEPS.length,
      dotCount: 3,
      message: S05_COPY.waitingLong,
    };
  }
  if (normalized === 'error') {
    return {
      phase: 'error',
      stepIndex: 0,
      dotCount: 0,
      message: S05_COPY.errorSample,
    };
  }
  return {
    phase: 'running',
    stepIndex: 0,
    dotCount: reducedMotion ? 3 : 1,
    message: S05_SCRIPT_STEPS[0].running,
  };
}

export function advanceS05Script(state, reducedMotion = false) {
  if (!state || state.phase === 'waiting-long' || state.phase === 'error') {
    return state;
  }
  const currentStep = S05_SCRIPT_STEPS[state.stepIndex];
  if (state.phase === 'running' && currentStep) {
    return {
      phase: 'step-complete',
      stepIndex: state.stepIndex,
      dotCount: 0,
      message: currentStep.complete,
    };
  }
  if (state.phase === 'step-complete') {
    const nextIndex = state.stepIndex + 1;
    const nextStep = S05_SCRIPT_STEPS[nextIndex];
    if (nextStep) {
      return {
        phase: 'running',
        stepIndex: nextIndex,
        dotCount: reducedMotion ? 3 : 1,
        message: nextStep.running,
      };
    }
    return {
      phase: 'waiting-long',
      stepIndex: S05_SCRIPT_STEPS.length,
      dotCount: 3,
      message: S05_COPY.waitingLong,
    };
  }
  return state;
}

export function createMockReadinessPayload(numVersions, questionCount) {
  const parsedN = Math.floor(Number(numVersions));
  const n = Number.isFinite(parsedN) ? Math.min(4, Math.max(1, parsedN)) : 2;
  const parsedQ = Math.floor(Number(questionCount));
  const q = Number.isFinite(parsedQ) && parsedQ >= 1 ? parsedQ : 5;
  const targetPerVersion = Math.min(3, q);
  return {
    isReady: true,
    readyPerVersion: targetPerVersion,
    readyCount: targetPerVersion * n,
    totalCount: q * n,
  };
}

export function isS05ReadinessSatisfied(readiness, scenario) {
  return Boolean(readiness && readiness.isReady === true && normalizeS05Scenario(scenario) !== 'error');
}

export function getS05StatusRows(state) {
  if (!state) return [];
  if (state.phase === 'error') {
    return [
      {
        key: 'error',
        phase: 'error',
        message: state.message || S05_COPY.errorSample,
        dotCount: 0,
      },
    ];
  }

  const clampedIndex = Math.max(0, Math.min(Number(state.stepIndex) || 0, S05_SCRIPT_STEPS.length));
  const rows = [];

  for (let i = 0; i < clampedIndex; i += 1) {
    const step = S05_SCRIPT_STEPS[i];
    if (step) {
      rows.push({
        key: step.id,
        phase: 'step-complete',
        message: step.complete,
        dotCount: 0,
      });
    }
  }

  const currentStep = S05_SCRIPT_STEPS[clampedIndex];
  if (currentStep) {
    const isComplete = state.phase === 'step-complete';
    rows.push({
      key: currentStep.id,
      phase: isComplete ? 'step-complete' : 'running',
      message: isComplete ? currentStep.complete : (state.message || currentStep.running),
      dotCount: isComplete ? 0 : state.dotCount,
    });
  } else if (state.phase === 'waiting-long') {
    rows.push({
      key: 'waiting-long',
      phase: 'waiting-long',
      message: state.message || S05_COPY.waitingLong,
      dotCount: state.dotCount || 3,
    });
  }

  return rows;
}

export function parseS05ReadyDelayMs(raw) {
  if (raw === null || raw === undefined) return S05_TIMING.mockReadinessDelayMs;
  const text = String(raw).trim().toLowerCase();
  if (!text) return S05_TIMING.mockReadinessDelayMs;
  if (text === 'off' || text === 'manual' || text === 'none' || text === 'false') {
    return null;
  }
  const parsed = Number(text);
  if (Number.isFinite(parsed) && parsed >= 0) {
    return Math.floor(parsed);
  }
  return S05_TIMING.mockReadinessDelayMs;
}

export function canAutoTransitionToS06({
  phase,
  waitingLongHoldDone,
  readiness,
  scenario,
  reducedMotion = false,
}) {
  if (!isS05ReadinessSatisfied(readiness, scenario)) return false;
  const normalized = normalizeS05Scenario(scenario);
  if (normalized !== 'script') return true;
  if (reducedMotion) return true;
  return phase === 'waiting-long' && Boolean(waitingLongHoldDone);
}
