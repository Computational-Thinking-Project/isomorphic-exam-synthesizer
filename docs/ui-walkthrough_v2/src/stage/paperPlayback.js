import { PAPER_TRANSITION_MS, PAPER_HERO_MOVE_MS, PAPER_HERO_MOTION, PAPER_FOLD_MOTION, PAPER_VIDEO_FPS, PAPER_VIDEO_FRAMES } from './paperTiming.js';
import { fitEntryLandingRect, readLibraryPaperLayout } from './sourcePaperLayout.js';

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
export function paperFrameAt(elapsed, { timestamps, fps = PAPER_VIDEO_FPS, frameCount = PAPER_VIDEO_FRAMES } = {}) {
  if (!timestamps) return Math.min(frameCount - 1, Math.max(0, Math.floor(elapsed * fps / 1000)));
  let lo = 0, hi = timestamps.length;
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (timestamps[mid] <= elapsed) lo = mid + 1; else hi = mid; }
  return Math.max(0, lo - 1);
}

export function createPaperPlayback({ framesReady, drawFrame, onState, startedAt,
  sequence = { durationMs: PAPER_TRANSITION_MS, frameCount: PAPER_VIDEO_FRAMES, fps: PAPER_VIDEO_FPS },
  document: doc = globalThis.document,
  setTimer = globalThis.setTimeout,
  clearTimer = globalThis.clearTimeout,
  now = () => globalThis.performance.now(),
  requestFrame = callback => globalThis.requestAnimationFrame(callback),
  cancelFrame = id => globalThis.cancelAnimationFrame(id),
} = {}) {
  const { durationMs, frameCount, timestamps } = sequence;
  const valid = Number.isFinite(durationMs) && durationMs > 0 && Number.isInteger(frameCount) && frameCount > 0 &&
    (!timestamps || timestamps.length === frameCount && timestamps[0] === 0 &&
      timestamps.every((t, i) => Number.isFinite(t) && t >= 0 && t < durationMs && (!i || t > timestamps[i - 1])));
  let disposed = false, active = false, started = false, painted = false;
  let timer, raf, deadline = 0, frames, last = -1, phase;
  const emit = state => { if (!disposed && phase !== state) { phase = state; onState?.(state); } };
  const stopRaf = () => { if (raf !== undefined) cancelFrame(raf); raf = undefined; };
  const clear = () => { if (timer !== undefined) clearTimer(timer); timer = undefined; stopRaf(); };
  const finish = reason => { if (disposed || !active) return; active = false; clear(); emit(reason); };
  const tick = () => {
    raf = undefined;
    if (!active || disposed) return;
    const elapsed = durationMs - (deadline - now());
    if (elapsed >= durationMs) { finish(painted ? 'ended' : 'fallback'); return; }
    if (doc?.hidden) { if (painted) emit('paused'); return; }
    if (!frames) return;
    const index = paperFrameAt(elapsed, sequence);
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
      if (!valid) { finish('fallback'); return; }
      deadline = (startedAt ?? now()) + durationMs;
      const remaining = deadline - now();
      if (remaining <= 0) { finish('fallback'); return; }
      timer = setTimer(() => finish(painted ? 'ended' : 'fallback'), remaining);
      emit('loading');
      Promise.resolve(framesReady).then(loaded => {
        if (!active || disposed) return;
        if (!loaded || loaded.length !== frameCount || loaded.filter(Boolean).length !== frameCount) { finish('fallback'); return; }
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

export function fitLoginPaperRect({ x, y, width, height, viewportHeight = y + height, copyBottom }) {
  if (![x, y, width, viewportHeight, copyBottom].every(Number.isFinite) || width <= 0 || viewportHeight <= 0) return null;
  const leftBleed = Math.min(32, x, width * .05);
  const top = Math.max(y, viewportHeight * 474 / 915);
  const maxHeight = Math.max(0, viewportHeight + Math.min(120, viewportHeight * .13) - top);
  const preferredScale = Math.min(720 / 705, (width + leftBleed) / 705, maxHeight / 535);
  // Same bounded alpha fit as the product entry: y=2..540, copy32px, bottom24px.
  const minTop = copyBottom + 32, bottom = viewportHeight - 24;
  const scale = Math.min(preferredScale, (bottom - minTop) / 538);
  if (scale <= 0) return null;
  const lift = Math.min(48, viewportHeight * .05, Math.max(0, top - y + 12));
  const alphaTop = Math.max(minTop, Math.min(top - lift - 3 * preferredScale, bottom - 538 * scale));
  return { x: x - leftBleed - 255 * scale,
    y: alphaTop - 2 * scale,
    width: 960 * scale, height: 540 * scale };
}

export function fitHeroPaperRect({ x, y, width, height }) {
  // Match visible paper height/top/right, not the two files' different empty padding.
  // Measured alpha>=160: old PNG 1573x1000 [423,68,1573,969], new 960x540 [255,5,960,540].
  const oldWidth = Math.min(width, height * 1573 / 1000);
  const oldScale = oldWidth / 1573;
  const oldTop = y + height - oldWidth * 1000 / 1573;
  const scale = (969 - 68) * oldScale / (540 - 5);
  return { x: x + width - 960 * scale, y: oldTop + 68 * oldScale - 5 * scale,
    width: 960 * scale, height: 540 * scale };
}

export function paperPresentation({ screen, screenKey, from, instant, playback, landingReady = true }) {
  const visible = screen === 'S00' || screen === 'S01' || screen === 'S02';
  const requested = screen === 'S02' && from === 'S01' && !instant;
  const phase = !requested ? 'still' : playback.key === screenKey ? playback.phase : 'loading';
  const holdLanding = requested && ['ended', 'fallback'].includes(phase) && !landingReady;
  return { visible, requested, phase, start: screen === 'S00' || screen === 'S01' || requested && !['still', 'ended', 'fallback'].includes(phase),
    holdLanding, showMotion: requested && (phase === 'playing' || phase === 'paused') };
}

export function paperMoveKeyframes(previous, target, profile) {
  return profile.map(({ progress: p, offset, easing }) => ({ offset, easing,
    transform: p === 1 ? 'none'
      : `translate(${(previous.x - target.x) * (1-p)}px, ${(previous.y - target.y) * (1-p)}px) scale(${1 + (previous.width / target.width - 1) * (1-p)}, ${1 + (previous.height / target.height - 1) * (1-p)})` }));
}

export function mountPaperPlacement({ stage, element, anchor, requested, previousRect, onRect,
  kind = 'panel', duration = PAPER_TRANSITION_MS, startedAt,
  now = () => globalThis.performance.now(),
  Observer = globalThis.ResizeObserver, window: win = globalThis.window }) {
  let animation, first = true, previous = previousRect;
  const story = kind === 'login' ? stage.querySelector?.('[data-stage-present="true"] [data-login-paper-copy]') : null;
  const layoutPosition = element => {
    let x = 0, y = 0, node = element;
    for (; node && node !== stage; node = node.offsetParent) { x += node.offsetLeft || 0; y += node.offsetTop || 0; }
    return node === stage ? { x, y } : null;
  };
  const measure = () => {
    let x = 0, y = 0;
    for (let node = anchor; node && node !== stage; node = node.offsetParent) { x += node.offsetLeft; y += node.offsetTop; }
    const fit = kind === 'hero' ? fitHeroPaperRect : kind === 'login' ? fitLoginPaperRect : fitPaperRect;
    const storyPosition = layoutPosition(story);
    const viewportHeight = win?.visualViewport?.height ?? win?.innerHeight;
    const stageTop = stage.getBoundingClientRect?.().top ?? 0;
    const visibleHeight = Number.isFinite(viewportHeight)
      ? Math.min(stage.clientHeight, Math.max(0, viewportHeight - stageTop)) : stage.clientHeight;
    const rect = kind === 'landing' ? fitEntryLandingRect(readLibraryPaperLayout(stage))
      : fit({ x, y, width: anchor.clientWidth, height: anchor.clientHeight,
        copyBottom: storyPosition && storyPosition.y + story.offsetHeight,
        viewportHeight: visibleHeight || (Number.isFinite(viewportHeight) ? 0 : y + anchor.clientHeight) });
    if (!rect?.width || !rect?.height) { animation?.cancel(); animation = null; first = false; previous = null; element.style.visibility = 'hidden'; return; }
    if (previous && ['x', 'y', 'width', 'height'].every(key => Math.abs(previous[key] - rect[key]) < .1)) { first = false; return; }
    animation?.cancel();
    Object.assign(element.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.width}px`, height: `${rect.height}px`, visibility: 'visible' });
    const elapsed = startedAt === undefined ? 0 : Math.max(0, now() - startedAt);
    if (first && requested && previous && element.animate && elapsed < duration) {
      const profile = duration === PAPER_HERO_MOVE_MS ? PAPER_HERO_MOTION : PAPER_FOLD_MOTION;
      animation = element.animate(paperMoveKeyframes(previous, rect, profile), { duration, easing: 'linear' });
      // Join the same navigation epoch even when layout/effect work ran late.
      animation.currentTime = elapsed;
    }
    first = false; previous = rect; onRect(rect);
  };
  measure();
  const observer = Observer ? new Observer(measure) : null;
  observer?.observe(stage); observer?.observe(anchor); win?.addEventListener('resize', measure);
  if (story) observer?.observe(story);
  if (kind === 'login') { win?.addEventListener('scroll', measure, true); win?.visualViewport?.addEventListener('resize', measure); }
  if (kind === 'landing') for (const selector of ['[data-library-column]', '[data-library-controls]']) {
    const node = stage.querySelector?.(`[data-stage-present="true"] ${selector}`);
    if (node) observer?.observe(node);
  }
  return () => {
    // A reversed navigation starts from the visible pose, rather than the old target.
    if (animation && animation.playState !== 'finished' && element.getBoundingClientRect && stage.getBoundingClientRect) {
      const actual = element.getBoundingClientRect(), origin = stage.getBoundingClientRect();
      if (actual.width && actual.height) onRect({ x: actual.left - origin.left + (stage.scrollLeft || 0),
        y: actual.top - origin.top + (stage.scrollTop || 0), width: actual.width, height: actual.height });
    }
    observer?.disconnect(); win?.removeEventListener('resize', measure); animation?.cancel();
    if (kind === 'login') { win?.removeEventListener('scroll', measure, true); win?.visualViewport?.removeEventListener('resize', measure); }
  };
}
