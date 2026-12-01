import configMotionStart from '../../assets/exam-mirror/s03-s04/pose-0000.webp';
import configMotionEnd from '../../assets/exam-mirror/s03-s04/pose-0239.webp';
import configFallbackIncoming from '../../assets/exam-mirror/s04/s04-incoming-algebra-paper.png';
import configFallbackRoller from '../../assets/exam-mirror/s04/s04-roller-fanning-paper.png';

export {
  configMotionStart,
  configMotionEnd,
  configFallbackIncoming,
  configFallbackRoller,
};

export const configMotionFrames = Object.assign(new Array(300), {
  0: configMotionStart,
  299: configMotionEnd,
});

/** Lazy-load the native video asset URL only when entering S03 steady state or S04 motion. */
export function loadConfigMotionVideo() {
  return import('./configMotionVideoAsset.js').then((mod) => mod.default);
}
