import { useLayoutEffect, useRef } from 'react';
import gsap from 'gsap';
import { timing } from './useLandingMotion.js';

// The sheet uses a reversible CSS transition. Keep the title and panel on
// separate transforms so they never overwrite the scanner or scroll depth.
export default function usePaperSwap(root, mode, reduced, restoring) {
  const previous = useRef(mode);
  const initial = useRef(mode === 'hero');
  useLayoutEffect(() => {
    const host = root.current;
    const from = previous.current;
    previous.current = mode;
    const opening = mode === 'login';
    const arrive = initial.current && mode === 'hero';
    if (!arrive || host?.querySelector('.entry-actions')) initial.current = false;
    if (!host || reduced || !window.getComputedStyle || !['hero', 'login'].includes(mode)) return;
    const enable = requestAnimationFrame(() => host.setAttribute('data-swap-ready', ''));
    let context;
    if (arrive && host.querySelector('.entry-actions') && !window.scrollY) {
      context = gsap.context(() => {
        gsap.from('.entry-copy', { y: 18, opacity: 0, duration: timing.reveal, ease: 'power3.out' });
        gsap.from('.epa-sheet--original, .epa-back, .epa-clip, .epa-lens-glass, .epa-sheet--mirror',
          { opacity: 0, duration: 0.48, stagger: 0.035 });
        gsap.from('.epa-stage', { translateY: -18, duration: 0.65, ease: 'power3.out', clearProps: 'transform' });
      }, host);
    } else if (from === (opening ? 'hero' : 'login')) {
      const title = host.querySelector('.entry-headline');
      const panel = host.querySelector(opening ? '.login-card-stack' : '.entry-actions');
      context = gsap.context(() => {
        const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
        if (title) tl.from(title, {
          y: opening ? 60 : -44, scale: opening ? 1.12 : 0.86,
          transformOrigin: 'left top', duration: opening ? timing.open * 0.65 : timing.close,
        }, 0);
        if (panel) tl.from(panel, {
          x: opening ? -48 : 0, y: 16, opacity: 0,
          duration: opening ? timing.reveal : 0.3,
        }, opening ? 0.24 : 0.12);
        if (opening && panel) tl.from(panel.querySelector('.login-google'),
          { y: 10, opacity: 0, duration: 0.26 }, 0.42);
      }, host);
    }
    return () => {
      cancelAnimationFrame(enable);
      context?.revert();
    };
  }, [root, mode, reduced, restoring]);
}
