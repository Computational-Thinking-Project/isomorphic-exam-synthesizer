# Current UI publication - 30/11/2026

Scope: docs/ui-walkthrough_v2, on feat/ui-walkthrough_v2 from13fff69. This
package publishes the latest source/assets/PREVIEW only. Older S02->S03 runtime
exports, before snapshots, intermediate reviews and unrelated S06 design plans
remain local and are excluded from this commit series. Existing files already
tracked at13fff69 are not removed or republished as new revisions.

## Current behavior

- S00/S01 and S01->S02 retain the shared paper layer/33frame1100ms runtime.
- S02 uses five/seven grid tracks. Artwork fits measured controls/list bounds,
  maintains a16px gap before the list and at most24px left bleed. Typical fan
  width540px at1366x650 and568px at1440x900/1920x1080, source-derived estimates.
- S01 landing aligns with S02's canonical frame0000 from the new pack; differing
  source silhouettes remain a limitation rather than a pixel-perfect morph.
- S02->S03 uses ui-alpha-v004:93lossless RGBA1440x350 crops, indices16opening,
  every150..225 for76rolling poses and endpoint299. Common crop[0,428,1440,778].
- Seven-second timeline: opening1250ms, rolling3250ms, endpoint4600ms then
 2400ms stable. Main roll ends2513.889ms, deceleration ends4500ms. Maximum rolling
 pose interval98.62ms, minimum25.794ms, mean43.333ms; not measured display FPS.
- Source band starts at viewport x=0, desired36vh constrained by controls;
  reader reserves128..238px/22vh at its bottom. Horizontal placement settles
 912.5ms before first solid ribbon reaches the edge around986.66ms; scale/Y
 settle1250ms. No per-pose crop recentering or crossfade.
- UI panels reveal at120/180ms for280ms and remain usable while art runs.
  Same navigation epoch drives placement/playback. Direct/back/keyboard/reduced
  use posters. Hidden/decode latency joins the clock; expiration, cancellation,
  failed media and poster handover have cleanup/fallback handling.

## Published inputs and cost

Current source includes raw300 RGB and matte300 RGBA images. Their v001 names
are input versions still used by the latest runtime, not retired runtime packs.
The matte manifest maps original/source hashes. The current mask generator
retains authored guides; historical review/output baselines are local only.

Runtime packet10,133,086bytes. Decoded RGBA estimate187,488,000bytes/~178.8MiB,
not measured peak memory. Decode concurrency3, full S01 cache released before
loading this pack; source pack released on completion/exit. Raw/matte300sets
are not embedded in PREVIEW. No Blender/WebGL or opaque video runtime.

## Validation

- tests.txt:63pass, controller clock/deadline/93pose playback, dense gaps,
  stable no-extra-paint window, cleanup, poster/placement and source UI cases.
  Fake DOM/clock/WAAPI, React SSR/motion stubs; not native browser acceptance.
- build.txt:2082modules, PREVIEW33,381,656bytes,
  SHA256d7e7654bb8fc68a6fb4e6e5adb640ae6a69508146d77b87b668af131ac0479dd.
- verify.txt:142local assets,93registered frames,7000ms, syntax, image/source
  hashes, no middle dots or functional-screen italics pass after build.
- checks.json:600source hashes,93exact fullRGBA roundtrips including transparent
  RGB;52existing crops unchanged +41new source crops in the final pack.
- pose-differences.json: image-space premultiplied RGB+alpha difference proxy,
  not physical3D velocity, native FPS or proof of perceived smoothness.
- Commit selection uses explicit file/directory paths. No broad git add.

## Pending

No native Chrome playback/layout/decode/FPS/memory/focus/zoom/reduced-motion QA,
Designer or user acceptance. No server/CDP/alternate-surface bypass of the file
URL restriction. Source matte/crop, text and baked material/light artifacts may
remain; source silhouette handover is not perfect. Prototype remains mock,
without real auth/parser/AI/server persistence or PDF export.
