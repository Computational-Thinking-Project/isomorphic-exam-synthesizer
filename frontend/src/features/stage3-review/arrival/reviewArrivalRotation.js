import { REVIEW_SCENE } from './reviewArrivalTimeline.js';

export const ROTATION_KEYS = Object.freeze([
  { time: 0, x: 0.56, paper: 108, mirror: -102, opacity: 0 },
  { time: 200, x: 0.30, paper: 102, mirror: -90, opacity: 0.85 },
  { time: 420, x: 0.12, paper: 92, mirror: -68, opacity: 1 },
  { time: 820, x: 0.04, paper: 52, mirror: -34, opacity: 1 },
  { time: 1250, x: 0.012, paper: 22, mirror: -16, opacity: 1 },
  { time: 1780, x: 0, paper: 6, mirror: -5, opacity: 1 },
  { time: REVIEW_SCENE.handoff, x: 0, paper: 0, mirror: 0, opacity: 1 },
]);

const clamp01 = (value) => Math.max(0, Math.min(1, value));
const smoothstep = (u) => u * u * (3 - 2 * u);

export function reviewRotationAt(time) {
  const end = ROTATION_KEYS.at(-1);
  if (time >= end.time) return { ...end };
  const clampedTime = Math.max(0, time);
  const next = ROTATION_KEYS.findIndex((key) => key.time > clampedTime);
  const b = ROTATION_KEYS[Math.max(1, next)];
  const a = ROTATION_KEYS[Math.max(0, next - 1)];
  const raw = clamp01((clampedTime - a.time) / (b.time - a.time));
  const t = smoothstep(raw);
  return Object.fromEntries(['x', 'paper', 'mirror', 'opacity'].map((name) => [name, a[name] + (b[name] - a[name]) * t]));
}

const TRANSIENT_PROPS = [
  'transform',
  'opacity',
  '--review-back-opacity',
  '--review-mirror-back-opacity',
  '--review-glint-x',
];

export function createReviewRotation({ root, viewportWidth }) {
  const poses = ['paper', 'mirror'].map((side) => root.querySelector(`[data-review-pose="${side}"]`));
  if (poses.some((pose) => !pose)) throw Error('missing-shell');
  const glintTarget = poses[1].querySelector?.('.stage3-mirror-specular') || root.querySelector('.stage3-mirror-specular') || poses[1];
  const clearTransient = () => {
    poses.forEach((pose) => {
      for (const name of TRANSIENT_PROPS) pose.style.removeProperty(name);
    });
    if (glintTarget !== poses[1]) {
      glintTarget.style.removeProperty('--review-glint-x');
    }
  };
  let disposed = false;
  let clearedAfterHandoff = false;
  const last = [
    { transform: undefined, opacity: undefined, backOpacity: undefined },
    { transform: undefined, opacity: undefined, mirrorBackOpacity: undefined, glintX: undefined },
  ];
  const resetCache = () => {
    last[0].transform = undefined;
    last[0].opacity = undefined;
    last[0].backOpacity = undefined;
    last[1].transform = undefined;
    last[1].opacity = undefined;
    last[1].mirrorBackOpacity = undefined;
    last[1].glintX = undefined;
  };
  return {
    update(time) {
      if (disposed) return;
      if (time >= REVIEW_SCENE.handoff) {
        if (!clearedAfterHandoff) {
          clearTransient();
          clearedAfterHandoff = true;
          resetCache();
        }
        return;
      }
      clearedAfterHandoff = false;
      const p = reviewRotationAt(time);
      const opacityStr = String(p.opacity);
      poses.forEach((pose, index) => {
        const yaw = index ? p.mirror : p.paper;
        const dx = p.x * viewportWidth * (index ? 1 : -1);
        const transformStr = `translateX(${dx}px) rotateY(${yaw}deg)`;
        const cache = last[index];
        if (transformStr !== cache.transform) {
          cache.transform = transformStr;
          pose.style.transform = transformStr;
        }
        if (opacityStr !== cache.opacity) {
          cache.opacity = opacityStr;
          pose.style.opacity = opacityStr;
        }
        if (!index) {
          const backOpacity = String(clamp01((p.paper - 85) / 12));
          if (backOpacity !== cache.backOpacity) {
            cache.backOpacity = backOpacity;
            pose.style.setProperty('--review-back-opacity', backOpacity);
          }
        } else {
          const mirrorBackOpacity = String(clamp01((-p.mirror - 85) / 12));
          if (mirrorBackOpacity !== cache.mirrorBackOpacity) {
            cache.mirrorBackOpacity = mirrorBackOpacity;
            pose.style.setProperty('--review-mirror-back-opacity', mirrorBackOpacity);
          }
          const glintX = `${Math.round((50 + (-p.mirror / 102) * 45) * 10) / 10}%`;
          if (glintX !== cache.glintX) {
            cache.glintX = glintX;
            glintTarget.style.setProperty('--review-glint-x', glintX);
          }
        }
      });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (!clearedAfterHandoff) {
        clearTransient();
        clearedAfterHandoff = true;
      }
      resetCache();
    },
  };
}
