import { SOURCE_PAPER_INDICES } from './sourcePaperTiming.js';
const urls = import.meta.glob('../../assets/motion/s02-s03/ui-alpha-v004/frame-*.webp',
  { eager: true, query: '?url', import: 'default' });
export const sourcePaperFrames = SOURCE_PAPER_INDICES.map(n =>
  urls[`../../assets/motion/s02-s03/ui-alpha-v004/frame-${String(n).padStart(4, '0')}.webp`]);
if (sourcePaperFrames.some(url => !url)) throw Error('Incomplete source paper runtime');
export const sourcePaperStart = sourcePaperFrames[0];
export const sourcePaperEnd = sourcePaperFrames.at(-1);
