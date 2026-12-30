import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  SHEET_LENGTH,
  buildAstrolabeOrbitGeometry,
  buildDraftingFloorGeometry,
  buildMirrorGeometry,
  buildPaperRibbonMesh,
  buildPassageWaves,
  computeDynamicYaw,
  normalizeArtworkVersions,
} from './s05MirrorGeometry.js';

const BAR_TONES = Object.freeze({
  inkStrong: [29, 24, 19],
  ink: [45, 38, 31],
  inkSoft: [66, 57, 48],
});

function barFillStyle(tone, diffuse = 0.6) {
  const [r, g, b] = BAR_TONES[tone] || BAR_TONES.ink;
  const lift = Math.max(0, diffuse - 0.35) * 0.14;
  const lr = Math.min(255, Math.round(r + (235 - r) * lift));
  const lg = Math.min(255, Math.round(g + (226 - g) * lift));
  const lb = Math.min(255, Math.round(b + (210 - b) * lift));
  return `rgb(${lr}, ${lg}, ${lb})`;
}

function tracePoly(ctx, points) {
  if (!points.length) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i += 1) {
    ctx.lineTo(points[i].x, points[i].y);
  }
  ctx.closePath();
}

function mixPaperFill(diffuse, specular) {
  const baseR = 216 + (251 - 216) * diffuse;
  const baseG = 202 + (247 - 202) * diffuse;
  const baseB = 176 + (238 - 176) * diffuse;

  const specBoost = specular * 0.55;
  const r = Math.min(255, Math.round(baseR + (255 - baseR) * specBoost));
  const g = Math.min(253, Math.round(baseG + (253 - baseG) * specBoost));
  const b = Math.min(248, Math.round(baseB + (248 - baseB) * specBoost));
  return `rgb(${r}, ${g}, ${b})`;
}

function drawPaperRibbon(ctx, mesh) {
  const { slices, alpha = 1 } = mesh;
  if (!slices.length || alpha <= 0.005) return;

  ctx.save();
  ctx.globalAlpha = (ctx.globalAlpha ?? 1) * alpha;

  for (let i = 0; i < slices.length; i += 1) {
    const slice = slices[i];
    const diffuse = slice.diffuse ?? slice.shade;
    const fill = mixPaperFill(diffuse, slice.specular ?? 0);
    tracePoly(ctx, [slice.tl, slice.tr, slice.br, slice.bl]);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = fill;
    ctx.lineWidth = 0.7;
    ctx.stroke();

    const barQuads = slice.barQuads;
    if (barQuads?.length) {
      for (let b = 0; b < barQuads.length; b += 1) {
        const barSeg = barQuads[b];
        const barFill = barFillStyle(barSeg.tone, barSeg.diffuse ?? diffuse);
        tracePoly(ctx, barSeg.quad);
        ctx.fillStyle = barFill;
        ctx.fill();
        ctx.strokeStyle = barFill;
        ctx.lineWidth = 0.3;
        ctx.stroke();

        if (barSeg.capStart?.poly?.length) {
          tracePoly(ctx, barSeg.capStart.poly);
          ctx.fill();
        }
        if (barSeg.capEnd?.poly?.length) {
          tracePoly(ctx, barSeg.capEnd.poly);
          ctx.fill();
        }
      }
    }
  }

  // Lit top-edge crest highlight facing the upper-right key light.
  ctx.beginPath();
  ctx.moveTo(slices[0].tl.x, slices[0].tl.y);
  for (let i = 0; i < slices.length; i += 1) {
    ctx.lineTo(slices[i].tr.x, slices[i].tr.y);
  }
  ctx.strokeStyle = 'rgba(255, 252, 244, 0.72)';
  ctx.lineWidth = 1.4;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Crisp editorial perimeter outline so stacked sheets stay legible.
  ctx.beginPath();
  ctx.moveTo(slices[0].tl.x, slices[0].tl.y);
  for (let i = 0; i < slices.length; i += 1) {
    ctx.lineTo(slices[i].tr.x, slices[i].tr.y);
  }
  const last = slices[slices.length - 1];
  ctx.lineTo(last.br.x, last.br.y);
  for (let i = slices.length - 1; i >= 0; i -= 1) {
    ctx.lineTo(slices[i].bl.x, slices[i].bl.y);
  }
  ctx.closePath();
  ctx.strokeStyle = 'rgba(111, 104, 91, 0.34)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  ctx.restore();
}

function slitColors({ generationMode, paused, complete }) {
  if (paused) {
    return {
      core: 'rgba(143, 46, 34, 0.80)',
      glow: 'rgba(143, 46, 34, 0.24)',
    };
  }
  if (complete) {
    return {
      core: 'rgba(42, 94, 75, 0.72)',
      glow: 'rgba(42, 94, 75, 0.18)',
    };
  }
  if (generationMode === 'shuffle_only') {
    return {
      core: 'rgba(170, 102, 39, 0.82)',
      glow: 'rgba(170, 102, 39, 0.24)',
    };
  }
  return {
    core: 'rgba(48, 76, 157, 0.86)',
    glow: 'rgba(48, 76, 157, 0.25)',
  };
}

function drawStudioFloor(ctx, mirror) {
  const { lightPool, contactShadow, castShadow } = mirror;

  ctx.save();
  const poolR = Math.max(lightPool.rx, lightPool.ry);
  const poolGrad = ctx.createRadialGradient(lightPool.x, lightPool.y, 4, lightPool.x, lightPool.y, poolR);
  poolGrad.addColorStop(0, 'rgba(255, 250, 236, 0.78)');
  poolGrad.addColorStop(0.55, 'rgba(255, 248, 228, 0.32)');
  poolGrad.addColorStop(1, 'rgba(255, 248, 228, 0)');
  ctx.fillStyle = poolGrad;
  ctx.beginPath();
  ctx.ellipse(lightPool.x, lightPool.y, lightPool.rx, lightPool.ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  tracePoly(ctx, castShadow);
  const midX = mirror.slit.mid.x;
  const footY = mirror.outerQuad[2].y;
  const castGrad = ctx.createLinearGradient(midX + 60, footY, midX - 240, footY);
  castGrad.addColorStop(0, 'rgba(54, 36, 22, 0.16)');
  castGrad.addColorStop(0.58, 'rgba(54, 36, 22, 0.08)');
  castGrad.addColorStop(1, 'rgba(54, 36, 22, 0)');
  ctx.fillStyle = castGrad;
  ctx.fill();
  ctx.restore();

  ctx.save();
  const contactGrad = ctx.createRadialGradient(
    contactShadow.x,
    contactShadow.y,
    2,
    contactShadow.x,
    contactShadow.y,
    contactShadow.rx,
  );
  contactGrad.addColorStop(0, 'rgba(44, 27, 14, 0.28)');
  contactGrad.addColorStop(0.65, 'rgba(44, 27, 14, 0.10)');
  contactGrad.addColorStop(1, 'rgba(44, 27, 14, 0)');
  ctx.fillStyle = contactGrad;
  ctx.beginPath();
  ctx.ellipse(contactShadow.x, contactShadow.y, contactShadow.rx, contactShadow.ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawDraftingFloorRings(ctx, floorGeo) {
  if (!floorGeo) return;
  const { rings = [], axes = [] } = floorGeo;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let i = 0; i < axes.length; i += 1) {
    const axis = axes[i];
    ctx.beginPath();
    ctx.moveTo(axis.from.x, axis.from.y);
    ctx.lineTo(axis.to.x, axis.to.y);
    ctx.strokeStyle = 'rgba(140, 88, 40, 0.14)';
    ctx.lineWidth = 1;
    if (typeof ctx.setLineDash === 'function') {
      ctx.setLineDash([4, 5]);
    }
    ctx.stroke();
  }

  for (let r = 0; r < rings.length; r += 1) {
    const ring = rings[r];
    if (!ring?.points?.length) continue;
    ctx.beginPath();
    ctx.moveTo(ring.points[0].x, ring.points[0].y);
    for (let i = 1; i < ring.points.length; i += 1) {
      ctx.lineTo(ring.points[i].x, ring.points[i].y);
    }
    ctx.closePath();
    ctx.strokeStyle = r === 0 ? 'rgba(140, 88, 40, 0.22)' : 'rgba(140, 88, 40, 0.14)';
    ctx.lineWidth = r === 0 ? 1.1 : 0.9;
    if (typeof ctx.setLineDash === 'function') {
      ctx.setLineDash(r === 0 ? [] : [5, 6]);
    }
    ctx.stroke();
  }

  if (typeof ctx.setLineDash === 'function') {
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function mixBrassFill(diffuse, specular) {
  // Brushed brass palette interpolating across #5e4835 -> #c8b69b -> #f4e3c0 specular lift.
  const baseR = 94 + (200 - 94) * diffuse;
  const baseG = 72 + (182 - 72) * diffuse;
  const baseB = 53 + (155 - 53) * diffuse;

  const specBoost = specular * 0.65;
  const r = Math.min(255, Math.round(baseR + (244 - baseR) * specBoost));
  const g = Math.min(255, Math.round(baseG + (227 - baseG) * specBoost));
  const b = Math.min(255, Math.round(baseB + (192 - baseB) * specBoost));
  return `rgb(${r}, ${g}, ${b})`;
}

function medallionAccentStroke({ generationMode, paused, complete }) {
  if (paused) return 'rgba(175, 73, 58, 0.85)';
  if (complete) return 'rgba(37, 92, 59, 0.82)';
  if (generationMode === 'shuffle_only') return 'rgba(140, 88, 40, 0.86)';
  return 'rgba(48, 76, 157, 0.82)';
}

function drawAstrolabeHalf(ctx, astrolabe, half, { generationMode, paused, complete }) {
  if (!astrolabe) return;
  const isBack = half === 'back';
  const meridians = isBack ? astrolabe.backMeridian : astrolabe.frontMeridian;
  const segments = isBack ? astrolabe.backSegments : astrolabe.frontSegments;
  const ticks = isBack ? astrolabe.backTicks : astrolabe.frontTicks;
  const medallions = isBack ? astrolabe.backMedallions : astrolabe.frontMedallions;
  const halfAlpha = isBack ? 0.82 : 0.96;

  ctx.save();
  ctx.globalAlpha = (ctx.globalAlpha ?? 1) * halfAlpha;

  // Counter-rotating hairline meridian ring.
  if (meridians?.length) {
    ctx.save();
    if (typeof ctx.setLineDash === 'function') {
      ctx.setLineDash([4, 4]);
    }
    ctx.strokeStyle = isBack ? 'rgba(140, 88, 40, 0.24)' : 'rgba(140, 88, 40, 0.36)';
    ctx.lineWidth = 1;
    ctx.lineCap = 'round';
    for (let i = 0; i < meridians.length; i += 1) {
      const seg = meridians[i];
      ctx.beginPath();
      ctx.moveTo(seg.from.x, seg.from.y);
      ctx.lineTo(seg.to.x, seg.to.y);
      ctx.stroke();
    }
    if (typeof ctx.setLineDash === 'function') {
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  // Primary chamfered brass astrolabe band.
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    const fill = mixBrassFill(seg.diffuse, seg.specular);
    tracePoly(ctx, seg.quad);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = fill;
    ctx.lineWidth = 0.65;
    ctx.stroke();

    // Fine chamfered highlight on outer arc edge.
    ctx.beginPath();
    ctx.moveTo(seg.quad[1].x, seg.quad[1].y);
    ctx.lineTo(seg.quad[2].x, seg.quad[2].y);
    ctx.strokeStyle = seg.specular > 0.35
      ? 'rgba(255, 248, 232, 0.72)'
      : 'rgba(61, 41, 26, 0.28)';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Inner bevel hairline.
    ctx.beginPath();
    ctx.moveTo(seg.quad[0].x, seg.quad[0].y);
    ctx.lineTo(seg.quad[3].x, seg.quad[3].y);
    ctx.strokeStyle = 'rgba(61, 41, 26, 0.24)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }

  // Degree tick marks along primary band.
  if (ticks?.length) {
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < ticks.length; i += 1) {
      const tick = ticks[i];
      ctx.beginPath();
      ctx.moveTo(tick.from.x, tick.from.y);
      ctx.lineTo(tick.to.x, tick.to.y);
      ctx.strokeStyle = tick.major ? 'rgba(61, 41, 26, 0.56)' : 'rgba(94, 72, 53, 0.36)';
      ctx.lineWidth = tick.major ? 1.35 : 0.85;
      ctx.stroke();
    }
    ctx.restore();
  }

  // Orbiting algebra calibration medallions.
  const rimAccent = medallionAccentStroke({ generationMode, paused, complete });
  for (let i = 0; i < medallions.length; i += 1) {
    const med = medallions[i];
    const radius = Math.max(10, Math.min(15, 12.2 * (med.perspective || 1)));
    ctx.save();
    ctx.globalAlpha = (ctx.globalAlpha ?? 1) * (med.alpha ?? 1);

    // Subtle drop contact shadow underneath badge.
    ctx.beginPath();
    ctx.arc(med.x + 1, med.y + 1.5, radius + 1.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(42, 28, 18, 0.14)';
    ctx.fill();

    // Paper & brass disk fill.
    ctx.beginPath();
    ctx.arc(med.x, med.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = med.diffuse > 0.55 ? '#fffdf8' : '#f5ecdc';
    ctx.fill();
    ctx.strokeStyle = '#8c5828';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Inner status-tinted hairline rim.
    ctx.beginPath();
    ctx.arc(med.x, med.y, Math.max(4, radius - 2.6), 0, Math.PI * 2);
    ctx.strokeStyle = rimAccent;
    ctx.lineWidth = 0.85;
    ctx.stroke();

    if (typeof ctx.fillText === 'function') {
      const fontSize = med.symbol.length > 2
        ? Math.round(radius * 0.72)
        : Math.round(radius * 0.92);
      ctx.font = `600 ${fontSize}px 'Plus Jakarta Sans', 'Segoe UI', system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#3d291a';
      ctx.fillText(med.symbol, med.x, med.y + 0.5);
    }

    ctx.restore();
  }

  ctx.restore();
}

function drawMirrorAssembly(
  ctx,
  mirror,
  incomingMeshes,
  { phase, yawRad, slitIntensity, generationMode, paused, complete },
) {
  const [oTL, oTR, oBR] = mirror.outerQuad;
  const [iTL, iTR, iBR, iBL] = mirror.innerQuad;
  const yawShift = Math.sin(yawRad) * 0.06;

  // 3a. 5-stop brushed champagne-bronze side bevel.
  tracePoly(ctx, mirror.rightBevelQuad);
  const sideGrad = ctx.createLinearGradient(oTR.x, oTR.y, mirror.rightBevelQuad[1].x, oBR.y);
  sideGrad.addColorStop(0, '#523e2c');
  sideGrad.addColorStop(0.28, '#8a6e54');
  sideGrad.addColorStop(Math.min(0.68, Math.max(0.45, 0.56 + yawShift)), '#e8d4a6');
  sideGrad.addColorStop(0.84, '#b89b78');
  sideGrad.addColorStop(1, '#4c3827');
  ctx.fillStyle = sideGrad;
  ctx.fill();

  tracePoly(ctx, mirror.topBevelQuad);
  ctx.fillStyle = '#d4be9e';
  ctx.fill();

  // 3b. Outer brushed metallic bezel.
  tracePoly(ctx, mirror.outerQuad);
  const frameGrad = ctx.createLinearGradient(oTL.x, oTL.y, oBR.x, oBR.y);
  frameGrad.addColorStop(0, '#c8b69b');
  frameGrad.addColorStop(0.28, '#8e7358');
  frameGrad.addColorStop(Math.min(0.66, Math.max(0.44, 0.54 - yawShift)), '#f4e3c0');
  frameGrad.addColorStop(0.80, '#a6896b');
  frameGrad.addColorStop(1, '#5e4835');
  ctx.fillStyle = frameGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(44, 29, 17, 0.48)';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // 3c. Inner glass surface + reflection + diagonal sheen + reactive passage slit.
  ctx.save();
  tracePoly(ctx, mirror.innerQuad);
  ctx.clip();

  const glassGrad = ctx.createLinearGradient(iTL.x, iTL.y, iBR.x, iBR.y);
  glassGrad.addColorStop(0, '#e3dccb');
  glassGrad.addColorStop(0.45, '#b8ac98');
  glassGrad.addColorStop(1, '#857968');
  ctx.fillStyle = glassGrad;
  ctx.fillRect(
    Math.min(iTL.x, iBL.x) - 4,
    Math.min(iTL.y, iTR.y) - 4,
    Math.abs(iTR.x - iBL.x) + 16,
    Math.abs(iBL.y - iTL.y) + 16,
  );

  for (let i = 0; i < incomingMeshes.length; i += 1) {
    const incomingMesh = incomingMeshes[i];
    if (!incomingMesh?.slices?.length) continue;
    ctx.save();
    ctx.globalAlpha = 0.18 * (incomingMesh.alpha ?? 1);
    ctx.translate(mirror.slit.mid.x, mirror.slit.mid.y + 8);
    ctx.scale(0.88, -0.52);
    ctx.translate(-mirror.slit.mid.x, -mirror.slit.mid.y);
    drawPaperRibbon(ctx, incomingMesh);
    ctx.restore();
  }

  const sheenCycle = paused ? 0.35 : (phase * 0.5 + 0.25 + yawShift) % 1;
  const glassLeft = Math.min(iTL.x, iBL.x);
  const glassRight = Math.max(iTR.x, iBR.x);
  const glassTop = Math.min(iTL.y, iTR.y);
  const glassBottom = Math.max(iBL.y, iBR.y);
  const sweepX = glassLeft + (glassRight - glassLeft) * (sheenCycle * 1.5 - 0.25);
  const sheenGrad = ctx.createLinearGradient(sweepX - 58, glassTop, sweepX + 64, glassBottom);
  sheenGrad.addColorStop(0, 'rgba(255, 251, 242, 0)');
  sheenGrad.addColorStop(0.5, 'rgba(255, 251, 242, 0.28)');
  sheenGrad.addColorStop(1, 'rgba(255, 251, 242, 0)');
  ctx.fillStyle = sheenGrad;
  ctx.fillRect(glassLeft - 8, glassTop - 8, glassRight - glassLeft + 16, glassBottom - glassTop + 16);

  // Reactive refraction slit glow that intensifies whenever a sheet actively passes through x=0.
  const slitTone = slitColors({ generationMode, paused, complete });
  const slitFromX = (iTL.x + iBL.x) * 0.5;
  const slitFromY = (iTL.y + iBL.y) * 0.5;
  const slitToX = (iTR.x + iBR.x) * 0.5;
  const slitToY = (iTR.y + iBR.y) * 0.5;
  const slitLevel = paused || complete ? Math.max(0.45, slitIntensity) : slitIntensity;

  ctx.save();
  ctx.globalAlpha = 0.28 + 0.72 * slitLevel;
  ctx.beginPath();
  ctx.moveTo(slitFromX, slitFromY);
  ctx.lineTo(slitToX, slitToY);
  ctx.strokeStyle = slitTone.glow;
  ctx.lineWidth = 8 + 10 * slitLevel;
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(slitFromX, slitFromY);
  ctx.lineTo(slitToX, slitToY);
  ctx.strokeStyle = slitTone.core;
  ctx.lineWidth = 1.6 + 1.6 * slitLevel;
  ctx.stroke();
  ctx.restore();

  ctx.restore();

  tracePoly(ctx, mirror.innerQuad);
  ctx.strokeStyle = 'rgba(44, 29, 17, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.save();
  ctx.strokeStyle = 'rgba(255, 246, 226, 0.85)';
  ctx.lineWidth = 2.1;
  ctx.lineCap = 'round';
  for (let i = 0; i < mirror.litRimEdges.length; i += 1) {
    const [pA, pB] = mirror.litRimEdges[i];
    ctx.beginPath();
    ctx.moveTo(pA.x, pA.y);
    ctx.lineTo(pB.x, pB.y);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Render the 3D-projected finite-passage Paper Atelier scene onto a 960×540 logical 2D canvas.
 */
export function renderS05MirrorScene(
  ctx,
  {
    width = LOGICAL_WIDTH,
    height = LOGICAL_HEIGHT,
    phase = 0,
    numVersions = 3,
    generationMode = 'ai_generation',
    paused = false,
    complete = false,
  } = {},
) {
  if (!ctx) return;
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const safeVersions = normalizeArtworkVersions(numVersions);
  const yawRad = computeDynamicYaw(phase, { paused, complete });

  ctx.clearRect(0, 0, safeW, safeH);

  const mirror = buildMirrorGeometry(safeW, safeH, yawRad);
  const floorGeo = buildDraftingFloorGeometry(safeW, safeH, yawRad);
  const astrolabe = buildAstrolabeOrbitGeometry({
    width: safeW,
    height: safeH,
    yawRad,
    phase,
    paused,
    complete,
  });
  const { waves, slitIntensity } = buildPassageWaves(phase, { complete });

  const incomingMeshes = [];
  const outgoingMeshes = [];

  for (let w = 0; w < waves.length; w += 1) {
    const wave = waves[w];
    if (wave.alpha <= 0.005) continue;

    if (wave.tailS < 0) {
      const inMesh = buildPaperRibbonMesh({
        side: 'in',
        index: 0,
        total: safeVersions,
        phase,
        generationMode,
        complete,
        width: safeW,
        height: safeH,
        yawRad,
        sStart: wave.tailS,
        sEnd: Math.min(0, wave.headS),
        sheetTailS: wave.tailS,
        sheetLength: SHEET_LENGTH,
        alpha: wave.alpha,
      });
      if (inMesh.slices.length > 0) incomingMeshes.push(inMesh);
    }

    if (wave.headS > 0) {
      for (let index = 0; index < safeVersions; index += 1) {
        const outMesh = buildPaperRibbonMesh({
          side: 'out',
          index,
          total: safeVersions,
          phase,
          generationMode,
          complete,
          width: safeW,
          height: safeH,
          yawRad,
          sStart: Math.max(0, wave.tailS),
          sEnd: wave.headS,
          sheetTailS: wave.tailS,
          sheetLength: SHEET_LENGTH,
          alpha: wave.alpha,
        });
        if (outMesh.slices.length > 0) outgoingMeshes.push(outMesh);
      }
    }
  }

  outgoingMeshes.sort((a, b) => b.avgDepth - a.avgDepth);
  incomingMeshes.sort((a, b) => b.avgDepth - a.avgDepth);

  // Layer 1: Warm studio light pool + directional cast shadow + contact shadow + 3D floor compass rings.
  drawStudioFloor(ctx, mirror);
  drawDraftingFloorRings(ctx, floorGeo);

  // Layer 1.5: Back half of 3D Brass Astrolabe orbit (x >= 0, behind mirror plane).
  drawAstrolabeHalf(ctx, astrolabe, 'back', { generationMode, paused, complete });

  // Layer 2: Outgoing 1..N finite sheets curling outward behind the mirror (x >= 0).
  for (let i = 0; i < outgoingMeshes.length; i += 1) {
    drawPaperRibbon(ctx, outgoingMeshes[i]);
  }

  // Layer 3: Standing mirror + metallic specular wrap + rim light + reactive passage slit.
  drawMirrorAssembly(ctx, mirror, incomingMeshes, {
    phase,
    yawRad,
    slitIntensity,
    generationMode,
    paused,
    complete,
  });

  // Layer 4: Incoming finite source sheet(s) curling into the mirror from the left (x <= 0).
  for (let i = 0; i < incomingMeshes.length; i += 1) {
    drawPaperRibbon(ctx, incomingMeshes[i]);
  }

  // Layer 4.5: Front half of 3D Brass Astrolabe orbit (x < 0, crossing in front of mirror & incoming ribbon).
  drawAstrolabeHalf(ctx, astrolabe, 'front', { generationMode, paused, complete });
}
