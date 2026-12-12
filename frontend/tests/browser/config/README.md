# Native S03->S04 product fixture

Run from frontend: `node tests/browser/config/server.mjs`.
Open `http://127.0.0.1:3018/session/10000000-0000-4000-8000-000000000077/stage1`.
The real App, controller, CSS background and StrictMode run with a stub Auth
SDK and an in-memory axios adapter. The only accepted POST is confirm-source, handled
entirely in memory; every other mutation is rejected locally. No real backend or database writes.
The initial detail is draft with a saved sample source. Click the existing source confirmation
button; the fixture returns pending, then pending/ready on two polls of source-artifacts.
Check the Continue button stays disabled while pending.

For confirmation that is immediately ready, open the stage1 URL with `?ready=instant`.
For a stable running state, open it with `?canonical=running`, then confirm the source.
This keeps source-artifacts at running with 0/1 prepared and Continue disabled until
reload/navigation. It takes precedence over `ready=instant` if both are supplied;
the default pending-to-ready scenario is unchanged. This switch exists only in the
in-memory fixture adapter and never changes product readiness.
S04 uses its existing CSS background. No transition video, poster cache or media delay
scenario is loaded. Reload resets fixture data.

For keyboard S03 arrival, open `/dashboard`, focus the exam title and press Enter,
then use the mouse for Continue. Reload resets the fixture. Returning to S03 after
confirmation/artifact was read can auto-redirect to S04 by the normal recovery policy.

This is not live Auth/backend validation, a performance benchmark, or a prototype
server workaround. No new dependencies; entry/SDK adapter are excluded from the product build.

## Compact Stage1 states — 04/12/2026

Review draft with a saved source, confirmed/running and confirmed/ready using the
existing product components. The saved-source reader no longer has the routine
confirmation footer; its confirm button retains an accessible description. Confirmed
states no longer show the generic read-only banner in the left column. Running drops
the explanatory paragraph under its heading; ready drops the visible completion caption
under the full progress bar. Status headings/badges, real progress and the readiness gate remain.

Implementation: `1253979` (source panel), `92621e6` (Blueprint copy). Targeted tests
75/75 at C1 and 56/56 at C2. Final CI-serial frontend suite: 838/838, no failures/skips;
lint and build passed. Existing chunk-size warning remains.

Native Chrome observations on the candidate: all three states checked at 1366x650,
1440x915 and 1920x1080; no horizontal overflow or obscured CTA observed. Running keeps
Continue disabled; ready exposes progress value 100 and an enabled Continue button.
At 1366x650, the reader scrolls to the source solution while Continue remains reachable.
No console errors observed. Temporary viewport overrides, tab and server were cleaned up.
This is fixture verification; live Auth/API, true zoom 200% and full native keyboard/
screen-reader review remain separate checks. Pending/failed/retry/unknown behavior is
covered by the product regression tests, not a native pass from these three scenes.

## Stage2 header button, stepper wording and badge — 04/12/2026

Verify S04 (`?ready=instant` -> confirm -> `Continue`) at `1366x650`, `1440x915` and
`1920x1080` on this fixture (`feat/integrate-ui-walkthrough-v2-stage2`, baseline `cdc0b2e`):

- **Back button (`.s04-header-back`, `"Xem đề gốc"`):** opaque `#fbf7ee` pill surface
  with light brown border, height `37.1px >= 36px`, clear contrast over the left paper artwork;
  hover fills `#efe8d9`; `Shift+Tab` keyboard focus renders visible cobalt outline; disabled
  state verified by component unit tests (submitting / missing handler).
- **Progress stepper (`.s04-stepper`):** single-row indicator aligned at Y-center across all
  three viewports (`47.3px` / `71.3px` / `210.6px`), showing completed check + `"Chuẩn bị đề gốc"`
  (`01` via `.s04-sr-only`), current espresso pill `02 Cấu hình và tạo mã` (`aria-current="step"`
  only on step 2), and `03 Duyệt và sử dụng` (non-interactive).
- **Source badge (`.s04-source-pill`):** retains ochre dot + exam title with `title` tooltip;
  `"câu đã xác nhận"` count span is removed while workload bar (`1 câu gốc × 2 mã đề = 2 biến thể`),
  confirm dialog count (`1 câu`), `N=1/4` and AI / `Chỉ xáo trộn` toggles keep real counts.
- **Automated & build checks:** `399c17b` (C1) targeted 85/85 + lint PASS; `a7f0696` (C2) targeted
  85/85 PASS, full CI-serial `npm.cmd run test -- --test-concurrency=1` **839/839 PASS**
  (`0` fail/skip/cancel, `158.43s`), `npm.cmd run lint` PASS (`0` warnings/errors),
  `npm.cmd run build` PASS (`22.87s`, existing chunk-size warning remains).
- **Observations & limits:** zero console/page errors and zero overlaps (`bottom <= viewportHeight`
  for primary CTA across all 3 desktop sizes). Returning via `"Xem đề gốc"` when already
  `blueprinted/ready` auto-redirects back to `/stage2` per `Stage1Route` recovery policy. Long
  title ellipsis is covered by CSS/component assertions; live Auth/API and true zoom 200% remain
  outside this fixture. Temporary fixture server on `3018` was stopped after verification.

## Hidden S03–S04 media cleanup — 13/12/2026

The hidden video layer and source preload wiring were retired in 078c6422;
media, decoder, canvas painter and legacy CSS were removed in b68c715b.
The existing S04 CSS background and config tray reveal remain.
Candidate verification: full serial frontend suite 1236/1236 passed, lint passed,
production build passed (2073 modules), and no MP4 is emitted in dist/assets.
OpenCV externalization and chunk-size warnings remain. Native browser and
Network verification after cleanup have not been performed.
