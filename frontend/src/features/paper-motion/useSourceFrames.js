import { useEffect, useRef } from 'react';
import { createSourcePaperFramePack } from './sourcePaperAssets.js';

export default function useSourceFrames(enabled) {
  const packRef = useRef(null);
  useEffect(() => {
    if (!enabled) return;
    const pack = createSourcePaperFramePack();
    packRef.current = pack;
    // Bounded so an interrupted or slow load never pins ~178.8 MiB of decoded frames.
    const timeout = setTimeout(() => {
      pack.dispose();
      if (packRef.current === pack) packRef.current = null;
    }, 15000);
    return () => {
      clearTimeout(timeout);
      pack.dispose();
      if (packRef.current === pack) packRef.current = null;
    };
  }, [enabled]);
  return packRef;
}
