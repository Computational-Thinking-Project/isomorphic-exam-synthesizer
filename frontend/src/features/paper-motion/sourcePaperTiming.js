import { motionProfile, paperMoveProgress } from './paperTiming.js';

export const SOURCE_PAPER_DURATION_MS = 7000;
const roundTime = (at) => Math.round(at * 1000) / 1000;
const openingTime = (at) => roundTime(at * 2.5);
const rollTime = (at) => roundTime((at * 3250) / 900);
// Keep opening/placement unchanged; stretch only the rolling phase. The final
// handover remains 100ms, followed by 2400ms on the stable endpoint.
const timelineTime = (at) => (
  at <= 500
    ? openingTime(at)
    : at <= 1400
      ? roundTime(1250 + ((at - 500) * 3250) / 900)
      : roundTime(4500 + (at - 1400) * 2.5)
);
const timelineProfile = (stops) => motionProfile(stops.map(([at, p]) => [openingTime(at), p]));

// All artwork phases share the navigation epoch; UI stays early.
export const SOURCE_PAPER_PLACEMENT = timelineProfile([
  [0, 0], [75, 0.05], [200, 0.35], [430, 0.9], [500, 1],
]);
// Register before the source ribbon reaches x=0, without jumping away from S02.
export const SOURCE_PAPER_EDGE_PLACEMENT = timelineProfile([
  [0, 0], [75, 0.1], [200, 0.75], [365, 1],
]);

// Source imagery stays immutable. These are source indices, not source FPS.
const BASE_ROLL_START_MS = 500;
export const SOURCE_PAPER_ROLL_START_MS = timelineTime(BASE_ROLL_START_MS);
export const SOURCE_PAPER_ENDPOINT_MS = timelineTime(1440);
const rollStops = [
  [0, 0], [100, 10 / 75], [260, 30 / 75], [350, 38 / 75],
  [520, 55 / 75], [720, 66 / 75], [900, 1],
];
const baseRollProfile = motionProfile(rollStops);
export const SOURCE_PAPER_ROLL_PROFILE = motionProfile(rollStops.map(([at, p]) => [rollTime(at), p]));
export const SOURCE_PAPER_CROP = Object.freeze([0, 428, 1440, 778]);
export const SOURCE_PAPER_SIZE = Object.freeze([1440, 350]);
// Preserve the established rolling schedule as anchors. Additional real source
// frames fill the gaps without moving any existing pose or extending duration.
const rollAnchorIndices = [
  150, 153, 155, 158, 160, 163, 165, 168, 170, 172, 174, 176, 178,
  180, 182, 184, 186, 188, 191, 194, 196, 198, 200, 205, 206,
  209, 211, 213, 215, 217, 218, 220, 221, 222, 225,
];
export const SOURCE_PAPER_INDICES = Object.freeze([
  0, 15, 23, 29, 38, 45, 60, 73, 83, 94, 100, 105, 111, 120, 128, 138,
  ...Array.from({ length: 76 }, (_, i) => 150 + i), 299,
]);

// Monotone source-time curve: two actions, connected without a full stop between
// them. Build the approved 2s reference first, then map each phase once.
const stops = [
  [0, 0], [110, 15], [300, 45], [640, 120],
  [740, 150], [1060, 200], [1320, 220],
];
const slopes = stops.slice(1).map(([t, p], i) => (p - stops[i][1]) / (t - stops[i][0]));
const velocity = stops.map((_, i) => (
  i === 0 || i === stops.length - 1
    ? 0
    : 2 / (1 / slopes[i - 1] + 1 / slopes[i])
));
function progress(at) {
  if (at <= 0) return 0;
  if (at >= 1320) return 220;
  const i = stops.findIndex((point) => point[0] > at) - 1;
  const [t, p] = stops[i];
  const [end, q] = stops[i + 1];
  const span = end - t;
  const u = (at - t) / span;
  return (2 * u ** 3 - 3 * u ** 2 + 1) * p
    + (u ** 3 - 2 * u ** 2 + u) * span * velocity[i]
    + (-2 * u ** 3 + 3 * u ** 2) * q
    + (u ** 3 - u ** 2) * span * velocity[i + 1];
}
let previousTime = -17;
const baseOpeningTimestamps = SOURCE_PAPER_INDICES.filter((index) => index <= 150).map((index) => {
  if (index === 0) { previousTime = 0; return 0; }
  let lo = 0;
  let hi = 1320;
  for (let i = 0; i < 36; i++) {
    const mid = (lo + hi) / 2;
    if (progress(mid) < index) lo = mid; else hi = mid;
  }
  const at = ((lo + hi) / 2) * BASE_ROLL_START_MS / 740;
  previousTime = Math.max(previousTime + 17, Math.round(at * 1000) / 1000);
  return previousTime;
});
export const SOURCE_PAPER_OPENING_TIMESTAMPS = Object.freeze(baseOpeningTimestamps.map(timelineTime));
let previousRollTime = BASE_ROLL_START_MS;
const rollAnchorTimes = rollAnchorIndices.map((index) => {
  if (index === 150) return BASE_ROLL_START_MS;
  const wanted = (index - 150) / 75;
  let lo = 0;
  let hi = baseRollProfile.at(-1).at;
  for (let i = 0; i < 36; i++) {
    const mid = (lo + hi) / 2;
    if (paperMoveProgress(mid, baseRollProfile) < wanted) lo = mid; else hi = mid;
  }
  previousRollTime = Math.max(
    previousRollTime + 17,
    Math.round((BASE_ROLL_START_MS + (lo + hi) / 2) * 1000) / 1000,
  );
  return previousRollTime;
});
const baseTimestamps = SOURCE_PAPER_INDICES.map((index, position) => {
  if (index <= 150) return baseOpeningTimestamps[position];
  if (index === 299) return 1440;
  const right = rollAnchorIndices.findIndex((anchor) => anchor >= index);
  if (rollAnchorIndices[right] === index) return rollAnchorTimes[right];
  const left = right - 1;
  const fraction = (index - rollAnchorIndices[left]) / (rollAnchorIndices[right] - rollAnchorIndices[left]);
  return rollAnchorTimes[left] + fraction * (rollAnchorTimes[right] - rollAnchorTimes[left]);
});
export const SOURCE_PAPER_TIMESTAMPS = Object.freeze(baseTimestamps.map(timelineTime));
export const SOURCE_PAPER_SEQUENCE = Object.freeze({
  durationMs: SOURCE_PAPER_DURATION_MS,
  frameCount: SOURCE_PAPER_INDICES.length,
  timestamps: SOURCE_PAPER_TIMESTAMPS,
});
