import { useLayoutEffect } from 'react';
import gsap from 'gsap';

export const timing = { open: 0.72, close: 0.48, reveal: 0.45, stagger: 0.09 };

// Load the plugin only on the public landing. Static CSS is the usable final state.
export function useLandingMotion(root, enabled, setup) {
  useLayoutEffect(() => {
    const node = root.current;
    if (!enabled || !node || !window.getComputedStyle || !window.requestAnimationFrame) return;
    let disposed = false;
    let context;
    let cleanup;
    import('gsap/ScrollTrigger').then(({ ScrollTrigger }) => {
      if (disposed) return;
      gsap.registerPlugin(ScrollTrigger);
      context = gsap.context(() => {
        cleanup = setup(node, ScrollTrigger);
      }, node);
    }).catch((error) => {
      context?.revert();
      console.warn('Landing motion unavailable', error);
    });
    return () => {
      disposed = true;
      if (typeof cleanup === 'function') cleanup();
      context?.revert();
    };
  }, [root, enabled, setup]);
}
