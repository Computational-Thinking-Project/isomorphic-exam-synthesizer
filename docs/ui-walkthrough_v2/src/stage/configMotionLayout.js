export const CONFIG_FPS = 30;
export const CONFIG_FRAME_COUNT = 225;
export const CONFIG_END_FRAME = CONFIG_FRAME_COUNT - 1;
export const CONFIG_DURATION_MS = CONFIG_FRAME_COUNT * 1000 / CONFIG_FPS;
export function configFrameAt(elapsed) {
  return Math.max(0, Math.min(CONFIG_END_FRAME, Math.floor(elapsed * CONFIG_FPS / 1000)));
}
export function sourceConfigRect(rect) {
  const scale = rect.width / 1440;
  return { x: rect.x, y: rect.y - 428 * scale, width: 1440 * scale, height: 810 * scale };
}
export function configEndRect(width, height) {
  // Cover the DESK, not a centered1440px rectangle. On short desktops protect
  // the header's first64px; remaining crop falls on decorative bottom padding.
  const scale = Math.max(width / 1440, height / 810);
  return { x: (width - 1440 * scale) / 2, y: Math.max(height - 810 * scale, 64 - 105 * scale),
    width: 1440 * scale, height: 810 * scale };
}
export function configCamera(width, height, elapsed, start) {
  const end = configEndRect(width,height);
  if (!start) return end;
  const ratio = Math.min(width / start.viewportWidth, height / start.viewportHeight);
  const begin = { x: start.x * width / start.viewportWidth,
    y: start.y * height / start.viewportHeight, width: start.width * ratio, height: start.height * ratio };
  const t = Math.max(0, Math.min(1, elapsed / 1250)), p = t*t*(3-2*t);
  return Object.fromEntries(Object.keys(end).map(key => [key, begin[key] + (end[key] - begin[key])*p]));
}

// The clean plate includes the desk. Extend only empty top/bottom background
// into the viewport gutters; the artwork itself always has a uniform scale.
export function createConfigPainter(canvas) {
  const ctx = canvas?.getContext('2d', { alpha: false });
  if (!ctx) throw Error('Config canvas unavailable');
  return (frame, rect, width, height) => {
    if (canvas.width !== width || canvas.height !== height) { canvas.width=width;canvas.height=height; }
    // The source endpoint's blank desk is warm cream. Only opening placement
    // exposes gutters; the final camera covers the viewport. Avoid GPU pixel
    // readback on every pose merely to sample two background colors.
    if(rect.x>0||rect.y>0||rect.x+rect.width<width||rect.y+rect.height<height){
      ctx.fillStyle='#f4f1e4';ctx.fillRect(0,0,width,height);
    }
    // The full top scanline is empty desk, with the actual horizontal light
    // gradient. Extend it into the top gutter instead of a flat-color bar.
    if(rect.y>0)ctx.drawImage(frame,0,0,frame.width,1,rect.x,0,rect.width,rect.y+1);
    if(rect.y+rect.height<height)ctx.drawImage(frame,0,frame.height-1,frame.width,1,
      rect.x,rect.y+rect.height-1,rect.width,height-rect.y-rect.height+1);
    ctx.drawImage(frame,rect.x,rect.y,rect.width,rect.height);
  };
}
