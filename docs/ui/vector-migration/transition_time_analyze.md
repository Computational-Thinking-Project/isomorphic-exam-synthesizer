# Transition Timing & Velocity Curve Analysis (Banana Reference MP4)

- **Source Video:** `media_1796525037164_e43a45e9.mp4` (`240×180`, `60 fps`, `607 frames`, `10.117s`).
- **Measurement Method:** Decoded all `607` frames (`rgb24` via `ffmpeg`), tracked the hero object (banana) horizontal centroid `cx` in px every `50ms` (`3` frames) to capture exact timing phases, velocity peaks, and UI stagger choreography.

---

## 1. Raw Telemetry from Reference Video

### Transition A — Forward (`2.00s -> 3.30s`): Center Hero (`cx = 123.78px`) -> Left Compact (`cx = 91.60px`)
Core visual sweep occurs across `0–1000ms` (`pX = 0% -> 92.9%`), with final micro-settle completing around `1250ms` (`91.56px`):

| Phase | Elapsed (`dt`) | Timestamp | Progress (`pX`) | Velocity (`vX`) | Visual Role |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Phase 1: Slow Anticipation / Launch** | `0 -> 450ms` | `2.000s -> 2.450s` | `0.0% -> 18.7%` | `-4.6` to `-30.4 px/s` | Object detaches slowly while old center typography clears (`18.7%` distance in first `450ms`). |
| **Phase 2: Fast Mid-Travel Whip** | `450 -> 700ms` | `2.450s -> 2.700s` | `18.7% -> 71.2%` | Spikes **~5×** (`-49.0 -> -100.4 -> -99.0 -> -51.8 px/s`) | Covers **`~52.5%`** of total displacement in just `250ms`. Cross-axis/morph swaps feel invisible here. |
| **Phase 3: Long Silky Deceleration / Settle** | `700 -> 1000ms+` | `2.700s -> 3.000s` (`-> 3.250s`) | `71.2% -> 92.9%` (`-> 100%`) | Decays smoothly (`-31.6 -> -24.4 -> -11.0 -> ~0 px/s`) | Spends `35%–45%` of core duration gently cushioning the final `~20%–28%` while new typography lands. |

### Transition B — Reverse (`5.95s -> 7.00s`): Left Compact (`cx = 87.48px`) -> Center Hero (`cx = 123.13px`)
Clear `1000–1050ms` single-beat sweep (`5.950s -> 7.000s`) showing an even cleaner 3-phase curve:

| Phase | Elapsed (`dt`) | Timestamp | Progress (`pX`) | Velocity (`vX`) | Visual Role |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Phase 1: Slow Launch** | `0 -> 250ms` | `5.950s -> 6.200s` | `0.0% -> 17.3%` | `0 -> 14.4 -> 17.2 -> 30.0 -> 44.0 px/s` | Gentle acceleration (~`17.3%` distance over first `250ms`) builds physical weight. |
| **Phase 2: Fast Whip Peak** | `250 -> 500ms` | `6.200s -> 6.450s` | `17.3% -> 80.7%` | Surges to **`143.4 px/s`** (`43.8 -> 96.6 -> 143.4 -> 98.6 -> 69.8 px/s`) | Covers **`~63.4%`** of total travel in `250ms`. |
| **Phase 3: Long Cushion Settle** | `500 -> 1000ms` | `6.450s -> 6.950s` | `80.7% -> 99.6%` (`100% @ 1050ms`) | Tapers smoothly (`41.2 -> 40.2 -> 22.8 -> ~2.4 px/s`, tiny soft micro-overshoot at `750ms`) | Spends **`~50%`** of total duration gliding through the last **`~19%`** into lock. |

---

## 2. Core Choreography Rules Observed

1. **Old Content Exits First (`0–200ms`):** Outgoing text clears cleanly during the slow launch phase so the mid-flight whip travels across an uncluttered stage.
2. **Continuous Asymmetric S-Curve (Zero Mid-Flight Kink):** The hero object never splits into two disconnected tweens that pause in mid-air (`ease: in` followed by a visible hitch). It launches smoothly (`~17%` in the first ~`22%–25%`), peaks through the middle ~`25%–55%`, and settles through a long deceleration tail (`~45%–50%` of the duration).
3. **Hide Swaps / Flips at Peak Velocity (`~35%–55%`):** Shape/state changes (such as dossier cover -> spine turn) should cross their midpoint at peak speed (`Phase 2`), never while nearly stationary.
4. **Staggered Arrival During Phase 3 (`50%–100%`):** New page controls and list items fade/slide into place alongside the final deceleration tail of the hero object so both settle together softly.

---

## 3. Reusable Timing & Easing Tokens for Exam Mirror

### Standard Asymmetric S-Curve
- **CSS / WAAPI `cubic-bezier`:**
  - `cubic-bezier(0.65, 0, 0.18, 1)` — asymmetric ease-in-out with an extended ~`50%` deceleration tail matching the reverse banana curve (`17%` @ `25%`, `80%` @ `50%`, soft cushion settle `50%–100%`).
  - `cubic-bezier(0.76, 0, 0.24, 1)` — slightly snappier alternative when tighter whip is desired.
- **GSAP Continuous Curve:**
  - Single continuous timeline / `CustomEase` or Hermite-matched continuous velocity (`0 -> 0.17 @ 220ms -> 0.80 @ 540ms -> 1.0 @ 1000ms`, zero velocity discontinuity at joins) or `power4.inOut` / `expo.inOut` paired with staggered `power3.out` child settles.

### Application Targets
1. **CTA Morph (`"Bắt đầu"` -> `"+ Tạo bộ đề mới"`): `420ms` (`350–450ms` band)**
   - **Curve:** `cubic-bezier(0.65, 0, 0.18, 1)` over `420ms`.
   - **Label Crossfade:** Outgoing `"Bắt đầu"` fades `0–40%`, incoming `"+ Tạo bộ đề mới"` fades in `40%–75%` right through the fast whip, handing opacity cleanly to the real button by `420ms`.
2. **Hero Dossier -> Bookshelf (`S00` -> `S02`): `1000ms`**
   - **`0–220ms` (Slow Anticipation):** S00 copy exits (`200ms`); dossier lifts slightly from S00 `transition.paper` entry point (`~15%` travel) while the wooden bookshelf rises softly (`0–420ms`, `power2.out`) so slot `doc-103` is ready.
   - **`220–560ms` (Fast Whip + 3D Edge Turn):** Continuous high-velocity flight (`~65%` travel) toward slot `doc-103` while executing the 3D turn (`cover rotationY: 0 -> -88deg`, seamlessly handing off at `~410ms` peak velocity to `book spine rotationY: +86deg -> 0`).
   - **`560–1000ms` (Long Silky Settle + Staggered Reveal):** Binder glides slowly the final `~20%` into slot `doc-103` (`x: 0, y: 0, scale: 1`), nudging neighbor spines (`±2px` at `820–980ms`) while dashboard toolbar & folio list items reveal staggered across `480–960ms`.

---

## 4. 2-Element Morph Adaptation (`1180ms`: Exam Dossier -> Shelf Binder Spine)

Unlike the single-shape banana asset, `S00 -> S02` transitions across two distinct physical forms (large upright exam dossier `~450–550px` -> compact standing binder spine in slot `doc-103`). Extending total duration to **`1180ms`** preserves the same 3-phase asymmetric velocity feel while making the **dossier-to-spine transformation clearly legible**:

1. **Stage 1 (`0 -> 354ms`, `0% -> 30%`, `20%` travel):** `incomingCover` starts scaled near S00's front sheet (`computeStartScale`, `1.8–2.6×`), visibly compresses toward compact dossier size while tilting gently (`rotationY: 0 -> -16deg`).
2. **Stage 2 (`354 -> 802ms`, `30% -> 68%`, `62%` travel — `~448ms` visible 3D morph):**
   - `incomingCover` folds `-16deg -> -88deg` (`30% -> 51.7%`) and cross-fades cleanly (`46% -> 51.7%`) with **`~50ms` overlap** (`47.5% -> 51.7%`) as `incomingBook` opens `+84deg -> 0deg` (`47.5% -> 68%`, fading `0 -> 1` over `47.5% -> 54%`).
3. **Stage 3 (`802 -> 1180ms`, `68% -> 100%`, `18%` travel):** `incomingBook` glides gently along the long deceleration tail into slot `doc-103`, triggering a `±2px` cushion nudge (`960 -> 1180ms`) while dashboard list cards land smoothly (`660 -> 1120ms`).
