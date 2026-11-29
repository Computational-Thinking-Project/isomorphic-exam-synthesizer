# Integrate approved-for-integration alpha candidate

- User authorizes connecting the latest alpha; this is not final visual acceptance of its matte.
- Preserve frames-alpha-v001. Derive 33 lossless RGBA 960×540 runtime images with premultiplied resampling using local FFmpeg. Manifest links every full-resolution source/hash.
- Shared canvas paints decoded frames with clearRect before each draw. Start/end posters use the same alpha endpoints. Remove opaque background and rounded clipping from artwork.
- Preload with bounded concurrency in S01, reuse through S02, release on leaving. Navigation never waits for decoding. A late decode joins the current timeline, never restarts it.
- Keep 1100 ms wall-clock deadline shared with placement; static direct S02/keyboard/reduced motion. Pause painting in hidden tabs, expire without replay on return. Dispose handles promises, RAF/timers/listeners/decode queue.
- Meaningful controller/loader/canvas tests; verify all embedded frame hashes and absence of opaque MP4. Sequential build then verify. No local-server/CDP browser workaround or claimed Chrome QA.
- Update README/HANDOFF with actual package hash and remaining matte/browser limits. No product frontend/backend, library install, commit or push.
