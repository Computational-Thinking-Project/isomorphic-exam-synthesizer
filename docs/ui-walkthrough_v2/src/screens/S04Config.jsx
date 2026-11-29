import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, X } from 'lucide-react';
import prismRibbonImg from '../../assets/s03/s03-prism-and-ribbon.png';
import cluster101Img from '../../assets/s04/s04-brass-101-cluster.png';
import fanningRibbonsImg from '../../assets/s04/s04-fanning-exam-ribbons.png';
import {
  bezelSettleVariants,
  CTA_LAYOUT_TRANSITION,
  PAPER_EASE,
  propBottomLeftVariants,
  propBottomRightVariants,
  propTopRightVariants,
} from '../styles/motionTokens.js';

const VERSION_OPTIONS = [
  { n: 1, codeRange: 'Mã 101', estSeconds: 12 },
  { n: 2, codeRange: 'Mã 101 – 102', estSeconds: 25 },
  { n: 3, codeRange: 'Mã 101 – 103', estSeconds: 38 },
  { n: 4, codeRange: 'Mã 101 – 104', estSeconds: 50 },
];

export default function S04Config({
  numVersions = 2,
  fileName = 'De_on_tap_Dai_so.docx',
  questionCount = 5,
  initialModalOpen = false,
  onSelectVersions,
  onBackToLibrary,
  onStartGeneration,
}) {
  const [confirmOpen, setConfirmOpen] = useState(initialModalOpen);

  const selectedMeta = VERSION_OPTIONS.find((opt) => opt.n === numVersions) || VERSION_OPTIONS[1];
  const totalVariants = questionCount * numVersions;

  return (
    <div className="relative w-full h-full">
      {/* Bottom-Left Incoming S03 Parchment Curve Tail */}
      <motion.div
        variants={propBottomLeftVariants}
        aria-hidden="true"
        className="pointer-events-none absolute left-0 bottom-[clamp(6px,1.2vh,18px)] w-[112px] h-[clamp(104px,16vh,164px)] overflow-hidden z-0"
      >
        <img
          src={prismRibbonImg}
          alt=""
          className="w-[460px] h-full max-w-none object-cover object-left-bottom"
        />
      </motion.div>

      {/* Top-Right Warm Atelier Brass 101 & Amber Glass Cluster */}
      <motion.img
        variants={propTopRightVariants}
        src={cluster101Img}
        alt="Cụm con dấu đồng 101 và lăng kính hổ phách 3D"
        className="pointer-events-none select-none absolute right-[clamp(10px,1.5vw,24px)] top-[clamp(8px,1.2vh,18px)] w-[clamp(176px,18vw,272px)] max-h-[28vh] object-contain z-0"
      />

      {/* Bottom-Right Warm Fanning Exam Ribbons */}
      <motion.img
        variants={propBottomRightVariants}
        src={fanningRibbonsImg}
        alt="Bốn dải giấy công thức Đại số 3D"
        className="pointer-events-none select-none absolute right-0 bottom-[clamp(4px,1vh,14px)] w-[clamp(290px,30vw,450px)] max-h-[20vh] object-contain object-right-bottom z-0"
      />

      {/* Centered Double-Bezel Configuration Tray */}
      <div className="w-full h-full flex items-center justify-center px-[24px] pt-[clamp(52px,7.5vh,76px)] pb-[clamp(16px,2.8vh,32px)]">
        <motion.div
          variants={bezelSettleVariants}
          className="w-full max-w-[752px] rounded-[28px] bg-[#efe8d9] border border-[#1d1813]/10 p-[8px] shadow-[0_4px_12px_rgba(138,110,78,0.1),0_20px_48px_rgba(51,41,32,0.13)] z-10"
        >
          <div className="rounded-[21px] bg-[#fbf7ee] border border-[#1d1813]/[0.07] px-[clamp(24px,2.5vw,34px)] py-[clamp(18px,2.8vh,28px)] flex flex-col gap-[clamp(12px,2vh,18px)]">
            <div className="flex flex-col gap-[10px]">
              <div className="flex items-center justify-between gap-[16px]">
                <h1 className="m-0 text-[clamp(26px,2.1vw,30px)] leading-[1.2] font-bold tracking-[-0.02em] text-[#1d1813]">
                  Tạo mã đề
                </h1>
                <div className="rounded-full bg-[#efe8d9] border border-[#af8e68]/25 pl-[12px] pr-[14px] py-[6px] inline-flex items-center gap-[10px]">
                  <span className="inline-flex items-center gap-[7px]">
                    <span className="w-[6px] h-[6px] rounded-full bg-[#2f5d46]" />
                    <span className="text-[13px] font-semibold text-[#1d1813]">{fileName}</span>
                  </span>
                  <span className="text-[13px] text-[#48443b]">
                    {questionCount} câu đã xác nhận
                  </span>
                </div>
              </div>

              <p className="m-0 text-[15px] leading-[1.5] text-[#48443b] max-w-[680px]">
                Chọn số lượng mã đề tương đương cần nhân bản. Mỗi mã giữ nguyên cấu trúc {questionCount} câu gốc Đại số và độ khó.
              </p>
            </div>

            <div className="h-px w-full bg-[#1d1813]/[0.08]" />

            <div className="flex flex-col gap-[12px]">
              <span className="text-[12px] font-bold tracking-[1px] text-[#aa6627]">
                SỐ MÃ ĐỀ CẦN TẠO (1 – 4 MÃ)
              </span>

              <div className="flex items-center gap-[16px]">
                {/* Big Numeral Display Tile */}
                <div className="w-[146px] h-[clamp(92px,13.5vh,112px)] rounded-[16px] bg-[#efe8d9] border border-[#af8e68]/35 px-[18px] py-[12px] flex flex-col justify-between shrink-0">
                  <span className="text-[12px] font-bold tracking-[0.8px] text-[#6f685b]">
                    ĐÃ CHỌN
                  </span>
                  <span className="text-[clamp(36px,3vw,44px)] leading-none font-bold tracking-[-1.5px] text-[#1d1813] tabular-nums">
                    {String(numVersions).padStart(2, '0')}
                  </span>
                  <span className="text-[13px] font-semibold text-[#aa6627]">
                    {selectedMeta.codeRange}
                  </span>
                </div>

                {/* Quick Select 4 Cards */}
                <div className="flex-1 grid grid-cols-4 gap-[10px]">
                  {VERSION_OPTIONS.map((opt) => {
                    const selected = opt.n === numVersions;
                    return (
                      <button
                        key={opt.n}
                        type="button"
                        onClick={() => onSelectVersions(opt.n)}
                        className={`h-[clamp(92px,13.5vh,112px)] rounded-[16px] p-[13px] flex flex-col justify-between text-left transition-all duration-150 cursor-pointer ${
                          selected
                            ? 'bg-[#fbf7ee] border-[1.75px] border-[#221d18] shadow-[0_2px_6px_rgba(29,24,19,0.06),0_8px_20px_rgba(170,102,39,0.15)]'
                            : 'bg-[#f7f3e8] border border-[#1d1813]/10 hover:bg-[#efe8d9]/60'
                        }`}
                      >
                        <div className="w-full flex items-center justify-between">
                          <span
                            className={`text-[clamp(24px,2vw,28px)] leading-none tabular-nums ${
                              selected
                                ? 'font-bold text-[#1d1813]'
                                : 'font-semibold text-[#48443b]'
                            }`}
                          >
                            {opt.n}
                          </span>
                          <span
                            className={`w-[18px] h-[18px] rounded-full flex items-center justify-center ${
                              selected
                                ? 'bg-[#aa6627]'
                                : 'border-[1.5px] border-[#af8e68]'
                            }`}
                          >
                            {selected && <span className="w-[6px] h-[6px] rounded-full bg-[#fbf7ee]" />}
                          </span>
                        </div>

                        <div className="flex flex-col gap-[2px]">
                          <span
                            className={`text-[14px] leading-[1.2] ${
                              selected
                                ? 'font-semibold text-[#1d1813]'
                                : 'font-medium text-[#48443b]'
                            }`}
                          >
                            mã đề
                          </span>
                          <span
                            className={`text-[12px] leading-[1.2] ${
                              selected ? 'font-medium text-[#aa6627]' : 'text-[#6f685b]'
                            }`}
                          >
                            {opt.codeRange}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="rounded-[14px] bg-[#221d18] px-[20px] py-[clamp(11px,1.7vh,15px)] flex items-center justify-between">
              <div className="flex flex-col gap-[2px]">
                <span className="text-[13px] font-medium text-[#d8c19e]">
                  Khối lượng sinh tự động
                </span>
                <span className="text-[12px] text-[#af8e68]">
                  Ước tính hoàn tất: ~{selectedMeta.estSeconds} giây
                </span>
              </div>

              <div className="flex items-center gap-[8px]">
                <span className="text-[15px] font-medium text-[#efe8d9]">
                  {questionCount} câu gốc  ×  {numVersions} mã đề  =
                </span>
                <span className="text-[17px] font-bold text-[#f2b872] tabular-nums">
                  {totalVariants} biến thể
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={onBackToLibrary}
                className="text-[14px] font-medium text-[#6f685b] hover:text-[#1d1813] bg-transparent border-0 p-0 cursor-pointer transition-colors"
              >
                Quay về Thư viện đề
              </button>

              <motion.button
                layoutId={!confirmOpen ? 'atelier-cobalt-cta' : undefined}
                transition={CTA_LAYOUT_TRANSITION}
                type="button"
                onClick={() => setConfirmOpen(true)}
                className="atelier-btn-cobalt group h-[44px] rounded-full pl-[22px] pr-[7px] py-[6px] inline-flex items-center gap-[12px] text-[15px] font-semibold border-0 cursor-pointer"
              >
                <span>Tạo {numVersions} mã đề</span>
                <span className="w-[30px] h-[30px] rounded-full bg-[#fbf7ee]/[0.18] flex items-center justify-center transition-transform duration-200 group-hover:translate-x-[2px]">
                  <ArrowRight className="w-[15px] h-[15px] text-[#fbf7ee]" strokeWidth={2.2} />
                </span>
              </motion.button>
            </div>
          </div>
        </motion.div>
      </div>

      {/* Confirm Modal (matches S04 - Config - Confirm Modal 42:452) */}
      <AnimatePresence>
        {confirmOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="absolute inset-0 z-50 flex items-center justify-center bg-[#1d1813]/30 backdrop-blur-[2px]"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="s04-confirm-title"
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.97 }}
              transition={{ duration: 0.3, ease: PAPER_EASE }}
              className="w-[480px] rounded-[24px] bg-[#efe8d9] p-[8px] border border-[#1d1813]/15 shadow-[0_24px_54px_rgba(29,24,19,0.22)]"
            >
              <div className="rounded-[18px] bg-[#fbf7ee] p-[28px] flex flex-col gap-[18px]">
                <div className="flex items-start justify-between gap-[12px]">
                  <div>
                    <span className="text-[12px] font-bold uppercase tracking-[1px] text-[#aa6627]">
                      Xác nhận nhân bản
                    </span>
                    <h2 id="s04-confirm-title" className="mt-[4px] mb-0 text-[22px] font-bold text-[#1d1813]">
                      Bắt đầu sinh {numVersions} mã đề Đại số?
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setConfirmOpen(false)}
                    aria-label="Đóng hộp thoại"
                    className="p-[6px] rounded-full text-[#6f685b] hover:bg-[#efe8d9] bg-transparent border-0 cursor-pointer"
                  >
                    <X className="w-[16px] h-[16px]" />
                  </button>
                </div>

                <p className="m-0 text-[14px] leading-[1.55] text-[#48443b]">
                  Hệ thống sẽ tạo tuần tự <strong>{totalVariants} câu biến thể</strong> ({selectedMeta.codeRange}) từ bộ nguồn <strong>{fileName}</strong>. Thầy cô có thể bắt đầu duyệt ngay khi có câu đầu tiên.
                </p>

                <div className="flex items-center justify-end gap-[12px] pt-[6px]">
                  <button
                    type="button"
                    onClick={() => setConfirmOpen(false)}
                    className="px-[18px] py-[10px] rounded-full text-[14px] font-semibold text-[#48443b] hover:bg-[#efe8d9] bg-transparent border-0 cursor-pointer"
                  >
                    Quay lại chọn số mã
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmOpen(false);
                      onStartGeneration(numVersions);
                    }}
                    className="atelier-btn-cobalt pl-[20px] pr-[8px] py-[7px] rounded-full inline-flex items-center gap-[10px] text-[14px] font-semibold border-0 cursor-pointer"
                  >
                    <span>Bắt đầu sinh mã</span>
                    <span className="w-[28px] h-[28px] rounded-full bg-[#fbf7ee]/[0.18] flex items-center justify-center">
                      <ArrowRight className="w-[14px] h-[14px]" strokeWidth={2.2} />
                    </span>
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
