import { reviewSceneProgress } from './reviewArrivalTimeline.js';

export const REVIEW_TIMING = Object.freeze({ exit: 220, chrome: 200 });
export const REVIEW_CHROME = Object.freeze(['header', 'index', 'bottom']);
export function createReviewArrivalState(key, enabled) {
  return { key, phase: enabled ? 'chrome' : 'complete', chrome: [], sceneTime: 0, reason: null };
}
export function advanceReviewArrival(state, event) {
  if (event.key !== state.key || state.phase === 'complete') return state;
  if (event.type === 'SETTLE' || event.type === 'END') {
    return { ...state, phase: 'complete', sceneTime: 10000, reason: event.reason ?? null };
  }
  if (event.type === 'CHROME_DONE' && state.phase === 'chrome'
    && REVIEW_CHROME.includes(event.group) && !state.chrome.includes(event.group)) {
    const chrome = [...state.chrome, event.group];
    return { ...state, chrome, phase: chrome.length === 3 ? 'scene' : 'chrome' };
  }
  if (event.type === 'TICK' && state.phase === 'scene') {
    const time = Math.max(state.sceneTime, event.time);
    const previous = reviewSceneProgress(state.sceneTime), next = reviewSceneProgress(time);
    if (['handoff', 'paperReadable', 'mirrorReadable'].some(name => previous[name] !== next[name])) {
      return { ...state, sceneTime: time };
    }
  }
  return state;
}
export function reviewVisibility(state, strategy) {
  const complete = state.phase === 'complete';
  const progress = reviewSceneProgress(state.sceneTime);
  return {
    paperReadable: complete || state.phase === 'scene' && progress.paperReadable,
    mirrorReadable: complete || state.phase === 'scene' && progress.mirrorReadable,
    shellsVisible: complete || state.phase === 'scene' && (strategy === 'dom-rotation' || progress.handoff),
  };
}
