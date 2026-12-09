# PERF-P1 — Animation Performance Validation Report

- **Repository:** `Computational-Thinking-Project/isomorphic-exam-synthesizer`
- **PR:** #153 (`perf/resolve-p0-bottlenecks` → `dev` @ `8803d199`)
- **P0 Head Preserved:** `fc7a8d8b`
- **C01 Baseline Commit:** `10b6293d` (`test(perf): capture targeted P1 animation baseline`)
- **C03 Implementation Commits:** `0f64081f` (`perf(review): reduce redundant arrival scene DOM work`) & `150adc65` (`fix(perf): harden arrival glint scoping, lifecycle tests, and CDP harness`)
- **C05 Verification Harness Commits:** `e377d690` (`test(perf): verify P1 animation and navigation invariants`) & `150adc65` (`fix(perf): harden arrival glint scoping, lifecycle tests, and CDP harness`)
- **Browser / Environment:** Microsoft Edge `158.0.4370.61` headless CDP, production Vite bundle (`frontend/dist`), local HTTP + SSE mock server (`scripts/perf/measure_frontend_waterfall.mjs`), simulated API delay `25 ms` (plus `150 ms` check on baseline), `questions=4`, `versions=3` (plus `versions=4` baseline and `v1..v4` visual parity).

> **Note on Measurement Scope:** All runtime metrics below are controlled **local mock-server fixture benchmarks** on `frontend/dist`, **not** live production/staging backend timings.

---

## 1. Findings & Implementation Status

| Finding | Decision | Commit | Primary Reason |
|---|---|---|---|
| **P1-F01** (S05→S06 snapshot handoff) | **NOT IMPLEMENTED** (Dropped at Freshness Hard Gate) | — | Fails Section 6.7 (`no-store` entry contract guards `409`/`423`/`freshness_token` incompatible with pre-navigation read without backend/revalidation changes); `~48 ms` local / `<= 220 ms` normal exit overlap is small vs `~4409 ms` action-ready floor (`0 ms` reduced-motion). |
| **P1-F02** (S06 DOM read/write overhead) | **CONFIRMED & IMPLEMENTED** | `0f64081f`, `150adc65` | Eliminated cascading `--review-glint-x` recalc on `[data-review-pose="mirror"]` subtree, eliminated repeat post-handoff clears, ordered geometry reads before style writes, skipped unchanged writes. |
| **P1-F03** (S05 Canvas geometry reads) | **NOT IMPLEMENTED** (`NOT_WORTH_FIXING`) | — | Clean runtime cost `0.48 ms/frame` (`layoutInsideRafCount: 0`, `recalcStyleMs: 3.62 ms/4s`, `0` frames > 20 ms). |
| **P1-F04–F06** | **UNTOUCHED** (Per plan) | — | Intentional timings / preload / out-of-scope global refactor. |

---

## 2. Before / After Benchmark Results (Relevant Metrics)

### 2.1 Primary Clean Suite (`1440x900`, `dpr=1`, `n=5`, `warmup=1`, `apiDelayMs=25`)

Evidence files: `docs/tasks/perf-p1-results/baseline-clean-25ms.json` (`10b6293d`) vs `docs/tasks/perf-p1-results/after-c03-clean-25ms.json` (`150adc65` `frontend/dist`).

| Metric | Baseline (Median / P95) | After C03 (Median / P95) | Delta |
|---|---:|---:|---:|
| Review snapshot wait after navigation (`reviewSnapshotWaitAfterNavMs`) | `48.4 ms` / `49.9 ms` | `47.4 ms` / `49.4 ms` | `-1.0 ms` (noise; F01 unimplemented) |
| Review chrome ready (`navToChromeReadyMs`) | `297.8 ms` / `306.1 ms` | `298.1 ms` / `302.9 ms` | `+0.3 ms` (timing preserved) |
| Source paper readable (`navToSourceReadableMs`) | `2869.9 ms` / `2877.5 ms` | `2854.7 ms` / `2873.9 ms` | `-15.2 ms` (timing preserved) |
| Mirror paper readable (`navToMirrorReadableMs`) | `4408.5 ms` / `4411.0 ms` | `4408.0 ms` / `4412.1 ms` | `-0.5 ms` (timing preserved) |
| Review action ready (`navToActionReadyMs`) | `4409.1 ms` / `4411.8 ms` | `4408.8 ms` / `4412.8 ms` | `-0.3 ms` (timing preserved) |
| Scene complete (`navToSceneCompleteMs`) | `4709.8 ms` / `4718.4 ms` | `4711.0 ms` / `4715.7 ms` | `+1.2 ms` (timing preserved) |
| Snapshot requests (`started / completed / aborted`) | `5 / 5 / 0` | `5 / 5 / 0` | `0` speculative or duplicate requests |
| **S06 Scripting time (`sceneScriptingMs`)** | `86.33 ms` / `92.15 ms` | `77.92 ms` / `84.84 ms` | **`-8.41 ms` (`-9.7%`)** |
| **S06 Style recalc time (`sceneRecalcStyleMs`)** | `219.66 ms` / `223.86 ms` | `73.97 ms` / `75.11 ms` | **`-145.69 ms` (`-66.3%`)** |
| **S06 Blink RecalcStyleDuration (`blinkRecalcStyleDurationMs`)** | `237.67 ms` / `242.63 ms` | `93.73 ms` / `94.99 ms` | **`-143.94 ms` (`-60.6%`)** |
| **S06 Style recalcs inside rAF (`sceneStyleInsideRafCount`)** | `22` | `0` | **`-22` (`-100%`)** |
| **S06 Layout time (`sceneLayoutMs`) & count** | `6.38 ms` (`20` layouts) / `7.87 ms` | `6.63 ms` (`20` layouts) / `6.91 ms` | `+0.25 ms` (flat) |
| **S06 Layout inside rAF (`sceneLayoutInsideRafCount`)** | `1` | `0` | **`-1` (`-100%`)** |
| **S06 Paint time (`scenePaintMs`)** | `98.16 ms` / `110.34 ms` | `110.27 ms` / `114.56 ms` | `+12.11 ms` (software raster variance; unchanged keyframes) |
| **S06 rAF callback median / max** | `0.16 ms` / `0.48 ms` | `0.14 ms` / `0.37 ms` | `-12.5%` median / `-22.9%` max |
| **S06 Frame interval median / P95 / max** | `17.60 / 18.26 / 18.88 ms` | `17.62 / 18.29 / 18.69 ms` | Maintained (`0` intervals > 20 ms) |
| **S06 Diagnostics DOM reads / style writes (`n=1`)** | `508` reads / `1646` writes | `508` reads / `156` writes | `0` extra reads / **`-1490` writes (`-90.5%`)** |
| **S05 Baseline Canvas metrics (`10b6293d`, `4006.56 ms`)** | `recalcStyleMs: 3.62 ms`, `layoutMs: 1.81 ms`, `layoutInsideRaf: 0`, `rafMedian: 0.48 ms`, `0` frames > 20 ms | *(C04 dropped — unchanged)* | Diag `n=1`: `227` rect / `227` DPR / `454` dim reads |

### 2.2 Secondary Matrices (DPR=2, Keyboard, Reduced Motion, 1024x768)

| Matrix | Baseline Metric (`10b6293d`) | After C03 (`150adc65`, `n=5, warmup=1`) | Notes |
|---|---|---|---|
| **DPR=2 (`1440x900`)** (`baseline-dpr2-25ms.json` `n=1, warmup=0` vs `after-c03-dpr2-25ms.json` `n=5, warmup=1`) | `sceneRecalcStyleMs: 355.96 ms`, `blinkRecalcStyle: 388.68 ms`, `styleInRaf: 21`, `layoutInRaf: 1`, `scenePaintMs: 177.36 ms`, `sceneScriptingMs: 98.44 ms`, `maxInterval: 41.31 ms` (`gt20ms: 3, gt33ms: 1`) | `sceneRecalcStyleMs: 81.27 ms` (P95 `92.66`), `blinkRecalcStyle: 103.35 ms` (P95 `116.28`), `styleInRaf: 0`, `layoutInRaf: 0`, `scenePaintMs: 104.78 ms` (P95 `114.60`), `sceneScriptingMs: 83.23 ms`, `maxInterval: 19.63 ms` (`gt20ms: 0, gt33ms: 0`) | **`-77.2%`** `sceneRecalcStyleMs`, **`-73.4%`** `blinkRecalcStyle`, **`-40.9%`** `scenePaintMs`, `0` layout/style inside rAF, `0` intervals > 20 ms (`5/5/0` reqs) |
| **Keyboard (`1440x900@1x`)** (`baseline-keyboard-25ms.json` `n=1, warmup=0` vs `after-c03-keyboard-25ms.json` `n=5, warmup=1`) | `sceneRecalcStyleMs: 293.66 ms`, `blinkRecalcStyle: 322.70 ms`, `sceneScriptingMs: 97.02 ms`, `styleInRaf: 22`, `layoutInRaf: 1`, `maxInterval: 38.74 ms` (`gt20ms: 2, gt33ms: 1`), `1/1/0` reqs | `sceneRecalcStyleMs: 70.92 ms` (P95 `74.38`), `blinkRecalcStyle: 89.54 ms` (P95 `94.37`), `sceneScriptingMs: 74.19 ms` (P95 `81.16`), `styleInRaf: 0`, `layoutInRaf: 0`, `maxInterval: 19.04 ms` (`gt20ms: 0, gt33ms: 0`), `5/5/0` reqs | **`-75.8%`** `sceneRecalcStyleMs`, **`-72.3%`** `blinkRecalcStyle`, **`-23.5%`** `sceneScriptingMs`, `0` layout/style inside rAF, `0` intervals > 20 ms |
| **Reduced-Motion (`1440x900@1x`)** (`baseline-reduced-25ms.json` `n=2, warmup=0` vs `after-c03-reduced-25ms.json` `n=5, warmup=1`) | `s05Exit: 2.9 ms`, `navToActionReady: 100.0 ms`, `blinkRecalcStyle: 13.25 ms`, `2/2/0` reqs | `s05Exit: 2.2 ms` (P95 `2.6`), `navToActionReady: 74.9 ms` (P95 `75.7`), `blinkRecalcStyle: 9.45 ms` (P95 `10.40`), `5/5/0` reqs | Immediate reveal + `0` scene rAF preserved; `0` duplicate/aborted reqs |
| **Viewport `1024x768@1x`** (`after-c03-1024x768-25ms.json` `n=5, warmup=1`) | *(visual baseline compared directly via `--suite p1-visual`)* | `sceneRecalcStyleMs: 70.51 ms` (P95 `76.60`), `blinkRecalcStyle: 89.60 ms` (P95 `94.54`), `sceneScriptingMs: 73.82 ms`, `scenePaintMs: 107.93 ms`, `styleInRaf: 0`, `layoutInRaf: 0`, `navToActionReady: 4404.8 ms`, `maxInterval: 19.52 ms` (`gt20ms: 0, gt33ms: 0`), `5/5/0` reqs | `0` layout/style inside rAF, `0` intervals > 20 ms across all 5 measured runs |

---

## 3. P0 Functional & Request-Count Regression (`after-p0-regression-25ms.json`)

Executed `--suite p0 --runs 5 --api-delay-ms 25` against post-C03 `frontend/dist`:
- `dashboard_to_stage1`: `5` runs, `totalApiCalls: 1`, `duplicateSessionDetailGets: 0`, `unexpectedHttpErrors: 0`
- `dashboard_to_stage2`: `5` runs, `totalApiCalls: 1`, `duplicateSessionDetailGets: 0`, `unexpectedHttpErrors: 0`
- `stage1_to_stage2`: `5` runs, `totalApiCalls: 1`, `duplicateSessionDetailGets: 0`, `unexpectedHttpErrors: 0`
- `dashboard_to_stage3_preview`: `5` runs, `totalApiCalls: 3`, `duplicateSessionDetailGets: 0`, `unexpectedHttpErrors: 0`
- `ext_finalize_to_export`: `5` runs, `3` calls, `duplicateSessionDetailGets: 0`, `unexpectedHttpErrors: 0`
- `direct_url_stage2_control`: `5` runs, `totalApiCalls: 2`, `duplicateSessionDetailGets: 0`, `unexpectedHttpErrors: 0`

---

## 4. Visual Regression Evidence (`docs/tasks/perf-p1-results/visual-parity.json`)

Compared baseline `10b6293d` vs post-review C03 builds using identical Edge executable, fixture data, loaded web fonts (`document.fonts.status === 'loaded'`), deterministic virtual-clock stepping (`Page.captureScreenshot` unmasked RGBA pixel diff + computed DOM style check with `data-review-scene-time` verified from `[data-review-phase]`):

- **S06 Arrival (9 checkpoints per config: `s06_chrome_100ms`, `t0`, `t420`, `t1250`, `t2200`, `t2560`, `t3400`, `t4100`, `t4450`):**
  - `1440x900 @ dpr=1`: **100.0000% exact pixel match** (`maxChannelDiff = 0`, `rmsDelta = 0`) on 7/9 checkpoints (`s06_chrome_100ms`..`3400ms`), and **99.9998% exact / 100.0000% within tolerance <= 2** (`maxChannelDiff = 2`, `diffPixelsGtTol2 = 0`) at `4100ms` and `4450ms`; `domEqual = true` and matching `sceneTime` (`0`, `420`, `1250`, `2200`, `2560`, `3400`, `4100`, `4400`) across all 8 scene checkpoints.
  - `1440x900 @ dpr=2` (`2880x1800` pixels): **100.0000% exact pixel match** (`maxChannelDiff = 0`, `rmsDelta = 0`, `domEqual = true`, matching `sceneTime`) across all 9 checkpoints.
  - `1024x768 @ dpr=1`: **100.0000% exact pixel match** (`maxChannelDiff = 0`, `rmsDelta = 0`, `domEqual = true`, matching `sceneTime`) across all 9 checkpoints.
- **S05 Canvas Checkpoints (`initial`, `paper_passage`, `mirror_reflection`):**
  - `1440x900 @ dpr=1` (`v1`, `v2`, `v3`, `v4` in `isomorphic` + `v3` in `shuffle_only`), `1440x900 @ dpr=2`, and `1024x768 @ dpr=1`: **100.0000% exact pixel match** (`maxChannelDiff = 0`, `rmsDelta = 0`) across all deterministic Canvas phase checkpoints.
  - Free-running wall-clock `s05_ready_complete` snapshot (polled asynchronously at `~50 ms` intervals right before S05 exit) differed only by normal loop phase offset (`95.25%–99.88%`), with zero code changes to `S05ArtworkLoop.jsx`.

---

## 5. Automated Checks

- `cd frontend; npm run lint` (`eslint . --max-warnings 0`): **PASS** (0 errors, 0 warnings)
- `cd frontend; npm test -- --test-concurrency=1 --test-timeout=60000`: **PASS** (`1157` tests, `1157` passed, `0` failed, `0` skipped)
  - Targeted `arrival/*.test.js` (`17/17` tests PASS, verifying geometry read-before-write order, `596x534` fallback, unchanged style write skipping, mid-sweep mirror dimension changes, `.stage3-mirror-specular` scoping + `poses[1]` fallback, single post-handoff `clearTransient()`, pose parity at `[200..4400]`, StrictMode remount, dynamic `reduced-motion`, `window.resize`, and mid-scene `dispose()`/unmount cleanup)
- `cd frontend; git check-attr text eol -- src/assets/exam-mirror/source/brass-paperclip-3d.svg`: **PASS** (`text: set`, `eol: lf`)
- `cd frontend; node --test src/features/paper-motion/sourcePaperAssets.test.js`: **PASS** (`1/1`)
- `cd frontend; VITE_PRIVATE_EXPORT_ENABLED=true npm run build`: **PASS** (`✓ built in 13.38s` on `150adc65` / `d4355806`)
- `python -m unittest scripts/perf/test_benchmark_p0.py`: **PASS** (`4/4` tests)

---

## 6. Blockers, Testing Limitations & Remaining Risks

1. **Live Production / Staging Auth & API:** Not tested against real Supabase auth or deployed PostgreSQL/Render backend; CDP suites run against deterministic local mock fixtures with Supabase URL requests intercepted cleanly.
2. **Backend CI Not Re-run in P1:** Zero files under `backend/` were modified (`git diff fc7a8d8b..HEAD -- backend/` is empty); backend `pytest` / `ruff` / `mypy` and full remote GitHub Actions CI still need execution on PR #153 after push.
3. **Sample Size on Baseline Secondary Modes & Diagnostic Runs:** While all post-`150adc65` clean and secondary matrices (`clean`, `dpr=2`, `keyboard`, `reduced-motion`, `1024x768`) now use `n=5, warmup=1` with `0` frame intervals > 20 ms (`gt20ms: 0`), the `10b6293d` baseline secondary runs (`dpr=2`, `keyboard` at `n=1, warmup=0`; `reduced-motion`, `baseline-clean-150ms`, `baseline-v4-25ms` at `n=2, warmup=0`) and the `n=1, warmup=0` diagnostic runs (`baseline-diag-25ms.json`, `after-c03-diag-25ms.json`) had smaller sample counts without warm-up, where single-frame initial software paint/compositing spikes (`~38.7–41.3 ms`) appeared once on initial card reveal.
4. **C02 Deferred:** S05→S06 snapshot overlap remains unimplemented because `GET /review/snapshot` (`no-store`) cannot safely be prefetched ahead of navigation under the current contract without revalidation or backend freshness revisions.
5. **Independent Review Pending:** Per repository `WORKFLOW.md` / Section 12 Outcome B, independent reviewer verification and PR description update on GitHub remain before merge.

---

## 7. Ready-to-Use PR #153 P0 / P1 Summary Block

```markdown
### P0 Scope & Validation (Preserved)
- Backend non-blocking I/O & frontend session handoff/single-fetch fixes (`e5050307`..`fc7a8d8b`).
- Verified P0 request-count & single-detail-fetch invariants still hold post-P1 (`after-p0-regression-25ms.json`, 5 runs/flow, 0 duplicate GETs, 0 unexpected HTTP errors).

### P1 Scope & Validation (Animation Performance)
- **C01 (`10b6293d`)**: Restored CDP profiling in `scripts/perf/measure_frontend_waterfall.mjs` with bounded timeouts, cleanup, CDP pointer/keyboard input, Tracing + Blink counters, and S05/S06 fixtures.
- **C02 / P1-F01**: Rejected at Section 6.7 Freshness Hard Gate (`Cache-Control: no-store` live entry guard incompatibility) + narrow `~48 ms` local (`<= 220 ms` design) overlap vs `~4409 ms` action-ready floor (`0 ms` reduced-motion).
- **C04 / P1-F03**: Dropped (`NOT_WORTH_FIXING` — `S05ArtworkLoop` measures `0.48 ms/frame`, `layoutInsideRafCount: 0`).
- **C03 / P1-F02 (`0f64081f`, `150adc65`):** Optimized S06 arrival DOM work (`reviewArrivalAnimation.js`, `reviewArrivalReveal.js`, `reviewArrivalRotation.js`): read-before-write order, value caching, leaf `.stage3-mirror-specular` `--review-glint-x` scoping (via `poses[1].querySelector`), single post-handoff `clearTransient()`.
  - Clean `1440x900@1x` (`n=5, warmup=1`): `sceneRecalcStyleMs` `219.66 ms -> 73.97 ms` (`-66.3%`), `blinkRecalcStyleDurationMs` `237.67 ms -> 93.73 ms` (`-60.6%`), `sceneStyleInsideRafCount` `22 -> 0`, `sceneLayoutInsideRafCount` `1 -> 0`, `sceneScriptingMs` `86.33 ms -> 77.92 ms` (`-9.7%`), `diagStyleWrites` `1646 -> 156` (`-90.5%`), `0` intervals > 20 ms.
  - `1440x900@2x` (`n=5, warmup=1` vs baseline `n=1`): `sceneRecalcStyleMs` `355.96 ms -> 81.27 ms` (`-77.2%`), `blinkRecalcStyleDurationMs` `388.68 ms -> 103.35 ms` (`-73.4%`), `scenePaintMs` `177.36 ms -> 104.78 ms` (`-40.9%`), `0` intervals > 20 ms.
  - `Keyboard` (`n=5, warmup=1` vs baseline `n=1`): `sceneRecalcStyleMs` `293.66 ms -> 70.92 ms` (`-75.8%`), `blinkRecalcStyleDurationMs` `322.70 ms -> 89.54 ms` (`-72.3%`), `sceneScriptingMs` `97.02 ms -> 74.19 ms` (`-23.5%`), `0` intervals > 20 ms.
  - `1024x768@1x` (`n=5, warmup=1`): `sceneRecalcStyleMs` `70.51 ms`, `blinkRecalcStyleDurationMs` `89.60 ms`, `0` layout/style inside rAF, `0` intervals > 20 ms.
  - `Reduced-Motion` (`n=5, warmup=1` vs baseline `n=2`): `s05Exit: 2.2 ms`, `navToActionReady: 74.9 ms`, `5/5/0` snapshot reqs, `0` scene rAF.
- **C05 (`e377d690`, `150adc65`):** `100.0000%` within tolerance <= 2 (`maxDiff <= 2`; `100.0000%` exact on `1440x900@2x`, `1024x768@1x`, 7/9 S06 checkpoints on `1440x900@1x`, and all deterministic S05 Canvas checkpoints `v1..v4`), `domEqual=true` with verified `sceneTime`; `npm run lint` PASS, `npm test` `1157/1157` PASS, `vite build` PASS.
```
