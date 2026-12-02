// Snapshot only the already displayed decorative paper band, never the document UI.
export function captureConfigSourceBridge(root, rect) {
  if (!root || !rect || ![rect.left ?? rect.x, rect.top ?? rect.y, rect.width, rect.height,
    root.clientWidth, root.clientHeight].every(Number.isFinite) || rect.width <= 0 || rect.height <= 0
    || root.clientWidth <= 0 || root.clientHeight <= 0) return null;
  const image = root.querySelector('[data-source-paper-still]');
  const source = image?.complete && image.naturalWidth > 0 ? image : root.querySelector('.source-paper-canvas');
  if (!source || source.style?.opacity === '0') return null;
  const width = source.naturalWidth || source.width, height = source.naturalHeight || source.height;
  if (!width || !height) return null;
  const surface = root.ownerDocument.createElement('canvas');
  surface.width = width; surface.height = height;
  const viewport = { width: root.clientWidth, height: root.clientHeight };
  const band = { x: rect.left ?? rect.x, y: rect.top ?? rect.y, width: rect.width, height: rect.height };
  try {
    const context = surface.getContext('2d');
    if (!context) return null;
    context.drawImage(source, 0, 0, width, height);
  } catch { surface.width = surface.height = 0; return null; }
  let disposed = false;
  return {
    paint(canvas, hostWidth, hostHeight) {
      if (disposed || !canvas || ![hostWidth, hostHeight].every(Number.isFinite) || hostWidth <= 0 || hostHeight <= 0) return false;
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) return false;
      if (canvas.width !== hostWidth || canvas.height !== hostHeight) { canvas.width = hostWidth; canvas.height = hostHeight; }
      const scale = Math.min(hostWidth / viewport.width, hostHeight / viewport.height);
      context.fillStyle = '#f4f1e4'; context.fillRect(0, 0, hostWidth, hostHeight);
      context.drawImage(surface, band.x * hostWidth / viewport.width, band.y * hostHeight / viewport.height,
        band.width * scale, band.height * scale);
      return true;
    },
    dispose() { disposed = true; surface.width = surface.height = 0; },
  };
}
