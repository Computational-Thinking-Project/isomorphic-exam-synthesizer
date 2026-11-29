import { PAPER_TRANSITION_MS, PAPER_VIDEO_FPS, PAPER_VIDEO_FRAMES } from './paperTiming.js';

// The owner retains one decoded set through S01/S02, then releases it on exit.
export function loadPaperFrames(urls, { Image: ImageType = globalThis.Image, concurrency = 3 } = {}) {
  const frames = new Array(urls.length);
  let next = 0, stopped = false, cancel;
  const cancelled = new Promise(resolve => { cancel = resolve; });
  const pending = new Set();
  const dispose = () => {
    if (stopped) return;
    stopped = true;
    for (const frame of frames) if (frame) frame.src = '';
    for (const resolve of pending) resolve();
    pending.clear(); frames.length = 0; cancel(null);
  };
  async function worker() {
    while (!stopped && next < urls.length) {
      const index = next++;
      try {
        const image = new ImageType(); frames[index] = image; image.decoding = 'async';
        if (typeof image.decode === 'function') {
          image.src = urls[index]; await image.decode();
        } else {
          await new Promise((resolve, reject) => {
            pending.add(resolve);
            image.onload = () => { pending.delete(resolve); resolve(); };
            image.onerror = () => { pending.delete(resolve); reject(Error('Alpha frame failed')); };
            image.src = urls[index];
          });
          image.onload = image.onerror = null;
        }
      } catch { dispose(); }
    }
  }
  const ready = Promise.race([Promise.all(Array.from({ length: Math.min(urls.length, concurrency) }, worker))
    .then(() => stopped ? null : frames), cancelled]);
  return { ready, dispose };
}

export function paintPaperFrame(canvas, frame) {
  const ctx = canvas?.getContext('2d', { alpha: true });
  if (!ctx) throw Error('Alpha canvas unavailable');
  // Clear first: transparent holes must never retain the preceding paper pose.
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(frame, 0, 0, canvas.width, canvas.height);
}

// Paint decoded alpha frames against the navigation clock, never a decode clock.
export function createPaperPlayback({ framesReady, drawFrame, onState,
  document: doc = globalThis.document,
  setTimer = globalThis.setTimeout,
  clearTimer = globalThis.clearTimeout,
  now = () => globalThis.performance.now(),
  requestFrame = callback => globalThis.requestAnimationFrame(callback),
  cancelFrame = id => globalThis.cancelAnimationFrame(id),
} = {}) {
  let disposed = false, active = false, started = false, painted = false;
  let timer, raf, deadline = 0, frames, last = -1, phase;
  const emit = state => { if (!disposed && phase !== state) { phase = state; onState?.(state); } };
  const stopRaf = () => { if (raf !== undefined) cancelFrame(raf); raf = undefined; };
  const clear = () => { if (timer !== undefined) clearTimer(timer); timer = undefined; stopRaf(); };
  const finish = reason => { if (disposed || !active) return; active = false; clear(); emit(reason); };
  const tick = () => {
    raf = undefined;
    if (!active || disposed) return;
    const elapsed = PAPER_TRANSITION_MS - (deadline - now());
    if (elapsed >= PAPER_TRANSITION_MS) { finish(painted ? 'ended' : 'fallback'); return; }
    if (doc?.hidden) { if (painted) emit('paused'); return; }
    if (!frames) return;
    const index = Math.min(frames.length - 1, Math.max(0, Math.floor(elapsed * PAPER_VIDEO_FPS / 1000)));
    try { if (index !== last) { drawFrame(frames[index], index); last = index; painted = true; } }
    catch { finish('fallback'); return; }
    emit('playing'); raf = requestFrame(tick);
  };
  const visibility = () => { stopRaf(); tick(); };
  doc?.addEventListener('visibilitychange', visibility);
  return {
    start() {
      if (disposed || started) return;
      started = active = true;
      deadline = now() + PAPER_TRANSITION_MS;
      timer = setTimer(() => finish(painted ? 'ended' : 'fallback'), PAPER_TRANSITION_MS);
      emit('loading');
      Promise.resolve(framesReady).then(loaded => {
        if (!active || disposed) return;
        if (!loaded || loaded.length !== PAPER_VIDEO_FRAMES || loaded.filter(Boolean).length !== PAPER_VIDEO_FRAMES) { finish('fallback'); return; }
        frames = loaded; tick();
      }).catch(() => finish('fallback'));
    },
    dispose() {
      disposed = true; active = false; clear(); frames = null;
      doc?.removeEventListener('visibilitychange', visibility);
    },
  };
}

export function fitPaperRect({ x, y, width, height }) {
  const w = Math.min(width, height * 16 / 9);
  const h = w * 9 / 16;
  return { x: x + (width - w) / 2, y: y + (height - h) / 2, width: w, height: h };
}

export function paperPresentation({ screen, screenKey, from, instant, playback }) {
  const visible = screen === 'S01' || screen === 'S02';
  const requested = screen === 'S02' && from === 'S01' && !instant;
  const phase = !requested ? 'still' : playback.key === screenKey ? playback.phase : 'loading';
  return { visible, requested, phase, start: screen === 'S01' || requested && !['still', 'ended', 'fallback'].includes(phase),
    showMotion: requested && (phase === 'playing' || phase === 'paused') };
}

export function mountPaperPlacement({ stage, element, anchor, requested, previousRect, onRect,
  Observer = globalThis.ResizeObserver, window: win = globalThis.window }) {
  let animation, first = true, previous = previousRect;
  const measure = () => {
    let x = 0, y = 0;
    for (let node = anchor; node && node !== stage; node = node.offsetParent) { x += node.offsetLeft; y += node.offsetTop; }
    const rect = fitPaperRect({ x, y, width: anchor.clientWidth, height: anchor.clientHeight });
    if (!rect.width || !rect.height) return;
    if (previous && ['x', 'y', 'width', 'height'].every(key => Math.abs(previous[key] - rect[key]) < .1)) { first = false; return; }
    animation?.cancel();
    Object.assign(element.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.width}px`, height: `${rect.height}px`, visibility: 'visible' });
    if (first && requested && previous && element.animate) {
      animation = element.animate([
        { transform: `translate(${previous.x - rect.x}px, ${previous.y - rect.y}px) scale(${previous.width / rect.width}, ${previous.height / rect.height})` },
        { transform: 'none' },
      ], { duration: PAPER_TRANSITION_MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    }
    first = false; previous = rect; onRect(rect);
  };
  measure();
  const observer = Observer ? new Observer(measure) : null;
  observer?.observe(stage); observer?.observe(anchor); win?.addEventListener('resize', measure);
  return () => { observer?.disconnect(); win?.removeEventListener('resize', measure); animation?.cancel(); };
}
