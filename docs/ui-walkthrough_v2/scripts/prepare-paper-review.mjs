import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ffmpeg = process.argv[2];
if (!ffmpeg || !fs.existsSync(ffmpeg)) throw new Error('Pass the existing ffmpeg.exe path as the first argument.');
const output = path.join(root, 'reviews/paper-video-curation-20261128');
const audit = JSON.parse(fs.readFileSync(path.join(output, 'audit.json'), 'utf8'));
const source = path.join(root, audit.sourceDirectory);
const encode = (name, count, fps) => {
  const target = path.join(output, name);
  if (fs.existsSync(target)) throw new Error(`Refusing to overwrite ${target}`);
  const result = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-n', '-framerate', fps,
    '-start_number', '0', '-i', path.join(source, 'frame-%04d.webp'), '-frames:v', String(count),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-an',
    '-movflags', '+faststart', target], { stdio: 'inherit' });
  if (result.status !== 0) throw new Error(result.error?.message || `Failed to encode ${name}`);
};
if (process.argv.includes('--html-only')) {
  for (const name of ['source-review.mp4', 'candidate-v001.mp4']) {
    if (!fs.existsSync(path.join(output, name))) throw new Error(`Missing existing ${name}`);
  }
} else {
  encode('source-review.mp4', 300, '30');
  encode('candidate-v001.mp4', 211, '211/8');
}
const selection = {
  id: 's01-s02-candidate-v001', status: 'pending-user-review', approved: false,
  sourceDirectory: audit.sourceDirectory, sourceFps: 30,
  start: 0, end: 210, count: 211, playbackDurationSeconds: 8,
  processing: 'Contiguous temporal selection and constant-rate retiming only. No pixel edits or interpolated frames.',
  excluded: [{ start: 211, end: 222, reason: 'Safety buffer before background discontinuity' },
    { start: 223, end: 299, reason: 'Abrupt black background and rough cutout edge' }],
  blockers: ['Opaque background does not match transparent endpoint artwork',
    'Paper extends beyond frame edges; missing pixels cannot be restored by reframing',
    'Frames 0126..0159: curled ribbon leaves the right edge rather than fully becoming the fan',
    'Formula ink changes visibility during the deformation'],
  frames: audit.sourceFiles.slice(0, 211).map((file, index) => ({
    index, sourceIndex: index, file: `${audit.sourceDirectory}/${file.name}`, sha256: file.sha256,
  })),
};
const manifestPath = output;
fs.mkdirSync(manifestPath, { recursive: true });
fs.writeFileSync(path.join(manifestPath, 'manifest.json'), JSON.stringify(selection, null, 2) + '\n');
const config = { sourceFps: 30, framesBase: '../../assets/motion/s01-s02/frames-v001', entries: {
  candidate: { start: 0, end: 210, count: 211, duration: 8, file: 'candidate-v001.mp4' },
  original: { start: 0, end: 299, count: 300, duration: 10, file: 'source-review.mp4' },
} };
const require = createRequire(new URL('../../../frontend/package.json', import.meta.url));
const { build } = require('esbuild');
const bundled = await build({ entryPoints: [path.join(root, 'src/studies/paper-video/review.js')],
  bundle: true, write: false, format: 'iife', target: 'chrome100', minify: true });
const script = bundled.outputFiles[0].text.replace(/<\/script>/gi, '<\\/script>');
const css = fs.readFileSync(path.join(root, 'src/studies/paper-video/review.css'), 'utf8');
const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Duyệt motion giấy S01–S02</title><style>${css}</style></head>
<body><main><header><span class="status">Ứng viên v001 / Chưa duyệt đưa vào web</span><h1>Chọn chuyển động S01 → S02</h1><p>Đã loại đoạn đổi nền, giữ 211 frame liên tiếp và giãn nhịp thành 8 giây. Pixel ảnh nguồn được giữ nguyên.</p><p class="hint">Đây là bản duyệt chuyển động độc lập. Chưa thay chuyển cảnh của PREVIEW, chưa có nền trong suốt và chưa khôi phục phần giấy bị cắt.</p></header>
<div class="toolbar"><label for="mode">Bản xem</label><select id="mode"><option value="candidate">Đoạn chọn 0000–0210 / 8 giây</option><option value="original">Nguồn đủ 300 frame / 10 giây</option></select><span id="selection-status" class="hint"></span></div>
<section class="compare" aria-label="Video và frame nguồn"><figure><video id="review-video" controls playsinline preload="metadata" poster="../../assets/motion/s01-s02/frames-v001/frame-0000.webp"></video><figcaption id="player-state" role="status">Không tự phát.</figcaption></figure><figure><div class="frame-wrap"><img id="frame-image" width="1440" height="810" alt="Frame nguồn"></div><figcaption>Ảnh nguồn dùng để kiểm viền và hình khối. Không cắt ảnh bằng CSS để che lỗi.</figcaption><div class="scrub"><label for="scrub">Kiểm từng frame</label><input id="scrub" type="range" min="0" max="210" value="0" step="1"><output id="frame-readout" for="scrub"></output></div><div class="steps"><button id="previous" type="button">← Frame trước</button><button id="next" type="button">Frame sau →</button></div></figure></section>
<div class="toolbar" aria-label="Các mốc cần kiểm"><button type="button" data-seek="0">0000 / Đầu</button><button type="button" data-seek="126">0126 / Vòng cuộn</button><button type="button" data-seek="145">0145 / Mép phải</button><button type="button" data-seek="159">0159 / Công thức</button><button type="button" data-seek="210">0210 / Cuối đề xuất</button><button type="button" data-seek="223">0223 / Đổi nền</button></div>
<section><h2>Những điểm chưa đạt</h2><p class="finding">Đoạn chọn chỉ xử lý thời gian và loại cú đổi nền. Chưa đủ điều kiện duyệt làm asset cuối cho website.</p><table><thead><tr><th>Phạm vi</th><th>Quan sát</th><th>Cần xử lý</th></tr></thead><tbody><tr><td>0000–0050</td><td>Chuyển động ban đầu ít, dải giấy đã chạm mép phải.</td><td>Có thể rút nhịp sau khi duyệt dáng đầu; cần nguồn có lề.</td></tr><tr><td>0126–0159</td><td>Dải cuộn chạy ra khỏi khung bên phải; công thức hiện dần trên các mặt quạt.</td><td>Duyệt cơ chế biến đổi; nếu không chấp nhận phải sửa nguồn video, không xóa rời các frame giữa.</td></tr><tr><td>0211–0222</td><td>Vùng đệm trước cú đổi nền.</td><td>Đã bỏ khỏi ứng viên v001.</td></tr><tr><td>0223–0299</td><td>Nền đổi đen đột ngột, có viền cắt thô dưới giấy.</td><td>Đã loại khỏi ứng viên v001.</td></tr><tr><td>Toàn đoạn chọn</td><td>Nền kem đục và thiếu phần giấy ngoài biên.</td><td>Cần xử lý nền đồng bộ và nguồn khung rộng hơn. Thêm khoảng trống ngoài ảnh không khôi phục phần đã mất.</td></tr></tbody></table></section>
<section><h2>Đối chiếu artwork đích</h2><div class="references"><figure><img src="../../assets/s00-s02/s00-paper-spiral.png" alt="Artwork giấy cuộn nguồn"><figcaption>Artwork S01, có alpha.</figcaption></figure><figure><img src="../../assets/s00-s02/s02-pleated-accordion-fan.png" alt="Artwork quạt giấy nguồn"><figcaption>Artwork S02, có alpha. Frame video không tự được coi là khớp artwork này.</figcaption></figure></div></section>
<section><h2>Bảng frame</h2><p class="hint">Tổng quan: từ trái sang phải, từ trên xuống dưới; 0000, 0010…0290. Chi tiết: 0126, 0129…0159.</p><a href="overview-30.png"><img class="sheet" src="overview-30.png" alt="30 frame đại diện mỗi 10 frame"></a><a href="fold-detail.png"><img class="sheet" src="fold-detail.png" alt="12 frame chi tiết vùng dải cuộn đi ra mép phải"></a><p><a href="manifest.json">Manifest đoạn chọn</a> / <a href="README.md">Kết quả và giới hạn</a></p></section>
</main><script id="review-config" type="application/json">${JSON.stringify(config)}</script><script>${script}</script></body></html>`;
fs.writeFileSync(path.join(output, 'REVIEW.html'), html);
console.log(JSON.stringify({ output, candidate: { start: 0, end: 210, frames: 211, duration: 8 }, status: selection.status }, null, 2));
