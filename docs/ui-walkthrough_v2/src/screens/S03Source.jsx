import React, { useState, useRef, useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  FileUp,
  Pencil,
  RotateCw,
  X,
} from 'lucide-react';
import paperclipSvg from '../../assets/s03/brass-paperclip-3d.svg';
import { useStageTransition } from '../stage/StageTransitionContext.jsx';
import { ALGEBRA_QUESTIONS, SAMPLE_DIRECT_TEXT } from '../data/algebraFixtures.js';
import {
  CTA_LAYOUT_TRANSITION,
  PAPER_EASE,
  sourcePaneReveal,
  steadySourcePane,
  sheetLeftVariants,
  sheetRightVariants,
} from '../styles/motionTokens.js';

export default function S03Source({
  initialExamTitle = 'Ôn tập Đại số',
  initialFileName = 'De_on_tap_Dai_so.docx',
  initialMode = 'uploaded',
  onBackToLibrary,
  onConfirmSource,
}) {
  const { instant, sourceArrival, sourceComplete, prepareConfigNavigation, configArrival } = useStageTransition();
  const confirmedRef = useRef(false);
  const headingRef = useRef(null);
  useEffect(() => {
    const heading = headingRef.current, view = heading?.closest('[data-source-screen]');
    if (!document.hidden && view && !view.contains(document.activeElement)) heading.focus({ preventScroll: true });
  }, []);
  const [title, setTitle] = useState(initialExamTitle);
  const [editingTitle, setEditingTitle] = useState(false);
  const [tab, setTab] = useState(initialMode === 'direct' ? 'direct' : 'upload');
  const [hasFile, setHasFile] = useState(initialMode !== 'direct');
  const [fileName, setFileName] = useState(initialFileName);
  const [directText, setDirectText] = useState(initialMode === 'direct' ? '' : SAMPLE_DIRECT_TEXT);
  const [extracted, setExtracted] = useState(initialMode !== 'direct');
  const [showIncompleteAlert, setShowIncompleteAlert] = useState(false);

  const canConfirm = extracted && title.trim().length > 0;

  function handleLoadSample() {
    setHasFile(true);
    setFileName('De_on_tap_Dai_so.docx');
    setDirectText(SAMPLE_DIRECT_TEXT);
    setExtracted(true);
  }

  function handleSwapFile() {
    const alternates = ['De_on_tap_Dai_so.docx', 'Phuong_trinh_bac_hai_Dai_so.docx'];
    const next = alternates.find((n) => n !== fileName) || alternates[0];
    setFileName(next);
    setHasFile(true);
    setExtracted(true);
  }

  function handleConfirmClick() {
    if (!canConfirm) {
      setShowIncompleteAlert(true);
      return;
    }
    if (confirmedRef.current) return;
    confirmedRef.current = true;
    onConfirmSource({
      examTitle: title.trim(),
      fileName: tab === 'upload' && hasFile ? fileName : 'Nhap_truc_tiep.txt',
      questionCount: ALGEBRA_QUESTIONS.length,
    }, prepareConfigNavigation?.());
  }

  return (
    <div data-source-screen className="relative w-full h-full">
      <div className="w-full h-full px-[clamp(28px,4.5vw,64px)] py-[clamp(16px,2.6vh,28px)] grid grid-cols-12 gap-[clamp(24px,3vw,42px)] min-h-0">
        {/* Left 32% Source Ingestion Column */}
        <motion.div
          variants={instant ? steadySourcePane : sourceArrival ? sourcePaneReveal('left') : sheetLeftVariants}
          className="col-span-4 z-10 min-h-0"
        >
          <div data-source-controls className="flex flex-col gap-[clamp(12px,1.8vh,18px)]">
          <div className="flex flex-col gap-[10px]">
            <button
              type="button"
              onClick={onBackToLibrary}
              className="inline-flex items-center gap-[8px] pb-[4px] text-[14px] font-medium text-[#48443b] hover:text-[#1d1813] bg-transparent border-0 p-0 cursor-pointer w-fit"
            >
              <ArrowLeft className="w-[15px] h-[15px]" strokeWidth={1.8} />
              <span>Thư viện đề</span>
            </button>

            <div className="flex items-center gap-[10px]">
              {editingTitle ? (
                <input
                  type="text"
                  autoFocus
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  onBlur={() => setEditingTitle(false)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') setEditingTitle(false);
                  }}
                  className="text-[clamp(24px,1.9vw,28px)] leading-[1.15] font-bold tracking-[-0.6px] text-[#1d1813] bg-[#fbf7ee] border border-[#aa6627]/40 rounded-[8px] px-[8px] py-[2px] w-full max-w-[340px] outline-none"
                />
              ) : (
                <>
                  <h1 ref={headingRef} tabIndex={-1} className="m-0 text-[clamp(26px,2.1vw,32px)] leading-[1.15] font-bold tracking-[-0.022em] text-[#1d1813] focus:outline-none">
                    {title}
                  </h1>
                  <button
                    type="button"
                    onClick={() => setEditingTitle(true)}
                    aria-label="Sửa tên bộ đề"
                    className="p-[4px] text-[#6f685b] hover:text-[#1d1813] bg-transparent border-0 cursor-pointer shrink-0"
                  >
                    <Pencil className="w-[15px] h-[15px]" />
                  </button>
                </>
              )}
            </div>

            <div className="flex items-center gap-[14px] text-[13px] font-medium text-[#6f685b]">
              <span className="inline-flex items-center gap-[8px]">
                <span className="w-[7px] h-[7px] rounded-full bg-[#aa6627]" />
                <span>Bước 1/3</span>
              </span>
              <span>{extracted ? 'Đã đọc đề' : 'Bản nháp'}</span>
            </div>
          </div>

          {/* Input Mode Tabs */}
          <div className="w-full border-b border-[#1d1813]/10 flex items-end gap-[24px]">
            <button
              type="button"
              onClick={() => setTab('upload')}
              className="flex flex-col items-center gap-[8px] bg-transparent border-0 p-0 cursor-pointer"
            >
              <span
                className={`text-[14px] leading-[1.2] ${
                  tab === 'upload' ? 'font-semibold text-[#1d1813]' : 'font-medium text-[#6f685b]'
                }`}
              >
                Tải tệp
              </span>
              {tab === 'upload' ? (
                <motion.span
                  layoutId="s03-mode-underline"
                  transition={{ duration: 0.25, ease: PAPER_EASE }}
                  className="h-[2px] w-[52px] rounded-[2px] bg-[#aa6627]"
                />
              ) : (
                <span className="h-[2px] w-[52px] rounded-[2px] bg-transparent" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setTab('direct')}
              className="flex flex-col items-center gap-[8px] bg-transparent border-0 p-0 cursor-pointer"
            >
              <span
                className={`text-[14px] leading-[1.2] ${
                  tab === 'direct' ? 'font-semibold text-[#1d1813]' : 'font-medium text-[#6f685b]'
                }`}
              >
                Nhập trực tiếp
              </span>
              {tab === 'direct' ? (
                <motion.span
                  layoutId="s03-mode-underline"
                  transition={{ duration: 0.25, ease: PAPER_EASE }}
                  className="h-[2px] w-[96px] rounded-[2px] bg-[#aa6627]"
                />
              ) : (
                <span className="h-[2px] w-[96px] rounded-[2px] bg-transparent" />
              )}
            </button>
          </div>

          {tab === 'upload' ? (
            <>
              {hasFile ? (
                <div className="pt-[12px]">
                  <div className="relative rounded-[16px] bg-[#fbf7ee] pl-[22px] pr-[18px] pt-[20px] pb-[18px] shadow-[0_2px_6px_rgba(29,24,19,0.04),0_12px_28px_rgba(175,142,104,0.17),inset_0_1px_0_rgba(255,255,255,0.94)] flex items-center justify-between">
                    <img
                      src={paperclipSvg}
                      alt=""
                      aria-hidden="true"
                      className="absolute left-[22px] -top-[14px] w-[18px] h-[34px] pointer-events-none"
                    />
                    <div className="flex flex-col gap-[5px] min-w-0 pr-[10px]">
                      <span className="text-[12px] font-bold tracking-[1.1px] text-[#aa6627]">
                        DOCX
                      </span>
                      <span className="text-[15px] font-semibold text-[#1d1813] truncate">
                        {fileName}
                      </span>
                      <div className="flex items-center gap-[12px] text-[13px] text-[#6f685b]">
                        <span>42 KB</span>
                        <span>Đã trích xuất {extracted ? '5' : '0'} câu</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-[8px] shrink-0">
                      <button
                        type="button"
                        onClick={handleSwapFile}
                        className="text-[13px] font-semibold text-[#304c9d] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                      >
                        Đổi tệp
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setHasFile(false);
                          setExtracted(false);
                        }}
                        aria-label="Gỡ tệp"
                        className="p-[4px] text-[#6f685b] hover:text-[#b43c2e] bg-transparent border-0 cursor-pointer"
                      >
                        <X className="w-[15px] h-[15px]" />
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="mt-[8px] rounded-[16px] border border-dashed border-[#af8e68]/60 bg-[#fbf7ee]/65 p-[22px] flex flex-col items-center text-center gap-[10px]">
                  <FileUp className="w-[22px] h-[22px] text-[#aa6627]" />
                  <p className="m-0 text-[14px] font-semibold text-[#1d1813]">
                    Chưa có tệp đề gốc nào được chọn
                  </p>
                  <p className="m-0 text-[13px] text-[#6f685b]">
                    Chọn tệp mẫu Đại số để xem bản trích xuất chuẩn trên khung bên phải.
                  </p>
                  <button
                    type="button"
                    onClick={handleLoadSample}
                    className="mt-[4px] rounded-full bg-[#efe8d9] px-[16px] py-[8px] text-[13px] font-semibold text-[#1d1813] hover:bg-[#e5dccb] border-0 cursor-pointer"
                  >
                    Nạp tệp mẫu Đại số
                  </button>
                </div>
              )}

              <p className="m-0 text-[13px] leading-[1.5] text-[#6f685b]">
                Hỗ trợ .docx, .tex, .md (tối đa 10 MB) hoặc kéo thả tệp mới để thay thế.
              </p>

              <button
                type="button"
                onClick={handleLoadSample}
                className="w-fit h-[40px] px-[18px] rounded-full bg-[#efe8d9] hover:bg-[#e5dccb] text-[14px] font-medium text-[#1d1813] border-0 cursor-pointer transition-colors"
              >
                Nạp lại nguồn
              </button>
            </>
          ) : (
            <div className="flex flex-col gap-[12px]">
              <textarea
                value={directText}
                onChange={(e) => setDirectText(e.target.value)}
                rows={5}
                placeholder="Dán nội dung câu hỏi Đại số, các phương án A B C D và lời giải..."
                className="w-full max-h-[24vh] rounded-[14px] bg-[#fbf7ee] border border-[#1d1813]/15 p-[14px] text-[14px] leading-[1.55] text-[#1d1813] outline-none focus:border-[#aa6627] resize-none atelier-scrollbar"
              />
              <div className="flex items-center gap-[10px]">
                <button
                  type="button"
                  onClick={() => {
                    if (!directText.trim()) setDirectText(SAMPLE_DIRECT_TEXT);
                    setExtracted(true);
                  }}
                  className="h-[38px] px-[16px] rounded-full bg-[#efe8d9] hover:bg-[#e5dccb] text-[13px] font-semibold text-[#1d1813] border-0 cursor-pointer"
                >
                  {directText.trim() ? 'Trích xuất đề' : 'Dán đề mẫu và đọc'}
                </button>
                {extracted && (
                  <button
                    type="button"
                    onClick={() => {
                      setDirectText('');
                      setExtracted(false);
                    }}
                    className="text-[13px] font-medium text-[#6f685b] hover:text-[#1d1813] bg-transparent border-0 cursor-pointer"
                  >
                    Xóa trống để thử cảnh báo
                  </button>
                )}
              </div>
            </div>
          )}
          </div>
        </motion.div>

        {/* Right 68% Exam Manuscript Sheet */}
        <motion.div
          variants={instant ? steadySourcePane : sourceArrival ? sourcePaneReveal('right') : sheetRightVariants}
          className="source-reader col-span-8 min-h-0 rounded-[22px] bg-[#fbf7ee] shadow-[0_3px_10px_rgba(29,24,19,0.04),0_18px_42px_rgba(175,142,104,0.18)] flex flex-col overflow-hidden z-10"
        >
          <div className="h-[62px] px-[clamp(22px,2.4vw,34px)] flex items-center justify-between shrink-0">
            <div className="flex items-center gap-[14px]">
              <h2 className="m-0 text-[18px] font-bold tracking-[-0.144px] text-[#1d1813]">
                Bản đọc đề nguồn
              </h2>
              <span className="text-[14px] text-[#6f685b]">
                {extracted ? `${ALGEBRA_QUESTIONS.length} câu` : '0 câu'}
              </span>
              <button
                type="button"
                onClick={handleLoadSample}
                className="inline-flex items-center gap-[5px] pl-[6px] text-[13px] font-medium text-[#6f685b] hover:text-[#1d1813] bg-transparent border-0 cursor-pointer"
              >
                <RotateCw className="w-[13px] h-[13px]" />
                <span>Đọc lại</span>
              </button>
            </div>

            <motion.button
              layoutId={canConfirm && !showIncompleteAlert && !configArrival && !(sourceArrival && !sourceComplete) ? 'atelier-cobalt-cta' : undefined}
              transition={CTA_LAYOUT_TRANSITION}
              type="button"
              onClick={handleConfirmClick}
              className={`h-[42px] px-[18px] rounded-full inline-flex items-center gap-[8px] text-[14px] font-semibold border-0 cursor-pointer transition-colors ${
                canConfirm
                  ? 'atelier-btn-cobalt'
                  : 'bg-[#e5dccb] text-[#7a7164] hover:bg-[#dbcdb6]'
              }`}
            >
              <span>Xác nhận đề gốc</span>
              <ArrowRight className="w-[15px] h-[15px]" strokeWidth={2} />
            </motion.button>
          </div>

          <div className="h-px w-full bg-[#1d1813]/[0.07] shrink-0" />

          {!extracted ? (
            <div className="flex-1 flex flex-col items-center justify-center p-[40px] text-center gap-[14px]">
              <p className="m-0 text-[18px] font-semibold text-[#1d1813]">
                Chưa có câu hỏi Đại số nào được trích xuất
              </p>
              <p className="m-0 text-[15px] text-[#5c5346] max-w-[420px]">
                Nạp tệp mẫu bên trái hoặc bấm Xác nhận đề gốc để kiểm tra hộp thoại cảnh báo thiếu dữ liệu.
              </p>
              <button
                type="button"
                onClick={handleLoadSample}
                className="mt-[6px] rounded-full bg-[#efe8d9] px-[20px] py-[10px] text-[14px] font-semibold text-[#1d1813] hover:bg-[#e5dccb] border-0 cursor-pointer"
              >
                Xem đề mẫu 5 câu Đại số
              </button>
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-y-auto atelier-scrollbar px-[clamp(22px,2.4vw,34px)] py-[20px] flex flex-col gap-[18px]">
              {ALGEBRA_QUESTIONS.map((q, idx) => (
                <React.Fragment key={q.id}>
                  <article className="flex flex-col gap-[12px]">
                    <p className="m-0 text-[16px] leading-[1.6] text-[#1d1813]">
                      <span className="font-bold">Câu {q.number}.</span>{' '}
                      <span>{q.prompt}</span>
                    </p>

                    <div
                      className={`grid gap-[10px] ${
                        q.layout === '4col' ? 'grid-cols-4' : 'grid-cols-2'
                      }`}
                    >
                      {q.options.map((opt) => (
                        <div
                          key={opt.id}
                          className={`rounded-[10px] px-[12px] py-[8px] flex items-center justify-between gap-[8px] ${
                            opt.isKey ? 'bg-[#ebf3ee]' : ''
                          }`}
                        >
                          <span
                            className={`text-[15px] leading-[1.45] ${
                              opt.isKey
                                ? 'font-semibold text-[#1d1813]'
                                : 'font-normal text-[#48443b]'
                            }`}
                          >
                            {opt.id}.  {opt.text}
                          </span>
                          {opt.isKey && (
                            <span className="inline-flex items-center gap-[4px] text-[13px] font-semibold text-[#2a5e4b] shrink-0">
                              <Check className="w-[12px] h-[12px]" strokeWidth={2.5} />
                              <span>Đáp án</span>
                            </span>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="flex items-start gap-[12px] pt-[4px]">
                      <span className="w-[2px] min-h-[22px] self-stretch rounded-[2px] bg-[#e5dccb] shrink-0" />
                      <p className="m-0 text-[14px] leading-[1.55] text-[#6f685b]">
                        <span className="font-semibold text-[#48443b]">Lời giải:</span>{' '}
                        <span>{q.solution}</span>
                      </p>
                    </div>
                  </article>
                  {idx < ALGEBRA_QUESTIONS.length - 1 && (
                    <div className="h-px w-full bg-[#1d1813]/[0.07] shrink-0" />
                  )}
                </React.Fragment>
              ))}
            </div>
          )}
        </motion.div>
      </div>

      {/* Incomplete Alert Dialog (matches S03 - Source - Incomplete Alert Dialog 29:373) */}
      <AnimatePresence>
        {showIncompleteAlert && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="absolute inset-0 z-50 flex items-center justify-center bg-[#1d1813]/30 backdrop-blur-[2px]"
          >
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.97 }}
              transition={{ duration: 0.3, ease: PAPER_EASE }}
              className="w-[460px] rounded-[24px] bg-[#efe8d9] p-[8px] border border-[#1d1813]/10 shadow-[0_20px_48px_rgba(51,41,32,0.2)]"
            >
              <div className="rounded-[18px] bg-[#fbf7ee] p-[28px] flex flex-col gap-[18px]">
                <div className="flex items-start gap-[12px]">
                  <span className="w-[38px] h-[38px] rounded-full bg-[#f8e5e0] text-[#b43c2e] flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-[18px] h-[18px]" />
                  </span>
                  <div>
                    <h3 className="m-0 text-[18px] font-bold text-[#1d1813]">
                      Chưa đủ dữ liệu đề gốc
                    </h3>
                    <p className="mt-[6px] mb-0 text-[14px] leading-[1.5] text-[#5c5346]">
                      Cần trích xuất ít nhất một câu hỏi Đại số hợp lệ trước khi chuyển sang bước cấu hình số mã đề.
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-[12px] pt-[6px]">
                  <button
                    type="button"
                    onClick={() => setShowIncompleteAlert(false)}
                    className="px-[16px] py-[10px] rounded-full text-[14px] font-semibold text-[#48443b] hover:bg-[#efe8d9] bg-transparent border-0 cursor-pointer"
                  >
                    Quay lại chỉnh sửa
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleLoadSample();
                      setShowIncompleteAlert(false);
                    }}
                    className="atelier-btn-cobalt px-[18px] py-[10px] rounded-full text-[14px] font-semibold border-0 cursor-pointer"
                  >
                    Nạp đề mẫu 5 câu
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
