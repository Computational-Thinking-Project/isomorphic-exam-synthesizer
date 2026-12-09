# PERF-P1 — Animation Performance Implementation Plan & Gate Record

- **Repository:** `Computational-Thinking-Project/isomorphic-exam-synthesizer`
- **PR:** #153 (`perf/resolve-p0-bottlenecks` → `dev` @ `8803d199`)
- **P0 Baseline HEAD Preserved:** `fc7a8d8b` (`docs(perf): record P0 benchmark results and validation`)
- **P1 Baseline Commit:** `10b6293d` (`test(perf): capture targeted P1 animation baseline`)
- **P1 Implementation Commits:** `0f64081f` (C03), `e377d690` (C05), `36cda219` (C06), `150adc65` (C03/C05 follow-up review hardening), `d4355806` (C06 primary re-validation docs) + final secondary validation doc update on `perf/resolve-p0-bottlenecks`

---

## 1. Objectives & Hard Invariants

1. Reduce unnecessary wait time during S05 → S06 transition **only** where safe under contract and impactful in runtime profiling.
2. Reduce DOM style/layout recalculation overhead in S06 Review Arrival (`reviewArrivalAnimation.js`, `reviewArrivalReveal.js`, `reviewArrivalRotation.js`).
3. Evaluate Canvas geometry/DPR reading overhead in S05 (`S05ArtworkLoop.jsx`).
4. Preserve **all** visual design, keyframes, easing, Canvas/SVG fidelity, interaction gates, state machines, auth/session isolation, P0 single-fetch invariants, and timing constants:
   - Library shelf artwork: `1180 ms`
   - Source tray artwork: `1050 ms`
   - S03 content reveal: `~460 ms` from epoch
   - S05 minimum presentation: `12360 ms`
   - S05 exit: `220 ms`
   - S06 chrome: `200 ms`
   - S06 scene: `4400 ms`
5. Zero edits to backend, database, migrations, API contracts, P1-F04–F06, or P0 session handoff logic.

---

## 2. C01 — Profiling Harness Restoration & Root-Cause Findings

### Previous Profiling Timeout Root Causes
1. Sandbox network/socket isolation blocked CDP loopback connections (`connect EACCES 127.0.0.1`), causing browser/WebSocket hangs until host execution bypassed sandbox loopback limits cleanly.
2. `scripts/perf/measure_frontend_waterfall.mjs` lacked Stage 2 config/generation SSE & Stage 3 review-snapshot mock fixtures (`SESSION_IDS.p1Stage2`), per-CDP-command timeouts (5s), `AbortController`-backed polling/wait bounds across the ~17s S05→S06 flow, idempotent browser/profile teardown on `init()` failures, real CDP pointer/keyboard input dispatch (`Input.dispatchMouseEvent` / `Input.dispatchKeyEvent`), and deterministic cleanup (`server.closeAllConnections()`, spawned-PID teardown via `taskkill /PID /T /F`).

### Runtime Baseline Summary (`10b6293d`, Edge `158.0.4370.61`, `frontend/dist`)

| Finding | Scope | Gate Decision | Measured Evidence (`1440x900@1x`, `n=5` warmup=1 unless noted) |
|---|---|---|---|
| **P1-F01 (C02)** | S05 → S06 Review snapshot handoff | **REJECTED (Freshness Hard Gate + Narrow Practical Overlap)** | Post-nav snapshot wait median `48.4 ms` at `25 ms` API delay (`50.8 ms` reduced-motion where exit is `2.9 ms`; `174.0 ms` at `150 ms` API delay). While snapshot readiness gates `useReviewArrival` (`navToChromeReadyMs`: `297.8 → 439.35 ms`, `navToActionReadyMs`: `4409.1 → 4543.6 ms` at `150 ms` vs `25 ms`), the normal-motion pre-nav exit window is capped at `220 ms` (`~48 ms` overlap at `25 ms` delay, `~1.1%` of `4409 ms`), `0 ms` under reduced-motion, and fails the Section 6.7 Freshness Hard Gate (see §3). |
| **P1-F02 (C03)** | S06 DOM read/write & style overhead | **CONFIRMED & IMPLEMENTED (`0f64081f`, `150adc65`)** | `sceneRecalcStyleMs` median `219.66 ms` (`234` recalcs, `22` inside rAF; `355.96 ms` at DPR=2; `293.66 ms` keyboard); `blinkRecalcStyleDurationMs` `237.67 ms`; `sceneLayoutInsideRafCount: 1`; diagnostics: `508` geometry reads (`253` `offsetWidth` + `253` `offsetHeight` after writing `paper.style.opacity`) and `1646` intercepted CSS API calls over `4.4 s` (not total style writes; see validation independent review IR01). |
| **P1-F03 (C04)** | S05 Canvas geometry/DPR reads | **NOT_WORTH_FIXING (DROPPED)** | Over `4006.56 ms` (`227` frames), despite diagnostic `227` `getBoundingClientRect` + `227` `devicePixelRatio` + `454` `canvas.width/height` reads, clean runs record `layoutInsideRafCount: 0`, `recalcStyleMs: 3.62 ms`, `layoutMs: 1.81 ms`, `rafPerFrameMedianMs: 0.48 ms` (`0.57 ms` at 4 versions, `0.61 ms` at DPR=2), and `frameIntervalsGt20msTotal: 0`. Caching introduces resize/DPR staleness risk for negligible gain. |
| **P1-F04** | Presentation/reveal timing constants | **INTENTIONAL (Out of scope)** | Not modified. |
| **P1-F05** | `ConfigMotionLayer` preload/cache | **INTENTIONAL (Out of scope)** | Not modified. |
| **P1-F06** | Global animation lifecycle refactor | **NOT_WORTH_FIXING (Out of scope)** | Not modified. |

---

## 3. Finding-by-Finding Technical Decisions

### 3.1 C02 (`P1-F01`: Review Snapshot Handoff) — Dropped

1. **Contract & Freshness Incompatibility (Section 6.7 Hard Gate):**
   - `docs/api/review-snapshot.md` and `backend/app/api/routes/review.py` enforce `Cache-Control: no-store` on `GET /api/sessions/{session_id}/review/snapshot` backed by `get_review_current_snapshot` (`backend/migrations/021_w4_confirmed_source_fallback.sql`, `034_review_during_lazy_generation.sql`).
   - That GET serves as the authoritative entry guard returning `409 ERR_REVIEW_STATE_CONFLICT`, `409 ERR_SHUFFLE_REQUIRED`, `423 ERR_SESSION_LOCKED`, `read_only`, and `freshness_token`.
   - Reading the snapshot inside Stage 2 (`[T_exit_start, T_nav]`) cannot guarantee freshness at destination consume across concurrent tabs/clients (e.g., review mutation, lock, or retry transition occurring in the overlap window). Section 6.7 prohibits adding revalidation GETs, revision protocols, or backend modifications.
2. **Narrow Practical Overlap Under Timing Constraints:**
   - Even if freshness were not violated, reduced-motion exit takes `2.9 ms` (`0 ms` overlap window) and normal-motion exit caps pre-navigation overlap at `220 ms` (`~48 ms` overlap at `25 ms` API delay, i.e., `~1.1%` of the `~4409 ms` action-ready baseline; at `150 ms` delay `baseline-clean-150ms.json` shows post-nav snapshot wait adds `+134.5 ms` to `navToActionReadyMs` because `useReviewArrival` awaits `ready`). Under Section 6.7, stale-data/entry-guard risks outweigh a capped `<= 220 ms` overlap.
3. **Decision:** Entire C02 excluded; no prefetch code or duplicate-fetch risk introduced.

### 3.2 C03 (`P1-F02`: S06 Arrival DOM Overhead) — Implemented (`0f64081f`, `150adc65`)

1. **Root Causes Observed in Baseline Traces & Diagnostics:**
   - `reviewArrivalRotation.js` updated `--review-glint-x` on `[data-review-pose="mirror"]`, forcing inherited custom-property style recalculation across ~248 KaTeX/DOM descendants on every frame during rotation (`0–2200 ms`).
   - `reviewArrivalRotation.js` called `clearTransient()` (removing 5 properties on both cards = 10 `removeProperty` calls) on every single frame after `REVIEW_SCENE.handoff` (`2200–4400 ms`).
   - `reviewArrivalReveal.js` set `paper.style.opacity` before reading `mirror.offsetWidth` and `mirror.offsetHeight`, recomputed `sweepPaint(...)` even on plateau intervals (`0–2200 ms`, `4100–4400 ms`), and redundantly wrote unchanged `opacity`, `maskImage`, `webkitMaskImage`, and `background` values each frame.
2. **Scoped Implementation:**
   - `frontend/src/features/stage3-review/arrival/reviewArrivalAnimation.js`: `update(time)` invokes `const geometry = reveal.readGeometry?.()` *before* `reveal.update(time, geometry)` and `rotation.update(time)`.
   - `frontend/src/features/stage3-review/arrival/reviewArrivalReveal.js`: exposes `readGeometry()` (preserving `596x534` fallback), falls back safely if `geometry` is omitted (still reading before style writes), memoizes `sweepPaint` inputs `(p.mirror, width, height)` and last-written style values + `root.dataset.reviewSceneTime` without skipping necessary dataset updates.
   - `frontend/src/features/stage3-review/arrival/reviewArrivalRotation.js`: directs `--review-glint-x` to the leaf `.stage3-mirror-specular` element inside `poses[1]` (with root/mirror fallback when absent in mock unit tests), tracks `clearedAfterHandoff` so `clearTransient()` executes once on crossing `REVIEW_SCENE.handoff` (and cleans `glintTarget` if distinct), and caches per-property string values before DOM style assignment.
   - Added targeted unit & integration regression tests in `reviewArrivalReveal.test.js`, `reviewArrivalRotation.test.js`, and `useReviewArrival.test.js` (covering read-before-write order, mid-sweep mirror dimension changes, StrictMode remount, mid-scene route `unmount()`, dynamic `reduced-motion` toggling, and mid-scene `window.resize`).

### 3.3 C04 (`P1-F03`: S05 Canvas Geometry Reads) — Dropped

- Clean baseline profiling confirmed total Canvas rAF work is `< 0.5 ms/frame` (`0.48 ms` median at 3 versions, `0.57 ms` at 4 versions, `0.61 ms` at DPR=2) with `0` layout runs inside rAF and `0` frame intervals > 20ms. Refactoring `S05ArtworkLoop.jsx` with `matchMedia` DPR listeners and ResizeObserver geometry caching was rejected under Sections 5.7 / 8.3 / 8.7.
