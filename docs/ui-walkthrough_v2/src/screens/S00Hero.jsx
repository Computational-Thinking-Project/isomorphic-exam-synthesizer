import React from 'react';
import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { CTA_LAYOUT_TRANSITION, sheetLeftVariants } from '../styles/motionTokens.js';

export default function S00Hero({ onNext }) {
  return (
    <div className="relative w-full h-full flex items-center px-[clamp(36px,5vw,72px)] pt-[clamp(84px,13vh,124px)] pb-[clamp(24px,4vh,48px)]">
      <motion.div
        variants={sheetLeftVariants}
        className="relative z-10 max-w-[650px] flex flex-col gap-[clamp(20px,3.2vh,32px)]"
      >
        <h1 className="m-0 text-[clamp(46px,4.3vw,64px)] leading-[1.14] font-extrabold text-[#1d1813] tracking-[-0.025em]">
          <span>Thêm</span>{' '}
          <span className="font-editorial font-bold italic text-[#9a5b13] tracking-[-0.015em]">
            nhiều mã đề
          </span>
          <br />
          <span>từ một đề gốc</span>
        </h1>

        <p className="m-0 text-[clamp(16px,1.25vw,19px)] leading-[1.58] font-normal text-[#1d1813] max-w-[460px]">
          AI hỗ trợ tạo các mã đề Đại số. Thầy cô đối chiếu, kiểm tra và duyệt trước khi xuất đề.
        </p>

        <div>
          <motion.button
            layoutId="atelier-cobalt-cta"
            transition={CTA_LAYOUT_TRANSITION}
            type="button"
            onClick={onNext}
            className="atelier-btn-cobalt group inline-flex items-center gap-[12px] rounded-full px-[26px] py-[clamp(12px,1.8vh,15px)] text-[clamp(16px,1.15vw,18px)] leading-[1.3] font-semibold border-0 cursor-pointer"
          >
            <span>Bắt đầu ‘mirroring’ nào!</span>
            <ArrowRight
              className="w-[20px] h-[20px] transition-transform duration-200 group-hover:translate-x-[4px]"
              strokeWidth={2}
            />
          </motion.button>
        </div>
      </motion.div>
    </div>
  );
}
