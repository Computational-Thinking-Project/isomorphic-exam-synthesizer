import { libraryAssets } from './libraryAssets.js';
import sourcePaperEnd from '../../assets/exam-mirror/s02-s03/frame-0299.webp';
import sourcePaperclip from '../../assets/exam-mirror/source/brass-paperclip-3d.svg';
import { loadPaperFrames } from './paperPlayback.js';

export const sourcePaperStart = libraryAssets.poster;
export { sourcePaperEnd, sourcePaperclip };

// The 93-frame URL chunk is loaded lazily; dispose cancels pending import/decode immediately.
export function createSourcePaperFramePack(options) {
  let disposed = false;
  let pack;
  let cancel;
  const cancelled = new Promise((resolve) => { cancel = resolve; });
  const ready = Promise.race([
    import('./sourcePaperFrames.js').then(({ sourcePaperFrames }) => {
      if (disposed) return null;
      pack = loadPaperFrames(sourcePaperFrames, options);
      return pack.ready;
    }).catch(() => null),
    cancelled,
  ]);
  return {
    ready,
    dispose() {
      disposed = true;
      pack?.dispose();
      cancel(null);
    },
  };
}
