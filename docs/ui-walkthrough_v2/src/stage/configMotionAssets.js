import manifest from '../../assets/motion/s03-s04/ui-v001/manifest.json';
import start from '../../assets/motion/s03-s04/ui-v001/pose-0000.webp?url';
import end from '../../assets/motion/s03-s04/ui-v001/pose-0239.webp?url';
import video from '../../assets/motion/s03-s04/ui-video-v002/motion.mp4?url';
export const configMotionManifest = manifest;
export const configMotionVideo = video;
export const configMotionFrames = manifest.timeline.map((_slot,index) => index===0?start:index===299?end:undefined);
