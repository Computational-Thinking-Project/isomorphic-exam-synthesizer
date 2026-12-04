// Presentation only. Never seek by wall time or change S05/S06 data readiness.
export function createReviewArrivalPlayback({ video, document: doc = globalThis.document,
  now = () => performance.now(), requestFrame = requestAnimationFrame, cancelFrame = cancelAnimationFrame,
  onEnd, onFallback, onEvent = () => {}, onTime = () => {},
  durationSeconds = 5, fps = 24, frameCount = 120 }) {
  let disposed = false, started = false, raf, frameCallback, previousTime = video.currentTime;
  let lastNow = now(), visibleElapsed = 0, stalledElapsed = 0, finalFrame = false, presentedTime = null, observed = false;
  const hasFrameCallback = typeof video.requestVideoFrameCallback === 'function';
  const cancel = () => {
    if (raf !== undefined) cancelFrame(raf);
    if (frameCallback !== undefined) video.cancelVideoFrameCallback?.(frameCallback);
    raf = frameCallback = undefined;
  };
  const dispose = () => {
    if (disposed) return;
    disposed = true; cancel(); video.pause();
    doc.removeEventListener('visibilitychange', visibility);
    video.removeEventListener('ended', ended);
    video.removeEventListener('error', error);
  };
  const finish = (reason) => {
    if (disposed) return;
    dispose();
    if (reason) onFallback(reason); else onEnd({ endpointBridge: !finalFrame, presentedTime });
  };
  const observeFrame = (_time, metadata) => {
    frameCallback = undefined;
    if (disposed) return;
    presentedTime = metadata.mediaTime;
    if (!observed) { observed = true; onEvent('first-frame', { mediaTime:metadata.mediaTime }); }
    // Endpoint is declared by the current pack, not the retired 63-frame derivative.
    finalFrame ||= metadata.mediaTime >= (frameCount - 1) / fps - 0.01;
    onTime(Math.min(durationSeconds * 1000, metadata.mediaTime * 1000));
    if (!doc.hidden) frameCallback = video.requestVideoFrameCallback(observeFrame);
  };
  const tick = () => {
    raf = undefined;
    if (disposed || doc.hidden) return;
    const current = now(), delta = Math.max(0, current - lastNow); lastNow = current;
    visibleElapsed += delta;
    if (!hasFrameCallback && !observed && video.currentTime > 0) {
      observed = true; onEvent('time-advanced', { currentTime:video.currentTime });
    }
    stalledElapsed = video.currentTime > previousTime ? 0 : stalledElapsed + delta;
    previousTime = video.currentTime;
    if (!hasFrameCallback) onTime(Math.min(durationSeconds * 1000, video.currentTime * 1000));
    if (stalledElapsed >= 750) { finish('media-stalled'); return; }
    if (visibleElapsed >= durationSeconds * 1000 + 1500) { finish('media-timeout'); return; }
    raf = requestFrame(tick);
  };
  const play = () => {
    if (disposed || doc.hidden) return;
    lastNow = now();
    onEvent('play-called', { readyState:video.readyState, networkState:video.networkState });
    try { Promise.resolve(video.play()).then(() => {
      if (!disposed) onEvent('play-resolved');
    }, () => {
      if (!disposed && !doc.hidden) finish('play-rejected');
    }); } catch { finish('play-rejected'); return; }
    raf = requestFrame(tick);
    if (hasFrameCallback) frameCallback = video.requestVideoFrameCallback(observeFrame);
  };
  const visibility = () => {
    cancel();
    if (doc.hidden) video.pause();
    else if (video.ended) ended();
    else play();
  };
  const ended = () => {
    // A decoded endpoint poster is available in the layer for browsers without rVFC.
    if (doc.hidden) return;
    // Some browsers omit the last duplicate frame callback. At genuine ended,
    // bridge via the decoded end poster instead of treating a timer as a frame.
    if (hasFrameCallback && !finalFrame && video.currentTime < (frameCount - 1) / fps - 0.01) finish('endpoint-not-presented');
    else { onTime(durationSeconds * 1000); finish(); }
  };
  const error = () => finish('media-error');
  return {
    start() {
      if (disposed || started) return;
      started = true;
      video.muted = true; video.loop = false; video.playbackRate = 1;
      video.addEventListener('ended', ended); video.addEventListener('error', error);
      doc.addEventListener('visibilitychange', visibility);
      if (video.readyState < 2) finish('media-not-ready'); else play();
    },
    dispose,
  };
}
