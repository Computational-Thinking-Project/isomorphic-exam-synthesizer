# S05 → S06 — hai frame neo cho Flow — 03/12/2026

| Dùng trong Flow | File |
| --- | --- |
| Start frame | [start-frame-flow-1920x1080.jpg](start-frame-flow-1920x1080.jpg) |
| End frame | [end-frame-flow-1920x1080.jpg](end-frame-flow-1920x1080.jpg) |

Cả hai1920×1080, JPEG từ rendererCSS/Chrome. Đây là ảnh neo làm video,
không phải asset đã nối runtime hoặc ảnh AI dựng lại. Không có text/control/logo.
Start chỉnềnS06; End có hai vỏtrống đúngstyleS06 hiện tại, giấyY+8°/gươngY−8°,
perspective1400px, X/Z0 và pivot50%50%. Gương giữrim bạcấm/readingveil64% và
baseline specular, không có vệt light sweep chuyểnđộng ởendpoint.

UI gốc1440×915 nằm tại **x240/y82**, giữnguyên tỷlệ. Padding trái/phải240px,
trên82px/dưới83px; nền được mởrộng liên tục để không xuất hiện khung letterbox.
Sau khiFlowxuấtvideo, crop về vùngnày theo hệsốresolutionthật; không kéo giãn
toàn16:9 thành1440×915. Ví dụoutput1920×1080:cắt `1440:915:240:82`.

DùngVideo→Frames, đặt đúnghai ảnhStart/End, dán
[prompt](../../../../../../../../context/design/notes/PROMPT-S05-S06-INWARD-ARRIVAL-20261203.md).
Camera/background cốđịnh; chỉhai thẻđi vào vàmột light sweep nhẹ trên gương,
sau đógiữendframe trống. Không đưascreenshotS05 vàocặpneo này; fadeS05 doFE.

[Manifest](manifest.json) giữhash/source/mapping và sốđoDOM. Đãxemhaiảnh vàkiểm
kíchthước/pose/nền. Browserexport làJPEGnén, không gọiPNG lossless; chưagenerate
hoặcnghiệmthu transition. Renderer vàbằngchứng local ở
`reviews/s05-s06-anchors-20261203/`. Không sửa runtime/Figma hoặccommit/push.
