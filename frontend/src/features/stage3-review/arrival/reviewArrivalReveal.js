import { reviewSceneProgress, REVIEW_SCENE } from './reviewArrivalTimeline.js';

// Both the light band and reveal frontier use this single local-plane coordinate.
export function sweepPaint(progress, width, height) {
  const angle = (Math.atan2(1 / width, -1 / height) * 180) / Math.PI;
  const p = Math.round((-0.08 + 1.16 * progress) * 1000000) / 10000;
  return {
    mask: progress >= 1 ? 'none' : `linear-gradient(${angle}deg, #000 ${p - 1}%, transparent ${p + 1}%)`,
    light: `linear-gradient(${angle}deg, transparent ${p - 4}%, rgba(255,255,255,.5) ${p}%, transparent ${p + 4}%)`,
  };
}

export function createReviewReveal(root) {
  const paper = [...root.querySelectorAll('[data-review-paper-content]')];
  const mirror = root.querySelector('[data-review-mirror-content]');
  const sweep = root.querySelector('[data-review-sweep]');
  if (!paper.length || !mirror || !sweep) throw Error('missing-reveal-target');
  let disposed = false;
  let lastPaperOpacity;
  let lastMirrorOpacity;
  let lastMirrorMask;
  let lastSweepBg;
  let lastSweepOpacity;
  let lastSceneTime;
  let lastPaintMirror;
  let lastPaintWidth;
  let lastPaintHeight;
  let lastPaint;

  const readGeometry = () => ({
    width: mirror.offsetWidth || 596,
    height: mirror.offsetHeight || 534,
  });

  const resetCache = () => {
    lastPaperOpacity = undefined;
    lastMirrorOpacity = undefined;
    lastMirrorMask = undefined;
    lastSweepBg = undefined;
    lastSweepOpacity = undefined;
    lastSceneTime = undefined;
    lastPaintMirror = undefined;
    lastPaintWidth = undefined;
    lastPaintHeight = undefined;
    lastPaint = undefined;
  };

  return {
    readGeometry,
    update(time, geometry) {
      if (disposed) return;
      const width = geometry?.width > 0 ? geometry.width : (mirror.offsetWidth || 596);
      const height = geometry?.height > 0 ? geometry.height : (mirror.offsetHeight || 534);
      const p = reviewSceneProgress(time);

      const paperOpacity = String(p.paper);
      if (paperOpacity !== lastPaperOpacity) {
        lastPaperOpacity = paperOpacity;
        paper.forEach((element) => { element.style.opacity = paperOpacity; });
      }

      if (p.mirror !== lastPaintMirror || width !== lastPaintWidth || height !== lastPaintHeight) {
        lastPaintMirror = p.mirror;
        lastPaintWidth = width;
        lastPaintHeight = height;
        lastPaint = sweepPaint(p.mirror, width, height);
      }

      const mirrorOpacity = time < REVIEW_SCENE.sweepStart ? '0' : '1';
      if (mirrorOpacity !== lastMirrorOpacity) {
        lastMirrorOpacity = mirrorOpacity;
        mirror.style.opacity = mirrorOpacity;
      }
      if (lastPaint.mask !== lastMirrorMask) {
        lastMirrorMask = lastPaint.mask;
        mirror.style.maskImage = lastPaint.mask;
        mirror.style.webkitMaskImage = lastPaint.mask;
      }

      const sweepOpacity = p.mirror > 0 && p.mirror < 1 ? '1' : '0';
      if (lastPaint.light !== lastSweepBg) {
        lastSweepBg = lastPaint.light;
        sweep.style.background = lastPaint.light;
      }
      if (sweepOpacity !== lastSweepOpacity) {
        lastSweepOpacity = sweepOpacity;
        sweep.style.opacity = sweepOpacity;
      }

      const sceneTime = String(Math.round(time));
      if (sceneTime !== lastSceneTime) {
        lastSceneTime = sceneTime;
        root.dataset.reviewSceneTime = sceneTime;
      }
      return p;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      resetCache();
      paper.forEach((element) => element.style.removeProperty('opacity'));
      for (const property of ['opacity', 'mask-image', '-webkit-mask-image']) {
        mirror.style.removeProperty(property);
      }
      sweep.style.removeProperty('background');
      sweep.style.removeProperty('opacity');
    },
  };
}
