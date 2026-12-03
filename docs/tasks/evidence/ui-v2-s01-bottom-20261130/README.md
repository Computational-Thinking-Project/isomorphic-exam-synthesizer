# S01 hiện đáy giấy: sản phẩm và walkthrough v2

30/11/2026, FE Developer/author, branch `feat/integrate-ui-walkthrough-v2-stage1`, HEAD `7c1007f` + WIP local. User giao code theo [plan S01 mục12](../../UI_WALKTHROUGH_V2_S01_PLAN.md#12-plan-hiện-phần-đáy-artwork-theo-ảnh-user-mới), mở rộng sang prototype. Giữ mọi WIP/untracked, chưa stage/commit/push/merge. Fingerprints candidate: [source-sha256.json](source-sha256.json).

**Git sau đóng gói theo lệnh user:** product `383b941`, prototype `b78773d`; packet này lưu trong commit docs riêng sau code. Đoạn trên là trạng thái lúc chạy checks. Runtime/PREVIEW không đổi byte khi commit; không chạy lại tests/build để thay log cũ. Tooling/retired metadata trong fingerprint vẫn local/ignored, chưa push/merge hoặc full visual acceptance.

## Đã sửa

- Sản phẩm: `entryPaperGeometry.js` fit alpha logical y2..540 giữa copyBottom+32px và host bottom−24px; ưu tiên scale cũ và giảm khi chiều cao không đủ. `entryPaperPlacement.js` đo copy không transform, tính vùng host thực sự thấy sau banner, observe copy/host/anchor và viewport resize/scroll; invalid layout hủy motion/ẩn artwork, layout hợp lệ trở lại chốt pose không replay. Giữ registration trái, Hero geometry và deadline780ms.
- Prototype: cùng fit trong `src/stage/paperPlayback.js`; `S01Login.jsx` thêm marker copy cho phép đo. Không đổi mock Auth, timer,33frame/1100ms,93pose/7s hoặc source asset. S01→S02 bắt đầu từ rect S01 mới, được kiểm trong test placement/fold sẵn có.
- Tests containment và reflow/host bị banner che: không đo transformed incoming target, không replay khi copy/viewport đổi; cleanup còn giữ. [36ca geometry sản phẩm/prototype cho kết quả giống nhau](geometry-parity.txt).
- PREVIEW được tạo bằng build từ source, không sửa bundle bằng tay.33.382.829byte, SHA256 `39cbc4f5494e8ce7176658f2ac7ace51a8a245c64ebdcbc34411562f7524c428`.

## Checks trên candidate cuối

| Phạm vi | Lệnh | Kết quả / log |
| --- | --- | --- |
| Sản phẩm | `npm.cmd test -- --test-concurrency=1` |660pass,0fail/skip/cancel/todo; [log](product-tests.txt) |
| Sản phẩm | `npm.cmd run lint` | Exit0, max-warnings0; [log](product-lint.txt) |
| Sản phẩm | `npm.cmd run build` |1950modules,38,99s; [log](product-build.txt) |
| Prototype | `npm.cmd run test:paper-motion` |64pass,0fail; [log](prototype-tests.txt) |
| Prototype | `npm.cmd run build` |2082modules,38,61s, portable generated; [log](prototype-build.txt) |
| Prototype, sau build hoàn tất | `npm.cmd run verify` |142assets pass; [log](prototype-verify.txt) |

Product3asset output SHA256 khớp manifest không đổi byte; prototype verify giữ hash33frame, full-res source,93pose và manifest, không nhúng300frame nguồn/poster opaque cũ/MP4/Blender. Không thêm package hoặc đổi dependency. Hai build vẫn có chunk-size warning, chưa làm tối ưu bundle trong scope này.

## Native Chrome sản phẩm

Kiểm guest `/login` trên `http://127.0.0.1:3014/`, dùng source product, không host prototype. Screenshot1440/1366 đã xem trong tool, chưa lưu thành file ảnh.

| Viewport | Image top / height / bottom (px, làm tròn) | Khoảng dưới |
| --- | --- | --- |
|1440×915 |359,02 /531,96 /890,99 |≈24px |
|1366×650 |313,84 /312,15 /625,99 |≈24px |
|1920×1080 |504,50 /551,49 /1055,99 |≈24px |

Đáy khối gấp chính và bóng dưới đã nằm trong viewport, khoảng hở với copy≈32px (31,89px ở1366 do offset layout làm tròn). Không overlap card hoặc overflow ngang. Pointer S01→S00→S01 kết thúc tại đúng rect mới1440, transform none. Focus heading Login, Tab vào Google đúng control, console error log rỗng. Viewport override reset và giữ tab sản phẩm làm preview. Không thao tác OAuth thật.

**Finding S01-EDGE-01:** khi hiện đủ đáy, cạnh crop gốc của dải giấy kéo sang phải cũng thấy rõ ở vùng phải artwork. Đây là giới hạn canvas nguồn, không phải viewport còn cắt đáy khối gấp. Không tự vẽ/đổi asset hoặc nhận toàn artwork đã được Designer/user nghiệm thu. Geometry bottom pass không thay visual approval cho crop nguồn này.

## Tooling local và phần chưa kiểm

- `scripts/`/`reviews/` của prototype đã bị untrack/ignore trước và hiện thiếu các entry script. Khôi phục đúng4script `make-portable`, `verify-walkthrough`, `test-paper-playback`, `test-source-ui` từ `7c1007f^` vào local, không force-add. Bổ sung guard cleanup chỉ cho `ui-walkthrough_v2/dist`; giữ test sửa theo geometry mới ở script local.
- Verify đầu lỗi thiếu `reviews/asset-prune-20261129/retired-ui-v003-manifest.json`, xem [log đầu](prototype-verify-initial.txt). Khôi phục riêng metadata từ cùng commit để tiếp tục kiểm không nhúng asset cũ; không khôi phục binary cũ.
- Lượt verify tiếp phát hiện U+00B7 trong `plans/s06-mirror-card-20261130/COMPLETION_PLAN.md` của Designer, xem [log](prototype-verify-local-plan.txt). Không sửa plans; giới hạn walk bỏ qua hai thư mục local `plans`/`reviews`, vẫn quét source/PREVIEW và kiểm provenance/retired hash riêng. Verify cuối đạt. Đây là sửa tooling local, chưa giải quyết reproducibility của scripts bị ignore khi clean clone.
- Native prototype chưa kiểm: file URL trước bị chặn, không dùng localhost/CDP/surface khác để vượt. SSR/motion tests/build/verify không được gọi là visual pass của PREVIEW.
- Native live Auth/error/banner/reduced/hidden/zoom200 và Designer/user acceptance vẫn pending theo packet trước. Reflow/banner/invalid/cancel có fixture coverage, không gán thành native coverage.
- Docker3000 chưa rebuild/kiểm trong lượt này; manual check container cần `./scripts/dev.ps1 up -NoWatch` tại repo root. Preview3014 chạy source local.

**Completion:** hai implementation và PREVIEW mới đã có; checks đạt, native product đã thấy đáy; crop-source finding và native/acceptance chưa đủ ở trên được giữ mở. **Creativity:** fit artwork hiện hành theo vùng nhìn thấy, không tạo artwork hoặc tự redesign.
