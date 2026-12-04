import { createReviewSceneClock, REVIEW_SCENE } from './reviewArrivalTimeline.js';
import { createReviewReveal } from './reviewArrivalReveal.js';
import { createReviewRotation } from './reviewArrivalRotation.js';
import { createReviewArrivalPlayback } from './reviewArrivalPlayback.js';
import { measureReviewGeometry, resolveReviewArrivalStrategy, selectReviewVariant, reviewLayoutSignature, geometryMatches } from './reviewArrivalLayout.js';

// A presentation clock that also pauses CSS/WAAPI animations while the tab is hidden.
export function animateReviewElement(element, keyframes, duration, doc = document, options = {}) {
  if (!element?.animate) throw Error('animation-unavailable');
  const animation = element.animate(keyframes, { duration, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both', ...options });
  const visibility = () => { if (doc.hidden) animation.pause(); else animation.play(); };
  doc.addEventListener('visibilitychange', visibility); visibility();
  return {
    finished: animation.finished,
    cancel() { doc.removeEventListener('visibilitychange', visibility); animation.cancel(); },
  };
}

export function reviewExitHasFinished(outgoing, readStyle = getComputedStyle) {
  return !outgoing || Number(readStyle(outgoing).opacity) <= 0.001;
}

export function createReviewArrivalController({ root, lease, document: doc = document, window: win = window,
  requestFrame = requestAnimationFrame, cancelFrame = cancelAnimationFrame, now = () => performance.now(),
  onChrome, onStrategy, onTick, onComplete }) {
  let disposed = false, started = false, sampleFrame, clock, rotation, reveal, player, shown = false, released = false;
  let samples = [], sceneStarted = false;
  const animations = [];
  let signature = reviewLayoutSignature(root, win);
  const dispose = () => {
    if (disposed) return;
    disposed = true; cancelFrame(sampleFrame);
    animations.forEach(animation => animation.cancel());
    clock?.dispose(); player?.dispose(); rotation?.dispose(); reveal?.dispose(); lease?.dispose();
    win.removeEventListener('resize', resize); win.visualViewport?.removeEventListener('resize', resize);
    root.removeAttribute('data-review-media-ended');
  };
  const finish = reason => { if (!disposed) { dispose(); onComplete(reason); } };
  const resize = () => {
    const current = reviewLayoutSignature(root, win);
    if (!sceneStarted) { signature = current; samples = []; return; }
    if (!geometryMatches(signature, current, .01)) {
      root.dataset.reviewGeometryChange = JSON.stringify({ before: signature, after: current });
      finish('geometry-changed');
    }
  };
  const update = time => {
    if (disposed) return;
    reveal.update(time); rotation?.update(time); onTick(time);
    if (time >= REVIEW_SCENE.handoff + REVIEW_SCENE.shellFade && lease && !released) { released = true; lease.dispose(); }
  };
  const startClock = from => {
    clock = createReviewSceneClock({ from, document: doc, now, requestFrame, cancelFrame, onTick: update, onEnd: () => finish('ended') });
    clock.start();
  };
  const dom = reason => {
    if (disposed) return;
    player?.dispose(); lease?.dispose();
    onStrategy('dom-rotation', reason);
    rotation = createReviewRotation({ root, viewportWidth: win.innerWidth, readStyle: win.getComputedStyle.bind(win) });
    startClock(0);
  };
  const beginScene = () => {
    if (disposed) return;
    signature = reviewLayoutSignature(root, win); sceneStarted = true;
    cancelFrame(sampleFrame);
    try {
      reveal = createReviewReveal(root);
      const current = selectReviewVariant(win.innerWidth, win.innerHeight, win.visualViewport?.scale ?? 1);
      const candidate = lease && current?.id === lease.variant.id ? lease.variant
        : current ? { ...current, productRegistration: 'pending' } : null;
      const decision = resolveReviewArrivalStrategy({ variant: candidate,
        geometry: samples.at(-1), previousGeometry: samples.at(-2),
        profile: lease?.variant.nativeReferenceDifference, mediaReady: lease?.ready });
      if (decision.kind !== 'video') { dom(decision.reason); return; }
      const host = root.querySelector('[data-review-video-host]');
      if (!host) { dom('missing-video-host'); return; }
      host.appendChild(lease.video);
      onStrategy('video', null);
      player = createReviewArrivalPlayback({ video: lease.video, document: doc, now, requestFrame, cancelFrame,
        onTime: update, onEvent: event => { if (event === 'first-frame' || event === 'time-advanced') shown = true; },
        onEnd: () => { if (!disposed) { root.dataset.reviewMediaEnded = 'true'; update(5000); startClock(5000); } },
        onFallback: reason => { if (shown) finish(reason); else dom(reason); } });
      player.start();
    } catch { finish('scene-unavailable'); }
  };
  return { dispose, settle: finish, start() {
    if (started || disposed) return;
    started = true;
    win.addEventListener('resize', resize); win.visualViewport?.addEventListener('resize', resize);
    const sample = () => {
      if (disposed) return;
      try { samples = [...samples.slice(-1), measureReviewGeometry(root, win)]; } catch { samples = []; }
      sampleFrame = requestFrame(sample);
    };
    sampleFrame = requestFrame(sample);
    let completed = 0;
    try {
      for (const group of ['header', 'index', 'bottom']) {
        const animation = animateReviewElement(root.querySelector(`[data-review-chrome="${group}"]`),
          [{ opacity: 0 }, { opacity: 1 }], 200, doc);
        animations.push(animation);
        animation.finished.then(() => {
          if (disposed) return;
          onChrome(group);
          if (++completed === 3) beginScene();
        }, () => { if (!disposed) finish('chrome-animation-failed'); });
      }
    } catch { finish('chrome-animation-unavailable'); }
  } };
}
