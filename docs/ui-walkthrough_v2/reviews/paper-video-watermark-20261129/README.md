# S01–S02 v002

> Dọn asset 29/11: media/pilot dư và study cũ đã loại theo manifest ở
> `reviews/asset-prune-20261129`. Metadata/log dưới đây là lịch sử; xem
> [danh mục hiện hành](../../ASSETS.md) để xác định runtime và nguồn đang giữ.

Current clean frames: assets/motion/s01-s02/frames-clean-v002. UI runtime: assets/motion/s01-s02/ui-v002. Original inputs: frames-v001 (retained as source, not an old output). Legacy clean-v001 assets were deleted at the user's request.

REVIEW.html compares original and v002 frames. The previously encoded comparison video retains its original/v001/v002 history. No old frame directory is required by this verifier; if the comparison video is regenerated without legacy frames, it compares original/v002. UI integration is in PREVIEW.html; visual approval remains pending.

Processing: refine-paper-alpha-v002.mjs, retouch-paper-watermark-v002.mjs, polish-paper-islands-v002.mjs --apply, verify-paper-watermark-v002.mjs. Each takes ffmpeg.exe as the first argument. Keep calibration/license resources in the old review; those are calibration inputs, not old motion assets.

See verification.json for current RGB/hash/metadata checks; browser playback is not tested. Crop, opaque background and minor repaired-edge/color defects remain.
