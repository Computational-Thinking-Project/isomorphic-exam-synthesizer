# Native S03->S04 product fixture

Run from frontend: `node tests/browser/config/server.mjs`.
Open `http://127.0.0.1:3018/session/10000000-0000-4000-8000-000000000077/stage1`.
The real App, controller, artwork, media decoder and StrictMode run with a stub Auth
SDK and an in-memory axios adapter. The only accepted POST is confirm-source, handled
entirely in memory; every other mutation is rejected locally. No real backend or database writes.
The initial detail is draft with a saved sample source. Click the existing source confirmation
button; the fixture returns pending, then pending/ready on two polls of source-artifacts.
Check the Continue button stays disabled while pending, even though media can preload.

For confirmation that is immediately ready, open the stage1 URL with `?ready=instant`.
For a stable running state, open it with `?canonical=running`, then confirm the source.
This keeps source-artifacts at running with 0/1 prepared and Continue disabled until
reload/navigation. It takes precedence over `ready=instant` if both are supplied;
the default pending-to-ready scenario is unchanged. This switch exists only in the
in-memory fixture adapter and never changes product readiness.
For cold posters/video, use `?ready=instant&media=late`: native media responses are delayed
900 ms by the fixture server. Click confirmation then Continue promptly. The server logs
actual media status/Range/content type/timing; the browser still decodes the real MP4.
There are no new UI controls or global test APIs; inspect the existing data-config attributes
and video DOM properties. Reload resets fixture data. Use one fixture browser tab at a time
because the server delay scenario is local to this one test server.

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
