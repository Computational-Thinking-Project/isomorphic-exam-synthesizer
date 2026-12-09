/**
 * Pure 3D-projected geometry, studio lighting, and state machine for S03
 * ("Bàn rọi Phiến Bản vẽ 3D" — Isometric Blueprint Drafting Rack).
 * Rotates rigidly around a fixed oblique horizontal axis (16° in XZ plane)
 * so the top drafting surface opens clearly toward the viewer and rocks gently back and forth.
 * Zero DOM dependencies so projection bounds and state behavior can be unit tested directly.
 */

export const LOGICAL_WIDTH = 920;
export const LOGICAL_HEIGHT = 340;

const TILT_AXIS_ANGLE_RAD = (16 * Math.PI) / 180;
export const TILT_AXIS = Object.freeze({
  x: Math.cos(TILT_AXIS_ANGLE_RAD),
  y: 0,
  z: Math.sin(TILT_AXIS_ANGLE_RAD),
});

export const BASE_TILT_RAD = (40 * Math.PI) / 180;
export const REST_TILT_RAD = (42 * Math.PI) / 180;
export const TILT_SWAY_RAD = (8 * Math.PI) / 180;

const BASE_YAW_RAD = (-8 * Math.PI) / 180;
const CAMERA_DISTANCE = 6.9;
const FOCAL_SCALE = 335;
const VIEWPORT_OFFSET_X = 0;
const VIEWPORT_OFFSET_Y = 2;

const MAX_POINTER_YAW = (2.4 * Math.PI) / 180;
const MAX_POINTER_TILT = (1.8 * Math.PI) / 180;

export const BED_BOUNDS = Object.freeze({
  halfW: 2.08,
  halfD: 0.68,
  topY: 0,
  bottomY: -0.12,
  matInsetX: 0.14,
  matInsetZ: 0.10,
  plateSpanW: 3.48,
  plateDepth: 0.86,
  plateThick: 0.04,
});

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1), 0, 1);
  return t * t * (3 - 2 * t);
}

function normalizeVec3(v) {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return Object.freeze({ x: v.x / len, y: v.y / len, z: v.z / len });
}

function subVec3(a, b) {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function crossVec3(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function dotVec3(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function rotateAroundAxis(v, axis, angleRad) {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const kCrossV = crossVec3(axis, v);
  const kDotV = dotVec3(axis, v);
  const oneMinusC = 1 - c;
  return {
    x: v.x * c + kCrossV.x * s + axis.x * kDotV * oneMinusC,
    y: v.y * c + kCrossV.y * s + axis.y * kDotV * oneMinusC,
    z: v.z * c + kCrossV.z * s + axis.z * kDotV * oneMinusC,
  };
}

// Fixed upper-right-front studio key light in viewer world space
export const KEY_LIGHT = normalizeVec3({ x: 0.45, y: 0.72, z: 0.53 });
const VIEW_DIR = Object.freeze({ x: 0, y: 0, z: 1 });
const HALF_VEC = normalizeVec3({
  x: KEY_LIGHT.x + VIEW_DIR.x,
  y: KEY_LIGHT.y + VIEW_DIR.y,
  z: KEY_LIGHT.z + VIEW_DIR.z,
});

/**
 * Normalize total question count to 2..10 visual plates (defaulting to 6 when unknown).
 */
export function normalizePlateCount(totalQuestions) {
  const parsed = Number(totalQuestions);
  if (!Number.isInteger(parsed) || parsed < 1) return 6;
  return parsed <= 10 ? Math.max(2, parsed) : 10;
}

/**
 * Resolve visual state machine mode from BlueprintStatusCard props.
 */
export function resolveVisualMode({
  status = null,
  ready = false,
  retryInProgress = false,
  measuredProgress = false,
} = {}) {
  if (ready === true || status === 'ready') return 'ready';
  if (retryInProgress === true) return 'retrying';
  if (status === 'failed') return 'failed';
  if (status === 'pending') return 'pending';
  if (status === 'running') {
    return measuredProgress ? 'running' : 'running-indeterminate';
  }
  return 'checking';
}

/**
 * Compute smooth periodic tilt angle around the fixed oblique horizontal axis (TILT_AXIS).
 * Opens the top drafting face (32°..48°) during active stages and settles calmly on ready/failed/reduced.
 */
export function computeDynamicTilt(
  visualState,
  visualMode = visualState?.mode || 'pending',
  { reduced = false } = {},
) {
  if (reduced || visualMode === 'failed') {
    return REST_TILT_RAD;
  }

  const time = Number.isFinite(visualState?.time) ? visualState.time : 0;

  if (visualMode === 'ready') {
    if (visualState?.isSettled) return REST_TILT_RAD;
    const sweep = clamp(Number(visualState?.readySweep) || 0, 0, 1);
    const settleBlend = smoothstep(0.25, 1, sweep);
    const activeRock = BASE_TILT_RAD + Math.sin((time * Math.PI * 2) / 7.2) * TILT_SWAY_RAD;
    return lerp(activeRock, REST_TILT_RAD, settleBlend);
  }

  if (visualMode === 'running' || visualMode === 'running-indeterminate') {
    return BASE_TILT_RAD + Math.sin((time * Math.PI * 2) / 7.2) * TILT_SWAY_RAD;
  }

  if (visualMode === 'retrying') {
    return BASE_TILT_RAD + Math.sin((time * Math.PI * 2) / 7.6) * ((3.0 * Math.PI) / 180);
  }

  // 'pending' or 'checking'
  return BASE_TILT_RAD + Math.sin((time * Math.PI * 2) / 8.8) * ((4.5 * Math.PI) / 180);
}

function computeTargetProgressFraction({ progressPercent, measuredProgress, ready }) {
  if (ready) return 1;
  if (measuredProgress && Number.isFinite(progressPercent)) {
    return clamp(progressPercent / 100, 0, 0.99);
  }
  return 0;
}

/**
 * Create initial animation state matching the current server status without jarring jumps.
 */
export function createInitialVisualState({
  status = null,
  ready = false,
  retryInProgress = false,
  progressPercent = null,
  measuredProgress = false,
} = {}) {
  const mode = resolveVisualMode({ status, ready, retryInProgress, measuredProgress });
  const targetFraction = computeTargetProgressFraction({ progressPercent, measuredProgress, ready });

  if (mode === 'ready') {
    return {
      mode,
      time: 0,
      displayProgress: 1,
      scannerU: 1.0,
      readySweep: 1,
      jamFactor: 0,
      stallU: 1.0,
      isSettled: true,
    };
  }

  if (mode === 'pending') {
    return {
      mode,
      time: 0,
      displayProgress: 0,
      scannerU: 0.02,
      readySweep: 0,
      jamFactor: 0,
      stallU: 0.02,
      isSettled: false,
    };
  }

  if (mode === 'failed') {
    const stallU = targetFraction > 0.04 ? targetFraction : 0.42;
    return {
      mode,
      time: 0,
      displayProgress: targetFraction,
      scannerU: stallU,
      readySweep: 0,
      jamFactor: 1,
      stallU,
      isSettled: false,
    };
  }

  if (mode === 'retrying') {
    return {
      mode,
      time: 0,
      displayProgress: targetFraction,
      scannerU: Math.max(0.04, targetFraction),
      readySweep: 0,
      jamFactor: 0,
      stallU: 0.04,
      isSettled: false,
    };
  }

  return {
    mode,
    time: 0,
    displayProgress: targetFraction,
    scannerU: mode === 'running' ? clamp(targetFraction + 0.05, 0.05, 0.96) : 0.14,
    readySweep: 0,
    jamFactor: 0,
    stallU: targetFraction > 0.04 ? targetFraction : 0.42,
    isSettled: false,
  };
}

/**
 * Advance the S03 drafting rack visual state by dt seconds.
 */
export function stepBlueprintVisualState(
  prevState,
  {
    status = null,
    ready = false,
    retryInProgress = false,
    progressPercent = null,
    measuredProgress = false,
  } = {},
  dt = 1 / 60,
) {
  const safeDt = clamp(Number.isFinite(dt) ? dt : 1 / 60, 0, 0.05);
  const nextMode = resolveVisualMode({ status, ready, retryInProgress, measuredProgress });
  const targetFraction = computeTargetProgressFraction({ progressPercent, measuredProgress, ready });

  const prev = prevState || createInitialVisualState({
    status,
    ready,
    retryInProgress,
    progressPercent,
    measuredProgress,
  });

  const nextTime = prev.time + safeDt;
  const smoothFast = 1 - Math.exp(-safeDt * 7.5);
  const smoothMed = 1 - Math.exp(-safeDt * 4.8);
  const smoothSlow = 1 - Math.exp(-safeDt * 3.4);

  let displayProgress;
  let scannerU;
  let readySweep;
  let jamFactor;
  let stallU = prev.stallU;
  let isSettled = false;

  if (nextMode === 'ready') {
    displayProgress = lerp(prev.displayProgress, 1, smoothFast);
    if (displayProgress > 0.996) displayProgress = 1;
    scannerU = lerp(prev.scannerU, 1.0, smoothFast);
    if (Math.abs(1.0 - scannerU) < 0.004) scannerU = 1.0;
    jamFactor = lerp(prev.jamFactor, 0, smoothFast);
    if (jamFactor < 0.004) jamFactor = 0;

    if (prev.mode !== 'ready') {
      readySweep = 0;
    } else if (displayProgress > 0.96) {
      readySweep = Math.min(1, prev.readySweep + safeDt / 1.05);
    } else {
      readySweep = prev.readySweep;
    }

    isSettled = displayProgress === 1 && scannerU === 1.0 && readySweep >= 1 && jamFactor === 0;
  } else if (nextMode === 'pending') {
    displayProgress = lerp(prev.displayProgress, 0, smoothMed);
    scannerU = lerp(prev.scannerU, 0.02, smoothMed);
    readySweep = 0;
    jamFactor = lerp(prev.jamFactor, 0, smoothFast);
  } else if (nextMode === 'running') {
    displayProgress = lerp(prev.displayProgress, targetFraction, smoothMed);
    const liveLead = 0.045 + 0.032 * Math.sin(nextTime * 3.8);
    const desiredScanner = clamp(displayProgress + liveLead, 0.05, 0.97);
    scannerU = lerp(prev.scannerU, desiredScanner, smoothFast);
    readySweep = 0;
    jamFactor = lerp(prev.jamFactor, 0, smoothFast);
    stallU = scannerU;
  } else if (nextMode === 'running-indeterminate') {
    displayProgress = lerp(prev.displayProgress, 0, smoothMed);
    const wave = 0.5 - 0.5 * Math.cos(nextTime * 1.85);
    const easedWave = wave * wave * (3 - 2 * wave);
    const desiredScanner = 0.08 + easedWave * 0.84;
    scannerU = lerp(prev.scannerU, desiredScanner, smoothFast);
    readySweep = 0;
    jamFactor = lerp(prev.jamFactor, 0, smoothFast);
    stallU = scannerU;
  } else if (nextMode === 'failed') {
    const fallbackStall = targetFraction > 0.04
      ? targetFraction
      : (prev.stallU > 0.08 ? prev.stallU : 0.42);
    stallU = fallbackStall;
    displayProgress = targetFraction > 0 ? lerp(prev.displayProgress, targetFraction, smoothMed) : prev.displayProgress;
    scannerU = lerp(prev.scannerU, stallU, smoothFast);
    readySweep = 0;
    jamFactor = lerp(prev.jamFactor, 1, smoothFast);
  } else if (nextMode === 'retrying') {
    displayProgress = lerp(prev.displayProgress, targetFraction, smoothSlow);
    scannerU = lerp(prev.scannerU, 0.04, smoothSlow);
    readySweep = 0;
    jamFactor = lerp(prev.jamFactor, 0, smoothFast);
    stallU = scannerU;
  } else {
    // 'checking'
    displayProgress = lerp(prev.displayProgress, 0, smoothMed);
    const probeWave = 0.5 + 0.5 * Math.sin(nextTime * 1.4 - Math.PI / 2);
    scannerU = lerp(prev.scannerU, 0.14 + probeWave * 0.72, smoothMed);
    readySweep = 0;
    jamFactor = lerp(prev.jamFactor, 0, smoothFast);
  }

  return {
    mode: nextMode,
    time: nextTime,
    displayProgress,
    scannerU,
    readySweep,
    jamFactor,
    stallU,
    isSettled,
  };
}

function rotateX(p, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return {
    x: p.x,
    y: p.y * c - p.z * s,
    z: p.y * s + p.z * c,
  };
}

function rotateZ(p, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return {
    x: p.x * c - p.y * s,
    y: p.x * s + p.y * c,
    z: p.z,
  };
}

function makeCamera(dynamicTiltRad, pointerYaw = 0, pointerPitch = 0) {
  const yaw = BASE_YAW_RAD + clamp(pointerYaw, -1, 1) * MAX_POINTER_YAW;
  const tilt = dynamicTiltRad + clamp(pointerPitch, -1, 1) * MAX_POINTER_TILT;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);

  // Rotate rigidly around fixed oblique horizontal axis first, then subtle viewer yaw
  const transformWorld = (p) => {
    const tilted = rotateAroundAxis(p, TILT_AXIS, tilt);
    return {
      x: tilted.x * cosY + tilted.z * sinY,
      y: tilted.y,
      z: -tilted.x * sinY + tilted.z * cosY,
    };
  };

  const project = (p) => {
    const v = transformWorld(p);
    const depth = CAMERA_DISTANCE - v.z;
    const persp = FOCAL_SCALE / Math.max(0.8, depth);
    return {
      x: LOGICAL_WIDTH * 0.5 + VIEWPORT_OFFSET_X + v.x * persp,
      y: LOGICAL_HEIGHT * 0.5 + VIEWPORT_OFFSET_Y - v.y * persp,
      depth,
      wx: v.x,
      wy: v.y,
      wz: v.z,
    };
  };

  const projectPoints = (pts) => pts.map(project);

  return { transformWorld, project, projectPoints };
}

function computeQuadLighting(localCorners3d, camera) {
  const worldCorners = localCorners3d.map(camera.transformWorld);
  const edgeA = subVec3(worldCorners[1], worldCorners[0]);
  const edgeB = subVec3(worldCorners[3], worldCorners[0]);
  const normal = normalizeVec3(crossVec3(edgeB, edgeA));
  const diffuse = clamp(0.42 + 0.58 * Math.max(0, dotVec3(normal, KEY_LIGHT)), 0.18, 1);
  const specular = Math.pow(clamp(dotVec3(normal, HALF_VEC), 0, 1), 16);
  return { diffuse, specular, normal };
}

function isFaceVisible(localCorners3d, camera) {
  const w = localCorners3d.map(camera.transformWorld);
  const edgeA = subVec3(w[1], w[0]);
  const edgeB = subVec3(w[3], w[0]);
  const normal = crossVec3(edgeB, edgeA);
  const center = {
    x: (w[0].x + w[2].x) * 0.5,
    y: (w[0].y + w[2].y) * 0.5,
    z: (w[0].z + w[2].z) * 0.5,
  };
  const toCamera = {
    x: -center.x,
    y: -center.y,
    z: CAMERA_DISTANCE - center.z,
  };
  return dotVec3(normal, toCamera) > 0;
}

function makeBoxFaces(minX, maxX, minY, maxY, minZ, maxZ, camera) {
  const top3d = [
    { x: minX, y: maxY, z: minZ },
    { x: maxX, y: maxY, z: minZ },
    { x: maxX, y: maxY, z: maxZ },
    { x: minX, y: maxY, z: maxZ },
  ];
  const front3d = [
    { x: minX, y: maxY, z: maxZ },
    { x: maxX, y: maxY, z: maxZ },
    { x: maxX, y: minY, z: maxZ },
    { x: minX, y: minY, z: maxZ },
  ];
  const right3d = [
    { x: maxX, y: maxY, z: maxZ },
    { x: maxX, y: maxY, z: minZ },
    { x: maxX, y: minY, z: minZ },
    { x: maxX, y: minY, z: maxZ },
  ];
  const left3d = [
    { x: minX, y: maxY, z: minZ },
    { x: minX, y: maxY, z: maxZ },
    { x: minX, y: minY, z: maxZ },
    { x: minX, y: minY, z: minZ },
  ];

  return {
    top: camera.projectPoints(top3d),
    front: camera.projectPoints(front3d),
    right: camera.projectPoints(right3d),
    left: camera.projectPoints(left3d),
    showFront: isFaceVisible(front3d, camera),
    showRight: isFaceVisible(right3d, camera),
    showLeft: isFaceVisible(left3d, camera),
    topLight: computeQuadLighting(top3d, camera),
  };
}

/**
 * Build complete 3D projected scene primitives for rendering onto the Canvas 2D context.
 */
export function buildBlueprintScene({
  visualState,
  visualMode = visualState?.mode || 'pending',
  plateCount = 6,
  pointerYaw = 0,
  pointerPitch = 0,
  reduced = false,
} = {}) {
  const state = visualState || createInitialVisualState({ status: 'pending' });
  const count = clamp(Math.round(Number(plateCount) || 6), 2, 10);
  const dynamicTiltRad = computeDynamicTilt(state, visualMode, { reduced });
  const camera = makeCamera(dynamicTiltRad, pointerYaw, pointerPitch);

  const {
    halfW,
    halfD,
    topY,
    bottomY,
    matInsetX,
    matInsetZ,
    plateSpanW,
    plateDepth,
    plateThick,
  } = BED_BOUNDS;

  // 1. Anchored studio floor shadow below the lowest tilted front corner (DES-029 anchor stability)
  const lowestAnchor = camera.project({ x: -halfW * 0.15, y: bottomY - 0.16, z: halfD * 1.15 });
  const floorRight = camera.project({ x: halfW * 1.04, y: bottomY - 0.04, z: 0 });
  const floorShadow = {
    cx: LOGICAL_WIDTH * 0.5,
    cy: clamp(lowestAnchor.y + 8, LOGICAL_HEIGHT * 0.72, LOGICAL_HEIGHT * 0.90),
    rx: Math.abs(floorRight.x - LOGICAL_WIDTH * 0.5) * 1.04,
    ry: Math.max(12, Math.round(18 * (0.75 + 0.35 * Math.cos(dynamicTiltRad)))),
  };

  // 2. Walnut drafting bed + recessed warm-linen mat + brass rails
  const bed = makeBoxFaces(-halfW, halfW, bottomY, topY, -halfD, halfD, camera);
  const matMinX = -halfW + matInsetX;
  const matMaxX = halfW - matInsetX;
  const matMinZ = -halfD + matInsetZ;
  const matMaxZ = halfD - matInsetZ;
  const matY = topY + 0.004;
  const matQuad = camera.projectPoints([
    { x: matMinX, y: matY, z: matMinZ },
    { x: matMaxX, y: matY, z: matMinZ },
    { x: matMaxX, y: matY, z: matMaxZ },
    { x: matMinX, y: matY, z: matMaxZ },
  ]);

  const railHalfT = 0.026;
  const railH = 0.024;
  const frontRail = makeBoxFaces(
    matMinX - 0.03,
    matMaxX + 0.03,
    topY,
    topY + railH,
    matMaxZ + 0.022,
    matMaxZ + 0.022 + railHalfT * 2,
    camera,
  );
  const backRail = makeBoxFaces(
    matMinX - 0.03,
    matMaxX + 0.03,
    topY,
    topY + railH,
    matMinZ - 0.022 - railHalfT * 2,
    matMinZ - 0.022,
    camera,
  );

  // Brass tick marks along front rail (each 10%)
  const rulerTicks = [];
  for (let i = 0; i <= 10; i += 1) {
    const u = i / 10;
    const tx = lerp(-plateSpanW * 0.5, plateSpanW * 0.5, u);
    const z0 = matMaxZ + 0.026;
    const z1 = z0 + (i % 5 === 0 ? 0.038 : 0.022);
    rulerTicks.push({
      major: i % 5 === 0,
      p0: camera.project({ x: tx, y: topY + railH + 0.003, z: z0 }),
      p1: camera.project({ x: tx, y: topY + railH + 0.003, z: z1 }),
    });
  }

  // 3. Question Plates along the drafting mat
  const scannerX = lerp(-plateSpanW * 0.52, plateSpanW * 0.52, clamp(state.scannerU, 0, 1.04));
  const gap = 0.068;
  const singlePlateW = (plateSpanW - gap * (count - 1)) / count;
  const halfPW = singlePlateW * 0.5;
  const halfPD = plateDepth * 0.5;

  const stalledIndex = clamp(Math.floor(clamp(state.stallU, 0, 0.999) * count), 0, count - 1);

  const plates = [];
  for (let i = 0; i < count; i += 1) {
    const cx = -plateSpanW * 0.5 + halfPW + i * (singlePlateW + gap);
    const plateStartU = i / count;
    const plateEndU = (i + 1) / count;
    const plateCenterU = (i + 0.5) / count;
    const plateCenterX = cx;

    const distToScanner = Math.abs(scannerX - plateCenterX);
    const scanBand = Math.max(singlePlateW * 0.85, 0.36);
    const underBeam = clamp(1 - distToScanner / scanBand, 0, 1);

    const rawSplitU = (scannerX - (cx - halfPW)) / (singlePlateW || 1);
    let scanSplitU = null;
    let blueprintFactor;
    let liftY = 0;
    let tiltZ = 0;
    let tiltX = 0;
    let jammed = false;
    let dimmed = false;
    let activeScan = 0;

    if (visualMode === 'ready') {
      blueprintFactor = 1;
      const waveDist = Math.abs(state.readySweep - plateCenterU);
      const wavePulse = state.readySweep < 1 ? clamp(1 - waveDist / 0.24, 0, 1) : 0;
      liftY = wavePulse * 0.025;
    } else if (visualMode === 'running') {
      blueprintFactor = smoothstep(plateStartU - 0.02, plateEndU, state.displayProgress);
      activeScan = underBeam;
      liftY = activeScan * 0.055 * (1 - blueprintFactor * 0.55);
      tiltZ = Math.sin((scannerX - plateCenterX) * 2.4) * activeScan * 0.065;
      tiltX = -activeScan * 0.045;
      if (rawSplitU > 0.02 && rawSplitU < 0.98) {
        scanSplitU = clamp(rawSplitU, 0, 1);
        blueprintFactor = Math.max(blueprintFactor, scanSplitU);
      }
    } else if (visualMode === 'running-indeterminate') {
      activeScan = underBeam;
      blueprintFactor = activeScan * 0.72;
      liftY = activeScan * 0.075;
      tiltX = -activeScan * 0.075;
      tiltZ = Math.sin((scannerX - plateCenterX) * 2.1) * activeScan * 0.055;
      if (rawSplitU > 0.02 && rawSplitU < 0.98) {
        scanSplitU = clamp(rawSplitU, 0, 1);
      }
    } else if (visualMode === 'pending') {
      blueprintFactor = 0;
      liftY = 0.008 * (0.5 + 0.5 * Math.sin(state.time * 2.4 - i * 0.45));
    } else if (visualMode === 'failed') {
      if (i < stalledIndex) {
        blueprintFactor = 1;
      } else if (i === stalledIndex) {
        blueprintFactor = 0.38;
        jammed = true;
        liftY = 0.08 * state.jamFactor;
        tiltZ = -0.11 * state.jamFactor;
        tiltX = 0.07 * state.jamFactor;
      } else {
        blueprintFactor = 0;
        dimmed = true;
      }
      activeScan = jammed ? state.jamFactor : 0;
    } else if (visualMode === 'retrying') {
      blueprintFactor = smoothstep(plateStartU, plateEndU, state.displayProgress) * 0.65;
      liftY = 0.015 * Math.max(0, 1 - distToScanner / 0.5);
    } else {
      // 'checking'
      activeScan = underBeam * 0.55;
      blueprintFactor = activeScan * 0.25;
      liftY = activeScan * 0.025;
    }

    const transformLocalPlate = (pt) => {
      let p = rotateZ(pt, tiltZ);
      p = rotateX(p, tiltX);
      return {
        x: cx + p.x,
        y: matY + 0.008 + liftY + p.y,
        z: p.z,
      };
    };

    const topLocal3d = [
      { x: -halfPW, y: plateThick, z: -halfPD },
      { x: halfPW, y: plateThick, z: -halfPD },
      { x: halfPW, y: plateThick, z: halfPD },
      { x: -halfPW, y: plateThick, z: halfPD },
    ].map(transformLocalPlate);

    const frontLocal3d = [
      { x: -halfPW, y: plateThick, z: halfPD },
      { x: halfPW, y: plateThick, z: halfPD },
      { x: halfPW, y: 0, z: halfPD },
      { x: -halfPW, y: 0, z: halfPD },
    ].map(transformLocalPlate);

    const rightLocal3d = [
      { x: halfPW, y: plateThick, z: halfPD },
      { x: halfPW, y: plateThick, z: -halfPD },
      { x: halfPW, y: 0, z: -halfPD },
      { x: halfPW, y: 0, z: halfPD },
    ].map(transformLocalPlate);

    const leftLocal3d = [
      { x: -halfPW, y: plateThick, z: -halfPD },
      { x: -halfPW, y: plateThick, z: halfPD },
      { x: -halfPW, y: 0, z: halfPD },
      { x: -halfPW, y: 0, z: -halfPD },
    ].map(transformLocalPlate);

    const shadowScale = 1 + liftY * 0.45;
    const shadowQuad = camera.projectPoints([
      { x: cx - halfPW * shadowScale + liftY * 0.14, y: matY + 0.002, z: -halfPD * shadowScale + liftY * 0.1 },
      { x: cx + halfPW * shadowScale + liftY * 0.14, y: matY + 0.002, z: -halfPD * shadowScale + liftY * 0.1 },
      { x: cx + halfPW * shadowScale + liftY * 0.14, y: matY + 0.002, z: halfPD * shadowScale + liftY * 0.1 },
      { x: cx - halfPW * shadowScale + liftY * 0.14, y: matY + 0.002, z: halfPD * shadowScale + liftY * 0.1 },
    ]);

    const topProj = camera.projectPoints(topLocal3d);
    const frontProj = camera.projectPoints(frontLocal3d);
    const rightProj = camera.projectPoints(rightLocal3d);
    const leftProj = camera.projectPoints(leftLocal3d);
    const lighting = computeQuadLighting(topLocal3d, camera);
    const centerDepth = topProj.reduce((acc, p) => acc + p.depth, 0) / 4;

    plates.push({
      index: i,
      centerDepth,
      shadowQuad,
      shadowAlpha: clamp(0.18 - liftY * 0.55, 0.06, 0.2),
      topQuad: topProj,
      frontQuad: frontProj,
      rightQuad: rightProj,
      leftQuad: leftProj,
      showFront: isFaceVisible(frontLocal3d, camera),
      showRight: isFaceVisible(rightLocal3d, camera),
      showLeft: isFaceVisible(leftLocal3d, camera),
      diffuse: lighting.diffuse,
      specular: lighting.specular,
      blueprintFactor,
      scanSplitU,
      activeScan,
      jammed,
      dimmed,
    });
  }

  // Painter's order: draw farthest plates first, nearest last
  plates.sort((a, b) => b.centerDepth - a.centerDepth);

  // 4. Optical Brass Scanner Carriage + Laser Curtain
  const gantryY = matY + 0.30;
  const gantryTopY = matY + 0.37;
  const gantryHalfW = 0.036;
  const gantryHalfD = halfD - 0.02;

  const backShoe = makeBoxFaces(
    scannerX - 0.075,
    scannerX + 0.075,
    topY + railH,
    topY + railH + 0.07,
    matMinZ - 0.075,
    matMinZ - 0.012,
    camera,
  );
  const frontShoe = makeBoxFaces(
    scannerX - 0.075,
    scannerX + 0.075,
    topY + railH,
    topY + railH + 0.07,
    matMaxZ + 0.012,
    matMaxZ + 0.075,
    camera,
  );
  const backPost = makeBoxFaces(
    scannerX - gantryHalfW,
    scannerX + gantryHalfW,
    topY + railH + 0.06,
    gantryTopY,
    matMinZ - 0.06,
    matMinZ - 0.018,
    camera,
  );
  const frontPost = makeBoxFaces(
    scannerX - gantryHalfW,
    scannerX + gantryHalfW,
    topY + railH + 0.06,
    gantryTopY,
    matMaxZ + 0.018,
    matMaxZ + 0.06,
    camera,
  );
  const gantryBeam = makeBoxFaces(
    scannerX - gantryHalfW,
    scannerX + gantryHalfW,
    gantryY,
    gantryTopY,
    -gantryHalfD,
    gantryHalfD,
    camera,
  );

  const beamCurtain = camera.projectPoints([
    { x: scannerX, y: gantryY, z: -halfPD - 0.03 },
    { x: scannerX, y: gantryY, z: halfPD + 0.03 },
    { x: scannerX, y: matY + 0.025, z: halfPD + 0.03 },
    { x: scannerX, y: matY + 0.025, z: -halfPD - 0.03 },
  ]);

  const beamLineStart = camera.project({ x: scannerX, y: matY + plateThick + 0.018, z: -halfPD - 0.02 });
  const beamLineEnd = camera.project({ x: scannerX, y: matY + plateThick + 0.018, z: halfPD + 0.02 });

  let beamColor = 'cobalt';
  let beamIntensity = 0.72;
  if (visualMode === 'pending') {
    beamColor = 'amber';
    beamIntensity = 0.45 + 0.35 * (0.5 + 0.5 * Math.sin(state.time * 2.4));
  } else if (visualMode === 'failed') {
    beamColor = 'carmine';
    beamIntensity = 0.78;
  } else if (visualMode === 'ready') {
    beamColor = 'moss';
    beamIntensity = state.readySweep < 1 ? 0.65 : 0.28;
  } else if (visualMode === 'checking') {
    beamColor = 'umber';
    beamIntensity = 0.36;
  }

  // 5. Right-dock Atelier Seal + Ready Sweep Curtain
  const sealCenter = camera.project({ x: matMaxX - 0.02, y: topY + 0.05, z: 0 });
  const readySweepX = lerp(-plateSpanW * 0.54, plateSpanW * 0.54, clamp(state.readySweep, 0, 1));
  const readySweepQuad = visualMode === 'ready' && state.readySweep > 0 && state.readySweep < 0.995
    ? camera.projectPoints([
        { x: readySweepX - 0.16, y: matY + plateThick + 0.08, z: -halfPD - 0.05 },
        { x: readySweepX + 0.16, y: matY + plateThick + 0.08, z: -halfPD - 0.05 },
        { x: readySweepX + 0.16, y: matY + plateThick + 0.08, z: halfPD + 0.05 },
        { x: readySweepX - 0.16, y: matY + plateThick + 0.08, z: halfPD + 0.05 },
      ])
    : null;

  return {
    visualMode,
    time: state.time,
    dynamicTiltRad,
    floorShadow,
    bed,
    matQuad,
    frontRail,
    backRail,
    rulerTicks,
    plates,
    scanner: {
      backShoe,
      frontShoe,
      backPost,
      frontPost,
      gantryBeam,
      beamCurtain,
      beamLineStart,
      beamLineEnd,
      beamColor,
      beamIntensity,
      scannerX,
    },
    seal: {
      center: sealCenter,
      active: visualMode === 'ready',
      sweepProgress: state.readySweep,
      readySweepQuad,
    },
  };
}
