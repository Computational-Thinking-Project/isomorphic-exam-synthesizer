# S01 to S02: motion confined to navigation

- Baseline: ui-v002, 211 frames / 8 seconds; artwork placement 1100 ms.
- Target: retain source frames and endpoint poses; sample 33 frames including 0000 and 0210, encode at 30 fps for 1.1 seconds. No frame interpolation.
- Share duration between authoring, placement and playback deadline. Do not speed up the 8-second decoder at runtime.
- Start the deadline on navigation, not on media readiness. Late load, stalls and resume must not extend motion beyond navigation. Endpoint poster after deadline; no input lock or focus changes.
- Keep direct S02, keyboard and reduced motion static. Hidden tab pauses; the transition deadline continues, so expired motion cannot restart on return.
- Archive old runtime media under this review after new media passes; keep original and clean source frames unchanged.
- Verify media metadata / sampled provenance, controller deadline and cleanup tests, build, portable verify. Browser playback and visual approval remain pending.
