export const LOGICAL_W = 960;
export const LOGICAL_H = 540;
export const STAGE_LIGHT = Object.freeze({ x: 0.58, y: -0.62, z: 0.52 });

const SHEET_CENTER_X = 602;
const SHEET_CENTER_Y = 272;
const SHEET_W = 476;
const SHEET_H = 442;
const SHEET_ANGLE = -2.6 * (Math.PI / 180);

const LENS_W = 492;
const LENS_H = 148;
const LENS_RADIUS = 20;

export function computeCanvasBackingSize(cssWidth, cssHeight, dpr = 1) {
  if (!Number.isFinite(cssWidth) || !Number.isFinite(cssHeight) || cssWidth <= 0 || cssHeight <= 0) {
    return null;
  }
  const clampedDpr = Number.isFinite(dpr) ? Math.min(3, Math.max(1, dpr)) : 1;
  const width = Math.max(1, Math.round(cssWidth * clampedDpr));
  const height = Math.max(1, Math.round(cssHeight * clampedDpr));
  return {
    width,
    height,
    dpr: clampedDpr,
    scaleX: width / LOGICAL_W,
    scaleY: height / LOGICAL_H,
  };
}

export function computeLensY(progress = 0.5) {
  const clamped = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0.5;
  return 178 + clamped * 204;
}

function traceRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawPill(ctx, x, y, text, bgColor, fgColor, borderColor = null) {
  ctx.save();
  ctx.font = '700 11px "Plus Jakarta Sans", "Segoe UI", sans-serif';
  const padX = 11;
  const h = 24;
  const w = Math.ceil(ctx.measureText(text).width) + padX * 2;
  traceRoundedRect(ctx, x, y, w, h, 999);
  ctx.fillStyle = bgColor;
  ctx.fill();
  if (borderColor) {
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.fillStyle = fgColor;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + padX, y + h * 0.5 + 0.5);
  ctx.restore();
  return w;
}

const QUESTIONS_ORIGINAL = [
  {
    tag: 'Câu 1',
    eq: 'x² - 3x + 2 = 0',
    meta: 'Nghiệm: x₁ = 1 ; x₂ = 2',
  },
  {
    tag: 'Câu 2',
    eq: 'f(x) = (2x + 1) / (x - 2)',
    meta: 'Điều kiện: x ≠ 2',
  },
  {
    tag: 'Câu 3',
    eq: '2x² - 5x + 2 = 0',
    meta: 'Δ = 9 > 0',
  },
];

const QUESTIONS_MIRROR = [
  {
    tag: 'Câu 1’',
    eq: 'x² - 5x + 6 = 0',
    meta: 'Nghiệm: x₁ = 2 ; x₂ = 3',
  },
  {
    tag: 'Câu 2’',
    eq: 'f(x) = (3x - 1) / (x + 4)',
    meta: 'Điều kiện: x ≠ -4',
  },
  {
    tag: 'Câu 3’',
    eq: '3x² - 7x + 2 = 0',
    meta: 'Δ = 25 > 0',
  },
];

function drawDeskShadows(ctx, floatY) {
  const shift = floatY * 1.6;
  const g = ctx.createRadialGradient(
    SHEET_CENTER_X - 18 - shift,
    SHEET_CENTER_Y + 214,
    24,
    SHEET_CENTER_X - 12 - shift,
    SHEET_CENTER_Y + 210,
    280,
  );
  g.addColorStop(0, 'rgba(51, 41, 32, 0.22)');
  g.addColorStop(0.55, 'rgba(140, 116, 86, 0.11)');
  g.addColorStop(1, 'rgba(175, 142, 104, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(SHEET_CENTER_X - 12 - shift, SHEET_CENTER_Y + 210, 278, 44, -0.02, 0, Math.PI * 2);
  ctx.fill();
}

function drawBackingStack(ctx, floatY) {
  const sheets = [
    { angle: 3.4 * (Math.PI / 180), dx: 12, dy: 10 + floatY * 0.3, fill: '#E5DCCB', shadow: 'rgba(175, 142, 104, 0.22)' },
    { angle: -5.4 * (Math.PI / 180), dx: -10, dy: 4 + floatY * 0.5, fill: '#EFE8D9', shadow: 'rgba(175, 142, 104, 0.26)' },
  ];

  for (const s of sheets) {
    ctx.save();
    ctx.translate(SHEET_CENTER_X + s.dx, SHEET_CENTER_Y + s.dy);
    ctx.rotate(s.angle);
    ctx.shadowColor = s.shadow;
    ctx.shadowBlur = 24;
    ctx.shadowOffsetX = -4;
    ctx.shadowOffsetY = 14;
    traceRoundedRect(ctx, -SHEET_W * 0.5, -SHEET_H * 0.5, SHEET_W, SHEET_H, 20);
    ctx.fillStyle = s.fill;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(29, 24, 19, 0.1)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }
}

function drawExamSheet(ctx, variant, floatY = 0) {
  const isMirror = variant === 'mirror';
  const rows = isMirror ? QUESTIONS_MIRROR : QUESTIONS_ORIGINAL;

  ctx.save();
  ctx.translate(SHEET_CENTER_X, SHEET_CENTER_Y + floatY);
  ctx.rotate(SHEET_ANGLE);

  const left = -SHEET_W * 0.5;
  const top = -SHEET_H * 0.5;

  if (!isMirror) {
    ctx.shadowColor = 'rgba(175, 142, 104, 0.32)';
    ctx.shadowBlur = 36;
    ctx.shadowOffsetX = -6;
    ctx.shadowOffsetY = 18;
  }

  traceRoundedRect(ctx, left, top, SHEET_W, SHEET_H, 20);

  if (isMirror) {
    const mirrorBg = ctx.createLinearGradient(left, top, left + SHEET_W, top + SHEET_H);
    mirrorBg.addColorStop(0, '#F3F2EE');
    mirrorBg.addColorStop(0.28, '#D8D6CF');
    mirrorBg.addColorStop(0.55, '#EEEDE8');
    mirrorBg.addColorStop(0.78, '#D1CFC8');
    mirrorBg.addColorStop(1, '#EEEAE2');
    ctx.fillStyle = mirrorBg;
  } else {
    const paperBg = ctx.createLinearGradient(left, top, left + SHEET_W, top + SHEET_H);
    paperBg.addColorStop(0, '#FDFBF5');
    paperBg.addColorStop(0.6, '#FBF7EE');
    paperBg.addColorStop(1, '#F3EBDA');
    ctx.fillStyle = paperBg;
  }
  ctx.fill();
  ctx.shadowColor = 'transparent';

  ctx.strokeStyle = isMirror ? 'rgba(140, 88, 40, 0.32)' : 'rgba(29, 24, 19, 0.12)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Inner top rim highlight
  ctx.beginPath();
  ctx.moveTo(left + 20, top + 1.2);
  ctx.lineTo(left + SHEET_W - 20, top + 1.2);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Sheet header
  const headerY = top + 24;
  const badgeW = isMirror
    ? drawPill(ctx, left + 26, headerY, 'MÃ 102', '#EBF3EE', '#2F5D46', 'rgba(47, 93, 70, 0.25)')
    : drawPill(ctx, left + 26, headerY, 'ĐỀ GỐC', '#F4E8D4', '#8C5828', 'rgba(140, 88, 40, 0.22)');

  ctx.fillStyle = isMirror ? '#48443B' : '#6F685B';
  ctx.font = '600 12px "Plus Jakarta Sans", "Segoe UI", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    isMirror ? 'Biến thể đồng cấu' : 'Toán Đại số',
    left + 26 + badgeW + 12,
    headerY + 12,
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = isMirror ? '#2F5D46' : '#8C5828';
  ctx.font = '600 11.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
  ctx.fillText(isMirror ? 'Đã duyệt cấu trúc' : '3 câu mẫu', left + SHEET_W - 26, headerY + 12);
  ctx.textAlign = 'left';

  // Divider below header
  ctx.strokeStyle = isMirror ? 'rgba(140, 88, 40, 0.28)' : 'rgba(175, 142, 104, 0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(left + 26, headerY + 38);
  ctx.lineTo(left + SHEET_W - 26, headerY + 38);
  ctx.stroke();

  // Three algebra question blocks
  const startY = headerY + 54;
  const rowStep = 114;

  rows.forEach((row, idx) => {
    const ry = startY + idx * rowStep;

    traceRoundedRect(ctx, left + 24, ry, SHEET_W - 48, 96, 14);
    ctx.fillStyle = isMirror ? 'rgba(255, 254, 249, 0.72)' : 'rgba(239, 232, 217, 0.45)';
    ctx.fill();
    ctx.strokeStyle = isMirror ? 'rgba(140, 88, 40, 0.28)' : 'rgba(175, 142, 104, 0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Left tag + status dot
    ctx.fillStyle = isMirror ? '#304C9D' : '#8C5828';
    ctx.font = '700 12.5px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.textBaseline = 'top';
    ctx.fillText(row.tag, left + 40, ry + 15);

    ctx.fillStyle = isMirror ? '#2F5D46' : '#6F685B';
    ctx.font = '500 12px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(row.meta, left + SHEET_W - 40, ry + 16);
    ctx.textAlign = 'left';

    // Primary formula line
    ctx.fillStyle = isMirror ? '#1D1813' : '#1D1813';
    ctx.font = '700 22px "Plus Jakarta Sans", "Segoe UI", sans-serif';
    ctx.fillText(row.eq, left + 40, ry + 43);

    if (isMirror) {
      // Subtle cobalt underline marker indicating isomorphic parameter change
      ctx.fillStyle = '#304C9D';
      ctx.fillRect(left + 40, ry + 76, 36, 2.5);
    }
  });

  ctx.restore();
}

function drawMirrorLensOverlay(ctx, state) {
  const lensY = computeLensY(state.lensProgress);
  const floatY = state.floatY || 0;
  const shimmer = state.shimmer || 0;

  const lensCenterX = SHEET_CENTER_X;
  const lensCenterY = lensY + floatY * 0.4;
  const lensLeft = lensCenterX - LENS_W * 0.5;
  const lensTop = lensCenterY - LENS_H * 0.5;

  // Cast shadow beneath floating glass lens
  ctx.save();
  ctx.translate(lensCenterX, lensCenterY);
  ctx.rotate(SHEET_ANGLE * 0.45);
  ctx.shadowColor = 'rgba(51, 41, 32, 0.2)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetX = -4;
  ctx.shadowOffsetY = 14;
  traceRoundedRect(ctx, -LENS_W * 0.5, -LENS_H * 0.5, LENS_W, LENS_H, LENS_RADIUS);
  ctx.fillStyle = 'rgba(247, 243, 232, 0.01)';
  ctx.fill();
  ctx.restore();

  // Clip region: optical glass surface + isomorphic Mã 102 exam sheet
  ctx.save();
  ctx.translate(lensCenterX, lensCenterY);
  ctx.rotate(SHEET_ANGLE * 0.45);
  traceRoundedRect(ctx, -LENS_W * 0.5, -LENS_H * 0.5, LENS_W, LENS_H, LENS_RADIUS);
  ctx.clip();

  // Undo lens rotation back to world space and draw Mã 102 with subtle 1.018x lens magnification
  ctx.rotate(-SHEET_ANGLE * 0.45);
  ctx.translate(-lensCenterX, -lensCenterY);
  ctx.translate(lensCenterX, lensCenterY);
  ctx.scale(1.018, 1.018);
  ctx.translate(-lensCenterX, -lensCenterY);
  drawExamSheet(ctx, 'mirror', floatY);

  // Diagonal warm-silver glass sheen swept by shimmer
  ctx.setTransform(ctx.getTransform());
  const sheenOffset = shimmer * 96;
  const glintGrad = ctx.createLinearGradient(
    lensLeft + 40 + sheenOffset,
    lensTop - 20,
    lensLeft + 210 + sheenOffset,
    lensTop + LENS_H + 30,
  );
  glintGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
  glintGrad.addColorStop(0.45, 'rgba(255, 254, 248, 0.34)');
  glintGrad.addColorStop(0.58, 'rgba(255, 254, 248, 0.08)');
  glintGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glintGrad;
  ctx.fillRect(lensLeft - 60, lensTop - 40, LENS_W + 120, LENS_H + 80);
  ctx.restore();

  // Crisp metallic Warm Silver rim + Mirror pill badge outside clip
  ctx.save();
  ctx.translate(lensCenterX, lensCenterY);
  ctx.rotate(SHEET_ANGLE * 0.45);

  const rimGrad = ctx.createLinearGradient(-LENS_W * 0.5, -LENS_H * 0.5, LENS_W * 0.5, LENS_H * 0.5);
  rimGrad.addColorStop(0, '#FFFEF8');
  rimGrad.addColorStop(0.28, '#B8B2A8');
  rimGrad.addColorStop(0.55, '#EEECE6');
  rimGrad.addColorStop(0.82, '#A8A195');
  rimGrad.addColorStop(1, '#DED9CF');

  traceRoundedRect(ctx, -LENS_W * 0.5, -LENS_H * 0.5, LENS_W, LENS_H, LENS_RADIUS);
  ctx.strokeStyle = rimGrad;
  ctx.lineWidth = 3.2;
  ctx.stroke();

  traceRoundedRect(ctx, -LENS_W * 0.5 + 2.2, -LENS_H * 0.5 + 2.2, LENS_W - 4.4, LENS_H - 4.4, LENS_RADIUS - 2);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Warm brown optical scan rule along the bottom inner edge
  const scanGrad = ctx.createLinearGradient(-LENS_W * 0.42, 0, LENS_W * 0.42, 0);
  scanGrad.addColorStop(0, 'rgba(140, 88, 40, 0)');
  scanGrad.addColorStop(0.5, 'rgba(140, 88, 40, 0.72)');
  scanGrad.addColorStop(1, 'rgba(140, 88, 40, 0)');
  ctx.strokeStyle = scanGrad;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-LENS_W * 0.42, LENS_H * 0.5 - 6);
  ctx.lineTo(LENS_W * 0.42, LENS_H * 0.5 - 6);
  ctx.stroke();

  // Floating pill badge anchored to top-right rim of the lens
  drawPill(ctx, LENS_W * 0.5 - 166, -LENS_H * 0.5 - 12, 'Gương đồng cấu - Mã 102', '#8C5828', '#FBF7EE');

  ctx.restore();
}

export function drawEntryPaperFrame(ctx, state = {}) {
  if (!ctx) return;
  const floatY = state.floatY || 0;
  ctx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);
  drawDeskShadows(ctx, floatY);
  drawBackingStack(ctx, floatY);
  drawExamSheet(ctx, 'original', floatY);
  drawMirrorLensOverlay(ctx, state);
}
