/**
 * Pure 3D-projected geometry & lighting helpers for S05 ("Mirror Ribbon Portal").
 * Implements finite-length paper passage: a source sheet curls into the mirror plane (x=0),
 * triggers a reactive slit glow while intersecting x=0, and spawns N (1..4) variant sheets
 * that curl outward from the mirror, detach cleanly at the trailing edge, and glide off.
 */

export const LOGICAL_WIDTH = 960;
export const LOGICAL_HEIGHT = 540;

export const ASTROLABE_SYMBOLS = Object.freeze(['∑', 'f(x)', 'Δ', 'α', 'x²', '≡']);

export const SHEET_LENGTH = 1.28;
export const PASSAGE_START_S = -2.15;
export const PASSAGE_END_S = 2.45;
// Phase where one wave actively straddles x=0 (tail curling in on left, N heads curling out on right).
export const SHOWCASE_PASSAGE_PHASE = 0.475;

const BASE_YAW = (26 * Math.PI) / 180;
const YAW_SWAY_RAD = (3.5 * Math.PI) / 180;
const CAMERA_PITCH_RAD = (11 * Math.PI) / 180;
const CAMERA_DISTANCE = 6.2;
const MIRROR_CENTER_Y = -0.02;

function normalizeVec3(v) {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return Object.freeze({ x: v.x / len, y: v.y / len, z: v.z / len });
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1), 0, 1);
  return t * t * (3 - 2 * t);
}

// Fixed upper-right-front studio key light (mirrored from Speaking Assistant hero_mic.js).
export const KEY_LIGHT = normalizeVec3({ x: 0.62, y: 0.55, z: 0.56 });
const VIEW_DIR = Object.freeze({ x: 0, y: 0, z: 1 });
const HALF_VEC = normalizeVec3({
  x: KEY_LIGHT.x + VIEW_DIR.x,
  y: KEY_LIGHT.y + VIEW_DIR.y,
  z: KEY_LIGHT.z + VIEW_DIR.z,
});

export const MIRROR_DIMENSIONS = Object.freeze({
  halfDepthZ: 0.86,
  topY: 1.06,
  bottomY: -1.04,
  frameRim: 0.085,
  bevelThicknessX: 0.075,
  ribbonHalfWidthZ: 0.52,
  incomingStartX: -1.56,
  outgoingEndX: 1.60,
});

const OUTGOING_SPREAD_OFFSETS = Object.freeze({
  1: [0],
  2: [-0.46, 0.46],
  3: [-0.68, 0, 0.68],
  4: [-0.78, -0.26, 0.26, 0.78],
});

const LINE_US = Object.freeze([0.10, 0.20, 0.30, 0.40, 0.50, 0.60, 0.70, 0.80, 0.90]);
const LINE_HALF_THICK_U = 0.015;
const LINE_START_V = -0.80;
const BAR_V_STEPS = 3;
const CAP_ARC_STEPS = 5;
const LINE_TONES = Object.freeze([
  'inkStrong',
  'ink',
  'ink',
  'inkSoft',
  'inkStrong',
  'ink',
  'inkSoft',
  'inkStrong',
  'ink',
]);

const INCOMING_LINE_ENDS_V = Object.freeze([0.78, 0.64, 0.44, 0.74, 0.58, 0.80, 0.38, 0.76, 0.52]);

const INCOMING_BARS = Object.freeze(
  LINE_US.map((u, lineIdx) => ({
    id: `bar-${lineIdx + 1}`,
    u,
    v0: LINE_START_V,
    v1: INCOMING_LINE_ENDS_V[lineIdx],
    tone: LINE_TONES[lineIdx],
  })),
);

const AI_LINE_ENDS_V = Object.freeze([
  [0.76, 0.60, 0.40, 0.78, 0.68, 0.46, 0.74, 0.64, 0.50],
  [0.66, 0.80, 0.48, 0.62, 0.76, 0.38, 0.70, 0.78, 0.44],
  [0.80, 0.54, 0.72, 0.42, 0.66, 0.78, 0.46, 0.60, 0.36],
  [0.64, 0.76, 0.44, 0.80, 0.52, 0.70, 0.76, 0.40, 0.58],
]);

const SHUFFLE_LINE_ENDS_V = Object.freeze([
  [0.72, 0.48, 0.78, 0.60, 0.38, 0.74, 0.66, 0.80, 0.46],
  [0.60, 0.76, 0.40, 0.70, 0.80, 0.50, 0.64, 0.42, 0.72],
  [0.76, 0.64, 0.46, 0.78, 0.54, 0.40, 0.72, 0.68, 0.52],
  [0.66, 0.80, 0.56, 0.44, 0.74, 0.62, 0.38, 0.76, 0.50],
]);

/**
 * Clamp version count for S05 artwork to 1..4, defaulting to 3 when unknown.
 */
export function normalizeArtworkVersions(numVersions) {
  const parsed = Number(numVersions);
  if (!Number.isFinite(parsed) || parsed < 1) return 3;
  return Math.min(4, Math.max(1, Math.round(parsed)));
}

/**
 * Compute smooth periodic 3D yaw around the vertical axis so the fixed world light
 * shifts highlights naturally across the mirror bezel and curling paper crests.
 */
export function computeDynamicYaw(phase = 0, { paused = false, complete = false } = {}) {
  if (paused || complete) return BASE_YAW;
  return BASE_YAW + Math.sin(phase * Math.PI * 2) * YAW_SWAY_RAD;
}

/**
 * Build finite-length overlapping passage waves and mirror slit illumination intensity.
 * Each wave moves cleanly from PASSAGE_START_S to PASSAGE_END_S with constant length SHEET_LENGTH.
 */
export function buildPassageWaves(phase = 0, { complete = false } = {}) {
  if (complete) {
    const headS = 1.62;
    const tailS = headS - SHEET_LENGTH;
    return {
      waves: [{ id: 'settled', waveIndex: 0, headS, tailS, alpha: 1, crossingIntensity: 0 }],
      slitIntensity: 0.24,
    };
  }

  const p0 = ((Number(phase) || 0) % 1 + 1) % 1;
  const totalTravel = PASSAGE_END_S - PASSAGE_START_S + SHEET_LENGTH;
  const wavePhases = [p0, (p0 + 0.5) % 1];

  let maxCrossing = 0;
  const waves = wavePhases.map((p, waveIndex) => {
    const headS = PASSAGE_START_S + p * totalTravel;
    const tailS = headS - SHEET_LENGTH;
    const fadeIn = smoothstep(PASSAGE_START_S, PASSAGE_START_S + 0.8, headS);
    const fadeOut = 1 - smoothstep(PASSAGE_END_S - 1.35, PASSAGE_END_S, tailS);
    const alpha = clamp(fadeIn * fadeOut, 0, 1);

    let crossingIntensity = 0;
    if (tailS < 0 && headS > 0) {
      const progress = clamp(headS / SHEET_LENGTH, 0, 1);
      crossingIntensity = Math.sin(progress * Math.PI);
    }
    if (crossingIntensity > maxCrossing) maxCrossing = crossingIntensity;

    return {
      id: `wave-${waveIndex}`,
      waveIndex,
      headS,
      tailS,
      alpha,
      crossingIntensity,
    };
  });

  return {
    waves,
    slitIntensity: Math.max(0.18, maxCrossing),
  };
}

function rotatePointToCamera(point, yawRad = BASE_YAW) {
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);
  const xCam = point.x * cosY + point.z * sinY;
  const zYaw = -point.x * sinY + point.z * cosY;

  const cosP = Math.cos(CAMERA_PITCH_RAD);
  const sinP = Math.sin(CAMERA_PITCH_RAD);
  const yCam = (point.y - MIRROR_CENTER_Y) * cosP - zYaw * sinP;
  const zFinal = (point.y - MIRROR_CENTER_Y) * sinP + zYaw * cosP;

  return { xCam, yCam, zFinal };
}

function rotateNormalToCamera(normal, yawRad = BASE_YAW) {
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);
  const nx1 = normal.x * cosY + normal.z * sinY;
  const nz1 = -normal.x * sinY + normal.z * cosY;

  const cosP = Math.cos(CAMERA_PITCH_RAD);
  const sinP = Math.sin(CAMERA_PITCH_RAD);
  const ny2 = normal.y * cosP - nz1 * sinP;
  const nz2 = normal.y * sinP + nz1 * cosP;

  return normalizeVec3({ x: nx1, y: ny2, z: nz2 });
}

/**
 * Project a right-handed 3D point onto 2D stage coordinates.
 * At x=0 the mirror glass sits in the Y-Z plane facing front-left toward the viewer.
 */
export function project3D(
  point,
  width = LOGICAL_WIDTH,
  height = LOGICAL_HEIGHT,
  yawRad = BASE_YAW,
) {
  const safeW = Math.max(1, Number(width) || LOGICAL_WIDTH);
  const safeH = Math.max(1, Number(height) || LOGICAL_HEIGHT);
  const { xCam, yCam, zFinal } = rotatePointToCamera(point, yawRad);

  const denom = Math.max(0.6, CAMERA_DISTANCE - zFinal);
  const perspective = CAMERA_DISTANCE / denom;
  const focalScale = Math.min(safeW / 3.9, safeH / 2.55);

  return {
    x: safeW * 0.495 + xCam * perspective * focalScale,
    y: safeH * 0.495 - yCam * perspective * focalScale,
    depth: denom,
    perspective,
  };
}

/**
 * Projected 2D coordinates and studio floor lighting anchors for the central mirror.
 */
export function buildMirrorGeometry(
  width = LOGICAL_WIDTH,
  height = LOGICAL_HEIGHT,
  yawRad = BASE_YAW,
) {
  const safeW = Math.max(1, Number(width) || LOGICAL_WIDTH);
  const safeH = Math.max(1, Number(height) || LOGICAL_HEIGHT);
  const { halfDepthZ, topY, bottomY, frameRim, bevelThicknessX } = MIRROR_DIMENSIONS;

  const outerTL = project3D({ x: 0, y: topY, z: -halfDepthZ }, safeW, safeH, yawRad);
  const outerTR = project3D({ x: 0, y: topY, z: halfDepthZ }, safeW, safeH, yawRad);
  const outerBR = project3D({ x: 0, y: bottomY, z: halfDepthZ }, safeW, safeH, yawRad);
  const outerBL = project3D({ x: 0, y: bottomY, z: -halfDepthZ }, safeW, safeH, yawRad);

  const depthTopBack = project3D({ x: bevelThicknessX, y: topY, z: -halfDepthZ }, safeW, safeH, yawRad);
  const depthTopFront = project3D({ x: bevelThicknessX, y: topY, z: halfDepthZ }, safeW, safeH, yawRad);
  const depthBotFront = project3D({ x: bevelThicknessX, y: bottomY, z: halfDepthZ }, safeW, safeH, yawRad);

  const innerZ = halfDepthZ - frameRim;
  const innerTop = topY - frameRim;
  const innerBottom = bottomY + frameRim;

  const innerTL = project3D({ x: 0, y: innerTop, z: -innerZ }, safeW, safeH, yawRad);
  const innerTR = project3D({ x: 0, y: innerTop, z: innerZ }, safeW, safeH, yawRad);
  const innerBR = project3D({ x: 0, y: innerBottom, z: innerZ }, safeW, safeH, yawRad);
  const innerBL = project3D({ x: 0, y: innerBottom, z: -innerZ }, safeW, safeH, yawRad);

  const slitTop = project3D({ x: 0, y: 0.48, z: -innerZ * 0.72 }, safeW, safeH, yawRad);
  const slitMid = project3D({ x: 0, y: 0, z: 0 }, safeW, safeH, yawRad);
  const slitBot = project3D({ x: 0, y: -0.48, z: innerZ * 0.72 }, safeW, safeH, yawRad);

  const floorY = bottomY - 0.04;
  const lightPoolCenter = project3D({ x: 0.55, y: floorY, z: 0.25 }, safeW, safeH, yawRad);
  const lightPool = {
    x: lightPoolCenter.x,
    y: lightPoolCenter.y,
    rx: safeW * 0.25,
    ry: safeH * 0.095,
  };

  const contactLeft = project3D({ x: -0.08, y: floorY, z: -halfDepthZ * 1.05 }, safeW, safeH, yawRad);
  const contactRight = project3D({ x: 0.14, y: floorY, z: halfDepthZ * 1.05 }, safeW, safeH, yawRad);
  const contactShadow = {
    x: (contactLeft.x + contactRight.x) * 0.5,
    y: (contactLeft.y + contactRight.y) * 0.5 + 2,
    rx: Math.max(40, Math.hypot(contactRight.x - contactLeft.x, contactRight.y - contactLeft.y) * 0.62),
    ry: safeH * 0.028,
  };

  const shadowPoly = [
    project3D({ x: -1.86, y: floorY, z: -0.92 }, safeW, safeH, yawRad),
    project3D({ x: 0.14, y: floorY, z: -0.98 }, safeW, safeH, yawRad),
    project3D({ x: 1.48, y: floorY, z: -0.42 }, safeW, safeH, yawRad),
    project3D({ x: 1.38, y: floorY, z: 0.74 }, safeW, safeH, yawRad),
    project3D({ x: -0.04, y: floorY, z: 1.02 }, safeW, safeH, yawRad),
    project3D({ x: -1.74, y: floorY, z: 0.58 }, safeW, safeH, yawRad),
  ];

  const litRimEdges = [
    [outerTL, outerTR],
    [outerTR, depthTopFront],
    [depthTopFront, depthBotFront],
  ];

  return {
    outerQuad: [outerTL, outerTR, outerBR, outerBL],
    innerQuad: [innerTL, innerTR, innerBR, innerBL],
    rightBevelQuad: [outerTR, depthTopFront, depthBotFront, outerBR],
    topBevelQuad: [outerTL, depthTopBack, depthTopFront, outerTR],
    slit: { top: slitTop, mid: slitMid, bot: slitBot },
    lightPool,
    contactShadow,
    castShadow: shadowPoly,
    shadowPoly,
    litRimEdges,
  };
}

/**
 * Project concentric brass compass rings and orthogonal drafting axes lying on the studio floor plane.
 */
export function buildDraftingFloorGeometry(
  width = LOGICAL_WIDTH,
  height = LOGICAL_HEIGHT,
  yawRad = BASE_YAW,
) {
  const safeW = Math.max(1, Number(width) || LOGICAL_WIDTH);
  const safeH = Math.max(1, Number(height) || LOGICAL_HEIGHT);
  const floorY = MIRROR_DIMENSIONS.bottomY - 0.04;
  const segments = 48;
  const radii = [1.06, 1.54];

  const rings = radii.map((radius) => {
    const points = [];
    for (let i = 0; i <= segments; i += 1) {
      const theta = (i / segments) * Math.PI * 2;
      points.push(
        project3D(
          {
            x: Math.cos(theta) * radius,
            y: floorY,
            z: Math.sin(theta) * radius,
          },
          safeW,
          safeH,
          yawRad,
        ),
      );
    }
    return { radius, points };
  });

  const axes = [
    {
      id: 'x',
      from: project3D({ x: -1.72, y: floorY, z: 0 }, safeW, safeH, yawRad),
      to: project3D({ x: 1.72, y: floorY, z: 0 }, safeW, safeH, yawRad),
    },
    {
      id: 'z',
      from: project3D({ x: 0, y: floorY, z: -1.72 }, safeW, safeH, yawRad),
      to: project3D({ x: 0, y: floorY, z: 1.72 }, safeW, safeH, yawRad),
    },
  ];

  return { rings, axes };
}

function evalRingPoint(radius, angle, tiltX, tiltZ, centerY = 0.02) {
  const x0 = radius * Math.cos(angle);
  const z0 = radius * Math.sin(angle);

  const cosTX = Math.cos(tiltX);
  const sinTX = Math.sin(tiltX);
  const y1 = -z0 * sinTX;
  const z1 = z0 * cosTX;

  const cosTZ = Math.cos(tiltZ);
  const sinTZ = Math.sin(tiltZ);
  const x2 = x0 * cosTZ - y1 * sinTZ;
  const y2 = x0 * sinTZ + y1 * cosTZ + centerY;

  return { x: x2, y: y2, z: z1 };
}

function computeRingFacetLighting({ angleMid, tiltX, tiltZ, yawRad }) {
  // Base plane normal (0, 1, 0) tilted by tiltX then tiltZ, blended with outward radial bevel normal.
  const radialX = Math.cos(angleMid);
  const radialZ = Math.sin(angleMid);
  const baseNormal = normalizeVec3({ x: radialX * 0.32, y: 0.9, z: radialZ * 0.32 });

  const cosTX = Math.cos(tiltX);
  const sinTX = Math.sin(tiltX);
  const ny1 = baseNormal.y * cosTX - baseNormal.z * sinTX;
  const nz1 = baseNormal.y * sinTX + baseNormal.z * cosTX;

  const cosTZ = Math.cos(tiltZ);
  const sinTZ = Math.sin(tiltZ);
  const nx2 = baseNormal.x * cosTZ - ny1 * sinTZ;
  const ny2 = baseNormal.x * sinTZ + ny1 * cosTZ;

  const camNormal = rotateNormalToCamera(normalizeVec3({ x: nx2, y: ny2, z: nz1 }), yawRad);
  const ndl = camNormal.x * KEY_LIGHT.x + camNormal.y * KEY_LIGHT.y + camNormal.z * KEY_LIGHT.z;
  const diffuse = clamp(0.28 + 0.72 * Math.max(0, ndl), 0, 1);

  const ndh = Math.max(0, camNormal.x * HALF_VEC.x + camNormal.y * HALF_VEC.y + camNormal.z * HALF_VEC.z);
  const specular = clamp(Math.pow(ndh, 14), 0, 1);

  return { diffuse, specular };
}

/**
 * Build tilted 3D Brass Astrolabe / Calibration Ring geometry centered around the mirror (x=0),
 * cleanly partitioned into back (x >= 0) and front (x < 0) halves for depth-accurate occlusion.
 */
export function buildAstrolabeOrbitGeometry({
  width = LOGICAL_WIDTH,
  height = LOGICAL_HEIGHT,
  yawRad = BASE_YAW,
  phase = 0,
  paused = false,
  complete = false,
} = {}) {
  const safeW = Math.max(1, Number(width) || LOGICAL_WIDTH);
  const safeH = Math.max(1, Number(height) || LOGICAL_HEIGHT);
  const p0 = ((Number(phase) || 0) % 1 + 1) % 1;
  const orbitAngle = paused ? 0.35 : complete ? 0.5 : p0 * Math.PI * 2;

  const centerY = 0.02;
  const primaryTiltX = (22 * Math.PI) / 180;
  const primaryTiltZ = (-14 * Math.PI) / 180;
  const rInner = 1.33;
  const rOuter = 1.44;
  const segments = 64;

  const backSegments = [];
  const frontSegments = [];

  for (let i = 0; i < segments; i += 1) {
    const a0 = orbitAngle + (i / segments) * Math.PI * 2;
    const a1 = orbitAngle + ((i + 1) / segments) * Math.PI * 2;
    const aMid = (a0 + a1) * 0.5;

    const wIn0 = evalRingPoint(rInner, a0, primaryTiltX, primaryTiltZ, centerY);
    const wOut0 = evalRingPoint(rOuter, a0, primaryTiltX, primaryTiltZ, centerY);
    const wOut1 = evalRingPoint(rOuter, a1, primaryTiltX, primaryTiltZ, centerY);
    const wIn1 = evalRingPoint(rInner, a1, primaryTiltX, primaryTiltZ, centerY);

    const xMid = (wIn0.x + wOut0.x + wOut1.x + wIn1.x) * 0.25;
    const pIn0 = project3D(wIn0, safeW, safeH, yawRad);
    const pOut0 = project3D(wOut0, safeW, safeH, yawRad);
    const pOut1 = project3D(wOut1, safeW, safeH, yawRad);
    const pIn1 = project3D(wIn1, safeW, safeH, yawRad);
    const avgDepth = (pIn0.depth + pOut0.depth + pOut1.depth + pIn1.depth) * 0.25;
    const lighting = computeRingFacetLighting({
      angleMid: aMid,
      tiltX: primaryTiltX,
      tiltZ: primaryTiltZ,
      yawRad,
    });

    const seg = {
      quad: [pIn0, pOut0, pOut1, pIn1],
      xMid,
      avgDepth,
      diffuse: lighting.diffuse,
      specular: lighting.specular,
    };

    if (xMid >= 0) backSegments.push(seg);
    else frontSegments.push(seg);
  }

  backSegments.sort((a, b) => b.avgDepth - a.avgDepth);
  frontSegments.sort((a, b) => b.avgDepth - a.avgDepth);

  // Secondary counter-rotating hairline meridian ring.
  const meridianTiltX = (-16 * Math.PI) / 180;
  const meridianTiltZ = (18 * Math.PI) / 180;
  const rMeridian = 1.56;
  const backMeridian = [];
  const frontMeridian = [];

  for (let i = 0; i < segments; i += 1) {
    const a0 = -orbitAngle + (i / segments) * Math.PI * 2;
    const a1 = -orbitAngle + ((i + 1) / segments) * Math.PI * 2;
    const w0 = evalRingPoint(rMeridian, a0, meridianTiltX, meridianTiltZ, centerY);
    const w1 = evalRingPoint(rMeridian, a1, meridianTiltX, meridianTiltZ, centerY);
    const xMid = (w0.x + w1.x) * 0.5;
    const from = project3D(w0, safeW, safeH, yawRad);
    const to = project3D(w1, safeW, safeH, yawRad);
    const seg = {
      from,
      to,
      xMid,
      avgDepth: (from.depth + to.depth) * 0.5,
    };
    if (xMid >= 0) backMeridian.push(seg);
    else frontMeridian.push(seg);
  }

  // 36 degree tick marks (major every 30deg, minor every 10deg).
  const tickCount = 36;
  const backTicks = [];
  const frontTicks = [];
  for (let i = 0; i < tickCount; i += 1) {
    const major = i % 3 === 0;
    const angle = orbitAngle + (i / tickCount) * Math.PI * 2;
    const r0 = major ? rInner - 0.035 : rInner + 0.015;
    const r1 = major ? rOuter + 0.04 : rOuter - 0.015;
    const w0 = evalRingPoint(r0, angle, primaryTiltX, primaryTiltZ, centerY);
    const w1 = evalRingPoint(r1, angle, primaryTiltX, primaryTiltZ, centerY);
    const xMid = (w0.x + w1.x) * 0.5;
    const from = project3D(w0, safeW, safeH, yawRad);
    const to = project3D(w1, safeW, safeH, yawRad);
    const tick = {
      id: `astrolabe-tick-${i}`,
      major,
      xMid,
      avgDepth: (from.depth + to.depth) * 0.5,
      from,
      to,
    };
    if (xMid >= 0) backTicks.push(tick);
    else frontTicks.push(tick);
  }

  // 6 orbiting algebra calibration medallions along ring midline.
  const rMid = (rInner + rOuter) * 0.5;
  const backMedallions = [];
  const frontMedallions = [];

  for (let k = 0; k < ASTROLABE_SYMBOLS.length; k += 1) {
    const symbol = ASTROLABE_SYMBOLS[k];
    const angle = orbitAngle + (k * Math.PI) / 3;
    const worldPt = evalRingPoint(rMid, angle, primaryTiltX, primaryTiltZ, centerY);
    const projected = project3D(worldPt, safeW, safeH, yawRad);
    const lighting = computeRingFacetLighting({
      angleMid: angle,
      tiltX: primaryTiltX,
      tiltZ: primaryTiltZ,
      yawRad,
    });
    const side = worldPt.x >= 0 ? 'back' : 'front';
    const depthFade = clamp(1 - (projected.depth - 4.8) * 0.08, 0.72, 1);
    const medallion = {
      id: `medallion-${k}`,
      symbol,
      x: projected.x,
      y: projected.y,
      depth: projected.depth,
      perspective: projected.perspective,
      side,
      alpha: side === 'back' ? depthFade * 0.9 : depthFade,
      diffuse: lighting.diffuse,
    };
    if (side === 'back') backMedallions.push(medallion);
    else frontMedallions.push(medallion);
  }

  backMedallions.sort((a, b) => b.depth - a.depth);
  frontMedallions.sort((a, b) => b.depth - a.depth);

  return {
    orbitAngle,
    backSegments,
    frontSegments,
    backMeridian,
    frontMeridian,
    backTicks,
    frontTicks,
    backMedallions,
    frontMedallions,
  };
}

function buildStructuralBars(side, index, generationMode) {
  if (side === 'in') return INCOMING_BARS;

  const palette = generationMode === 'shuffle_only' ? SHUFFLE_LINE_ENDS_V : AI_LINE_ENDS_V;
  const ends = palette[index % palette.length];
  return LINE_US.map((u, lineIdx) => ({
    id: `out-${index}-${lineIdx}`,
    u,
    v0: LINE_START_V,
    v1: ends[lineIdx],
    tone: LINE_TONES[lineIdx],
  }));
}

function sampleRibbonPointAtS({ side, s, v, targetY, phase, complete, index }) {
  const { ribbonHalfWidthZ } = MIRROR_DIMENSIONS;
  const damp = complete ? 0.16 : 1;
  const zBase = v * ribbonHalfWidthZ;

  if (side === 'in') {
    const clampedS = Math.min(0, s);
    const dist = Math.abs(clampedS);
    // Smooth curling approach from left that meets the mirror glass cleanly at (x=0, y=0).
    const approachCurve = Math.pow(clamp(dist / 1.65, 0, 1), 1.3);
    const entryArc = Math.sin(clamp(dist / 1.5, 0, 1) * Math.PI * 0.92) * 0.18;
    const travelWave = Math.sin(phase * Math.PI * 2 - clampedS * 2.6) * 0.085 * approachCurve * damp;
    const flutter = Math.cos(phase * Math.PI * 2 + v * 1.4 - clampedS * 1.9) * 0.02 * approachCurve * damp;
    const y = entryArc + travelWave + flutter;
    return { x: clampedS, y, z: zBase };
  }

  const clampedS = Math.max(0, s);
  const fanT = clamp(clampedS / 1.65, 0, 1);
  const fanCurve = fanT * fanT * (3 - 2 * fanT);
  const phaseOffset = index * 0.72;
  // Expressive curl-out arch immediately after exiting x=0, relaxing into an airy fanned sheet.
  const curlDirection = targetY > 0.05 ? 1 : targetY < -0.05 ? -1 : index % 2 === 0 ? 1 : -1;
  const curlArch = Math.sin(clamp(clampedS / 1.35, 0, 1) * Math.PI) * curlDirection * 0.16 * damp;
  const exitEnvelope = clamp(clampedS / 0.45, 0, 1);
  const wave = Math.sin(phase * Math.PI * 2 - clampedS * 2.5 + phaseOffset) * 0.08 * clamp(clampedS / 0.9, 0, 1) * damp;
  const flutter = Math.cos(phase * Math.PI * 2 - clampedS * 1.8 + v * 1.3 + phaseOffset) * 0.018 * exitEnvelope * damp;
  const y = targetY * fanCurve + curlArch + wave + flutter;

  return { x: clampedS, y, z: zBase };
}

function computeSliceLighting({ side, sMid, targetY, phase, complete, index, yawRad }) {
  const ds = 0.025;
  const dv = 0.25;
  const pU0 = sampleRibbonPointAtS({ side, s: sMid - ds, v: 0, targetY, phase, complete, index });
  const pU1 = sampleRibbonPointAtS({ side, s: sMid + ds, v: 0, targetY, phase, complete, index });
  const pV0 = sampleRibbonPointAtS({ side, s: sMid, v: -dv, targetY, phase, complete, index });
  const pV1 = sampleRibbonPointAtS({ side, s: sMid, v: dv, targetY, phase, complete, index });

  const tU = { x: pU1.x - pU0.x, y: pU1.y - pU0.y, z: pU1.z - pU0.z };
  const tV = { x: pV1.x - pV0.x, y: pV1.y - pV0.y, z: pV1.z - pV0.z };

  let nx = tV.y * tU.z - tV.z * tU.y;
  let ny = tV.z * tU.x - tV.x * tU.z;
  let nz = tV.x * tU.y - tV.y * tU.x;
  if (ny < 0) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }

  const worldNormal = rotateNormalToCamera(normalizeVec3({ x: nx, y: ny, z: nz }), yawRad);
  const ndl = worldNormal.x * KEY_LIGHT.x + worldNormal.y * KEY_LIGHT.y + worldNormal.z * KEY_LIGHT.z;
  const diffuse = clamp(0.24 + 0.76 * Math.max(0, ndl), 0, 1);

  const ndh = Math.max(0, worldNormal.x * HALF_VEC.x + worldNormal.y * HALF_VEC.y + worldNormal.z * HALF_VEC.z);
  const specular = clamp(Math.pow(ndh, 10), 0, 1);

  return { diffuse, specular, shade: diffuse };
}

/**
 * Project a true 3D semicircular pill cap lying flat in the paper surface plane.
 */
function buildProjectedCap({
  side,
  barS0,
  barS1,
  barSMid,
  vEnd,
  dirV,
  targetY,
  phase,
  complete,
  index,
  width,
  height,
  yawRad,
}) {
  const halfS = (barS1 - barS0) * 0.5;
  const capDv = halfS / MIRROR_DIMENSIONS.ribbonHalfWidthZ;
  const poly = [];
  for (let step = 0; step <= CAP_ARC_STEPS; step += 1) {
    const theta = -Math.PI * 0.5 + (Math.PI * step) / CAP_ARC_STEPS;
    const sPt = barSMid + Math.sin(theta) * halfS;
    const vPt = vEnd + dirV * Math.cos(theta) * capDv;
    poly.push(
      project3D(
        sampleRibbonPointAtS({ side, s: sPt, v: vPt, targetY, phase, complete, index }),
        width,
        height,
        yawRad,
      ),
    );
  }
  const c0 = poly[0];
  const c1 = poly[poly.length - 1];
  return {
    x: (c0.x + c1.x) * 0.5,
    y: (c0.y + c1.y) * 0.5,
    r: Math.max(0.5, Math.hypot(c1.x - c0.x, c1.y - c0.y) * 0.5),
    poly,
  };
}

/**
 * Build curved 3D mesh slices + surface normals + clipped structural bars for an incoming or outgoing sheet.
 */
export function buildPaperRibbonMesh({
  side = 'in',
  index = 0,
  total = 3,
  phase = 0,
  generationMode = 'ai_generation',
  complete = false,
  segments = 16,
  width = LOGICAL_WIDTH,
  height = LOGICAL_HEIGHT,
  yawRad = BASE_YAW,
  sStart = undefined,
  sEnd = undefined,
  sheetTailS = undefined,
  sheetLength = SHEET_LENGTH,
  alpha = 1,
}) {
  const safeTotal = normalizeArtworkVersions(total);
  const spreadList = OUTGOING_SPREAD_OFFSETS[safeTotal] || OUTGOING_SPREAD_OFFSETS[3];
  const targetY = side === 'in' ? 0 : (spreadList[index] ?? 0);

  const defaultStart = side === 'in' ? -MIRROR_DIMENSIONS.outgoingEndX : 0;
  const defaultEnd = side === 'in' ? 0 : MIRROR_DIMENSIONS.outgoingEndX;
  const rawStart = sStart === undefined ? defaultStart : sStart;
  const rawEnd = sEnd === undefined ? defaultEnd : sEnd;

  const clippedStart = side === 'in' ? Math.min(0, rawStart) : Math.max(0, rawStart);
  const clippedEnd = side === 'in' ? Math.min(0, rawEnd) : Math.max(0, rawEnd);
  const effectiveTail = sheetTailS === undefined ? rawStart : sheetTailS;
  const effectiveLen = Math.max(0.2, sheetLength || SHEET_LENGTH);

  const boundaryPoint = project3D(
    sampleRibbonPointAtS({
      side,
      s: side === 'in' ? Math.min(0, clippedEnd) : Math.max(0, clippedStart),
      v: 0,
      targetY,
      phase,
      complete,
      index,
    }),
    width,
    height,
    yawRad,
  );

  if (clippedEnd - clippedStart <= 0.02 || alpha <= 0.005) {
    return {
      side,
      index,
      targetY,
      sStart: clippedStart,
      sEnd: clippedEnd,
      alpha: 0,
      avgDepth: boundaryPoint.depth,
      slices: [],
      bars: [],
      boundaryPoint,
    };
  }

  const span = clippedEnd - clippedStart;
  const sliceCount = Math.max(4, Math.round((segments * span) / effectiveLen));
  const slices = [];
  let depthSum = 0;

  const barsSpec = buildStructuralBars(side, index, generationMode);
  const barRanges = barsSpec.map((bar) => {
    const barS0 = effectiveTail + (bar.u - LINE_HALF_THICK_U) * effectiveLen;
    const barS1 = effectiveTail + (bar.u + LINE_HALF_THICK_U) * effectiveLen;
    const barSMid = effectiveTail + bar.u * effectiveLen;
    return {
      id: bar.id,
      tone: bar.tone,
      u: bar.u,
      v0: bar.v0,
      v1: bar.v1,
      barS0,
      barS1,
      barSMid,
      fullOnSide: barS0 >= clippedStart - 1e-6 && barS1 <= clippedEnd + 1e-6,
    };
  });
  const barBuckets = barRanges.map((bar) => ({
    id: bar.id,
    tone: bar.tone,
    u: bar.u,
    v0: bar.v0,
    v1: bar.v1,
    segments: [],
  }));

  for (let sIdx = 0; sIdx < sliceCount; sIdx += 1) {
    const s0 = clippedStart + (span * sIdx) / sliceCount;
    const s1 = clippedStart + (span * (sIdx + 1)) / sliceCount;

    const pTL = sampleRibbonPointAtS({ side, s: s0, v: -1, targetY, phase, complete, index });
    const pTR = sampleRibbonPointAtS({ side, s: s1, v: -1, targetY, phase, complete, index });
    const pBR = sampleRibbonPointAtS({ side, s: s1, v: 1, targetY, phase, complete, index });
    const pBL = sampleRibbonPointAtS({ side, s: s0, v: 1, targetY, phase, complete, index });

    const tl = project3D(pTL, width, height, yawRad);
    const tr = project3D(pTR, width, height, yawRad);
    const br = project3D(pBR, width, height, yawRad);
    const bl = project3D(pBL, width, height, yawRad);

    const lighting = computeSliceLighting({
      side,
      sMid: (s0 + s1) * 0.5,
      targetY,
      phase,
      complete,
      index,
      yawRad,
    });

    const barQuads = [];
    for (let bIdx = 0; bIdx < barRanges.length; bIdx += 1) {
      const bar = barRanges[bIdx];
      const segS0 = Math.max(s0, bar.barS0);
      const segS1 = Math.min(s1, bar.barS1);
      if (segS1 - segS0 <= 0.002) continue;

      const hasMidCap =
        bar.fullOnSide &&
        bar.barSMid >= s0 - 1e-6 &&
        bar.barSMid < s1 + (sIdx === sliceCount - 1 ? 1e-6 : 0);

      for (let vIdx = 0; vIdx < BAR_V_STEPS; vIdx += 1) {
        const subV0 = bar.v0 + ((bar.v1 - bar.v0) * vIdx) / BAR_V_STEPS;
        const subV1 = bar.v0 + ((bar.v1 - bar.v0) * (vIdx + 1)) / BAR_V_STEPS;

        const p0a = project3D(
          sampleRibbonPointAtS({ side, s: segS0, v: subV0, targetY, phase, complete, index }),
          width,
          height,
          yawRad,
        );
        const p1a = project3D(
          sampleRibbonPointAtS({ side, s: segS0, v: subV1, targetY, phase, complete, index }),
          width,
          height,
          yawRad,
        );
        const p1b = project3D(
          sampleRibbonPointAtS({ side, s: segS1, v: subV1, targetY, phase, complete, index }),
          width,
          height,
          yawRad,
        );
        const p0b = project3D(
          sampleRibbonPointAtS({ side, s: segS1, v: subV0, targetY, phase, complete, index }),
          width,
          height,
          yawRad,
        );

        let capStart = null;
        if (hasMidCap && vIdx === 0) {
          capStart = buildProjectedCap({
            side,
            barS0: bar.barS0,
            barS1: bar.barS1,
            barSMid: bar.barSMid,
            vEnd: bar.v0,
            dirV: -1,
            targetY,
            phase,
            complete,
            index,
            width,
            height,
            yawRad,
          });
        }

        let capEnd = null;
        if (hasMidCap && vIdx === BAR_V_STEPS - 1) {
          capEnd = buildProjectedCap({
            side,
            barS0: bar.barS0,
            barS1: bar.barS1,
            barSMid: bar.barSMid,
            vEnd: bar.v1,
            dirV: 1,
            targetY,
            phase,
            complete,
            index,
            width,
            height,
            yawRad,
          });
        }

        const segment = {
          id: bar.id,
          tone: bar.tone,
          s0: segS0,
          s1: segS1,
          v0: subV0,
          v1: subV1,
          capStart,
          capEnd,
          quad: [p0a, p1a, p1b, p0b],
          diffuse: lighting.diffuse,
        };
        barQuads.push(segment);
        barBuckets[bIdx].segments.push(segment);
      }
    }

    depthSum += (tl.depth + tr.depth + br.depth + bl.depth) * 0.25;
    slices.push({
      s0,
      s1,
      tl,
      tr,
      br,
      bl,
      diffuse: lighting.diffuse,
      specular: lighting.specular,
      shade: lighting.shade,
      barQuads,
    });
  }

  const bars = barBuckets.filter((bucket) => bucket.segments.length > 0);

  return {
    side,
    index,
    targetY,
    sStart: clippedStart,
    sEnd: clippedEnd,
    alpha,
    avgDepth: depthSum / sliceCount,
    slices,
    bars,
    boundaryPoint,
  };
}
