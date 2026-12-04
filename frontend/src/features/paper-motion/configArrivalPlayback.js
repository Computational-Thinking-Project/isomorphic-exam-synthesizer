import { CONFIG_DURATION_MS, CONFIG_END_FRAME, configFrameAt } from './configMotionLayout.js';
import { createConfigVideoPlayback } from './configVideoPlayback.js';

export const CONFIG_MEDIA_WAIT_MS = 1250;

// One owner per committed route. Cache/media events may notify it many times.
export function createConfigArrivalPlayback({ cache, video, startedAt, requested, reason = 'direct',
  draw, drawBridge = () => false, hide, releaseVideo, report = () => {}, now = () => performance.now(),
  document: doc = globalThis.document, requestFrame = globalThis.requestAnimationFrame?.bind(globalThis),
  cancelFrame = globalThis.cancelAnimationFrame?.bind(globalThis), setTimer = setTimeout, clearTimer = clearTimeout }) {
  let started = false, disposed = false, terminal = false, player = null;
  let raf, timer, phase = 'idle', terminalReason;
  const elapsed = () => Math.max(0, now() - startedAt);
  const emit = (next, why = '') => {
    phase = next;
    const quality = video?.getVideoPlaybackQuality?.();
    report({ phase, reason: why, elapsed: Math.round(elapsed()), videoTime: video?.currentTime ?? 0,
      readyState: video?.readyState ?? 0, videoFrames: quality?.totalVideoFrames ?? 0,
      videoDropped: quality?.droppedVideoFrames ?? 0 });
  };
  const cancelWait = () => {
    if (raf !== undefined) cancelFrame(raf);
    if (timer !== undefined) clearTimer(timer);
    raf = timer = undefined;
  };
  const endpoint = () => {
    if (disposed) return;
    const end = cache.get(CONFIG_END_FRAME);
    if (!end || doc?.hidden) { hide(); return; }
    try { draw(end, CONFIG_END_FRAME, CONFIG_DURATION_MS); }
    catch { hide(); }
  };
  const finish = why => {
    if (disposed || terminal) return;
    terminal = true; terminalReason = why;
    cancelWait(); player?.dispose();
    doc?.removeEventListener?.('visibilitychange', visibility);
    for (const name of events) video?.removeEventListener?.(name, notify);
    emit(why === 'ended' || why === 'modal_settled' ? 'ended' : 'still', why);
    releaseVideo();
    cache.retain([CONFIG_END_FRAME]);
    endpoint();
  };
  const opening = () => {
    if (disposed || terminal || doc?.hidden) return;
    try {
      const poster = cache.get(0);
      if (poster) draw(poster, 0, elapsed());
      else if (!drawBridge()) return false;
      return true;
    }
    catch { finish('invalid_geometry'); }
  };
  const waitTick = () => {
    raf = undefined;
    if (disposed || terminal || player) return;
    if (now() >= startedAt + CONFIG_MEDIA_WAIT_MS) { finish('media_wait_timeout'); return; }
    opening();
    if (!terminal && !doc?.hidden) raf = requestFrame(waitTick);
  };
  const notify = event => {
    if (disposed || !started) return;
    if (terminal) { endpoint(); return; }
    if (video?.error || event?.type === 'error') { finish('decode_error'); return; }
    if (player) return;
    if (elapsed() >= CONFIG_DURATION_MS) { finish('deadline'); return; }
    if (now() >= startedAt + CONFIG_MEDIA_WAIT_MS) { finish('media_wait_timeout'); return; }
    if (doc?.hidden || video?.readyState < 2) return;
    cancelWait();
    player = createConfigVideoPlayback({ video, startedAt, draw, now, document: doc,
      requestFrame, cancelFrame, setTimer, clearTimer,
      startupDeadline: startedAt + CONFIG_MEDIA_WAIT_MS, onWaiting: opening,
      onState: value => { if (!disposed && !terminal) emit(value, value === 'buffering' ? 'media_stalled' : ''); },
      onFinish: finish });
    player.start();
  };
  const visibility = () => {
    if (disposed || terminal || player) return;
    if (doc?.hidden) { if (raf !== undefined) cancelFrame(raf); raf = undefined; }
    else { notify(); if (!player && !terminal && raf === undefined) raf = requestFrame(waitTick); }
  };
  const events = ['loadeddata', 'canplay', 'seeked', 'error'];
  return {
    get terminal() { return terminal || disposed; },
    start() {
      if (started || disposed) return;
      started = true;
      if (!requested) { finish(reason); return; }
      if (!Number.isFinite(startedAt)) { finish('invalid_geometry'); return; }
      if (elapsed() >= CONFIG_DURATION_MS) { finish('deadline'); return; }
      if (now() >= startedAt + CONFIG_MEDIA_WAIT_MS) { finish('media_wait_timeout'); return; }
      if (!cache.get(0) && !opening()) {
        const videoReady = video?.readyState >= 2 && !video?.seeking
          && Math.abs(video.currentTime * 1000 - elapsed()) < 34;
        if (!videoReady) { finish('start_poster_missing'); return; }
        try { draw(video, configFrameAt(video.currentTime * 1000), elapsed()); }
        catch { finish('decode_error'); return; }
      }
      for (const name of events) video?.addEventListener?.(name, notify);
      doc?.addEventListener?.('visibilitychange', visibility);
      emit(cache.get(0) ? 'waiting-media' : 'waiting-assets'); opening();
      if (terminal) return;
      timer = setTimer(() => finish('media_wait_timeout'), Math.max(0, startedAt + CONFIG_MEDIA_WAIT_MS - now()));
      notify();
      if (!player && !terminal && !doc?.hidden) raf = requestFrame(waitTick);
    },
    notify,
    settle() { finish('modal_settled'); },
    mediaError() { finish('decode_error'); },
    resize() {
      if (disposed) return;
      if (terminal) { endpoint(); return; }
      if (doc?.hidden) return;
      if (phase === 'playing' && video.readyState >= 2 && !video.seeking) {
        try { draw(video, configFrameAt(video.currentTime * 1000), elapsed()); }
        catch { finish('invalid_geometry'); }
      } else opening();
    },
    dispose() {
      if (disposed) return;
      if (!terminal) emit('cancelled', 'route_cancelled');
      disposed = true;
      cancelWait(); player?.dispose();
      doc?.removeEventListener?.('visibilitychange', visibility);
      for (const name of events) video?.removeEventListener?.(name, notify);
      if (!terminal) releaseVideo();
    },
    get reason() { return terminalReason; },
  };
}
