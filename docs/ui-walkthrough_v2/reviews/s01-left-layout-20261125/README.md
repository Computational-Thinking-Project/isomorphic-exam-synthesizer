# S01 left column layout handoff

Date: 2026-11-25. Role: FE Developer. Branch: feat/ui-walkthrough_v2. Source changes: src/screens/S01Login.jsx and src/stage/AtelierStage.jsx only, followed by the standard portable build.

## Observed problem

User screenshot shows the left heading centered low, a large empty area above it, the description very close to the paper and much of the paper clipped below the viewport. The former text-only grid column and independently viewport-translated sculpture did not reserve space for each other.

## Changes

- Left column now stretches within the existing grid, with a top introduction block and a separate remaining-height artwork slot. The login card's column and JSX are unchanged.
- The heading keeps its existing copy, two lines, sizes, fonts and colors. An explicit 10px flex gap separates the first two word groups.
- The persistent paper uniformly fits inside the reserved slot, centered horizontally and anchored at its bottom. Uses stable layout offsets, excluding temporary screen-entrance transforms, and ResizeObserver updates. The image pixels, S00 target pose and paper bridge controller are unchanged.
- The existing bridge measures the current S01 image, so S01 to S02 starts from the corrected geometry.

## Verification and limits

- npm.cmd run build passed, 1949 modules.
- npm.cmd run verify passed: 15 local assets, 14 embedded PNGs, no U+00B7, no functional-screen italic styling and valid inline JS.
- Existing in-memory motion lifecycle harness: 14/14 passed. It verifies lifecycle behavior, not layout or actual React/Chrome rendering.
- PREVIEW.html: 11,359,698 bytes. SHA256: 10ac9d292d49237168fdcd0868c0e9af565527434781e80a2feb0631397b7fcc.
- Before hashes and source snapshots are in baseline.json and before/.
- Native Chrome visual QA is pending: the browser tool already rejected the local file URL in the preceding change. No alternate surface/server was used to bypass that restriction. No actual gap/geometry/overflow, font-loading, transition smoothness or zoom pass is claimed.
- No new assets, dependencies, API, product frontend/backend changes, commit or push.

For manual review, open PREVIEW.html at S01, compare left copy/paper spacing at desktop heights around 650, 740 and 960px, check default/loading/error card states and run S00 to S01 to S02. The entire sculpture should fit below the description, and the login card should retain its existing placement.
