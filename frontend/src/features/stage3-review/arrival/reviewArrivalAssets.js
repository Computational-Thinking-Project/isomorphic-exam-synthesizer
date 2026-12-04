import manifest from '../../../assets/exam-mirror/s05-s06-transition/manifest.json' with { type: 'json' };
import medium from '../../../assets/exam-mirror/s05-s06-transition/1440x915/motion.mp4?url';
import mediumStart from '../../../assets/exam-mirror/s05-s06-transition/1440x915/poster-start.webp?url';
import mediumEnd from '../../../assets/exam-mirror/s05-s06-transition/1440x915/poster-end.webp?url';
import low from '../../../assets/exam-mirror/s05-s06-transition/1366x650/motion.mp4?url';
import lowStart from '../../../assets/exam-mirror/s05-s06-transition/1366x650/poster-start.webp?url';
import lowEnd from '../../../assets/exam-mirror/s05-s06-transition/1366x650/poster-end.webp?url';
import large from '../../../assets/exam-mirror/s05-s06-transition/1920x1080/motion.mp4?url';
import largeStart from '../../../assets/exam-mirror/s05-s06-transition/1920x1080/poster-start.webp?url';
import largeEnd from '../../../assets/exam-mirror/s05-s06-transition/1920x1080/poster-end.webp?url';

export const REVIEW_VIDEO_CONTRACT = Object.freeze({ durationSeconds: manifest.durationSeconds, fps: manifest.fps, frameCount: manifest.frameCount });
const urls = {
  '1440x915': { video: medium, start: mediumStart, end: mediumEnd },
  '1366x650': { video: low, start: lowStart, end: lowEnd },
  '1920x1080': { video: large, start: largeStart, end: largeEnd },
};
export const REVIEW_MEDIA = Object.freeze(Object.fromEntries(manifest.variants.map(variant =>
  [variant.id, { ...urls[variant.id], ...variant }])));
