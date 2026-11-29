import { PAPER_SAMPLE_INDICES } from './paperTiming.js';

// Eager URL imports embed assets in PREVIEW; decoding is bounded and happens in S01.
const modules = import.meta.glob('../../assets/motion/s01-s02/ui-alpha-v001/frame-*.webp',
  { eager: true, query: '?url', import: 'default' });
export const paperFrames = PAPER_SAMPLE_INDICES.map(index =>
  modules[`../../assets/motion/s01-s02/ui-alpha-v001/frame-${String(index).padStart(4, '0')}.webp`]);
if (paperFrames.some(url => !url)) throw Error('Incomplete alpha runtime frame mapping');
export const paperStart = paperFrames[0];
export const paperEnd = paperFrames[paperFrames.length - 1];
