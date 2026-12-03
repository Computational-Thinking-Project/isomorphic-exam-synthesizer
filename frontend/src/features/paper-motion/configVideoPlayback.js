import { CONFIG_DURATION_MS, configFrameAt } from './configMotionLayout.js';

export function createConfigVideoPlayback({
  video,
  startedAt,
  draw,
  onState = () => {},
  onFinish = () => {},
  onWaiting = () => {},
  startupDeadline = Infinity,
  now = () => performance.now(),
  document: doc = globalThis.document,
  requestFrame = (callback) => requestAnimationFrame(callback),
  cancelFrame = (id) => cancelAnimationFrame(id),
  setTimer = setTimeout,
  clearTimer = clearTimeout,
} = {}) {
  let stopped = false;
  let started = false;
  let raf;
  let timer;
  let lastTime = -1;
  let phase;
  let failureReason = 'decode_error';
  let painted = false;
  let startupTimer;

  const emit = (value) => {
    if (value !== phase) {
      phase = value;
      onState(value);
    }
  };

  const clear = () => {
    if (raf !== undefined) cancelFrame(raf);
    if (timer !== undefined) clearTimer(timer);
    if (startupTimer !== undefined) clearTimer(startupTimer);
    raf = timer = undefined;
    startupTimer = undefined;
  };

  const events = [
    ['ended', () => settle('ended')],
    ['error', () => settle('fallback')],
    ['waiting', () => emit('buffering')],
    ['stalled', () => emit('buffering')],
  ];

  const visibility = () => {
    if (stopped) return;
    if (doc?.hidden) {
      if (raf !== undefined) cancelFrame(raf);
      raf = undefined;
      video?.pause?.();
      emit('paused');
    } else {
      play();
    }
  };

  const settle = (reason = 'ended') => {
    if (stopped) return;
    stopped = true;
    clear();
    video?.pause?.();
    doc?.removeEventListener?.('visibilitychange', visibility);
    for (const [name, callback] of events) video?.removeEventListener?.(name, callback);
    try {
      onFinish(reason === 'fallback' ? failureReason : reason);
    } catch {
      reason = 'fallback';
    }
    emit(reason);
  };

  const tick = () => {
    raf = undefined;
    if (stopped) return;
    const elapsed = Math.max(0, now() - startedAt);
    if (elapsed >= CONFIG_DURATION_MS) {
      settle('ended');
      return;
    }
    if (doc?.hidden) {
      video?.pause?.();
      emit('paused');
      return;
    }
    if (!painted && now() >= startupDeadline) { failureReason = 'media_wait_timeout'; settle('fallback'); return; }
    if (video && video.readyState >= 2 && !video.seeking && (video.currentTime !== lastTime || elapsed < 1250)) {
      try {
        draw(video, configFrameAt(video.currentTime * 1000), elapsed);
        painted = true;
        if (startupTimer !== undefined) clearTimer(startupTimer);
        startupTimer = undefined;
        lastTime = video.currentTime;
        emit('playing');
      } catch {
        failureReason = 'decode_error';
        settle('fallback');
        return;
      }
    } else if (!painted) {
      onWaiting(elapsed);
    } else if (video?.readyState < 2 || video?.seeking) {
      emit('buffering');
    }
    if (!stopped) raf = requestFrame(tick);
  };

  const play = () => {
    if (stopped) return;
    const elapsed = Math.max(0, now() - startedAt);
    if (elapsed >= CONFIG_DURATION_MS) {
      settle('ended');
      return;
    }
    try {
      if (video) {
        video.currentTime = elapsed / 1000;
        Promise.resolve(video.play?.()).catch(() => {
          if (!stopped && !doc?.hidden) { failureReason = 'play_rejected'; settle('fallback'); }
        });
      }
    } catch {
      failureReason = 'play_rejected';
      settle('fallback');
      return;
    }
    if (raf !== undefined) cancelFrame(raf);
    raf = requestFrame(tick);
  };

  return {
    start() {
      if (started || stopped) return;
      started = true;
      for (const [name, callback] of events) video?.addEventListener?.(name, callback);
      doc?.addEventListener?.('visibilitychange', visibility);
      timer = setTimer(
        () => {
          if (!doc?.hidden) settle('ended');
        },
        Math.max(0, startedAt + CONFIG_DURATION_MS - now()),
      );
      if (Number.isFinite(startupDeadline)) startupTimer = setTimer(() => {
        if (!painted) { failureReason = 'media_wait_timeout'; settle('fallback'); }
      }, Math.max(0, startupDeadline - now()));
      if (!doc?.hidden) play();
      else emit('paused');
    },
    settle() {
      settle('ended');
    },
    dispose() {
      if (stopped) return;
      stopped = true;
      clear();
      video?.pause?.();
      doc?.removeEventListener?.('visibilitychange', visibility);
      for (const [name, callback] of events) video?.removeEventListener?.(name, callback);
    },
  };
}
