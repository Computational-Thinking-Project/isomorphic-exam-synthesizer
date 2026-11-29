# S01 to S02 paper transition

Date: 2026-11-25. Branch: feat/ui-walkthrough_v2.

Scope: this walkthrough directory only. Preserve Paper Atelier, desktop layout, mock data, and S00 to S01. No API, dependencies, commits or pushes.

Reference: user-provided Gemini video, approximate transition at 2.0 to 4.3 seconds. Implement an adapted 1.1 second arrival from the actual S01 paper position, not the S00 hero pose. This is a pose blend approximation, not a deformable 3D mesh.

1. Preserve baseline hashes and source snapshots before edits.
2. Generate two transparent intermediate paper poses using the existing spiral and fan as references. Keep generated provenance and prompts alongside assets.
3. Keep a single persistent logo. Capture the current spiral geometry and the final S02 anchor before painting, then blend paper poses along a continuous trajectory. Missing assets use a safe endpoint blend.
4. Exit login content and card in 220ms; remove shared Google-to-create-button flight for this pair. Reveal title at 280ms, toolbar at 340ms, rows from 430ms with 80ms stagger and 440ms duration. Finish by 1100ms.
5. Guard double activation, stale timers, unmount, interrupted navigation and resize. Keep outgoing content inert. Reduced motion and keyboard navigation skip the decorative fold. Direct S02 does not replay the login bridge.
6. Run focused checks, npm run build, npm run verify. Inspect browser only through permitted surfaces; report actual observed checks and remaining limits. Keep evidence here and update the walkthrough README.

Skill: design-motion-principles for motion planning and implementation; imagegen built-in for bitmap poses. No Figma motion is claimed to have been inspected in this change.
