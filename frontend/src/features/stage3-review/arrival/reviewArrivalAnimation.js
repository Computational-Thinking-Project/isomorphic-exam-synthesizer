import { createReviewSceneClock } from './reviewArrivalTimeline.js';
import { createReviewReveal } from './reviewArrivalReveal.js';
import { createReviewRotation } from './reviewArrivalRotation.js';

export function geometryMatches(a, b, tolerance = 0.5) {
  if (!a || !b || a.length !== b.length) return false;
  return a.every((n, i) => Number.isFinite(n) && Math.abs(n - b[i]) <= tolerance);
}

// Excludes animated transforms, so a duplicate resize cannot mistake arrival rotation for a layout change.
export function reviewLayoutSignature(root, win = window) {
  const values = [win.innerWidth, win.innerHeight, win.visualViewport?.scale ?? 1];
  for (const selector of ['[data-review-scene]', '[data-review-pose="paper"]', '[data-review-pose="mirror"]']) {
    const element = root?.querySelector(selector);
    if (element) values.push(element.offsetLeft, element.offsetTop, element.offsetWidth, element.offsetHeight);
  }
  return values;
}

// A presentation clock that also pauses CSS/WAAPI animations while the tab is hidden.
export function animateReviewElement(element, keyframes, duration, doc = document, options = {}) {
  if (!element?.animate) throw Error('animation-unavailable');
  const animation = element.animate(keyframes, { duration, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both', ...options });
  const visibility = () => {
    if (doc.hidden) animation.pause();
    else animation.play();
  };
  doc.addEventListener('visibilitychange', visibility);
  visibility();
  return {
    finished: animation.finished,
    cancel() {
      doc.removeEventListener('visibilitychange', visibility);
      animation.cancel();
    },
  };
}

export function reviewExitHasFinished(outgoing, readStyle = getComputedStyle) {
  return !outgoing || Number(readStyle(outgoing).opacity) <= 0.001;
}

export function createReviewArrivalController({
  root,
  document: doc = document,
  window: win = window,
  requestFrame = requestAnimationFrame,
  cancelFrame = cancelAnimationFrame,
  now = () => performance.now(),
  onChrome,
  onStrategy,
  onTick,
  onComplete,
}) {
  let disposed = false, started = false, clock, rotation, reveal;
  let sceneStarted = false;
  const animations = [];
  let signature = reviewLayoutSignature(root, win);

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    animations.forEach((animation) => animation.cancel());
    clock?.dispose();
    rotation?.dispose();
    reveal?.dispose();
    win.removeEventListener('resize', resize);
    win.visualViewport?.removeEventListener('resize', resize);
  };

  const finish = (reason) => {
    if (!disposed) {
      dispose();
      onComplete(reason);
    }
  };

  const resize = () => {
    const current = reviewLayoutSignature(root, win);
    if (!sceneStarted) {
      signature = current;
      return;
    }
    if (!geometryMatches(signature, current, 0.01)) {
      root.dataset.reviewGeometryChange = JSON.stringify({ before: signature, after: current });
      finish('geometry-changed');
    }
  };

  const update = (time) => {
    if (disposed) return;
    const geometry = reveal.readGeometry?.();
    reveal.update(time, geometry);
    rotation.update(time);
    onTick(time);
  };

  const beginScene = () => {
    if (disposed) return;
    signature = reviewLayoutSignature(root, win);
    sceneStarted = true;
    try {
      reveal = createReviewReveal(root);
      rotation = createReviewRotation({ root, viewportWidth: win.innerWidth });
      onStrategy('css-cards', null);
      clock = createReviewSceneClock({
        from: 0,
        document: doc,
        now,
        requestFrame,
        cancelFrame,
        onTick: update,
        onEnd: () => finish('ended'),
      });
      clock.start();
    } catch {
      finish('scene-unavailable');
    }
  };

  return {
    dispose,
    settle: finish,
    start() {
      if (started || disposed) return;
      started = true;
      win.addEventListener('resize', resize);
      win.visualViewport?.addEventListener('resize', resize);
      let completed = 0;
      try {
        for (const group of ['header', 'index', 'bottom']) {
          const animation = animateReviewElement(
            root.querySelector(`[data-review-chrome="${group}"]`),
            [{ opacity: 0 }, { opacity: 1 }],
            200,
            doc,
          );
          animations.push(animation);
          animation.finished.then(
            () => {
              if (disposed) return;
              onChrome(group);
              if (++completed === 3) beginScene();
            },
            () => {
              if (!disposed) finish('chrome-animation-failed');
            },
          );
        }
      } catch {
        finish('chrome-animation-unavailable');
      }
    },
  };
}
