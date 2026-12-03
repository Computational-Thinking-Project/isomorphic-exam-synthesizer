# S05 Glass Mirroring — local review packet

Ngày 03/12/2026. Author/FE Developer. Candidate: working diff trên feat/ui-walkthrough_v2@b44e207. Thực tế31path frontend:21mới/9sửa/1xóa; hai path sửa thuộc WIP S06 dùng chung.
Chưa commit/push, chưa reviewer/user/Designer nghiệm thu. Prototype và S06 WIP nền được bảo toàn.
[Plan và nhóm commit dự kiến](../../UI_WALKTHROUGH_V2_S05_PLAN.md).
[Fixture và cách chạy](../../../../frontend/tests/browser/generation/README.md).

## Đã triển khai

- Runtime video1280×720/24fps/190frame/7,916667s, video-only +2poster: 2.406.275bytes.
  SHA256 media khớp nguồn ui-video-v001; manifest frontend có provenance, không copy master/source.
- Glass Mirroring thay card/stepper/progress/table/footer cũ. Chi tiết native dialog giữ tổng số,
  bảng từng mã và cấu hình đã lưu; warning/error/retry ngoài dialog, lỗi dài cuộn riêng.
- Script12360ms độc lập dữ liệu; AI và shuffle-only copy riêng. Tick minh họa không phải math validation.
- SSE done đối soát snapshot/detail một lần. Authoritative generated + script đủ nhịp +visible
  +dialog đóng mới tự chuyển. 100%-generating, partial/failed không tự chuyển.
- Initial generated dùng CTA thủ công, không replay. Partial xem S06 read-only; retry giữ câu đã lưu.
- S05exit360ms và S06arrival440ms/delay80ms bằng CSS/intent một lần; reduced motion bỏ delay nhưng giữ intent để chuyển focus. Có regression controller cho handoff tức thời sau xác nhận máy chủ.
- Retry ưu tiên authoritative generating trước is_partial của snapshot cũ, để script/loop chạy lại. Có regression view và giữ test controller retry.
- StrictMode video cleanup được sửa: setup phải khôi phục src trước play. Native đã phát lại sau sửa;
  regression StrictMode kiểm src còn tồn tại sau effect replay.

## Kiểm tự động

| Kiểm | Kết quả |
| --- | --- |
| Asset/presentation/media/hook/gate targeted | 10/10 PASS; thêm StrictMode regression 2/2 PASS |
| Stage2/Stage3/AppConfigRoute targeted | 141/141 PASS trước sửa cuối; Stage2 + View cuối51/51PASS gồm retry/partial/reduced-motion |
| Full candidate cuối | 813/813 PASS, 0 fail/skip/cancel, 131944.3835ms |
| Lint cuối | PASS, eslint --max-warnings0 |
| Build cuối | PASS2133modules/18,52s; chunk-size warning hiện có |
| Docker | Candidate cuối up/smoke PASS: backend health, frontend HTTP, frontend API proxy auth challenge;5/5file runtime/media đối chiếu SHA256 host/container khớp |
| Scope/preservation | 33file prototype/S06 độc lập khớp baseline SHA256; hai file S06 dùng chung chỉ thêm hunk arrival |

Full suite trước sửa cuối812/812PASS; thêm regression reduced-motion thành813case. Các test markup
GenerationProgress cũ được thay bằng kiểm model/timer/media/controller phù hợp UI mới, không skip test.
Clock dùng chung trong test-support để kiểm12359/12360ms/hidden/dialog/reset mà không sleep12giây.
Các test F07/F09 được sửa tên/assert để phân biệt mở lại manual, done hint và URL Stage3 thật.
Logs local ignored trong scratch/s05-*.txt; không commit raw logs.

## Native Chrome trên fixture product

Chrome extension trên Windows, adapter mock, không Auth/API/AI/DB thật.
Công cụ mở tab ban đầu hết phiên; server trong sandbox bị timeout. Sau chạy cùng fixture ngoài
sandbox, Chrome truy cập được. Không dùng file://, CDP hay surface thay thế để vượt policy.

| Ca | Quan sát |
| --- | --- |
|1366×650|body1366×650,1main; art480,70×270,39 tại442,85/96; status120px kết thúc522,39; backlink/Chi tiết kết thúc626,4, không tràn|
|1440×915|body1440×915; art560×315 tại440/168,325; status kết thúc639,325; backlink kết thúc859,2; screenshot đã xem|
|1920×1080|body1920×1080; art560×315 tại680/208; screenshot đã xem; font Plus Jakarta Sans đã load|
|Video sau sửa|readyState4, pausedfalse, currentTime0,6811 rồi các mẫu1,2919/4,6156; thấy giấy đi qua gương; không reset script mỗi loop|
|100%-generating|dialog hiện20/20 và100%, màn vẫn S05/readinessfalse,4statusrows|
|Chi tiết|native :modal=true; heading nhận focus; Tab tới nút đóng; Escape đóng, focus về Chi tiết; dialog nằm trong viewport650px|
|S04→S05|xác nhận2mã qua modal thật của productfixture; S04Background gỡ;1main; S05 hiện sau start|
|S05→S06|generated true trong khi dialog mở vẫn ở S05; đóng dialog sang routeStage3; arrivalclass có, focus câu1,0video/1main|
|Reload S06|arrivalfalse; không phát lại intent|
|Partial N1|4/5câu, thiếu1, poster và hai CTA; Xem phần đã tạo mởStage3read-only, không nút Duyệt biến thể|
|Console cuối|0error trong lượt fixture đã mở thành công|

## Phần còn phải kiểm

- Zoom200% thật, native reduced-motion/hidden-tab, native media failure, đủ10loop có đếm vòng
  và không gian dialog Tab/Shift+Tab toàn vòng chưa xác minh đủ trên browser. Unit không thay phép kiểm đó.
- Toàn bộ n=1–4/40+câu và các fixture disconnect/history/failed-retry chưa chạy hết native;
  controller/unit có regression nhưng chưa được gọi là browser pass.
- Live Auth/API/AI/PDF xuyên flow và user/Designer visual acceptance còn pending.
- Không đo peakRAM/FPS/droppedframes; không gọi vài mẫu playback là gapless hay chứng minh10loop.
- S06 WIP và prototype untracked giữ nguyên, không stage/commit chung. Đóng gói C1–C8 ở lượt Git riêng.
