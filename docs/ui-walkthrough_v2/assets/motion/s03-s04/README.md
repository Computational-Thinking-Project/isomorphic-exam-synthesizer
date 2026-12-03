# S03 → S04 — nguồn motion

## Runtime đã cắt tại chỗ - 02/12/2026

`ui-video-v002/motion.mp4` hiện còn225frame/30fps/7,5s,1440×810/H264/noaudio,
3.135.298bytes. Bỏ frame225–299 gây rung cuộn giấy góc trái trên; không tạo folder mới.
Hai bản MP4 frontend/walkthrough cùng SHA256
`4bacbb8e40e0604500fe80a9ec44da7b2e330263ed412a0ce2cfb080ae6a585d`.
`ui-v001/pose-0239.webp` đã xóa; poster cuối mới `pose-0224.webp` là WebP lossless
decoded từ frame224 của clip đã cắt,223.514bytes, hash
`15b1f785e54645f2d273ce391cb858b814ef3abb8ac566310169a6e028938e9e`.
Manifest ui-v001 giữ225slot/180payload provenance, chỉ2poster có trên disk sau dọn7cca811.
Poster đầu, camera, hai PNG fallback và các nhánh keyboard/reduced/direct/back giữ nguyên.
Chưa kiểm native browser bản cắt; các số300frame/10s bên dưới là lịch sử01/12.

**Đã nối runtime01/12/2026:** `ui-video-v002/motion.mp4` encode từ300frame polish,
1440×810/30fps/10s/noaudio, native decoder. `ui-v001/` giữ240payloadcopy/provenance;
UI chỉ import2poster đầu/cuối. S03 đứng yên dùng poster đầu, S04 Default/Max/Confirm
dùng poster cuối dưới DOM. [Báo cáo tích hợp](../../../reviews/s03-s04-runtime-20261201/README.md).
Giữ bộ frame đã polish và runtime trong repo; chưa user nghiệm thu.

`ui-video-v001` là candidate lỗi color range do đầu vào trộn WebP lossy/lossless;
đã xóa theo yêu cầu user01/12/2026. v002 chuẩn hóaRGB24 trước convert BT709limited. Video có nén runtime,
không phải pixel-identical master. MP4preview/review/video-clean cũ không được import.

**Bộ frame đã polish01/12/2026: frames-clean-v002/** —300WebP1440×810;100frame33..132đượcvá,200copybyte. frames-v001giữnguồn. [Review/prompt/preview/verification](../../../reviews/s03-s04-frame-repair-20261201/README.md). Bộframepolishlànguồnui-v001đãnốiruntime,chưausernghiệmthu. Video-clean-v002làmasterlượttrước,chưachứapolishframe này.

## Kho nguồn ngoài repo - 01/12/2026

User yêu cầu xóa hai candidate lỗi và chuyển nguồn ra ngoài repo. Kho hiện tại:
[project/archive/ui-walkthrough_v2/s03-s04-20261201](../../../../../../archive/ui-walkthrough_v2/s03-s04-20261201/README.md).

| Thư mục trong kho | Nội dung | Dung lượng |
| --- | --- | --- |
| `source/` | Clip Flow gốc, giữ nguyên byte | 3.530.791bytes |
| `frames-v001/` | 300frame thô trước polish | 10.790.734bytes |
| `video-clean-v002/` | MP4/master1920×1080 và manifest trước lượt polish frame | 73.334.468bytes |

Tổng304file/87.655.993bytes được chuyển và đối chiếu SHA256 từng file.
`archive-manifest.json` trong kho giữ inventory/hash và danh sách candidate đã xóa.
`ui-video-v001/` và `video-clean-v001/` đã xóa5file/77.738.390bytes;
không thay `ui-video-v002/`, `ui-v001/` hoặc `frames-clean-v002/` đã commit.
Script kiểm nguồn local đọc vị trí mới, hỗ trợ `S03_S04_SOURCE_ARCHIVE` khi chuyển máy.
Manifest media gốc giữ byte/đường dẫn lịch sử; script resolve đường dẫn mới khi đọc.

Theo yêu cầu user01/12/2026, bỏ references khỏi cấu trúc; không tạo/copy thư mục đó.

**Watermark đã xử lý, master trước polish: video-clean-v002/ trong kho nguồn**. MP4 để xem, MASTER.mkv losslessRGB/video-only để tách frame. Đủ240frame/24fps/1920×1080,start0; giữ nền đục. MP4 giữ AAC gốc; master không audio. [Review và bằng chứng](../../../reviews/s03-s04-watermark-20261201/README.md). Candidate video-clean-v001 lỗi startoffset đã xóa. Runtime dùng ui-video-v002 encode từ bộ frame đã polish sau đó.

Review nền: [bằng chứng và đề xuất](../../../reviews/s03-s04-background-20261201/README.md). Clip1920×1080/10s/24fps/240frame. Đề xuất giữ nền, chưa tách alpha; màu gần palette nhưng gradient không trùng tuyệt đối. Chưa khớp nền trong browser hoặc được user nghiệm thu.

Bộ frames-v001 trong kho có300WebP1440×810(tươngứngresample30fps),đãpolishsangframes-clean-v002 trong repo. ui-v001đãcopy240payloadduynhấtvàgiữtiming300slot. Bước tiếp: userreviewbảnwalkthroughvàtexturemotion; không tựtạoframes-alpha,tách nền hoặcxóa source.
