import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ASTROLABE_SYMBOLS,
  KEY_LIGHT,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  SHEET_LENGTH,
  SHOWCASE_PASSAGE_PHASE,
  buildAstrolabeOrbitGeometry,
  buildDraftingFloorGeometry,
  buildMirrorGeometry,
  buildPaperRibbonMesh,
  buildPassageWaves,
  computeDynamicYaw,
  normalizeArtworkVersions,
  project3D,
} from './s05MirrorGeometry.js';

test('normalizeArtworkVersions clamps 1..4 and defaults null/invalid to 3', () => {
  assert.equal(normalizeArtworkVersions(null), 3);
  assert.equal(normalizeArtworkVersions(undefined), 3);
  assert.equal(normalizeArtworkVersions(0), 3);
  assert.equal(normalizeArtworkVersions(1), 1);
  assert.equal(normalizeArtworkVersions(2), 2);
  assert.equal(normalizeArtworkVersions(3), 3);
  assert.equal(normalizeArtworkVersions(4), 4);
  assert.equal(normalizeArtworkVersions(9), 4);
});

test('project3D keeps incoming x<0 in front (smaller depth) than outgoing x>0 behind mirror', () => {
  const incoming = project3D({ x: -1, y: 0, z: 0 }, 560, 315);
  const mirrorCenter = project3D({ x: 0, y: 0, z: 0 }, 560, 315);
  const outgoing = project3D({ x: 1, y: 0, z: 0 }, 560, 315);

  for (const pt of [incoming, mirrorCenter, outgoing]) {
    assert.ok(Number.isFinite(pt.x));
    assert.ok(Number.isFinite(pt.y));
    assert.ok(Number.isFinite(pt.depth));
    assert.ok(pt.perspective > 0);
  }
  assert.ok(incoming.x < mirrorCenter.x && mirrorCenter.x < outgoing.x);
  assert.ok(incoming.depth < mirrorCenter.depth && mirrorCenter.depth < outgoing.depth);
});

test('buildMirrorGeometry returns finite 4-vertex mirror frame, bevels, and grounded shadow', () => {
  const geo = buildMirrorGeometry(560, 315);
  assert.equal(geo.outerQuad.length, 4);
  assert.equal(geo.innerQuad.length, 4);
  assert.equal(geo.rightBevelQuad.length, 4);
  assert.equal(geo.shadowPoly.length, 6);
  for (const pt of [...geo.outerQuad, ...geo.innerQuad, ...geo.rightBevelQuad, ...geo.shadowPoly]) {
    assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y));
  }
});

test('buildPaperRibbonMesh meets continuously at mirror plane center (x=0, y=0)', () => {
  const mirrorOrigin = project3D({ x: 0, y: 0, z: 0 }, 560, 315);
  const inMesh = buildPaperRibbonMesh({ side: 'in', phase: 0.4, width: 560, height: 315 });
  assert.ok(Math.abs(inMesh.boundaryPoint.x - mirrorOrigin.x) < 0.01);
  assert.ok(Math.abs(inMesh.boundaryPoint.y - mirrorOrigin.y) < 0.01);

  for (let index = 0; index < 4; index += 1) {
    const outMesh = buildPaperRibbonMesh({
      side: 'out',
      index,
      total: 4,
      phase: 0.4,
      width: 560,
      height: 315,
    });
    assert.ok(Math.abs(outMesh.boundaryPoint.x - mirrorOrigin.x) < 0.01);
    assert.ok(Math.abs(outMesh.boundaryPoint.y - mirrorOrigin.y) < 0.01);
  }
});

test('outgoing ribbons spread cleanly across N=1..4 and differentiate ai_generation vs shuffle_only', () => {
  const spreads4 = [0, 1, 2, 3].map((index) =>
    buildPaperRibbonMesh({ side: 'out', index, total: 4, phase: 0.25 }).targetY,
  );
  assert.deepEqual(spreads4, [-0.78, -0.26, 0.26, 0.78]);

  const aiMesh = buildPaperRibbonMesh({
    side: 'out',
    index: 0,
    total: 3,
    generationMode: 'ai_generation',
  });
  const shuffleMesh = buildPaperRibbonMesh({
    side: 'out',
    index: 1,
    total: 3,
    generationMode: 'shuffle_only',
  });

  assert.equal(aiMesh.bars.length, 9);
  assert.equal(shuffleMesh.bars.length, 9);
  for (const bar of [...aiMesh.bars, ...shuffleMesh.bars]) {
    assert.ok(['inkStrong', 'ink', 'inkSoft'].includes(bar.tone));
    assert.ok(bar.v1 > bar.v0, 'pill exam lines span across sheet width along v');
  }
  assert.notDeepEqual(
    aiMesh.bars.map((b) => b.v1),
    shuffleMesh.bars.map((b) => b.v1),
  );
});

test('KEY_LIGHT is normalized, computeDynamicYaw loops seamlessly, and slices expose diffuse/specular lighting', () => {
  assert.equal(LOGICAL_WIDTH, 960);
  assert.equal(LOGICAL_HEIGHT, 540);
  const lightLen = Math.hypot(KEY_LIGHT.x, KEY_LIGHT.y, KEY_LIGHT.z);
  assert.ok(Math.abs(lightLen - 1) < 1e-6, 'KEY_LIGHT must be a unit vector');
  assert.ok(KEY_LIGHT.x > 0 && KEY_LIGHT.y > 0 && KEY_LIGHT.z > 0, 'KEY_LIGHT comes from upper-right-front');

  const yaw0 = computeDynamicYaw(0);
  const yawQuarter = computeDynamicYaw(0.25);
  const yaw1 = computeDynamicYaw(1);
  assert.ok(Math.abs(yaw0 - yaw1) < 1e-9, 'computeDynamicYaw must match cleanly at loop seam (0 and 1)');
  assert.notEqual(yawQuarter, yaw0, 'yaw should breathe organically mid-loop');
  assert.equal(computeDynamicYaw(0.25, { paused: true }), yaw0, 'paused state freezes yaw');
  assert.equal(computeDynamicYaw(0.25, { complete: true }), yaw0, 'complete state freezes yaw');

  const geo = buildMirrorGeometry(LOGICAL_WIDTH, LOGICAL_HEIGHT, yawQuarter);
  assert.ok(geo.lightPool.x > geo.slit.mid.x, 'studio light pool stays shifted toward right key light');
  assert.ok(geo.contactShadow.rx > 0 && geo.contactShadow.ry > 0);
  assert.equal(geo.litRimEdges.length, 3);

  const mesh = buildPaperRibbonMesh({
    side: 'out',
    index: 0,
    total: 3,
    phase: 0.25,
    yawRad: yawQuarter,
  });
  for (const slice of mesh.slices) {
    assert.ok(slice.diffuse >= 0 && slice.diffuse <= 1);
    assert.ok(slice.specular >= 0 && slice.specular <= 1);
  }
});

test('buildPassageWaves models finite passage, slit reactivity, trailing-edge clearing, and bar clipping', () => {
  const start = buildPassageWaves(0);
  const end = buildPassageWaves(1);
  assert.equal(start.waves.length, 2);
  assert.ok(Math.abs(start.slitIntensity - end.slitIntensity) < 1e-9);
  assert.ok(Math.abs(start.waves[0].headS - end.waves[0].headS) < 1e-9);

  // Mid-passage showcase phase: sheet actively straddles x=0 so both incoming and outgoing curl are visible.
  const crossing = buildPassageWaves(SHOWCASE_PASSAGE_PHASE);
  const activeWave = crossing.waves[0];
  assert.ok(activeWave.tailS < 0 && activeWave.headS > 0, 'showcase wave must straddle x=0');
  assert.ok(crossing.slitIntensity > 0.85, 'mirror slit must glow brightly while sheet intersects x=0');

  const inCross = buildPaperRibbonMesh({
    side: 'in',
    phase: SHOWCASE_PASSAGE_PHASE,
    sStart: activeWave.tailS,
    sEnd: Math.min(0, activeWave.headS),
    sheetTailS: activeWave.tailS,
    sheetLength: SHEET_LENGTH,
    alpha: activeWave.alpha,
  });
  const outCross = buildPaperRibbonMesh({
    side: 'out',
    index: 0,
    total: 3,
    phase: SHOWCASE_PASSAGE_PHASE,
    sStart: Math.max(0, activeWave.tailS),
    sEnd: activeWave.headS,
    sheetTailS: activeWave.tailS,
    sheetLength: SHEET_LENGTH,
    alpha: activeWave.alpha,
  });
  assert.ok(inCross.slices.length > 0 && inCross.sEnd === 0);
  assert.ok(outCross.slices.length > 0 && outCross.sStart === 0);
  assert.ok(inCross.bars.length > 0 && outCross.bars.length > 0, 'bars must slide across x=0');

  // Gap phase (0.22): wave 1 already cleared mirror (tailS > 0), wave 0 still approaching (headS < 0).
  const gap = buildPassageWaves(0.22);
  assert.ok(gap.slitIntensity < 0.25, 'slit intensity must calm down when no sheet intersects x=0');
  const clearedWave = gap.waves[1];
  assert.ok(clearedWave.tailS > 0, 'trailing edge must separate cleanly from mirror plane');

  // Trailing edge cleared: no incoming mesh, outgoing sheet begins past x=0.
  const emptyIn = buildPaperRibbonMesh({
    side: 'in',
    phase: 0.22,
    sStart: clearedWave.tailS,
    sEnd: Math.min(0, clearedWave.headS),
    sheetTailS: clearedWave.tailS,
    sheetLength: SHEET_LENGTH,
  });
  const detachedOut = buildPaperRibbonMesh({
    side: 'out',
    index: 1,
    total: 3,
    phase: 0.22,
    sStart: Math.max(0, clearedWave.tailS),
    sEnd: clearedWave.headS,
    sheetTailS: clearedWave.tailS,
    sheetLength: SHEET_LENGTH,
  });
  assert.equal(emptyIn.slices.length, 0);
  assert.ok(detachedOut.sStart > 0 && detachedOut.slices.length > 0);

  // Complete state rests detached on the right with no incoming sheet.
  const settled = buildPassageWaves(0.1, { complete: true });
  assert.equal(settled.waves.length, 1);
  assert.ok(settled.waves[0].tailS > 0);
});

test('bars are tessellated per paper slice and stay flush inside curved parent slices at every timestamp', () => {
  for (const phase of [0.1, 0.35, 0.475, 0.72]) {
    const { waves } = buildPassageWaves(phase);
    for (const wave of waves) {
      if (wave.alpha <= 0.005) continue;
      const candidates = [];
      if (wave.tailS < 0) {
        candidates.push(buildPaperRibbonMesh({
          side: 'in',
          phase,
          sStart: wave.tailS,
          sEnd: Math.min(0, wave.headS),
          sheetTailS: wave.tailS,
          sheetLength: SHEET_LENGTH,
          alpha: wave.alpha,
        }));
      }
      if (wave.headS > 0) {
        candidates.push(buildPaperRibbonMesh({
          side: 'out',
          index: 0,
          total: 3,
          phase,
          sStart: Math.max(0, wave.tailS),
          sEnd: wave.headS,
          sheetTailS: wave.tailS,
          sheetLength: SHEET_LENGTH,
          alpha: wave.alpha,
        }));
      }

      for (const mesh of candidates) {
        if (!mesh.slices.length) continue;
        // A full sheet span must subdivide its bars into multiple curved slices and emit one start/end cap per bar.
        if (mesh.sEnd - mesh.sStart >= SHEET_LENGTH * 0.8) {
          assert.ok(mesh.bars.length > 0);
          for (const bar of mesh.bars) {
            assert.ok(bar.v1 > bar.v0 && bar.v1 - bar.v0 >= 0.8, `bar ${bar.id} must span sheet width`);
            assert.ok(bar.segments.length >= 2, `bar ${bar.id} must tessellate across curved slices at phase ${phase}`);
            const startCaps = bar.segments.filter((seg) => seg.capStart);
            const endCaps = bar.segments.filter((seg) => seg.capEnd);
            assert.equal(startCaps.length, 1, `bar ${bar.id} must emit exactly one start cap`);
            assert.equal(endCaps.length, 1, `bar ${bar.id} must emit exactly one end cap`);
            assert.ok(startCaps[0].capStart.r > 0 && Number.isFinite(startCaps[0].capStart.x) && Number.isFinite(startCaps[0].capStart.y));
            assert.ok(endCaps[0].capEnd.r > 0 && Number.isFinite(endCaps[0].capEnd.x) && Number.isFinite(endCaps[0].capEnd.y));
            assert.equal(startCaps[0].capStart.poly.length, 6);
            assert.equal(endCaps[0].capEnd.poly.length, 6);
            for (const pt of [...startCaps[0].capStart.poly, ...endCaps[0].capEnd.poly]) {
              assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y));
            }
          }
        }
        for (const slice of mesh.slices) {
          const minX = Math.min(slice.tl.x, slice.tr.x, slice.br.x, slice.bl.x) - 1.5;
          const maxX = Math.max(slice.tl.x, slice.tr.x, slice.br.x, slice.bl.x) + 1.5;
          const minY = Math.min(slice.tl.y, slice.tr.y, slice.br.y, slice.bl.y) - 1.5;
          const maxY = Math.max(slice.tl.y, slice.tr.y, slice.br.y, slice.bl.y) + 1.5;
          const wvx = slice.bl.x - slice.tl.x;
          const wvy = slice.bl.y - slice.tl.y;
          const wvLen = Math.hypot(wvx, wvy) || 1;
          for (const seg of slice.barQuads) {
            assert.ok(seg.s0 >= mesh.sStart - 1e-9 && seg.s1 <= mesh.sEnd + 1e-9);
            assert.ok(seg.s0 >= slice.s0 - 1e-9 && seg.s1 <= slice.s1 + 1e-9);
            assert.ok(seg.s1 - seg.s0 <= SHEET_LENGTH * 0.06, `bar segment thickness ${seg.s1 - seg.s0} must stay thin along length`);
            const bvx = seg.quad[1].x - seg.quad[0].x;
            const bvy = seg.quad[1].y - seg.quad[0].y;
            const bvLen = Math.hypot(bvx, bvy) || 1;
            const cosSim = (bvx * wvx + bvy * wvy) / (bvLen * wvLen);
            assert.ok(cosSim > 0.92, `bar orientation cosine ${cosSim} must align with sheet width at phase ${phase}`);
            for (const pt of seg.quad) {
              assert.ok(pt.x >= minX && pt.x <= maxX, `bar vertex x=${pt.x} drifted outside slice [${minX}, ${maxX}]`);
              assert.ok(pt.y >= minY && pt.y <= maxY, `bar vertex y=${pt.y} drifted outside slice [${minY}, ${maxY}]`);
            }
          }
        }
      }
    }
  }
});

test('buildAstrolabeOrbitGeometry loops seamlessly, partitions back/front around mirror x=0, stays within 960x540, and uses Algebra symbols only', () => {
  assert.deepEqual(ASTROLABE_SYMBOLS, ['∑', 'f(x)', 'Δ', 'α', 'x²', '≡']);
  assert.equal(ASTROLABE_SYMBOLS.some((symbol) => symbol.includes('∫')), false);

  const start = buildAstrolabeOrbitGeometry({ phase: 0 });
  const end = buildAstrolabeOrbitGeometry({ phase: 1 });
  assert.equal(start.backSegments.length, end.backSegments.length);
  assert.equal(start.frontSegments.length, end.frontSegments.length);
  assert.ok(Math.abs(start.orbitAngle - (end.orbitAngle % (Math.PI * 2))) < 1e-9);
  assert.equal(
    start.backMedallions.map((m) => m.symbol).join(','),
    end.backMedallions.map((m) => m.symbol).join(','),
  );

  for (const phase of [0, 0.125, 0.25, 0.475, 0.65, 0.85, 1]) {
    const yawRad = computeDynamicYaw(phase);
    const orbit = buildAstrolabeOrbitGeometry({
      width: LOGICAL_WIDTH,
      height: LOGICAL_HEIGHT,
      yawRad,
      phase,
    });

    assert.ok(orbit.backSegments.length > 0 && orbit.frontSegments.length > 0);
    assert.ok(orbit.backMeridian.length > 0 && orbit.frontMeridian.length > 0);
    assert.ok(orbit.backTicks.length > 0 && orbit.frontTicks.length > 0);
    assert.equal(orbit.backMedallions.length + orbit.frontMedallions.length, 6);

    for (const seg of orbit.backSegments) {
      assert.ok(seg.xMid >= 0);
      for (const pt of seg.quad) {
        assert.ok(pt.x >= 0 && pt.x <= LOGICAL_WIDTH, `back segment x=${pt.x} outside canvas at phase=${phase}`);
        assert.ok(pt.y >= 0 && pt.y <= LOGICAL_HEIGHT, `back segment y=${pt.y} outside canvas at phase=${phase}`);
      }
    }
    for (const seg of orbit.frontSegments) {
      assert.ok(seg.xMid < 0);
      for (const pt of seg.quad) {
        assert.ok(pt.x >= 0 && pt.x <= LOGICAL_WIDTH, `front segment x=${pt.x} outside canvas at phase=${phase}`);
        assert.ok(pt.y >= 0 && pt.y <= LOGICAL_HEIGHT, `front segment y=${pt.y} outside canvas at phase=${phase}`);
      }
    }
    for (const seg of [...orbit.backMeridian, ...orbit.frontMeridian]) {
      for (const pt of [seg.from, seg.to]) {
        assert.ok(pt.x >= 0 && pt.x <= LOGICAL_WIDTH, `meridian x=${pt.x} outside canvas at phase=${phase}`);
        assert.ok(pt.y >= 0 && pt.y <= LOGICAL_HEIGHT, `meridian y=${pt.y} outside canvas at phase=${phase}`);
      }
    }
    for (const tick of [...orbit.backTicks, ...orbit.frontTicks]) {
      for (const pt of [tick.from, tick.to]) {
        assert.ok(pt.x >= 0 && pt.x <= LOGICAL_WIDTH, `tick x=${pt.x} outside canvas at phase=${phase}`);
        assert.ok(pt.y >= 0 && pt.y <= LOGICAL_HEIGHT, `tick y=${pt.y} outside canvas at phase=${phase}`);
      }
    }
    for (const med of [...orbit.backMedallions, ...orbit.frontMedallions]) {
      assert.ok(ASTROLABE_SYMBOLS.includes(med.symbol));
      assert.ok(med.x >= 0 && med.x <= LOGICAL_WIDTH, `medallion x=${med.x} outside canvas at phase=${phase}`);
      assert.ok(med.y >= 0 && med.y <= LOGICAL_HEIGHT, `medallion y=${med.y} outside canvas at phase=${phase}`);
    }
  }

  const pausedA = buildAstrolabeOrbitGeometry({ phase: 0.1, paused: true });
  const pausedB = buildAstrolabeOrbitGeometry({ phase: 0.75, paused: true });
  assert.equal(pausedA.orbitAngle, pausedB.orbitAngle, 'paused state freezes orbit angle deterministically');

  const completeA = buildAstrolabeOrbitGeometry({ phase: 0.2, complete: true });
  const completeB = buildAstrolabeOrbitGeometry({ phase: 0.9, complete: true });
  assert.equal(completeA.orbitAngle, completeB.orbitAngle, 'complete state settles orbit angle deterministically');
});

test('buildDraftingFloorGeometry returns finite projected compass rings and orthogonal floor axes', () => {
  const floorGeo = buildDraftingFloorGeometry(LOGICAL_WIDTH, LOGICAL_HEIGHT);
  assert.equal(floorGeo.rings.length, 2);
  assert.equal(floorGeo.axes.length, 2);

  for (const ring of floorGeo.rings) {
    assert.ok(ring.points.length >= 49);
    for (const pt of ring.points) {
      assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y) && pt.perspective > 0);
    }
  }
  for (const axis of floorGeo.axes) {
    assert.ok(Number.isFinite(axis.from.x) && Number.isFinite(axis.from.y));
    assert.ok(Number.isFinite(axis.to.x) && Number.isFinite(axis.to.y));
  }
});
