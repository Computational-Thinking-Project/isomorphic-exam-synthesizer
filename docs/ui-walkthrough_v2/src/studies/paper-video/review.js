export function sourceToTime(frame, entry) {
  return Math.max(0, Math.min(entry.count - 1, frame - entry.start)) * entry.duration / entry.count;
}

export function timeToSource(time, entry) {
  return entry.start + Math.max(0, Math.min(entry.count - 1, Math.floor(time * entry.count / entry.duration + 1e-7)));
}

export function mountReview(document = window.document) {
  const config = JSON.parse(document.getElementById('review-config').textContent);
  const mode = document.getElementById('mode');
  const video = document.getElementById('review-video');
  const scrub = document.getElementById('scrub');
  const frameImage = document.getElementById('frame-image');
  const readout = document.getElementById('frame-readout');
  const state = document.getElementById('player-state');
  const status = document.getElementById('selection-status');
  const seekButtons = [...document.querySelectorAll('[data-seek]')];
  let current = config.entries.candidate;
  let activeFrame = current.start;
  const showFrame = (frame) => {
    activeFrame = Math.max(current.start, Math.min(current.end, frame));
    scrub.value = String(activeFrame);
    readout.textContent = `Frame ${String(activeFrame).padStart(4, '0')} / ${(activeFrame / config.sourceFps).toFixed(2)} giây trong nguồn`;
    frameImage.src = `${config.framesBase}/frame-${String(activeFrame).padStart(4, '0')}.webp`;
    frameImage.alt = `Frame nguồn ${String(activeFrame).padStart(4, '0')}, giữ nguyên pixel`;
  };
  const seek = (frame) => {
    video.pause();
    showFrame(frame);
    video.currentTime = sourceToTime(activeFrame, current);
  };
  const selectMode = () => {
    video.pause();
    current = config.entries[mode.value];
    scrub.min = String(current.start);
    scrub.max = String(current.end);
    video.src = current.file;
    video.load();
    showFrame(current.start);
    status.textContent = `${current.count} frame liên tục, ${current.duration} giây, ${(current.count / current.duration).toFixed(3)} frame/giây. Chưa được duyệt.`;
    state.textContent = 'Sẵn sàng. Video không tự phát.';
    for (const button of seekButtons) {
      const index = Number(button.dataset.seek);
      button.disabled = index < current.start || index > current.end;
    }
  };
  mode.addEventListener('change', selectMode);
  scrub.addEventListener('input', () => seek(Number(scrub.value)));
  document.getElementById('previous').addEventListener('click', () => seek(activeFrame - 1));
  document.getElementById('next').addEventListener('click', () => seek(activeFrame + 1));
  for (const button of seekButtons) button.addEventListener('click', () => seek(Number(button.dataset.seek)));
  video.addEventListener('timeupdate', () => showFrame(timeToSource(video.currentTime, current)));
  video.addEventListener('play', () => { state.textContent = 'Đang phát. Dùng điều khiển video để tạm dừng.'; });
  video.addEventListener('pause', () => { state.textContent = 'Đã dừng. Có thể bước từng frame ở ảnh bên phải.'; });
  video.addEventListener('error', () => { state.textContent = 'Không mở được MP4. Mở file candidate-v001.mp4 riêng hoặc dùng thanh frame bên phải.'; });
  frameImage.addEventListener('error', () => { state.textContent = 'Không mở được frame nguồn. Giữ trang duyệt và folder frames-v001 trong cấu trúc hiện tại.'; });
  const reduced = document.defaultView.matchMedia?.('(prefers-reduced-motion: reduce)');
  reduced?.addEventListener('change', () => { video.pause(); });
  selectMode();
  return { seek, selectMode };
}

if (typeof document !== 'undefined' && document.getElementById('review-config')) mountReview();
