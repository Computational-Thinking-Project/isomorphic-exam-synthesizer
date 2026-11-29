# Continuous paper mesh study handoff

> Dọn asset 29/11: media/pilot dư và study cũ đã loại theo manifest ở
> `reviews/asset-prune-20261129`. Metadata/log dưới đây là lịch sử; xem
> [danh mục hiện hành](../../ASSETS.md) để xác định runtime và nguồn đang giữ.

Date: 2026-11-25. Branch: feat/ui-walkthrough_v2. Role: FE Developer, with Designer perspective. No commit or push.

## Delivered

PAPER_FOLD_STUDY.html is a separate portable motion study. It does not replace the current PREVIEW transition. Source is in src/studies/paper-fold/. No runtime file in the existing S00 to S05 screens/stage was edited in this change. No dependencies, frontend/src, backend, v1 walkthrough or Figma changes.

The model uses one ruled sheet with fixed UVs, 1015 persistent vertices, 1728 triangles and a fixed first-row center. An integrated curl rig deforms continuously toward a radially pleated fan rig, with a small per-row delay. Cross-section width stays constant. Every rendered pose updates the same position and normal buffers. The paper surface is opaque throughout; the renderer's alpha blend is only for the stationary contact-shadow plane and optional wireframe. There is no swapping between the four prior raster poses in this model.

The model has procedural algebra ink, double-sided warm paper shading, and a static approximate contact shadow. A CPU reference image does not exercise the actual shader or texture. The source PNGs appear only as reference thumbnails on the right.

Controls: forward/reverse, pause, scrub, 1000/1200/1600ms duration and wireframe. No autoplay or looping. Reversing starts from the current shape. Reduced motion settles immediately; manual scrubbing remains. Tab hiding and bfcache pause; leaving disposes RAF, GPU resources and listeners. Context loss pauses with feedback; restoration recreates resources without replaying the animation.

Build adds a separate IIFE HTML output. The Vite/Tailwind content scanner excludes isolated study sources to avoid changing the main UI's CSS through unrelated study strings. Launcher and walkthrough README link to the study.

## Verified

- [baseline.json](baseline.json) and before/: existing source/package/PREVIEW hashes and build/document snapshots.
- [check-mesh.mjs](check-mesh.mjs), [results.json](results.json): 19 passing geometry/player/resource and simulated mount checks. Includes 121 geometry samples, finite coordinates/normals, stable indices/buffers, cross-section width, fixed spine center, continuity at nearby progress values, deterministic endpoints, sampled camera containment, interruption, reduced motion, context failure/restoration, bfcache and cleanup.
- [cpu-reference.png](cpu-reference.png): six CPU-rasterized geometry samples labelled CPU REFERENCE - NOT BROWSER QA. Inspected to catch an initial mid-fold overshoot/clipping and revise the rig before the final geometry checks. The final rig is interpolated geometrically, not by linearly interpolating wrapped bend angles that temporarily unroll too far.
- [render-reference.mjs](render-reference.mjs) regenerates the geometry reference using the same projection/model, with a simple CPU material. Needs the pre-existing local ffmpeg executable and Windows Arial font only for this optional evidence command; neither is needed to open the study or run the normal build.
- Final build/verify and artifact sizes/hashes are recorded in artifact.json.

## Not yet verified / integration gate

The browser tool already rejected local file protocol in this chat. No alternate surface, CDP, indirect browser execution or local server was used to bypass it. Native Chrome shader compilation/linking, texture orientation, actual GPU rendering, context restoration, focus, geometry, reduced motion and frame pacing are not verified. Simulated WebGL mocks do not demonstrate hardware support or FPS. No Designer/user acceptance.

This is a visual rig prototype, not physical origami. It does not preserve every centerline length, solve bending energy, collisions or self-intersection. Mid-fold overlaps and the departure/arrival silhouette need visual review. The starting shape is a simplified curled sheet and the ending shape a radial pleated fan, not an exact reproduction of the original multi-layer sculptures.

Next: user opens the study and reviews the shape at 0/25/50/75/100%, at normal speed and by scrubbing. Only after a shape choice should this renderer replace the S01 to S02 bridge or the persistent PNG artwork. Existing workflow functionality and raster assets remain intact.

## References and skills

- User reference: Gemini-generated clip supplied in this chat, approximately 2.0 to 4.3 seconds for the original motion direction. No frames from the clip were embedded into the implementation.
- Existing spiral/fan PNGs in assets/s00-s02/ are visual references only, unchanged.
- design-motion-principles, Create mode: contextual timing, interruption, no loops and reduced motion. Native mesh deformation is the explicitly requested exception to CSS transform-only motion.
- [Khronos WebGL specification](https://registry.khronos.org/webgl/specs/latest/1.0/): buffer updates and context-loss behavior.
- [MDN shader compile status](https://developer.mozilla.org/en-US/docs/Web/API/WebGLRenderingContext/getShaderParameter): compile failure handling. API documentation is not evidence that these shaders ran in Chrome.
