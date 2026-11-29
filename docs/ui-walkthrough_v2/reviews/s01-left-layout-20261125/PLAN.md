# S01 left column correction

Date: 2026-11-25. Branch: feat/ui-walkthrough_v2.

Reference: user screenshot codex-clipboard-70fb279a-38de-4c1e-bf04-2fd1f971b059.png. The copy is vertically centered independently of the large paper artwork, leaving excessive space above, bringing the description too close to the paper and clipping the sculpture at the bottom.

Scope: S01 left column and the persistent paper's S01 positioning only. Keep the login card, copy, branding, typography, S00 final pose and S01 to S02 bridge logic.

- Replace the independently centered left text with a full-height column: introduction at top and a reserved artwork slot below it.
- Give headline words an explicit horizontal gap while preserving two lines.
- Fit the existing persistent paper uniformly into the reserved slot. Measure layout offsets rather than temporary animated rectangles; recalculate on desktop resize.
- The S01 to S02 bridge continues to capture the actual current paper rectangle, so its start follows the corrected pose without hardcoded coordinates.
- Run npm run build and npm run verify, plus the existing lifecycle regression harness. Browser geometry remains pending because file URL access was already rejected; do not bypass via another surface.
