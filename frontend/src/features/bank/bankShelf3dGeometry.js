import { resolveBinderAppearance } from './bankShelfModel.js';

export const LOGICAL_WIDTH = 1360;
export const LOGICAL_HEIGHT = 380;
export const CAMERA_Z = 980;
export const FOCAL_LENGTH = 980;
export const HORIZON_Y = 204;
export const FLOOR_Y = 328;

export function resolveShelfViewport(cssWidth = LOGICAL_WIDTH, cssHeight = LOGICAL_HEIGHT) {
  const safeCssWidth = Number.isFinite(cssWidth) && cssWidth > 0 ? cssWidth : LOGICAL_WIDTH;
  const safeCssHeight = Number.isFinite(cssHeight) && cssHeight > 0 ? cssHeight : LOGICAL_HEIGHT;

  let logicalWidth = LOGICAL_WIDTH;
  let maxVisibleBooks = 9;
  if (safeCssWidth < 640) {
    logicalWidth = 500;
    maxVisibleBooks = 3;
  } else if (safeCssWidth < 1024) {
    logicalWidth = 820;
    maxVisibleBooks = 5;
  }

  const logicalHeight = LOGICAL_HEIGHT;
  const fitScale = Math.min(safeCssWidth / logicalWidth, safeCssHeight / logicalHeight);
  const offsetX = safeCssWidth / 2 - (LOGICAL_WIDTH / 2) * fitScale;
  const offsetY = (safeCssHeight - logicalHeight * fitScale) / 2;

  return {
    logicalWidth,
    logicalHeight,
    maxVisibleBooks,
    fitScale,
    offsetX,
    offsetY,
  };
}

export function resolveVisibleBookWindow(totalCount, focusIndex = 0, maxVisibleBooks = totalCount) {
  if (!Number.isFinite(totalCount) || totalCount <= 0) {
    return { start: 0, end: -1 };
  }
  if (!Number.isFinite(maxVisibleBooks) || maxVisibleBooks >= totalCount || maxVisibleBooks <= 0) {
    return { start: 0, end: totalCount - 1 };
  }

  const count = Math.floor(maxVisibleBooks);
  const safeFocus = clamp(Math.round(focusIndex ?? 0), 0, totalCount - 1);
  const half = Math.floor(count / 2);
  let start = safeFocus - half;
  let end = start + count - 1;

  if (start < 0) {
    start = 0;
    end = count - 1;
  }
  if (end > totalCount - 1) {
    end = totalCount - 1;
    start = Math.max(0, totalCount - count);
  }

  return { start, end };
}

const COVER_WIDTH = 168;
const HERO_GAP = 124;
const WING_GAP = 5;
const HERO_POP_Z = 116;
const HOVER_POP_Z = 16;

function normalize3(v) {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

export const KEY_LIGHT = normalize3({ x: -0.35, y: -0.55, z: 0.76 });

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(t) {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
}

function rotateY(point, angleRad) {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  return {
    x: point.x * c + point.z * s,
    y: point.y,
    z: -point.x * s + point.z * c,
  };
}

function degToRad(deg) {
  return (deg * Math.PI) / 180;
}

function projectPoint(worldPoint, parallaxX = 0, parallaxY = 0) {
  const camX = parallaxX * 22;
  const camY = HORIZON_Y + parallaxY * 10;
  const depth = Math.max(120, CAMERA_Z - worldPoint.z);
  const scale = FOCAL_LENGTH / depth;
  return {
    x: LOGICAL_WIDTH / 2 + (worldPoint.x - camX) * scale,
    y: HORIZON_Y + (worldPoint.y - camY) * scale,
    scale,
    depth,
  };
}

function computeShade(worldNormal) {
  const ndotl = worldNormal.x * KEY_LIGHT.x + worldNormal.y * KEY_LIGHT.y + worldNormal.z * KEY_LIGHT.z;
  return clamp(0.76 + 0.34 * ndotl, 0.56, 1.08);
}

function isPointInPolygon(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
    const xi = pts[i].x;
    const yi = pts[i].y;
    const xj = pts[j].x;
    const yj = pts[j].y;
    const intersect = (yi > py) !== (yj > py)
      && px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-6) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function resolveBookHeight(heightPct) {
  return Math.round(212 + ((heightPct - 82) / 11) * 30);
}

/**
 * Creates initial animation state for the 3D shelf scene.
 */
export function createInitialShelf3dState(initialIndex = 0, itemCount = 0) {
  const bounded = itemCount > 0 ? clamp(initialIndex, 0, itemCount - 1) : 0;
  return {
    focusFloat: bounded,
    hoverAmounts: Array.from({ length: itemCount }, () => 0),
    parallaxX: 0,
    parallaxY: 0,
    settled: true,
  };
}

/**
 * Advances the damped spring state toward targetIndex / hoveredIndex / parallax.
 */
export function stepShelf3dState(state, targetIndex, hoveredIndex, parallax, dtSec, itemCount) {
  const clampedTarget = itemCount > 0 ? clamp(targetIndex, 0, itemCount - 1) : 0;
  const dt = clamp(dtSec, 0.001, 0.05);
  const focusAlpha = 1 - Math.exp(-9.5 * dt);
  const hoverAlpha = 1 - Math.exp(-13 * dt);
  const parallaxAlpha = 1 - Math.exp(-7 * dt);

  let nextFocus = lerp(state.focusFloat, clampedTarget, focusAlpha);
  let settled = Math.abs(clampedTarget - nextFocus) < 0.002;
  if (settled) {
    nextFocus = clampedTarget;
  }

  const nextHoverAmounts = Array.from({ length: itemCount }, (_, index) => {
    const prev = state.hoverAmounts[index] ?? 0;
    const target = index === hoveredIndex ? 1 : 0;
    let next = lerp(prev, target, hoverAlpha);
    if (Math.abs(target - next) >= 0.002) {
      settled = false;
    } else {
      next = target;
    }
    return next;
  });

  const targetPx = clamp(parallax?.x ?? 0, -1, 1);
  const targetPy = clamp(parallax?.y ?? 0, -1, 1);
  let nextPx = lerp(state.parallaxX, targetPx, parallaxAlpha);
  let nextPy = lerp(state.parallaxY, targetPy, parallaxAlpha);
  if (Math.abs(targetPx - nextPx) >= 0.002 || Math.abs(targetPy - nextPy) >= 0.002) {
    settled = false;
  } else {
    nextPx = targetPx;
    nextPy = targetPy;
  }

  return {
    focusFloat: nextFocus,
    hoverAmounts: nextHoverAmounts,
    parallaxX: nextPx,
    parallaxY: nextPy,
    settled,
  };
}

function buildWingOffsets(specs, focusFloat) {
  const count = specs.length;
  const baseOffsets = new Array(count).fill(0);
  const focusIdx = Math.round(clamp(focusFloat, 0, Math.max(0, count - 1)));

  let leftCursor = -HERO_GAP;
  for (let i = focusIdx - 1; i >= 0; i -= 1) {
    const slotW = specs[i].thickness + 6;
    leftCursor -= slotW / 2;
    baseOffsets[i] = leftCursor;
    leftCursor -= slotW / 2 + WING_GAP;
  }

  let rightCursor = HERO_GAP;
  for (let i = focusIdx + 1; i < count; i += 1) {
    const slotW = specs[i].thickness + 6;
    rightCursor += slotW / 2;
    baseOffsets[i] = rightCursor;
    rightCursor += slotW / 2 + WING_GAP;
  }

  return baseOffsets;
}

/**
 * Projects all exam bank items into 3D faceted books sorted back-to-front for Canvas 2D.
 */
export function buildBookshelf3dScene(
  items = [],
  state = createInitialShelf3dState(0, items.length),
  options = {},
) {
  if (!Array.isArray(items) || items.length === 0) {
    return { books: [], heroIndex: -1 };
  }

  const focusFloat = clamp(state.focusFloat ?? 0, 0, items.length - 1);
  const parallaxX = state.parallaxX ?? 0;
  const parallaxY = state.parallaxY ?? 0;
  const camX = parallaxX * 22;
  const camY = HORIZON_Y + parallaxY * 10;

  const specs = items.map((item, index) => {
    const appearance = resolveBinderAppearance(item, index);
    return {
      item,
      appearance,
      thickness: appearance.widthPx,
      height: resolveBookHeight(appearance.heightPct),
    };
  });

  // Compute smooth wing X layout across continuous focusFloat by interpolating adjacent discrete wing layouts
  const floorFocus = Math.floor(focusFloat);
  const ceilFocus = Math.min(items.length - 1, floorFocus + 1);
  const fracFocus = focusFloat - floorFocus;
  const offsetsFloor = buildWingOffsets(specs, floorFocus);
  const offsetsCeil = buildWingOffsets(specs, ceilFocus);

  const heroIndex = Math.round(focusFloat);
  const maxVisibleBooks = Number.isFinite(options?.maxVisibleBooks)
    ? options.maxVisibleBooks
    : items.length;
  const visibleWindow = resolveVisibleBookWindow(items.length, heroIndex, maxVisibleBooks);
  const renderStart = Math.max(0, visibleWindow.start - 1);
  const renderEnd = Math.min(items.length - 1, visibleWindow.end + 1);

  const projectFacetedBook = ({
    index,
    item,
    appearance,
    thickness,
    height,
    centerX,
    centerZ,
    yawRad,
    openT,
    hoverAmount,
    absDist,
    isHero,
    isPeek,
    isPageStub,
    pageDirection,
    edgeDim,
  }) => {
    const hw = COVER_WIDTH / 2;
    const ht = thickness / 2;
    const topY = FLOOR_Y - height;
    const botY = FLOOR_Y;

    const toWorld = (lx, ly, lz) => {
      const r = rotateY({ x: lx, y: ly, z: lz }, yawRad);
      return {
        x: centerX + r.x,
        y: r.y,
        z: centerZ + r.z,
      };
    };

    const corners = {
      ftl: toWorld(-hw, topY, +ht),
      ftr: toWorld(+hw, topY, +ht),
      fbr: toWorld(+hw, botY, +ht),
      fbl: toWorld(-hw, botY, +ht),
      btl: toWorld(-hw, topY, -ht),
      btr: toWorld(+hw, topY, -ht),
      bbr: toWorld(+hw, botY, -ht),
      bbl: toWorld(-hw, botY, -ht),
    };

    const faceDefs = [
      {
        kind: 'spine',
        pts3: [corners.btl, corners.ftl, corners.fbl, corners.bbl],
        localNormal: { x: -1, y: 0, z: 0 },
      },
      {
        kind: 'foreEdgePages',
        pts3: [corners.ftr, corners.btr, corners.bbr, corners.fbr],
        localNormal: { x: +1, y: 0, z: 0 },
      },
      {
        kind: 'topPages',
        pts3: [corners.btl, corners.btr, corners.ftr, corners.ftl],
        localNormal: { x: 0, y: -1, z: 0 },
      },
      {
        kind: 'backCover',
        pts3: [corners.btr, corners.btl, corners.bbl, corners.bbr],
        localNormal: { x: 0, y: 0, z: -1 },
      },
      {
        kind: 'frontCover',
        pts3: [corners.ftl, corners.ftr, corners.fbr, corners.fbl],
        localNormal: { x: 0, y: 0, z: +1 },
      },
    ];

    const visibleFaces = [];
    for (const def of faceDefs) {
      const fc = {
        x: (def.pts3[0].x + def.pts3[2].x) / 2,
        y: (def.pts3[0].y + def.pts3[2].y) / 2,
        z: (def.pts3[0].z + def.pts3[2].z) / 2,
      };
      const worldNormal = rotateY(def.localNormal, yawRad);
      const viewVec = {
        x: camX - fc.x,
        y: camY - fc.y,
        z: CAMERA_Z - fc.z,
      };
      const facing = worldNormal.x * viewVec.x + worldNormal.y * viewVec.y + worldNormal.z * viewVec.z;
      if (facing <= 0) continue;

      const pts2 = def.pts3.map((p) => projectPoint(p, parallaxX, parallaxY));
      const avgDepth = pts2.reduce((sum, p) => sum + p.depth, 0) / pts2.length;

      visibleFaces.push({
        kind: def.kind,
        pts2,
        shade: computeShade(worldNormal),
        avgDepth,
      });
    }

    visibleFaces.sort((a, b) => b.avgDepth - a.avgDepth);

    const floorAnchor = projectPoint({ x: centerX, y: FLOOR_Y, z: centerZ }, parallaxX, parallaxY);
    const shadowWidth = lerp(thickness * 1.15, COVER_WIDTH * 1.05, openT) * floorAnchor.scale;
    const shadowHeight = lerp(18, 28, openT) * floorAnchor.scale;

    return {
      index,
      item,
      appearance,
      isHero,
      isPeek,
      isPageStub,
      pageDirection,
      edgeDim,
      openT,
      hoverAmount,
      yawRad,
      sortDepth: CAMERA_Z - centerZ + absDist * 4,
      floorShadow: {
        cx: floorAnchor.x,
        cy: floorAnchor.y + 4 * floorAnchor.scale,
        rx: shadowWidth / 2,
        ry: shadowHeight / 2,
        alpha: lerp(0.14, 0.24, openT),
      },
      faces: visibleFaces,
    };
  };

  const renderedEntries = [];
  for (let index = renderStart; index <= renderEnd; index += 1) {
    const spec = specs[index];
    const distFromFocus = index - focusFloat;
    const absDist = Math.abs(distFromFocus);
    const openT = smoothstep(clamp(1 - absDist, 0, 1));
    const hoverAmount = clamp(state.hoverAmounts?.[index] ?? 0, 0, 1);
    const isPeek = index < visibleWindow.start || index > visibleWindow.end;
    const distBeyond = index < visibleWindow.start
      ? (visibleWindow.start - index) - Math.max(0, heroIndex - focusFloat)
      : (index - visibleWindow.end) - Math.max(0, focusFloat - heroIndex);
    const edgeDim = isPeek ? clamp(0.68 + 0.14 * clamp(distBeyond, 0, 1), 0.68, 0.92) : 0;

    const wingX = lerp(offsetsFloor[index], offsetsCeil[index], fracFocus);
    const centerX = lerp(wingX, 0, openT);
    const centerZ = openT * HERO_POP_Z + (1 - openT) * hoverAmount * HOVER_POP_Z - edgeDim * 24;

    // Wing yaw angles: left faces forward-left spine + inward right cover; right faces forward-right spine + inward left backCover
    const distStep = clamp((absDist - 1) / 3, 0, 1);
    const wingDeg = distFromFocus <= 0
      ? lerp(74, 84, distStep) - hoverAmount * 6
      : lerp(106, 96, distStep) + hoverAmount * 6;
    const yawRad = degToRad(lerp(wingDeg, 0, openT));

    renderedEntries.push({
      index,
      centerX,
      openT,
      absDist,
      book: projectFacetedBook({
        index,
        item: spec.item,
        appearance: spec.appearance,
        thickness: spec.thickness,
        height: spec.height,
        centerX,
        centerZ,
        yawRad,
        openT,
        hoverAmount,
        absDist,
        isHero: index === heroIndex && openT > 0.5,
        isPeek,
        isPageStub: false,
        pageDirection: null,
        edgeDim,
      }),
    });
  }

  const visibleBooks = renderedEntries.map((entry) => entry.book);
  const STUB_THICKNESS = 46;
  const STUB_HEIGHT = resolveBookHeight(86);

  if (options?.hasPrevPage && visibleWindow.start === 0 && renderedEntries.length > 0) {
    const firstEntry = renderedEntries[0];
    const firstSpec = specs[0];
    const leftAnchorX = lerp(
      firstEntry.centerX - (firstSpec.thickness + 6) / 2 - WING_GAP,
      -HERO_GAP,
      firstEntry.openT,
    );
    const stubX = leftAnchorX - (STUB_THICKNESS + 6) / 2;
    visibleBooks.push(
      projectFacetedBook({
        index: -1,
        item: {
          bank_item_id: '__page_prev__',
          display_name: 'Trang trước',
          version_count: 0,
          metadata: {},
        },
        appearance: { tone: 'espresso', widthPx: STUB_THICKNESS, heightPct: 86 },
        thickness: STUB_THICKNESS,
        height: STUB_HEIGHT,
        centerX: stubX,
        centerZ: -26,
        yawRad: degToRad(84),
        openT: 0,
        hoverAmount: 0,
        absDist: firstEntry.absDist + 1,
        isHero: false,
        isPeek: true,
        isPageStub: true,
        pageDirection: 'prev',
        edgeDim: 0.92,
      }),
    );
  }

  if (options?.hasNextPage && visibleWindow.end === items.length - 1 && renderedEntries.length > 0) {
    const lastIdx = items.length - 1;
    const lastEntry = renderedEntries[renderedEntries.length - 1];
    const lastSpec = specs[lastIdx];
    const rightAnchorX = lerp(
      lastEntry.centerX + (lastSpec.thickness + 6) / 2 + WING_GAP,
      HERO_GAP,
      lastEntry.openT,
    );
    const stubX = rightAnchorX + (STUB_THICKNESS + 6) / 2;
    visibleBooks.push(
      projectFacetedBook({
        index: items.length,
        item: {
          bank_item_id: '__page_next__',
          display_name: 'Trang sau',
          version_count: 0,
          metadata: {},
        },
        appearance: { tone: 'espresso', widthPx: STUB_THICKNESS, heightPct: 86 },
        thickness: STUB_THICKNESS,
        height: STUB_HEIGHT,
        centerX: stubX,
        centerZ: -26,
        yawRad: degToRad(96),
        openT: 0,
        hoverAmount: 0,
        absDist: lastEntry.absDist + 1,
        isHero: false,
        isPeek: true,
        isPageStub: true,
        pageDirection: 'next',
        edgeDim: 0.92,
      }),
    );
  }

  // Painter's order: draw farthest (back/outermost) first, Hero center last
  visibleBooks.sort((a, b) => b.sortDepth - a.sortDepth);

  return {
    books: visibleBooks,
    heroIndex,
    hasOverflowLeft: visibleWindow.start > 0 || Boolean(options?.hasPrevPage),
    hasOverflowRight: visibleWindow.end < items.length - 1 || Boolean(options?.hasNextPage),
  };
}

/**
 * Hit-tests the 3D scene in logical coordinates, returning the frontmost book hit.
 */
export function hitTestBookshelfScene(scene, logicalX, logicalY) {
  if (!scene || !Array.isArray(scene.books)) return null;
  for (let i = scene.books.length - 1; i >= 0; i -= 1) {
    const book = scene.books[i];
    for (let j = book.faces.length - 1; j >= 0; j -= 1) {
      if (isPointInPolygon(logicalX, logicalY, book.faces[j].pts2)) {
        return book.isPageStub
          ? {
              index: book.index,
              bankItemId: book.item.bank_item_id,
              isHero: book.isHero,
              isPageStub: true,
              pageDirection: book.pageDirection ?? null,
            }
          : {
              index: book.index,
              bankItemId: book.item.bank_item_id,
              isHero: book.isHero,
            };
      }
    }
  }
  return null;
}
