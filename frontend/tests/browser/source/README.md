# Native S03 and S02->S03 fixture

Private local fixture for the product App, Auth gate, Library (`S02`), direct draft creation (no popup), `S02 -> S03` 7-second 93-pose paper motion, and `S03` Source Ingestion UI (`PATCH /sessions/:id`, upload/text ingest). This entry is separate from `frontend/index.html`, Vite's product config, and the production build.

From `frontend/`:

```bash
node tests/browser/source/server.mjs
```

Open `http://127.0.0.1:3017/dashboard` (or `http://127.0.0.1:3017/session/fixture-1/stage1` for direct static arrival).

- Clicking a `draft` session card or `+ Tạo bộ đề` triggers the 93-pose `S02 -> S03` paper transition on pointer input.
- In-memory state supports `GET /sessions`, `GET /sessions/:id`, `POST /sessions`, `PATCH /sessions/:id`, `POST /sessions/:id/ingest-file`, and `POST /sessions/:id/ingest-text` for isolated visual QA without a real backend.

## Stage1 compact header and preparation progress — 04/12/2026

The source screen removes the old left-side step/status badge. Text-input guidance
is visually hidden but remains the textarea's accessible description; the counter,
placeholder, format guide, validation and metadata editing/confirmation guards remain.
The three-step indicator sits outside and above the reader with a 16px gap. Only
`01 Chuẩn bị đề gốc` is current, with the S04 espresso pill (`#221D18` / `#FBF7EE`).
These steps are informational and do not navigate or add Tab stops.
Implementation commits: `0499e01` (compact header/guidance), `07e4a32` (progress/layout).
Targeted checks: 75/75 at C1, 78/78 at C2. Final CI-serial frontend tests: 838/838,
0 failures/skips; lint and build passed (existing chunk-size warning).

Local review:

- Open `/session/fixture-2/stage1` for the empty reader, then select **Nhập trực tiếp**.
  Check the old badges and visible guidance are absent, while the counter and format guide remain.
- Open `/session/fixture-1/stage1` for a saved question with formula, answer and solution.
  Check the indicator remains above the card and the confirmation CTA stays accessible.
- At 1366x650, 1440x915 and 1920x1080, keep all three steps on one row, with no horizontal
  overflow. The reader uses the remaining height in its existing vertical budget;
  its question body retains independent vertical scrolling.
- Check true Chrome zoom 200% separately: page scrolling and the existing work-area
  switch must keep both input and reader reachable. A viewport override is not zoom evidence.
- For canonical pending/ready and confirmation, use the product API or the config
  fixture; this source adapter does not mock confirm-source/source-artifacts.
  Stage1 stays at step 01 until it leaves for configuration. Verify title/grade lock
  and the existing readiness gate before entering S04.

Native Chrome checks on the implementation candidate covered empty/text mode at
1366x650 and 1440x915, and saved source at all three desktop sizes:
no horizontal overflow or obscured CTA observed;
measured gap 16px and active background `rgb(34,29,24)`. Console errors: none observed.
A 741x367 viewport reflow retained page scrolling and reader access via the existing
work-area switch. **True zoom 200%, native long-source scrolling and live API checks
remain pending**; the native Chrome window was minimized when attempting OS-level zoom.
Viewport overrides were reset and the temporary fixture tab/server were closed.

## Follow-up: compact confirmation states — 04/12/2026

The normal confirmation help after loading a source is now `sr-only`; its footer
is removed when no warning or recovery action remains. Dirty input, missing revision,
uncertain confirmation and storage recovery keep their visible messages/actions.
The read-only banner inside the source panel is removed without changing the separate
locked/non-draft route notice. Running loses its secondary explanation; ready keeps
the full progress bar but replaces the visible completion caption with a screen-reader
announcement. The stepper stays at 01 and all confirmation/readiness guards remain.

Use this source fixture for empty/loaded/input-change review. Use the existing
[config fixture](../config/README.md#compact-stage1-states--04122026) to hold running
or confirm immediately ready; this source adapter still does not mock those endpoints.
The config packet records native checks of all three requested states at all three
desktop sizes. This does not close the earlier zoom 200% or live API checks.
