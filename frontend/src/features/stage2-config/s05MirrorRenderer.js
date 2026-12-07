import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  SHEET_LENGTH,
  buildMirrorGeometry,
  buildPaperRibbonMesh,
  buildPassageWaves,
  computeDynamicYaw,
  normalizeArtworkVersions,
} from './s05MirrorGeometry.js';

const BAR_TONES = Object.freeze({
  inkStrong: [29, 24, 19, 0.44],
  ink: [29, 24, 19, 0.31],
  inkSoft: [29, 24, 19, 0.22],
});

function barFillStyle(tone, diffuse = 0.6) {
  const [r, g, b, baseAlpha] = BAR_TONES[tone] || BAR_TONES.ink;
  const litAlpha = baseAlpha * (0.84 + 0.16 * diffuse);
  return `rgba(${r}, ${g}, ${b}, ${litAlpha.toFixed(3)})`;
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
        ctx.lineWidth = 0.55;
        ctx.stroke();

        if (typeof ctx.arc === 'function') {
          const [q0, q1, q2, q3] = barSeg.quad;
          if (barSeg.capStart) {
            const cx = (q0.x + q3.x) * 0.5;
            const cy = (q0.y + q3.y) * 0.5;
            const r = Math.max(0.5, Math.hypot(q3.x - q0.x, q3.y - q0.y) * 0.5);
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.fill();
          }
          if (barSeg.capEnd) {
            const cx = (q1.x + q2.x) * 0.5;
            const cy = (q1.y + q2.y) * 0.5;
            const r = Math.max(0.5, Math.hypot(q2.x - q1.x, q2.y - q1.y) * 0.5);
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.fill();
          }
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

  // Layer 1: Warm studio light pool + directional cast shadow + contact shadow.
  drawStudioFloor(ctx, mirror);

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
}
