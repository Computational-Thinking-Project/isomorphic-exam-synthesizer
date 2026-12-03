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
