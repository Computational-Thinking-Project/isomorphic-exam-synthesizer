import { LOGICAL_HEIGHT, LOGICAL_WIDTH, resolveShelfViewport } from './bankShelf3dGeometry.js';

const FONT_STACK = "'Plus Jakarta Sans', 'Segoe UI', system-ui, sans-serif";
const EDGE_SHADE_RGB = [24, 18, 13];

const TONE_RGB = {
  terracotta: [184, 90, 56],
  sage: [53, 102, 81],
  linen: [228, 218, 198],
  bronze: [155, 96, 45],
  burgundy: [143, 57, 44],
  umber: [99, 86, 67],
  amber: [194, 131, 46],
  espresso: [79, 59, 48],
};

function rgbString(rgb, shade = 1, alpha = 1) {
  const clampByte = (v) => Math.max(0, Math.min(255, Math.round(v)));
  const r = clampByte(rgb[0] * shade);
  const g = clampByte(rgb[1] * shade);
  const b = clampByte(rgb[2] * shade);
  return alpha < 1 ? `rgba(${r}, ${g}, ${b}, ${alpha})` : `rgb(${r}, ${g}, ${b})`;
}

function drawPolygon(ctx, pts, fillStyle, strokeStyle = null, lineWidth = 1) {
  if (!pts || pts.length < 3 || typeof ctx.beginPath !== 'function') return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
  if (fillStyle && typeof ctx.fill === 'function') {
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }
  if (strokeStyle && typeof ctx.stroke === 'function') {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function applyQuadTransform(ctx, baseTransform, pts2, localW, localH) {
  if (typeof ctx.transform !== 'function' || !pts2 || pts2.length < 4) return false;
  const p0 = pts2[0];
  const p1 = pts2[1];
  const p3 = pts2[3];
  const ux = p1.x - p0.x;
  const uy = p1.y - p0.y;
  const vx = p3.x - p0.x;
  const vy = p3.y - p0.y;
  if (Math.hypot(ux, uy) < 4 || Math.hypot(vx, vy) < 12) return false;

  ctx.setTransform(
    baseTransform.a,
    baseTransform.b,
    baseTransform.c,
    baseTransform.d,
    baseTransform.e,
    baseTransform.f,
  );
  ctx.transform(ux / localW, uy / localW, vx / localH, vy / localH, p0.x, p0.y);
  return true;
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.arcTo(x + w, y, x + w, y + rad, rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.arcTo(x + w, y + h, x + w - rad, y + h, rad);
  ctx.lineTo(x + rad, y + h);
  ctx.arcTo(x, y + h, x, y + h - rad, rad);
  ctx.lineTo(x, y + rad);
  ctx.arcTo(x, y, x + rad, y, rad);
  ctx.closePath();
}

function fitEllipsisText(ctx, text, maxWidth) {
  if (typeof ctx.measureText !== 'function') return text;
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut.trimEnd()}…`;
}

function wrapLines(ctx, text, maxWidth, maxLines) {
  const words = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ['Bộ đề đã lưu'];
  if (typeof ctx.measureText !== 'function') return [words.join(' ')];

  const lines = [];
  let current = '';

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const next = current ? `${current} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      if (current) {
        lines.push(current);
        current = word;
      } else {
        lines.push(fitEllipsisText(ctx, word, maxWidth));
        current = '';
      }
      if (lines.length === maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].filter(Boolean).join(' ');
        if (rest) lines.push(fitEllipsisText(ctx, rest, maxWidth));
        return lines;
      }
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

function drawPageLines(ctx, pts, shade) {
  if (typeof ctx.beginPath !== 'function' || typeof ctx.stroke !== 'function') return;
  const lineColor = rgbString([140, 88, 40], shade, 0.22);
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 0.9;
  for (let step = 1; step <= 4; step += 1) {
    const t = step / 5;
    const x1 = pts[0].x + (pts[1].x - pts[0].x) * t;
    const y1 = pts[0].y + (pts[1].y - pts[0].y) * t;
    const x2 = pts[3].x + (pts[2].x - pts[3].x) * t;
    const y2 = pts[3].y + (pts[2].y - pts[3].y) * t;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
}

function renderSpineDetail(ctx, baseTransform, face, book) {
  const localW = 46;
  const localH = 224;
  if (!applyQuadTransform(ctx, baseTransform, face.pts2, localW, localH)) return;
  if (typeof ctx.fillText !== 'function') return;

  ctx.save();
  // Top badge
  drawRoundedRectPath(ctx, 6, 10, localW - 12, 18, 3);
  ctx.fillStyle = 'rgba(255, 250, 240, 0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(29, 24, 19, 0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#1d1813';
  ctx.font = `800 9.5px ${FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(book.appearance.spineBadge, localW / 2, 19.5);

  // Cream vertical spine label
  const labelTop = 34;
  const labelHeight = 138;
  drawRoundedRectPath(ctx, 7, labelTop, localW - 14, labelHeight, 3);
  ctx.fillStyle = '#fbf7ee';
  ctx.fill();
  ctx.strokeStyle = 'rgba(29, 24, 19, 0.2)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.save();
  ctx.translate(localW / 2, labelTop + labelHeight / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.font = `700 10.5px ${FONT_STACK}`;
  ctx.fillStyle = '#1d1813';
  const spineText = fitEllipsisText(ctx, book.appearance.spineTitle, labelHeight - 14);
  ctx.fillText(spineText, 0, 0);
  ctx.restore();

  // Bottom count pill + brass pull ring
  drawRoundedRectPath(ctx, 11, 179, localW - 22, 16, 8);
  ctx.fillStyle = 'rgba(251, 247, 238, 0.92)';
  ctx.fill();
  ctx.font = `800 9.5px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillStyle = '#1d1813';
  ctx.fillText(String(book.item.version_count ?? 1), localW / 2, 187.5);

  if (typeof ctx.arc === 'function') {
    ctx.beginPath();
    ctx.arc(localW / 2, 207, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = '#3a2b20';
    ctx.fill();
    ctx.strokeStyle = 'rgb(231, 225, 213)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
}

function renderHeroCoverDetail(ctx, baseTransform, face, book, rgb) {
  const localW = 190;
  const localH = 262;
  if (!applyQuadTransform(ctx, baseTransform, face.pts2, localW, localH)) return;
  if (typeof ctx.fillText !== 'function') return;

  ctx.save();

  // Left accent spine stripe linking visually to detail header
  ctx.fillStyle = rgbString(rgb, face.shade);
  ctx.fillRect(0, 0, 12, localH);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fillRect(10, 0, 2, localH);

  // Subtle cream inner rule frame
  ctx.strokeStyle = 'rgba(140, 88, 40, 0.2)';
  ctx.lineWidth = 1;
  ctx.strokeRect(18, 10, localW - 26, localH - 20);

  // Top-left metadata pill (Grade or Exam Type)
  const metaLabel = book.item.metadata?.grade
    ? `Khối ${book.item.metadata.grade}`
    : (book.item.metadata?.exam_type || 'Bộ đề đã lưu');
  ctx.font = `700 9.5px ${FONT_STACK}`;
  const pillW = Math.min(92, (typeof ctx.measureText === 'function' ? ctx.measureText(metaLabel).width : 54) + 18);
  drawRoundedRectPath(ctx, 24, 20, pillW, 20, 10);
  ctx.fillStyle = '#efe8d9';
  ctx.fill();
  ctx.strokeStyle = 'rgba(140, 88, 40, 0.28)';
  ctx.stroke();
  ctx.fillStyle = '#5b5145';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(fitEllipsisText(ctx, metaLabel, pillW - 14), 33, 30.5);

  // Top-right S07 Approval Seal vector badge (#255c3b moss green)
  if (typeof ctx.arc === 'function') {
    const sx = localW - 30;
    const sy = 30;
    ctx.strokeStyle = '#255c3b';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(sx, sy, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(sx, sy, 8.8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(sx - 4, sy + 0.5);
    ctx.lineTo(sx - 1, sy + 3.5);
    ctx.lineTo(sx + 4.5, sy - 3);
    ctx.stroke();
  }

  // Kicker label
  ctx.fillStyle = '#8c5828';
  ctx.font = `700 8.5px ${FONT_STACK}`;
  ctx.textAlign = 'left';
  ctx.fillText('NGÂN HÀNG ĐỀ ĐÃ DUYỆT', 24, 62);

  // Main title (Vietnamese Plus Jakarta Sans bold wrapped cleanly up to 4 lines)
  ctx.fillStyle = '#1d1813';
  ctx.font = `800 14px ${FONT_STACK}`;
  const titleLines = wrapLines(ctx, book.item.display_name, localW - 44, 4);
  let textY = 86;
  for (const line of titleLines) {
    ctx.fillText(line, 24, textY);
    textY += 20;
  }

  // Optional secondary info line (school or exam type)
  const subLabel = book.item.metadata?.school || book.item.metadata?.exam_type || '';
  if (subLabel) {
    ctx.fillStyle = '#5b5145';
    ctx.font = `600 10px ${FONT_STACK}`;
    ctx.fillText(fitEllipsisText(ctx, subLabel, localW - 44), 24, Math.max(textY + 6, 174));
  }

  // Footer seam divider + version count & saved date
  ctx.strokeStyle = 'rgba(140, 88, 40, 0.24)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(24, localH - 42);
  ctx.lineTo(localW - 18, localH - 42);
  ctx.stroke();

  ctx.fillStyle = '#8c5828';
  ctx.font = `800 11px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillText(`${book.item.version_count ?? 0} mã đề`, 24, localH - 25);

  const dateText = book.item.created_at
    ? new Date(book.item.created_at).toLocaleDateString('vi-VN')
    : '';
  if (dateText) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#5b5145';
    ctx.font = `600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillText(dateText, localW - 18, localH - 25);
  }

  ctx.restore();
}

/**
 * Renders the Paper Atelier 1-point eye-level 3D bookshelf onto a 2D canvas context.
 */
export function renderBookshelf3d(ctx, scene, cssWidth, cssHeight, dpr = 1) {
  if (!ctx || cssWidth <= 0 || cssHeight <= 0) return;

  if (typeof ctx.setTransform === 'function') {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  if (typeof ctx.clearRect === 'function') {
    ctx.clearRect(0, 0, cssWidth * dpr, cssHeight * dpr);
  }

  const { fitScale, offsetX, offsetY } = resolveShelfViewport(cssWidth, cssHeight);
  const baseTransform = {
    a: dpr * fitScale,
    b: 0,
    c: 0,
    d: dpr * fitScale,
    e: dpr * offsetX,
    f: dpr * offsetY,
  };

  if (typeof ctx.setTransform === 'function') {
    ctx.setTransform(
      baseTransform.a,
      baseTransform.b,
      baseTransform.c,
      baseTransform.d,
      baseTransform.e,
      baseTransform.f,
    );
  }

  if (!scene || !Array.isArray(scene.books) || scene.books.length === 0) return;

  // Pass 1: Anchored 2-layer studio floor contact shadows (DES-029)
  if (typeof ctx.ellipse === 'function' && typeof ctx.beginPath === 'function') {
    for (const book of scene.books) {
      const sh = book.floorShadow;
      const edgeScale = 1 - (book.edgeDim ?? 0) * 0.42;
      ctx.beginPath();
      ctx.ellipse(sh.cx, sh.cy + 4, sh.rx * 1.12, sh.ry * 1.15, 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(42, 28, 18, ${(sh.alpha * 0.45 * edgeScale).toFixed(3)})`;
      ctx.fill();

      ctx.beginPath();
      ctx.ellipse(sh.cx, sh.cy, sh.rx * 0.85, sh.ry * 0.62, 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(42, 28, 18, ${(sh.alpha * edgeScale).toFixed(3)})`;
      ctx.fill();
    }
  }

  // Pass 2: Draw faceted 3D books in Painter's order (outer wings first, center Hero last)
  for (const book of scene.books) {
    const rgb = TONE_RGB[book.appearance.tone] ?? TONE_RGB.bronze;
    const edgeDim = book.edgeDim ?? 0;
    const shadeFactor = 1 - edgeDim * 0.46;
    const edgeOverlay = edgeDim > 0.01
      ? `rgba(${EDGE_SHADE_RGB[0]}, ${EDGE_SHADE_RGB[1]}, ${EDGE_SHADE_RGB[2]}, ${(edgeDim * 0.66).toFixed(3)})`
      : null;

    for (const face of book.faces) {
      const effectiveShade = face.shade * shadeFactor;
      if (face.kind === 'topPages' || face.kind === 'foreEdgePages') {
        drawPolygon(
          ctx,
          face.pts2,
          rgbString([245, 235, 217], effectiveShade),
          rgbString([140, 88, 40], effectiveShade, 0.26),
          0.9,
        );
        drawPageLines(ctx, face.pts2, effectiveShade);
        if (edgeOverlay) {
          drawPolygon(ctx, face.pts2, edgeOverlay, null, 0);
        }
      } else if (face.kind === 'backCover') {
        drawPolygon(
          ctx,
          face.pts2,
          rgbString(rgb, effectiveShade * 0.92),
          rgbString([42, 28, 18], 1, 0.22),
          0.9,
        );
        if (edgeOverlay) {
          drawPolygon(ctx, face.pts2, edgeOverlay, null, 0);
        }
      } else if (face.kind === 'spine') {
        drawPolygon(
          ctx,
          face.pts2,
          rgbString(rgb, effectiveShade),
          book.hoverAmount > 0.25 ? 'rgba(230, 173, 92, 0.78)' : 'rgba(29, 24, 19, 0.24)',
          book.hoverAmount > 0.25 ? 1.5 : 1,
        );
        if (!book.isPageStub) {
          renderSpineDetail(ctx, baseTransform, face, book);
          if (typeof ctx.setTransform === 'function') {
            ctx.setTransform(
              baseTransform.a,
              baseTransform.b,
              baseTransform.c,
              baseTransform.d,
              baseTransform.e,
              baseTransform.f,
            );
          }
        }
        if (edgeOverlay) {
          drawPolygon(ctx, face.pts2, edgeOverlay, null, 0);
        }
      } else if (face.kind === 'frontCover') {
        const showPaperCover = book.openT > 0.45;
        drawPolygon(
          ctx,
          face.pts2,
          showPaperCover
            ? rgbString([251, 247, 238], Math.min(1.02, effectiveShade + 0.04))
            : rgbString(rgb, effectiveShade * 0.96),
          showPaperCover ? 'rgba(140, 88, 40, 0.4)' : 'rgba(29, 24, 19, 0.22)',
          showPaperCover ? 1.3 : 1,
        );
        if (showPaperCover) {
          renderHeroCoverDetail(ctx, baseTransform, face, book, rgb);
          if (typeof ctx.setTransform === 'function') {
            ctx.setTransform(
              baseTransform.a,
              baseTransform.b,
              baseTransform.c,
              baseTransform.d,
              baseTransform.e,
              baseTransform.f,
            );
          }
        }
        if (edgeOverlay) {
          drawPolygon(ctx, face.pts2, edgeOverlay, null, 0);
        }
      }
    }
  }

  // Pass 3: Deep charcoal-espresso edge vignette restricted strictly to book/shadow pixels
  const canEdgeVignette = (scene.hasOverflowLeft || scene.hasOverflowRight)
    && typeof ctx.save === 'function'
    && typeof ctx.restore === 'function'
    && typeof ctx.createLinearGradient === 'function'
    && typeof ctx.fillRect === 'function';
  if (canEdgeVignette) {
    ctx.save();
    if (typeof ctx.setTransform === 'function') {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    ctx.globalCompositeOperation = 'source-atop';
    const curtainW = Math.min(84, Math.max(40, cssWidth * 0.14));

    if (scene.hasOverflowLeft) {
      const leftGrad = ctx.createLinearGradient(0, 0, curtainW, 0);
      leftGrad.addColorStop(0, 'rgba(24, 18, 13, 0.72)');
      leftGrad.addColorStop(0.55, 'rgba(24, 18, 13, 0.24)');
      leftGrad.addColorStop(1, 'rgba(24, 18, 13, 0)');
      ctx.fillStyle = leftGrad;
      ctx.fillRect(0, 0, curtainW, cssHeight);
    }

    if (scene.hasOverflowRight) {
      const rightGrad = ctx.createLinearGradient(cssWidth, 0, cssWidth - curtainW, 0);
      rightGrad.addColorStop(0, 'rgba(24, 18, 13, 0.72)');
      rightGrad.addColorStop(0.55, 'rgba(24, 18, 13, 0.24)');
      rightGrad.addColorStop(1, 'rgba(24, 18, 13, 0)');
      ctx.fillStyle = rightGrad;
      ctx.fillRect(cssWidth - curtainW, 0, curtainW, cssHeight);
    }

    ctx.restore();
    if (typeof ctx.setTransform === 'function') {
      ctx.setTransform(
        baseTransform.a,
        baseTransform.b,
        baseTransform.c,
        baseTransform.d,
        baseTransform.e,
        baseTransform.f,
      );
    }
  }

  // Pass 4: Soft warm studio cyclorama halo behind all rendered books (destination-over keeps edge background clean)
  if (typeof ctx.createRadialGradient === 'function' && typeof ctx.fillRect === 'function') {
    const canLayerBehind = typeof ctx.save === 'function' && typeof ctx.restore === 'function';
    if (canLayerBehind) {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-over';
    }
    const grad = ctx.createRadialGradient(
      LOGICAL_WIDTH / 2,
      LOGICAL_HEIGHT * 0.56,
      20,
      LOGICAL_WIDTH / 2,
      LOGICAL_HEIGHT * 0.56,
      360,
    );
    grad.addColorStop(0, 'rgba(255, 253, 248, 0.72)');
    grad.addColorStop(0.65, 'rgba(239, 232, 217, 0.28)');
    grad.addColorStop(1, 'rgba(247, 243, 232, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    if (canLayerBehind) {
      ctx.restore();
    }
  }
}
