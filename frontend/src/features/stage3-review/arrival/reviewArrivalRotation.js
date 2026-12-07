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
  const clearTransient = (pose) => {
    for (const name of TRANSIENT_PROPS) pose.style.removeProperty(name);
  };
  let disposed = false;
  return {
    update(time) {
      if (disposed) return;
      if (time >= REVIEW_SCENE.handoff) {
        poses.forEach(clearTransient);
        return;
      }
      const p = reviewRotationAt(time);
      poses.forEach((pose, index) => {
        const yaw = index ? p.mirror : p.paper;
        const dx = p.x * viewportWidth * (index ? 1 : -1);
        pose.style.transform = `translateX(${dx}px) rotateY(${yaw}deg)`;
        pose.style.opacity = String(p.opacity);
        if (!index) {
          pose.style.setProperty('--review-back-opacity', String(clamp01((p.paper - 85) / 12)));
        } else {
          pose.style.setProperty('--review-mirror-back-opacity', String(clamp01((-p.mirror - 85) / 12)));
          pose.style.setProperty('--review-glint-x', `${Math.round((50 + (-p.mirror / 102) * 45) * 10) / 10}%`);
        }
      });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      poses.forEach(clearTransient);
    },
  };
}
