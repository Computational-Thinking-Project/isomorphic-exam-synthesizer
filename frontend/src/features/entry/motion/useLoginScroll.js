import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

function plainClick(event) {
  return !event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.altKey &&
    !event.shiftKey && !(event.button > 0);
}

export default function useLoginScroll(root, mode, reduced) {
  const navigate = useNavigate();
  const location = useLocation();
  const origin = useRef(null);
  const previous = useRef(mode);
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

  // Only go Back for an entry created by this still-mounted landing.
  const closeLogin = useCallback((event) => {
    if (event && !plainClick(event)) return;
    event?.preventDefault();
    cancel.current?.();
    if (origin.current && location.state?.landingKey === origin.current.key) navigate(-1);
    else navigate('/', { replace: true });
  }, [location.state, navigate]);

  useLayoutEffect(() => {
    if (!active || !window.history || !('scrollRestoration' in window.history)) return;
    const saved = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => { window.history.scrollRestoration = saved; };
  }, [active]);

  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = mode;
    const saved = origin.current;
    if (!login) {
      if (before === 'login' && mode === 'hero') {
        cancel.current?.();
        const restore = saved?.key === location.key && !saved.moved;
        if (restore) window.scrollTo?.(0, saved.y);
        // The hero action is remounted when the Google panel closes.
        const target = restore && saved.trigger?.isConnected
          ? saved.trigger : root.current?.querySelector(restore ? '[data-entry-cta]' : '#entry-title');
        target?.focus?.({ preventScroll: true });
      }
      if (!active) origin.current = null;
      return;
    }
    const escape = (event) => {
      if (event.key === 'Escape' && !event.defaultPrevented) closeLogin();
    };
    const trackReading = () => {
      if (saved && !cancel.current && window.scrollY > 8) saved.moved = true;
    };
    if (!cancel.current && window.scrollY > 0) window.scrollTo?.(0, 0);
    root.current?.querySelector('#login-title')?.focus?.({ preventScroll: true });
    window.addEventListener('keydown', escape);
    window.addEventListener('scroll', trackReading);
    return () => {
      window.removeEventListener('keydown', escape);
      window.removeEventListener('scroll', trackReading);
    };
  }, [root, mode, login, active, location.key, closeLogin]);

  const openLogin = useCallback((event) => {
    if (!plainClick(event)) return;
    event.preventDefault();
    cancel.current?.();
    const start = window.scrollY || 0;
    if (!login) origin.current = { key: location.key, trigger: event.currentTarget, y: start, moved: false };
    let opened = login;
    const open = () => {
      if (!opened) {
        opened = true;
        setVisible(true);
        navigate('/login', { state: { landingKey: location.key } });
      } else if (login) {
        root.current?.querySelector('#login-title')?.focus?.({ preventScroll: true });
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
    const interruptKey = (event) => {
      if (['Escape', 'ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' ', 'Tab'].includes(event.key)) stop();
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      cancel.current = null;
      window.removeEventListener('wheel', stop);
      window.removeEventListener('touchstart', stop);
      window.removeEventListener('pointerdown', stop);
      window.removeEventListener('keydown', interruptKey);
    };
    const tick = (now) => {
      const progress = Math.min(1, Math.max(0, (now - began) / duration));
      const y = start * (1 - progress) ** 3;
      window.scrollTo({ top: y, behavior: 'instant' });
      // Start the swap while the hero is coming into view.
      if ((!opened && y < window.innerHeight * 0.7) || progress === 1) open();
      if (progress < 1) frame = requestAnimationFrame(tick);
      else stop();
    };
    cancel.current = stop;
    window.addEventListener('wheel', stop, { passive: true });
    window.addEventListener('touchstart', stop, { passive: true });
    window.addEventListener('pointerdown', stop);
    window.addEventListener('keydown', interruptKey);
    frame = requestAnimationFrame(tick);
  }, [login, navigate, reduced, location.key, root]);

  return { openLogin, closeLogin, showClose: login && visible };
}
