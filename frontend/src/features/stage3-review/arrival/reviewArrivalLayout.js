const WINDOWS = Object.freeze({
  '1440x915': { left: -240, top: -82 },
  '1366x650': { left: -277, top: -215 },
  '1920x1080': { left: 0, top: 0 },
});

// CSS pixels, never screen resolution or a nearest-size responsive approximation.
export function selectReviewVariant(width, height, viewportScale = 1) {
  const id = `${width}x${height}`;
  // Density does not change CSS geometry. Registration is checked separately.
  if (viewportScale !== 1 || !WINDOWS[id]) return null;
  return { id, width, height, canvasWidth: 1920, canvasHeight: 1080, ...WINDOWS[id] };
}

export function geometryMatches(a, b, tolerance = 0.5) {
  if (!a || !b || a.length !== b.length) return false;
  return a.every((n, i) => Number.isFinite(n) && Math.abs(n - b[i]) <= tolerance);
}

// Project the native untransformed plane through its matrix and parent's perspective.
export function projectReviewCorners({ left, top, width, height, origin, matrix, scene, perspective, perspectiveOrigin }) {
  return [[0,0],[width,0],[width,height],[0,height]].map(([x,y]) => {
    const dx=x-origin[0], dy=y-origin[1];
    const tx=matrix.m11*dx+matrix.m21*dy+matrix.m41;
    const ty=matrix.m12*dx+matrix.m22*dy+matrix.m42;
    const z=matrix.m13*dx+matrix.m23*dy+matrix.m43;
    const factor=perspective/(perspective-z);
    const sx=left+origin[0]+tx, sy=top+origin[1]+ty;
    return [scene.left+perspectiveOrigin[0]+(sx-perspectiveOrigin[0])*factor,
      scene.top+perspectiveOrigin[1]+(sy-perspectiveOrigin[1])*factor];
  });
}

export function measureReviewGeometry(root, win = window) {
  const scene = root.querySelector('[data-review-scene]');
  if (!scene) return null;
  const sceneRect=scene.getBoundingClientRect(), css=win.getComputedStyle(scene);
  const perspective=parseFloat(css.perspective);
  if (!(perspective > 0)) return null;
  const perspectiveOrigin=css.perspectiveOrigin.split(' ').map(parseFloat);
  const regions=['paper','mirror'].map(side => {
    const pose=root.querySelector(`[data-review-pose="${side}"]`), style=win.getComputedStyle(pose);
    return { side, cornersCSSpx:projectReviewCorners({ left:pose.offsetLeft,top:pose.offsetTop,
      width:parseFloat(style.width),height:parseFloat(style.height),
      origin:style.transformOrigin.split(' ').map(parseFloat), matrix:new win.DOMMatrixReadOnly(style.transform),
      scene:sceneRect,perspective,perspectiveOrigin }) };
  });
  const rootRect=root.getBoundingClientRect();
  return { regions, signature:[win.innerWidth,win.innerHeight,win.visualViewport?.scale ?? 1,
    rootRect.left,rootRect.top,rootRect.width,rootRect.height, ...regions.flatMap(r=>r.cornersCSSpx.flat())] };
}

// Excludes animated transforms, so a duplicate resize cannot mistake arrival for layout change.
export function reviewLayoutSignature(root, win = window) {
  const values=[win.innerWidth,win.innerHeight,win.visualViewport?.scale ?? 1];
  for (const selector of ['[data-review-scene]','[data-review-pose="paper"]','[data-review-pose="mirror"]']) {
    const element=root?.querySelector(selector);
    if (element) values.push(element.offsetLeft,element.offsetTop,element.offsetWidth,element.offsetHeight);
  }
  return values;
}

export function resolveReviewArrivalStrategy({ variant, geometry, previousGeometry, profile, mediaReady }) {
  if (!variant) return { kind:'dom-rotation', reason:'unsupported-video-geometry' };
  if (variant.productRegistration !== 'verified') return { kind:'dom-rotation', reason:'product-registration-pending' };
  if (!geometryMatches(geometry?.signature,previousGeometry?.signature))
    return { kind:'dom-rotation', reason:'unstable-video-geometry' };
  const registered=profile?.regions?.length === 2 && profile.regions.every(expected => {
    const actual=geometry.regions.find(r=>r.side===expected.side);
    return geometryMatches(actual?.cornersCSSpx.flat(),expected.cornersCSSpx.flat(),2);
  });
  if (!registered) return { kind:'dom-rotation', reason:'unregistered-video-geometry' };
  return mediaReady ? { kind:'video', reason:null } : { kind:'dom-rotation', reason:'video-not-ready' };
}
