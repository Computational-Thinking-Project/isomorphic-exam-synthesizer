// Same hero anchor and visible-alpha registration as walkthrough v2.
// Geometry uses the original 960x540 coordinate system; the image is 1440x810.
export function fitEntryHeroPaper(width, height) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  const anchorWidth = Math.min(width * 0.82, 1260);
  const anchorHeight = Math.min(height * 0.92, 860);
  const x = width * 1.04 - anchorWidth;
  const y = height * 1.06 - anchorHeight;
  const oldWidth = Math.min(anchorWidth, anchorHeight * 1573 / 1000);
  const oldScale = oldWidth / 1573;
  const oldTop = y + anchorHeight - oldWidth * 1000 / 1573;
  const scale = 901 * oldScale / 535;
  return {
    left: x + anchorWidth - 960 * scale,
    top: oldTop + 68 * oldScale - 5 * scale,
    width: 960 * scale,
    height: 540 * scale,
  };
}

export function fitEntryLoginPaper({ left, top, width, hostHeight, copyBottom }) {
  if (![left, top, width, hostHeight, copyBottom].every(Number.isFinite) || width <= 0 || hostHeight <= 0) return null;
  const bleed = Math.min(32, left, width * .05);
  const safeTop = Math.max(top, hostHeight * 474 / 915);
  const maxHeight = Math.max(0, hostHeight + Math.min(120, hostHeight * .13) - safeTop);
  const preferredScale = Math.min(720 / 705, (width + bleed) / 705, maxHeight / 535);
  // Alpha spans logical y=2..540. Keep its bottom and shadow inside the host.
  const minTop = copyBottom + 32, bottom = hostHeight - 24;
  const scale = Math.min(preferredScale, (bottom - minTop) / 538);
  if (scale <= 0) return null;
  const lift = Math.min(48, hostHeight * .05, Math.max(0, safeTop - top + 12));
  const alphaTop = Math.max(minTop, Math.min(safeTop - lift - 3 * preferredScale, bottom - 538 * scale));
  return { left: left - bleed - 255 * scale, top: alphaTop - 2 * scale, width: 960 * scale, height: 540 * scale };
}

// Layout coordinates deliberately ignore transforms on the incoming card/copy.
export function entryLayoutRect(element, host) {
  if (!element || !host) return null;
  let left = 0, top = 0, node = element;
  while (node && node !== host) {
    left += node.offsetLeft || 0; top += node.offsetTop || 0;
    node = node.offsetParent;
  }
  if (node !== host || !element.offsetWidth || !element.offsetHeight) return null;
  return { left, top, width: element.offsetWidth, height: element.offsetHeight };
}
