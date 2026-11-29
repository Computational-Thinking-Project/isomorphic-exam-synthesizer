# Continuous paper fold study

Date: 2026-11-25. Branch: feat/ui-walkthrough_v2. Role: FE Developer.

User approved starting a separate continuous mesh study before integration. Keep the existing S00 to S05 walkthrough, paper poses and crossfade bridge unchanged until the new shape is reviewed.

1. Save existing source/package/preview hashes.
2. Build a procedural ruled paper mesh with fixed topology. Integrate its centerline along a curl-to-accordion angle field, interpolate a single progress value, and recompute positions/normals. No image swaps or opacity blending in the mesh motion. This is a geometric approximation, not a collision-aware paper physics simulation.
3. Render with native WebGL, warm ivory material and restrained algebra texture. Keep all controls in HTML. No new dependencies, external model, backend/API or Figma changes.
4. Provide a separate portable PAPER_FOLD_STUDY.html with forward/reverse, pause, a scrub slider, wireframe toggle and duration controls. No automatic looping. Reduced motion settles directly; tab hiding pauses; context loss has a recoverable state; renderer and controls clean up on exit.
5. Validate geometry continuity/topology, deterministic samples, controller interruption and resource lifecycle. Produce clearly labelled CPU reference renders for inspecting the shape, not browser evidence.
6. npm run build generates both PREVIEW and study; npm run verify checks both. Record final sizes/hashes, untouched runtime source and browser limitations. Browser file URL access was already rejected; no workaround, native app, CDP or local server will be used to bypass that restriction.

Skill: design-motion-principles, Create mode. Context: expressive entry into a productivity tool. Primary Jakub for a smooth landing; Emil for explicit controls, no loops and reduced motion. 1200ms initial duration for the large folding object, configurable for study.

API reference checked: https://registry.khronos.org/webgl/specs/latest/1.0/ and https://developer.mozilla.org/en-US/docs/Web/API/WebGLRenderingContext/getShaderParameter. These describe API behavior, not validation of this implementation or an achieved frame rate.
