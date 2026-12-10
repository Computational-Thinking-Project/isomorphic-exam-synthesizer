/**
 * Pure Canvas 2D renderer for S03 ("Bàn rọi Phiến Bản vẽ 3D").
 * Consumes projected 3D polygons from s03BlueprintGeometry.js.
 */

import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from './s03BlueprintGeometry.js';

const BEAM_PALETTE = Object.freeze({
  cobalt: { r: 48, g: 76, b: 157 },
  amber: { r: 170, g: 102, b: 39 },
  carmine: { r: 180, g: 60, b: 46 },
  moss: { r: 42, g: 94, b: 75 },
  umber: { r: 111, g: 104, b: 91 },
});

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function bilerpQuad(quad, u, v) {
  // quad order: [tl(0,0), tr(1,0), br(1,1), bl(0,1)]
  const topX = lerp(quad[0].x, quad[1].x, u);
  const topY = lerp(quad[0].y, quad[1].y, u);
  const botX = lerp(quad[3].x, quad[2].x, u);
  const botY = lerp(quad[3].y, quad[2].y, u);
  return {
    x: lerp(topX, botX, v),
    y: lerp(topY, botY, v),
  };
}

function tracePoly(ctx, points) {
  if (!points || !points.length) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i += 1) {
    ctx.lineTo(points[i].x, points[i].y);
  }
  ctx.closePath();
}

function fillQuad(ctx, points, fillStyle, strokeStyle = null, lineWidth = 0.8) {
  tracePoly(ctx, points);
  ctx.fillStyle = fillStyle;
  ctx.fill();
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function strokeQuadPath(ctx, points, strokeStyle, lineWidth = 1) {
  if (!points || points.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i += 1) {
    ctx.lineTo(points[i].x, points[i].y);
  }
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function mixRgb(c1, c2, t) {
  const k = clamp(t, 0, 1);
  return [
    Math.round(lerp(c1[0], c2[0], k)),
    Math.round(lerp(c1[1], c2[1], k)),
    Math.round(lerp(c1[2], c2[2], k)),
  ];
}

function creamFillColor(diffuse, specular, dimmed) {
  const dark = [226, 215, 194];
  const bright = [253, 249, 240];
  let blended = mixRgb(dark, bright, diffuse);
  if (dimmed) blended = mixRgb(blended, [206, 198, 184], 0.42);
  const spec = specular * 0.48;
  const r = Math.min(255, Math.round(lerp(blended[0], 255, spec)));
  const g = Math.min(255, Math.round(lerp(blended[1], 253, spec)));
  const b = Math.min(255, Math.round(lerp(blended[2], 248, spec)));
  return `rgb(${r}, ${g}, ${b})`;
}

function blueprintFillColor(diffuse, specular, dimmed) {
  const dark = [33, 55, 118];
  const bright = [59, 94, 186];
  let blended = mixRgb(dark, bright, diffuse);
  if (dimmed) blended = mixRgb(blended, [160, 166, 180], 0.35);
  const spec = specular * 0.36;
  const r = Math.min(255, Math.round(lerp(blended[0], 255, spec)));
  const g = Math.min(255, Math.round(lerp(blended[1], 253, spec)));
  const b = Math.min(255, Math.round(lerp(blended[2], 248, spec)));
  return `rgb(${r}, ${g}, ${b})`;
}

function plateTopColor(diffuse, specular, blueprintFactor, dimmed) {
  if (blueprintFactor <= 0.005) return creamFillColor(diffuse, specular, dimmed);
  if (blueprintFactor >= 0.995) return blueprintFillColor(diffuse, specular, dimmed);

  const cream = mixRgb([226, 215, 194], [253, 249, 240], diffuse);
  const blue = mixRgb([33, 55, 118], [59, 94, 186], diffuse);
  let blended = mixRgb(cream, blue, blueprintFactor);
  if (dimmed) blended = mixRgb(blended, [206, 198, 184], 0.42);

  const specBoost = specular * (blueprintFactor > 0.5 ? 0.36 : 0.48);
  const r = Math.min(255, Math.round(lerp(blended[0], 255, specBoost)));
  const g = Math.min(255, Math.round(lerp(blended[1], 253, specBoost)));
  const b = Math.min(255, Math.round(lerp(blended[2], 248, specBoost)));
  return `rgb(${r}, ${g}, ${b})`;
}

function drawWalnutBox(ctx, box, highlightTop = false) {
  if (box.showLeft !== false) {
    fillQuad(ctx, box.left, '#3d2412', 'rgba(29, 24, 19, 0.28)', 0.7);
  }
  if (box.showRight !== false) {
    fillQuad(ctx, box.right, '#361f0f', 'rgba(29, 24, 19, 0.28)', 0.7);
  }
  if (box.showFront !== false) {
    fillQuad(ctx, box.front, '#4d2e17', 'rgba(29, 24, 19, 0.32)', 0.8);
  }

  let topStyle = '#6f4424';
  if (typeof ctx.createLinearGradient === 'function' && box.top.length === 4) {
    const grad = ctx.createLinearGradient(box.top[0].x, box.top[0].y, box.top[2].x, box.top[2].y);
    grad.addColorStop(0, highlightTop ? '#82522d' : '#744827');
    grad.addColorStop(1, '#583419');
    topStyle = grad;
  }
  fillQuad(ctx, box.top, topStyle, 'rgba(29, 24, 19, 0.26)', 0.9);

  // Brass bevel highlight along front top crest
  ctx.beginPath();
  ctx.moveTo(box.top[3].x, box.top[3].y);
  ctx.lineTo(box.top[2].x, box.top[2].y);
  ctx.strokeStyle = 'rgba(243, 224, 194, 0.32)';
  ctx.lineWidth = 1.1;
  ctx.stroke();
}

function drawBrassBox(ctx, box, accent = 'brass') {
  const dark = accent === 'lens' ? '#243a78' : '#7d4a1b';
  const mid = accent === 'lens' ? '#304c9d' : '#aa6627';
  const light = accent === 'lens' ? '#5878d0' : '#d8b482';

  if (box.showLeft !== false) {
    fillQuad(ctx, box.left, dark, 'rgba(29, 24, 19, 0.24)', 0.6);
  }
  if (box.showRight !== false) {
    fillQuad(ctx, box.right, dark, 'rgba(29, 24, 19, 0.24)', 0.6);
  }
  if (box.showFront !== false) {
    fillQuad(ctx, box.front, mid, 'rgba(29, 24, 19, 0.26)', 0.65);
  }
  fillQuad(ctx, box.top, light, 'rgba(29, 24, 19, 0.22)', 0.7);
}

function drawSubRect(ctx, topQuad, { u0, u1, v0, v1 }, fillStyle, strokeStyle = null, lineWidth = 0.7) {
  const q = [
    bilerpQuad(topQuad, u0, v0),
    bilerpQuad(topQuad, u1, v0),
    bilerpQuad(topQuad, u1, v1),
    bilerpQuad(topQuad, u0, v1),
  ];
  fillQuad(ctx, q, fillStyle, strokeStyle, lineWidth);
}

function drawCreamTopLayer(ctx, topQuad, opacity, dimmed) {
  if (opacity <= 0.04) return;
  const k = opacity * (dimmed ? 0.58 : 1);

  // Subtle manuscript margin rule
  const ruleTop = bilerpQuad(topQuad, 0.14, 0.29);
  const ruleEnd = bilerpQuad(topQuad, 0.86, 0.29);
  ctx.beginPath();
  ctx.moveTo(ruleTop.x, ruleTop.y);
  ctx.lineTo(ruleEnd.x, ruleEnd.y);
  ctx.strokeStyle = `rgba(170, 102, 39, ${(0.34 * k).toFixed(3)})`;
  ctx.lineWidth = 0.85;
  ctx.stroke();

  // Top-left question pip + header bar
  drawSubRect(ctx, topQuad, { u0: 0.14, u1: 0.26, v0: 0.14, v1: 0.23 }, `rgba(170, 102, 39, ${(0.72 * k).toFixed(3)})`);
  drawSubRect(ctx, topQuad, { u0: 0.31, u1: 0.78, v0: 0.155, v1: 0.215 }, `rgba(29, 24, 19, ${(0.38 * k).toFixed(3)})`);

  // Two clean question stem lines
  drawSubRect(ctx, topQuad, { u0: 0.14, u1: 0.85, v0: 0.35, v1: 0.40 }, `rgba(29, 24, 19, ${(0.30 * k).toFixed(3)})`);
  drawSubRect(ctx, topQuad, { u0: 0.14, u1: 0.66, v0: 0.45, v1: 0.50 }, `rgba(29, 24, 19, ${(0.24 * k).toFixed(3)})`);

  // Clean 2x2 abstract option micro-blocks (A, B, C, D)
  const options = [
    { u0: 0.14, u1: 0.46, v0: 0.58, v1: 0.69 },
    { u0: 0.52, u1: 0.84, v0: 0.58, v1: 0.69 },
    { u0: 0.14, u1: 0.46, v0: 0.74, v1: 0.85 },
    { u0: 0.52, u1: 0.84, v0: 0.74, v1: 0.85 },
  ];
  for (let i = 0; i < options.length; i += 1) {
    const opt = options[i];
    drawSubRect(
      ctx,
      topQuad,
      opt,
      `rgba(29, 24, 19, ${(0.07 * k).toFixed(3)})`,
      `rgba(29, 24, 19, ${(0.22 * k).toFixed(3)})`,
      0.65,
    );
  }
}

function drawBlueprintTopLayer(ctx, topQuad, opacity, completed = false) {
  if (opacity <= 0.04) return;
  const k = opacity;

  // Fine architectural drafting grid
  ctx.strokeStyle = `rgba(251, 247, 238, ${(0.22 * k).toFixed(3)})`;
  ctx.lineWidth = 0.7;
  for (const u of [0.25, 0.5, 0.75]) {
    const a = bilerpQuad(topQuad, u, 0.08);
    const b = bilerpQuad(topQuad, u, 0.92);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  for (const v of [0.25, 0.5, 0.75]) {
    const a = bilerpQuad(topQuad, 0.08, v);
    const b = bilerpQuad(topQuad, 0.92, v);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  // Crisp cyanotype corner registration brackets
  const bracketColor = `rgba(251, 247, 238, ${(0.72 * k).toFixed(3)})`;
  const corners = [
    [bilerpQuad(topQuad, 0.10, 0.22), bilerpQuad(topQuad, 0.10, 0.10), bilerpQuad(topQuad, 0.24, 0.10)],
    [bilerpQuad(topQuad, 0.76, 0.10), bilerpQuad(topQuad, 0.90, 0.10), bilerpQuad(topQuad, 0.90, 0.22)],
    [bilerpQuad(topQuad, 0.90, 0.78), bilerpQuad(topQuad, 0.90, 0.90), bilerpQuad(topQuad, 0.76, 0.90)],
    [bilerpQuad(topQuad, 0.24, 0.90), bilerpQuad(topQuad, 0.10, 0.90), bilerpQuad(topQuad, 0.10, 0.78)],
  ];
  for (let i = 0; i < corners.length; i += 1) {
    strokeQuadPath(ctx, corners[i], bracketColor, 1.05);
  }

  // Central axis connector & schematic blueprint blocks
  const axisTop = bilerpQuad(topQuad, 0.50, 0.30);
  const axisBot = bilerpQuad(topQuad, 0.50, 0.76);
  ctx.beginPath();
  ctx.moveTo(axisTop.x, axisTop.y);
  ctx.lineTo(axisBot.x, axisBot.y);
  ctx.strokeStyle = `rgba(251, 247, 238, ${(0.38 * k).toFixed(3)})`;
  ctx.lineWidth = 0.85;
  ctx.stroke();

  drawSubRect(ctx, topQuad, { u0: 0.18, u1: 0.74, v0: 0.20, v1: 0.28 }, `rgba(251, 247, 238, ${(0.88 * k).toFixed(3)})`);
  drawSubRect(
    ctx,
    topQuad,
    { u0: 0.18, u1: 0.45, v0: 0.40, v1: 0.54 },
    `rgba(251, 247, 238, ${(0.20 * k).toFixed(3)})`,
    `rgba(251, 247, 238, ${(0.68 * k).toFixed(3)})`,
    0.8,
  );
  drawSubRect(
    ctx,
    topQuad,
    { u0: 0.55, u1: 0.82, v0: 0.40, v1: 0.54 },
    `rgba(251, 247, 238, ${(0.18 * k).toFixed(3)})`,
    `rgba(251, 247, 238, ${(0.56 * k).toFixed(3)})`,
    0.8,
  );
  drawSubRect(ctx, topQuad, { u0: 0.22, u1: 0.78, v0: 0.66, v1: 0.75 }, `rgba(251, 247, 238, ${(0.78 * k).toFixed(3)})`);

  // Completion indicator pip at top-right when blueprint slot finished
  if (completed && typeof ctx.arc === 'function') {
    const pip = bilerpQuad(topQuad, 0.82, 0.20);
    ctx.beginPath();
    ctx.arc(pip.x, pip.y, 2.3, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(235, 243, 238, ${(0.95 * k).toFixed(3)})`;
    ctx.fill();
  }
}

function drawPlate(ctx, plate) {
  // Ground contact shadow on drafting mat
  fillQuad(ctx, plate.shadowQuad, `rgba(29, 24, 19, ${plate.shadowAlpha.toFixed(3)})`);

  // Visible side & front edges
  const sideBlue = plate.blueprintFactor;
  const frontRgb = mixRgb([204, 192, 168], [32, 52, 112], sideBlue);
  const sideRgb = mixRgb([184, 172, 149], [24, 41, 92], sideBlue);

  if (plate.showLeft) {
    fillQuad(ctx, plate.leftQuad, `rgb(${sideRgb[0]}, ${sideRgb[1]}, ${sideRgb[2]})`, 'rgba(29, 24, 19, 0.24)', 0.6);
  }
  if (plate.showRight) {
    fillQuad(ctx, plate.rightQuad, `rgb(${sideRgb[0]}, ${sideRgb[1]}, ${sideRgb[2]})`, 'rgba(29, 24, 19, 0.24)', 0.6);
  }
  if (plate.showFront) {
    fillQuad(ctx, plate.frontQuad, `rgb(${frontRgb[0]}, ${frontRgb[1]}, ${frontRgb[2]})`, 'rgba(29, 24, 19, 0.24)', 0.6);
  }

  const canSplitWipe = (
    plate.scanSplitU !== null
    && plate.scanSplitU > 0.02
    && plate.scanSplitU < 0.98
    && typeof ctx.clip === 'function'
  );

  const borderStroke = plate.jammed
    ? 'rgba(180, 60, 46, 0.78)'
    : plate.blueprintFactor > 0.5
      ? 'rgba(251, 247, 238, 0.42)'
      : 'rgba(111, 104, 91, 0.38)';

  if (canSplitWipe) {
    // 1. Cream source side across full top face
    fillQuad(ctx, plate.topQuad, creamFillColor(plate.diffuse, plate.specular, plate.dimmed), borderStroke, 1.0);
    drawCreamTopLayer(ctx, plate.topQuad, 1, plate.dimmed);

    // 2. Live split-wipe Cobalt Blueprint half strictly left of optical beam
    const splitTop = bilerpQuad(plate.topQuad, plate.scanSplitU, 0);
    const splitBot = bilerpQuad(plate.topQuad, plate.scanSplitU, 1);
    const leftClipQuad = [plate.topQuad[0], splitTop, splitBot, plate.topQuad[3]];

    ctx.save();
    tracePoly(ctx, leftClipQuad);
    ctx.clip();
    fillQuad(ctx, plate.topQuad, blueprintFillColor(plate.diffuse, plate.specular, plate.dimmed), borderStroke, 1.0);
    drawBlueprintTopLayer(ctx, plate.topQuad, 1, false);
    ctx.restore();

    // Luminous scan cut hairline along top surface
    ctx.beginPath();
    ctx.moveTo(splitTop.x, splitTop.y);
    ctx.lineTo(splitBot.x, splitBot.y);
    ctx.strokeStyle = 'rgba(251, 247, 238, 0.92)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  } else {
    const topFill = plateTopColor(plate.diffuse, plate.specular, plate.blueprintFactor, plate.dimmed);
    fillQuad(ctx, plate.topQuad, topFill, borderStroke, 1.0);
    drawCreamTopLayer(ctx, plate.topQuad, 1 - plate.blueprintFactor * 0.9, plate.dimmed);
    drawBlueprintTopLayer(ctx, plate.topQuad, plate.blueprintFactor, plate.blueprintFactor > 0.88);
  }

  // Carmine warning border if plate is jammed (failed state)
  if (plate.jammed) {
    tracePoly(ctx, plate.topQuad);
    ctx.strokeStyle = 'rgba(180, 60, 46, 0.88)';
    ctx.lineWidth = 1.7;
    ctx.stroke();
  }

  // Lit top-right specular crest highlight
  ctx.beginPath();
  ctx.moveTo(plate.topQuad[0].x, plate.topQuad[0].y);
  ctx.lineTo(plate.topQuad[1].x, plate.topQuad[1].y);
  ctx.lineTo(plate.topQuad[2].x, plate.topQuad[2].y);
  ctx.strokeStyle = plate.blueprintFactor > 0.5
    ? 'rgba(251, 247, 238, 0.45)'
    : 'rgba(255, 253, 248, 0.78)';
  ctx.lineWidth = 1.1;
  ctx.stroke();
}

function drawScannerBack(ctx, scanner) {
  drawBrassBox(ctx, scanner.backShoe, 'brass');
  drawBrassBox(ctx, scanner.backPost, 'brass');
}

function drawScannerBeamAndFront(ctx, scanner) {
  const rgb = BEAM_PALETTE[scanner.beamColor] || BEAM_PALETTE.cobalt;
  const alphaTop = (0.04 * scanner.beamIntensity).toFixed(3);
  const alphaBot = (0.34 * scanner.beamIntensity).toFixed(3);

  let curtainFill = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${(0.20 * scanner.beamIntensity).toFixed(3)})`;
  if (typeof ctx.createLinearGradient === 'function') {
    const topMidY = (scanner.beamCurtain[0].y + scanner.beamCurtain[1].y) * 0.5;
    const botMidY = (scanner.beamCurtain[2].y + scanner.beamCurtain[3].y) * 0.5;
    const grad = ctx.createLinearGradient(0, topMidY, 0, botMidY);
    grad.addColorStop(0, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alphaTop})`);
    grad.addColorStop(1, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alphaBot})`);
    curtainFill = grad;
  }

  fillQuad(ctx, scanner.beamCurtain, curtainFill);

  // Surface scan hairline
  ctx.beginPath();
  ctx.moveTo(scanner.beamLineStart.x, scanner.beamLineStart.y);
  ctx.lineTo(scanner.beamLineEnd.x, scanner.beamLineEnd.y);
  ctx.strokeStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${clamp(0.45 + scanner.beamIntensity * 0.45, 0, 0.95).toFixed(3)})`;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Gantry optical beam + front post & shoe
  drawWalnutBox(ctx, scanner.gantryBeam, true);
  drawBrassBox(ctx, scanner.frontPost, 'brass');
  drawBrassBox(ctx, scanner.frontShoe, 'brass');
}

function drawReadySealAndSweep(ctx, seal) {
  if (!seal.active) return;

  if (seal.readySweepQuad) {
    let sweepFill = 'rgba(42, 94, 75, 0.22)';
    if (typeof ctx.createLinearGradient === 'function') {
      const grad = ctx.createLinearGradient(
        seal.readySweepQuad[0].x,
        seal.readySweepQuad[0].y,
        seal.readySweepQuad[1].x,
        seal.readySweepQuad[1].y,
      );
      grad.addColorStop(0, 'rgba(42, 94, 75, 0)');
      grad.addColorStop(0.5, 'rgba(251, 247, 238, 0.45)');
      grad.addColorStop(1, 'rgba(42, 94, 75, 0)');
      sweepFill = grad;
    }
    fillQuad(ctx, seal.readySweepQuad, sweepFill);
  }

  if (typeof ctx.arc === 'function') {
    const cx = seal.center.x + 14;
    const cy = seal.center.y - 10;
    const alpha = clamp(seal.sweepProgress * 1.4, 0.3, 1);

    ctx.save();
    ctx.globalAlpha = (ctx.globalAlpha ?? 1) * alpha;
    ctx.beginPath();
    ctx.arc(cx, cy, 13, 0, Math.PI * 2);
    ctx.fillStyle = '#2a5e4b';
    ctx.fill();
    ctx.strokeStyle = '#fbf7ee';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Small check mark inside the Atelier seal
    ctx.beginPath();
    ctx.moveTo(cx - 5, cy + 0.5);
    ctx.lineTo(cx - 1.5, cy + 4);
    ctx.lineTo(cx + 5.5, cy - 4);
    ctx.strokeStyle = '#fbf7ee';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Render complete S03 Isometric Blueprint Drafting Rack scene to Canvas 2D context.
 */
export function renderS03BlueprintScene(ctx, scene) {
  if (!ctx || !scene) return;
  if (typeof ctx.clearRect === 'function') {
    ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  }

  // 1. Anchored studio floor contact shadow
  if (typeof ctx.ellipse === 'function') {
    let shadowStyle = 'rgba(44, 27, 14, 0.14)';
    if (typeof ctx.createRadialGradient === 'function') {
      const grad = ctx.createRadialGradient(
        scene.floorShadow.cx,
        scene.floorShadow.cy,
        scene.floorShadow.rx * 0.15,
        scene.floorShadow.cx,
        scene.floorShadow.cy,
        scene.floorShadow.rx,
      );
      grad.addColorStop(0, 'rgba(44, 27, 14, 0.22)');
      grad.addColorStop(0.65, 'rgba(44, 27, 14, 0.07)');
      grad.addColorStop(1, 'rgba(44, 27, 14, 0)');
      shadowStyle = grad;
    }
    ctx.beginPath();
    ctx.ellipse(
      scene.floorShadow.cx,
      scene.floorShadow.cy,
      scene.floorShadow.rx,
      scene.floorShadow.ry,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fillStyle = shadowStyle;
    ctx.fill();
  }

  // 2. Walnut drafting bed + recessed warm-linen mat
  drawWalnutBox(ctx, scene.bed, false);
  fillQuad(ctx, scene.matQuad, '#efe8d9', 'rgba(140, 88, 40, 0.28)', 0.9);

  // Back brass guide rail + scanner rear carriage (behind plates)
  drawBrassBox(ctx, scene.backRail, 'brass');
  drawScannerBack(ctx, scene.scanner);

  // 3. Question plates (sorted back-to-front)
  for (let i = 0; i < scene.plates.length; i += 1) {
    drawPlate(ctx, scene.plates[i]);
  }

  // 4. Front brass guide rail + measurement ticks
  drawBrassBox(ctx, scene.frontRail, 'brass');
  for (let i = 0; i < scene.rulerTicks.length; i += 1) {
    const tick = scene.rulerTicks[i];
    ctx.beginPath();
    ctx.moveTo(tick.p0.x, tick.p0.y);
    ctx.lineTo(tick.p1.x, tick.p1.y);
    ctx.strokeStyle = tick.major ? 'rgba(251, 247, 238, 0.85)' : 'rgba(251, 247, 238, 0.5)';
    ctx.lineWidth = tick.major ? 1.4 : 0.9;
    ctx.stroke();
  }

  // 5. Optical scan curtain, gantry beam, and front shoe (in front of plates)
  drawScannerBeamAndFront(ctx, scene.scanner);

  // 6. Atelier Ready seal & completion sweep
  drawReadySealAndSweep(ctx, scene.seal);
}
