import { forwardRef, useCallback, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { configMotionFrames, loadConfigMotionVideo } from './configPaperAssets.js';
import { createConfigCache } from './configMotionPlayback.js';
import { createConfigArrivalPlayback } from './configArrivalPlayback.js';
import { CONFIG_DURATION_MS, CONFIG_END_FRAME, configCamera, createConfigPainter, sourceConfigRect } from './configMotionLayout.js';
import { captureConfigSourceBridge } from './configSourceBridge.js';

function releaseVideo(video) {
  video?.pause?.();
  video?.removeAttribute?.('src');
  video?.load?.();
}

export default forwardRef(function ConfigMotionLayer({
  hostRef, mode, routeKey, sourceComplete = false, allowPreload = false, sourceScope = null,
  requested = false, instant = false, startedAt = 0, startRect = null, active = true, reason = 'direct',
}, apiRef) {
  const canvasRef = useRef(null), layerRef = useRef(null), cacheRef = useRef(null);
  const driverRef = useRef(null), videoRef = useRef(null), painterRef = useRef(null);
  const mediaFailed = useRef(false);
  const bridgeRef = useRef(null), scopeRef = useRef(null);
  const firstVideoPaint = useRef(false);
  if (sourceScope) scopeRef.current = sourceScope;
  const mediaScope = scopeRef.current;
  const current = useRef(null);
  current.current = { mode, active, requested, instant, allowPreload, startRect };
  const canPrepare = (mode === 'source' && allowPreload) || (mode === 'config' && active);
  const holdVideo = (mode === 'source' && allowPreload) || (mode === 'config' && active && requested && !instant);
  const stage = useCallback(() => hostRef?.current || layerRef.current?.parentElement, [hostRef]);
  const report = useCallback(values => {
    const layer = layerRef.current;
    for (const [key, value] of Object.entries(values)) {
      const name = 'data-config-' + key.replace(/[A-Z]/g, letter => '-' + letter.toLowerCase());
      layer?.setAttribute?.(name, String(value));
    }
  }, []);
  const hide = useCallback(() => { stage()?.removeAttribute?.('data-config-artwork'); }, [stage]);
  const releaseBridge = useCallback(() => {
    if (!bridgeRef.current) return;
    bridgeRef.current?.dispose(); bridgeRef.current = null; report({ bridge: false });
  }, [report]);
  const drawBridge = useCallback(() => {
    const root = stage();
    if (!root || !bridgeRef.current?.paint(canvasRef.current, root.clientWidth, root.clientHeight)) return false;
    root.setAttribute('data-config-artwork', 'canvas'); report({ bridge: true }); return true;
  }, [stage, report]);
  const draw = useCallback((frame, slot, elapsed) => {
    const root = stage(), canvas = canvasRef.current;
    if (!root || !canvas || !root.clientWidth || !root.clientHeight) throw Error('Config stage not measured');
    const start = slot === CONFIG_END_FRAME && elapsed >= CONFIG_DURATION_MS ? null : current.current.startRect;
    const rect = configCamera(root.clientWidth, root.clientHeight, elapsed, start);
    painterRef.current ??= createConfigPainter(canvas);
    painterRef.current(frame, rect, root.clientWidth, root.clientHeight);
    if (frame === videoRef.current) {
      if (!firstVideoPaint.current) { firstVideoPaint.current = true; report({ firstVideoPaintElapsed: Math.round(elapsed) }); }
      releaseBridge();
    }
    root.setAttribute('data-config-artwork', 'canvas');
    report({ slot, rect: JSON.stringify(rect) });
  }, [stage, report, releaseBridge]);

  useImperativeHandle(apiRef, () => ({
    settle() { driverRef.current?.settle(); },
    captureSource(rect) {
      releaseBridge(); bridgeRef.current = captureConfigSourceBridge(stage(), rect);
      return Boolean(bridgeRef.current);
    },
    readSourceMetrics(rect) {
      const root = stage(), mapped = rect ? sourceConfigRect(rect) : null;
      if (!root?.clientWidth || !root.clientHeight || !mapped) return null;
      return { ...mapped, viewportWidth: root.clientWidth, viewportHeight: root.clientHeight };
    },
    isVideoReady() {
      return Boolean(sourceComplete && cacheRef.current?.get(0) && cacheRef.current?.get(CONFIG_END_FRAME)
        && videoRef.current?.readyState >= 2);
    },
  }), [stage, sourceComplete, releaseBridge]);

  useLayoutEffect(() => {
    if (!canPrepare) { hide(); return; }
    const cache = createConfigCache(configMotionFrames, {
      capacity: 2,
      onChange: () => { if (cacheRef.current === cache) driverRef.current?.notify(); },
      onStats: stats => report({ cache: stats.live, pending: stats.pending, cachePeak: stats.peak, decoder: stats.decoder }),
    });
    cacheRef.current = cache;
    if (current.current.mode === 'source') report({ phase: 'preloading', reason: '' });
    cache.retain(current.current.mode === 'source' || current.current.requested && !current.current.instant ? [0, CONFIG_END_FRAME] : [CONFIG_END_FRAME]);
    return () => {
      driverRef.current?.dispose();
      driverRef.current = null;
      cache.dispose();
      if (cacheRef.current === cache) cacheRef.current = null;
      painterRef.current = null;
      releaseBridge();
      hide();
    };
  }, [canPrepare, mediaScope, hide, report, releaseBridge]);

  useLayoutEffect(() => {
    let cancelled = false;
    const video = videoRef.current;
    if (!video) return;
    if (holdVideo) {
      mediaFailed.current = false;
      loadConfigMotionVideo().then(url => {
        const state = current.current;
        if (cancelled || videoRef.current !== video || state.mode === 'config' && driverRef.current?.terminal) return;
        if (!video.getAttribute?.('src')) { video.src = url; report({ requestAt: Math.round(performance.now()) }); video.load?.(); }
      }).catch(() => {
        if (!cancelled) { mediaFailed.current = true; report({ reason: 'decode_error' }); driverRef.current?.mediaError(); }
      });
    } else releaseVideo(video);
    return () => { cancelled = true; releaseVideo(video); };
  }, [holdVideo, mediaScope, report]);

  useLayoutEffect(() => {
    const video = videoRef.current;
    const update = event => report({ mediaEvent: event.type, mediaAt: Math.round(performance.now()),
      readyState: video.readyState, networkState: video.networkState, seeking: Boolean(video.seeking),
      errorCode: video.error?.code ?? 0 });
    const events = ['loadedmetadata', 'loadeddata', 'canplay', 'seeked', 'error'];
    events.forEach(name => video?.addEventListener?.(name, update));
    return () => events.forEach(name => video?.removeEventListener?.(name, update));
  }, [report]);

  useLayoutEffect(() => {
    const cache = cacheRef.current;
    if (!cache || !canPrepare || mode !== 'config' || !active) return;
    firstVideoPaint.current = false;
    report({ firstVideoPaintElapsed: -1 });
    const driver = createConfigArrivalPlayback({
      cache, video: videoRef.current, startedAt, requested: requested && !instant && !mediaFailed.current,
      reason: mediaFailed.current ? 'decode_error' : reason, draw, drawBridge, hide, report,
      releaseVideo: () => { releaseVideo(videoRef.current); releaseBridge(); },
    });
    driverRef.current = driver;
    driver.start();
    return () => { driver.dispose(); if (driverRef.current === driver) driverRef.current = null; };
  }, [canPrepare, mediaScope, mode, active, routeKey, requested, instant, startedAt, startRect, reason, draw, drawBridge, hide, report, releaseBridge]);

  useLayoutEffect(() => {
    if (!canPrepare || mode !== 'config' || !active) return;
    const root = stage(), Observer = globalThis.ResizeObserver;
    const observer = Observer && root ? new Observer(() => driverRef.current?.resize()) : null;
    observer?.observe(root);
    return () => observer?.disconnect();
  }, [canPrepare, mode, active, stage]);

  return <div ref={layerRef} className="config-motion-layer" data-config-motion
    data-config-phase="idle" data-config-playback="native-video"
    data-config-preload={allowPreload ? 'true' : 'false'}
    data-config-requested={requested ? 'true' : 'false'} aria-hidden="true">
    <canvas ref={canvasRef} className="config-motion-canvas" />
    <video ref={videoRef} muted playsInline preload="auto" width={1440} height={810} style={{ display: 'none' }} />
  </div>;
});
