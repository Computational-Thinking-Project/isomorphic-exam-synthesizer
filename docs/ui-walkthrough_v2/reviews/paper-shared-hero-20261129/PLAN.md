# One shared alpha paper for S00 → S01

- Finding: S00 PNG moves for 620 ms, then exits while a differently padded alpha poster enters S01. Remove this two-asset handoff.
- Use full-resolution alpha frame 0000 as the same img in S00 and S01, sized to the former hero paper bounds. Keep the existing login anchor/column layout as the final S01 destination.
- Measured alpha >=160 bounds: original 1573×1000 [423,68,1573,969]; runtime 960×540 [255,5,960,540]. Fit uniform scale by visible height, align visible top/right, do not stretch.
- Put the shared layer in viewport coordinates; hero anchor retains the old right/bottom box. Translate/scale one persistent layer over 620 ms. No timer, late exit or opacity handoff.
- Keep first pose static S00/S01. Existing S01→S02 alpha fold remains 1100 ms, with keyboard/reduced/direct stills and cleanup. Preserve visible position before cancelling an interrupted movement.
- Check geometry across desktop sizes, shared pose and durations, cancellation/reduced paths; reuse motion tests. Build then verify. No browser workaround, commit/push or product code.
