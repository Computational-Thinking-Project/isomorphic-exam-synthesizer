export const CONFIG_FPS = 30;
export const CONFIG_FRAME_COUNT = 225;
export const CONFIG_END_FRAME = CONFIG_FRAME_COUNT - 1;
export const CONFIG_DURATION_MS = CONFIG_FRAME_COUNT * 1000 / CONFIG_FPS;

export function configFrameAt(elapsed) {
  return Math.max(0, Math.min(CONFIG_END_FRAME, Math.floor((elapsed * CONFIG_FPS) / 1000)));
}

export function sourceConfigRect(rect) {
  if (!rect) return null;
  const x = rect.x ?? rect.left;
  const y = rect.y ?? rect.top;
  const width = rect.width;
  if (![x, y, width].every(Number.isFinite) || width <= 0) return null;
  const scale = width / 1440;
  return {
    x,
    y: y - 428 * scale,
    width: 1440 * scale,
    height: 810 * scale,
  };
}

export function configEndRect(width, height) {
  // Cover the desk with uniform scale; on short desktops protect the 64px top header strip.
  const scale = Math.max(width / 1440, height / 810);
  return {
    x: (width - 1440 * scale) / 2,
    y: Math.max(height - 810 * scale, 64 - 105 * scale),
    width: 1440 * scale,
    height: 810 * scale,
  };
}

export function configCamera(width, height, elapsed, start) {
  const end = configEndRect(width, height);
  if (
    !start ||
    ![
      start.x,
      start.y,
      start.width,
      start.height,
      start.viewportWidth,
      start.viewportHeight,
    ].every(Number.isFinite) ||
    start.width <= 0 ||
    start.height <= 0 ||
    start.viewportWidth <= 0 ||
    start.viewportHeight <= 0
  ) {
    return end;
  }
  const ratio = Math.min(width / start.viewportWidth, height / start.viewportHeight);
  const begin = {
    x: (start.x * width) / start.viewportWidth,
    y: (start.y * height) / start.viewportHeight,
    width: start.width * ratio,
    height: start.height * ratio,
  };
  const safeElapsed = Number.isFinite(elapsed) ? elapsed : CONFIG_DURATION_MS;
  const t = Math.max(0, Math.min(1, safeElapsed / 1250));
  const p = t * t * (3 - 2 * t);
  return Object.fromEntries(
    Object.keys(end).map((key) => [key, begin[key] + (end[key] - begin[key]) * p]),
  );
}

// Clean plate already includes the paper desk. Extend only empty top/bottom scanlines
// when opening placement exposes a gutter; avoid per-frame GPU pixel readback.
export function createConfigPainter(canvas) {
  const ctx = canvas?.getContext('2d', { alpha: false });
  if (!ctx) throw Error('Config canvas unavailable');
  return (frame, rect, width, height) => {
    if (
      !frame ||
      !rect ||
      ![rect.x, rect.y, rect.width, rect.height, width, height].every(Number.isFinite) ||
      rect.width <= 0 ||
      rect.height <= 0 ||
      width <= 0 ||
      height <= 0
    ) {
      throw Error('Invalid config paint geometry');
    }
    const frameW = frame.videoWidth || frame.width || 1440;
    const frameH = frame.videoHeight || frame.height || 810;
    if (!Number.isFinite(frameW) || !Number.isFinite(frameH) || frameW <= 0 || frameH <= 0) {
      throw Error('Invalid config frame dimensions');
    }
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    if (rect.x > 0 || rect.y > 0 || rect.x + rect.width < width || rect.y + rect.height < height) {
      ctx.fillStyle = '#f4f1e4';
      ctx.fillRect(0, 0, width, height);
    }
    if (rect.y > 0) {
      ctx.drawImage(frame, 0, 0, frameW, 1, rect.x, 0, rect.width, rect.y + 1);
    }
    if (rect.y + rect.height < height) {
      ctx.drawImage(
        frame,
        0,
        frameH - 1,
        frameW,
        1,
        rect.x,
        rect.y + rect.height - 1,
        rect.width,
        height - rect.y - rect.height + 1,
      );
    }
    ctx.drawImage(frame, rect.x, rect.y, rect.width, rect.height);
  };
}
