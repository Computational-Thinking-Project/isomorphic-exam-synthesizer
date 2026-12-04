import { useEffect, useRef } from 'react';
import { createPaperFramePack } from './paperPlayback.js';

export default function useLibraryFrames(enabled) {
  const packRef = useRef(null);
  useEffect(() => {
    if (!enabled) return;
    const pack = createPaperFramePack();
    packRef.current = pack;
    // A profile request may remain pending. Artwork is optional and bounded.
    const timeout = setTimeout(() => { pack.dispose(); if (packRef.current === pack) packRef.current = null; }, 15000);
    return () => { clearTimeout(timeout); pack.dispose(); if (packRef.current === pack) packRef.current = null; };
  }, [enabled]);
  return packRef;
}
