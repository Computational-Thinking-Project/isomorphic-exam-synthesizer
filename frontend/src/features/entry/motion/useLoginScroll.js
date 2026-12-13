import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

function plainClick(event) {
  return !event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.altKey &&
    !event.shiftKey && !(event.button > 0);
}

export default function useLoginScroll(root, mode, reduced) {
  const navigate = useNavigate();
  const login = mode === 'login';
  const [visible, setVisible] = useState(true);
  const cancel = useRef(null);
  const active = login || mode === 'hero';

  useLayoutEffect(() => {
    if (!login) return;
    const panel = root.current?.querySelector('.login-card');
    if (!panel || !globalThis.IntersectionObserver) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting),
      { rootMargin: '-77px 0px 0px 0px' });
    observer.observe(panel);
    return () => observer.disconnect();
  }, [root, login]);

  useLayoutEffect(() => () => cancel.current?.(), [active, reduced]);

  const openLogin = useCallback((event) => {
    if (!plainClick(event)) return;
    event.preventDefault();
    cancel.current?.();
    const start = window.scrollY || 0;
    let opened = login;
    const open = () => {
      if (!opened) {
        opened = true;
        setVisible(true);
        navigate('/login');
      }
    };
    if (!start || reduced || !window.requestAnimationFrame) {
      if (start) window.scrollTo(0, 0);
      open();
      return;
    }

    const duration = Math.min(620, 220 + start * 0.16);
    const began = performance.now();
    let frame;
    const stop = () => {
      cancelAnimationFrame(frame);
      cancel.current = null;
      window.removeEventListener('wheel', stop);
      window.removeEventListener('touchstart', stop);
      window.removeEventListener('pointerdown', stop);
      window.removeEventListener('keydown', stop);
    };
    const tick = (now) => {
      const progress = Math.min(1, Math.max(0, (now - began) / duration));
      const y = start * (1 - progress) ** 3;
      window.scrollTo({ top: y, behavior: 'instant' });
      // Start the swap while the hero is coming into view.
      if (y < window.innerHeight * 0.7 || progress === 1) open();
      if (progress < 1) frame = requestAnimationFrame(tick);
      else stop();
    };
    cancel.current = stop;
    window.addEventListener('wheel', stop, { passive: true });
    window.addEventListener('touchstart', stop, { passive: true });
    window.addEventListener('pointerdown', stop);
    window.addEventListener('keydown', stop);
    frame = requestAnimationFrame(tick);
  }, [login, navigate, reduced]);

  return { openLogin, showClose: login && visible };
}
