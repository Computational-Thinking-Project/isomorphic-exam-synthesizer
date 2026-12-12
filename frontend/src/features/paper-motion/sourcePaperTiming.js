import { motionProfile } from './paperTiming.js';

const openingTime = (at) => Math.round(at * 2500) / 1000;
const timelineProfile = (stops) => motionProfile(stops.map(([at, p]) => [openingTime(at), p]));

// All artwork phases share the navigation epoch; UI stays early.
export const SOURCE_PAPER_PLACEMENT = timelineProfile([
  [0, 0], [75, 0.05], [200, 0.35], [430, 0.9], [500, 1],
]);
// Register before the source ribbon reaches x=0, without jumping away from S02.
export const SOURCE_PAPER_EDGE_PLACEMENT = timelineProfile([
  [0, 0], [75, 0.1], [200, 0.75], [365, 1],
]);

