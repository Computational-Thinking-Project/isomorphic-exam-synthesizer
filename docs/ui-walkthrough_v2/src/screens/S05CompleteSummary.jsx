import React from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, CheckCircle2, FolderOpen } from 'lucide-react';
import rollerLoupeImg from '../../assets/s05/s05-brass-roller-loupe.png';
import {
  bezelSettleVariants,
  CTA_LAYOUT_TRANSITION,
  propTopRightVariants,
} from '../styles/motionTokens.js';

export default function S05CompleteSummary({
  examTitle = 'Ôn tập Đại số',
  numVersions = 2,
  doneCount = 6,
  totalCount = 10,
  onBackToProgress,
  onBackToLibrary,
}) {
  const codes = Array.from({ length: numVersions }, (_, i) => `Mã ${101 + i}`);

  return (
    <div className="relative w-full h-full flex items-center justify-center px-[24px] pt-[56px] pb-[24px]">
      <motion.img
        variants={propTopRightVariants}
        src={rollerLoupeImg}
        alt=""
        aria-hidden="true"
        className="pointer-events-none select-none absolute right-[clamp(12px,1.8vw,28px)] top-[clamp(8px,1.2vh,16px)] w-[clamp(176px,17.5vw,264px)] max-h-[24vh] object-contain z-0 opacity-90"
      />

      <motion.div
        variants={bezelSettleVariants}
        className="w-full max-w-[640px] rounded-[28px] bg-[#efe8d9] border border-[#1d1813]/10 p-[8px] shadow-[0_6px_18px_rgba(138,110,78,0.12),0_24px_56px_rgba(51,41,32,0.14)] z-10"
      >
        <div className="rounded-[21px] bg-[#fbf7ee] border border-[#1d1813]/[0.07] px-[clamp(24px,2.8vw,38px)] py-[clamp(22px,3.2vh,34px)] flex flex-col gap-[clamp(16px,2.4vh,22px)]">
          <div className="flex items-start gap-[14px]">
            <span className="w-[44px] h-[44px] rounded-full bg-[#ebf3ee] text-[#2f5d46] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-[24px] h-[24px]" />
            </span>
            <div>
              <span className="text-[12px] font-bold tracking-[1px] text-[#2f5d46]">
                SẴN SÀNG CHUYỂN SANG DUYỆT ĐỀ (S06)
              </span>
              <h1 className="mt-[4px] mb-0 text-[clamp(24px,2vw,28px)] leading-[1.2] font-bold text-[#1d1813]">
                Hoàn tất thử nghiệm luồng S00 đến S05
              </h1>
            </div>
          </div>

          <p className="m-0 text-[15px] leading-[1.6] text-[#48443b]">
            Bộ đề <strong>{examTitle}</strong> đã ghi nhận <strong>{doneCount}/{totalCount}</strong> câu biến thể qua {numVersions} mã đề (<strong>{codes.join(', ')}</strong>). Màn hình Đối chiếu và Duyệt cặp câu (S06) đang chờ ghép giao diện mới ở đợt tiếp theo.
          </p>

          <div className="rounded-[14px] bg-[#f7f3e8] border border-[#1d1813]/10 p-[16px] flex flex-wrap gap-[10px]">
            {codes.map((code) => (
              <span
                key={code}
                className="rounded-full bg-[#efe8d9] px-[14px] py-[6px] text-[13px] font-bold text-[#1d1813]"
              >
                {code}
              </span>
            ))}
          </div>

          <div className="h-px w-full bg-[#1d1813]/[0.08]" />

          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={onBackToProgress}
              className="rounded-full bg-[#efe8d9] hover:bg-[#e5dccb] px-[20px] py-[11px] inline-flex items-center gap-[8px] text-[14px] font-semibold text-[#1d1813] border-0 cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-[15px] h-[15px]" />
              <span>Quay lại S05 Tiến độ</span>
            </button>

            <motion.button
              layoutId="atelier-cobalt-cta"
              transition={CTA_LAYOUT_TRANSITION}
              type="button"
              onClick={onBackToLibrary}
              className="atelier-btn-cobalt rounded-full px-[22px] py-[11px] inline-flex items-center gap-[8px] text-[14px] font-semibold border-0 cursor-pointer"
            >
              <FolderOpen className="w-[15px] h-[15px]" />
              <span>Về Thư viện đề (S02)</span>
            </motion.button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
