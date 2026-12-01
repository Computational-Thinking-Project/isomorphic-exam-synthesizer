# S03 → S04 — nguồn motion

**Đã nối runtime01/12/2026:** `ui-video-v002/motion.mp4` encode từ300frame polish,
1440×810/30fps/10s/noaudio, native decoder. `ui-v001/` giữ240payloadcopy/provenance;
UI chỉ import2poster đầu/cuối. S03 đứng yên dùng poster đầu, S04 Default/Max/Confirm
dùng poster cuối dưới DOM. [Báo cáo tích hợp](../../../reviews/s03-s04-runtime-20261201/README.md).
Giữ source/frames-v001/frames-clean-v002 và các clip lịch sử; chưa user nghiệm thu.

`ui-video-v001` giữ candidate lỗi color range do đầu vào trộn WebP lossy/lossless;
KHÔNG dùng. v002 chuẩn hóaRGB24 trước convert BT709limited. Video có nén runtime,
không phải pixel-identical master. MP4preview/review/video-clean cũ không được import.

**Bộ frame đã polish01/12/2026: frames-clean-v002/** —300WebP1440×810;100frame33..132đượcvá,200copybyte. frames-v001giữnguồn. [Review/prompt/preview/verification](../../../reviews/s03-s04-frame-repair-20261201/README.md). Bộframepolishlànguồnui-v001đãnốiruntime,chưausernghiệmthu. Video-clean-v002làmasterlượttrước,chưachứapolishframe này.

Clip gốc: source/flow-s03-s04-v001.mp4. Giữ nguyên byte, không ghi đè.

Theo yêu cầu user01/12/2026, bỏ references khỏi cấu trúc; không tạo/copy thư mục đó.

**Watermark đã xử lý, bản dùng tiếp: video-clean-v002/**. MP4 để xem, MASTER.mkv losslessRGB/video-only để tách frame. Đủ240frame/24fps/1920×1080,start0; giữ nền đục. MP4 giữ AAC gốc; master không audio. [Review và bằng chứng](../../../reviews/s03-s04-watermark-20261201/README.md). Chưa user nghiệm thu texture đoạn sửa hoặc tích hợp UI. video-clean-v001 giữ làm lịch sử lỗi startoffset, KHÔNG dùng tiếp.

Review nền: [bằng chứng và đề xuất](../../../reviews/s03-s04-background-20261201/README.md). Clip1920×1080/10s/24fps/240frame. Đề xuất giữ nền, chưa tách alpha; màu gần palette nhưng gradient không trùng tuyệt đối. Chưa khớp nền trong browser hoặc được user nghiệm thu.

Bộ frames-v001 hiện có300WebP1440×810(tươngứngresample30fps),đãgiữvàpolishsangframes-clean-v002. ui-v001đãcopy240payloadduynhấtvàgiữtiming300slot. Bước tiếp: userreviewbảnwalkthroughvàtexturemotion; không tựtạoframes-alpha,tách nền hoặcxóa source.
