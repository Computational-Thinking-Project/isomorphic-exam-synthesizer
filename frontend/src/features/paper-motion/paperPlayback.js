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
  const finish = reason => { if (disposed || !active) return; active = false; clear(); frames = null; emit(reason); };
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

// The URL module is lazy in the product bundle. Cancel also settles an import/decode
// that has not finished, so a departed route cannot keep waiting for the pack.
export function createPaperFramePack() {
  let disposed = false, pack, cancel;
  const cancelled = new Promise((resolve) => { cancel = resolve; });
  const ready = Promise.race([import('./paperAssets.js').then(({ paperFrames }) => {
    if (disposed) return null;
    pack = loadPaperFrames(paperFrames);
    return pack.ready;
  }).catch(() => null), cancelled]);
  return { ready, dispose() { disposed = true; pack?.dispose(); cancel(null); } };
}
