import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useStageTransition } from '../stage/StageTransitionContext.jsx';
import { ArrowLeft, AlertCircle, Loader2, ArrowRight } from 'lucide-react';
import {
  bezelSettleVariants,
  CTA_LAYOUT_TRANSITION,
  sheetLeftVariants,
} from '../styles/motionTokens.js';

export default function S01Login({ initialState = 'default', onBack, onLoginSuccess }) {
  const [loginState, setLoginState] = useState(initialState);
  const { libraryArrival, instant } = useStageTransition();
  const timerRef = useRef(null);
  const submitted = useRef(false);
  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  useEffect(() => {
    setLoginState(initialState);
  }, [initialState]);

  function handleGoogleClick(event) {
    if (submitted.current || loginState === 'loading') return;
    submitted.current = true;
    const skipMotion = event.detail === 0;
    setLoginState('loading');
    timerRef.current = window.setTimeout(() => {
      onLoginSuccess({ instant: skipMotion });
    }, 650);
  }

  return (
    <div className="relative w-full h-full">
      <motion.div
        variants={sheetLeftVariants}
        className="absolute right-[clamp(28px,5vw,72px)] top-[clamp(18px,3vh,34px)] z-20"
      >
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-[8px] px-[12px] py-[8px] text-[14px] font-medium text-[#48443b] hover:text-[#1d1813] transition-colors bg-transparent border-0 cursor-pointer"
        >
          <ArrowLeft className="w-[16px] h-[16px]" strokeWidth={1.8} />
          <span>Quay lại trang giới thiệu</span>
        </button>
      </motion.div>

      <div className="w-full h-full px-[clamp(36px,5.5vw,84px)] pt-[clamp(76px,11vh,108px)] pb-[clamp(24px,4vh,44px)] grid grid-cols-12 items-center gap-[clamp(24px,3.5vw,52px)]">
        <div className="col-span-7 self-stretch min-h-0 grid grid-rows-[auto_minmax(0,1fr)] gap-[clamp(45px,5.5vh,60px)] pt-[clamp(24px,4vh,40px)] z-10">
          <motion.div
            data-login-paper-copy
            variants={sheetLeftVariants}
            exit={libraryArrival ? { opacity: 0, y: instant ? 0 : -10, transition: { duration: instant ? 0 : 0.22 } } : undefined}
            className="max-w-[540px] flex flex-col gap-[clamp(14px,2.2vh,22px)]"
          >
          <h1 className="m-0 text-[clamp(36px,3.4vw,48px)] leading-[1.15] font-bold tracking-[-0.024em] text-[#1d1813]">
            <span className="flex items-baseline gap-x-[10px] whitespace-nowrap">
              <span>Thêm</span>
              <span className="font-editorial font-bold italic text-[clamp(38px,3.6vw,52px)] text-[#aa6627] tracking-[-0.015em]">
                nhiều mã đề
              </span>
            </span>
            <span className="block">từ một đề gốc.</span>
          </h1>
          <p className="m-0 text-[16px] leading-[1.6] font-normal text-[#48443b] max-w-[470px]">
            Tải đề gốc một lần, sinh nhiều mã đề đồng cấu và xuất bộ PDF sẵn sàng in cho lớp học.
          </p>
          </motion.div>
          <div data-login-paper-anchor aria-hidden="true" className="min-h-0 w-full" />
        </div>

        <motion.div
          variants={bezelSettleVariants}
          exit={libraryArrival ? { opacity: 0, y: instant ? 0 : -8, transition: { duration: instant ? 0 : 0.22 } } : undefined}
          className="col-span-5 flex justify-end z-20"
        >
          <div className="relative w-full max-w-[460px]">
            <div
              aria-hidden="true"
              className="absolute inset-0 rounded-[24px] bg-[#e5dccb] border border-[#1d1813]/[0.07] shadow-[0_14px_28px_-4px_rgba(175,142,104,0.16)] translate-x-[2px] translate-y-[18px] rotate-[2.4deg]"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 rounded-[24px] bg-[#efe8d9] border border-[#1d1813]/[0.1] shadow-[0_18px_34px_-4px_rgba(175,142,104,0.2)] -translate-x-[5px] -translate-y-[4px] -rotate-[1.9deg]"
            />

            <div className="relative rounded-[24px] bg-[#fbf7ee] border border-[#1d1813]/10 px-[clamp(26px,2.8vw,38px)] py-[clamp(26px,3.6vh,36px)] shadow-[0_4px_12px_rgba(29,24,19,0.05),0_26px_52px_-8px_rgba(175,142,104,0.25),inset_0_1px_0_rgba(255,255,255,0.9)] flex flex-col gap-[clamp(16px,2.6vh,24px)]">
              <div className="flex flex-col gap-[10px]">
                <h2 className="m-0 text-[clamp(24px,1.9vw,28px)] leading-[1.18] font-bold tracking-[-0.018em] text-[#1d1813]">
                  Đăng nhập
                </h2>
                <p className="m-0 text-[15px] leading-[1.55] font-normal text-[#48443b]">
                  Dùng tài khoản Google để quản lý thư viện đề gốc và lưu tiến độ sinh mã đề.
                </p>
              </div>

              {loginState === 'error' && (
                <div
                  role="alert"
                  className="rounded-[12px] bg-[#f8e5e0] border border-[#b43c2e]/25 px-[14px] py-[10px] flex items-start gap-[10px] text-[13px] text-[#8f2e22]"
                >
                  <AlertCircle className="w-[16px] h-[16px] shrink-0 mt-[2px]" />
                  <span>Không thể xác thực tài khoản Google lúc này. Vui lòng thử lại.</span>
                </div>
              )}

              <motion.button
                layoutId="atelier-cobalt-cta"
                transition={CTA_LAYOUT_TRANSITION}
                type="button"
                onClick={handleGoogleClick}
                disabled={loginState === 'loading'}
                className="atelier-btn-cobalt w-full h-[52px] rounded-full px-[24px] flex items-center justify-center gap-[12px] border-0 cursor-pointer disabled:opacity-85"
              >
                <span className="w-[26px] h-[26px] rounded-full bg-[#fbf7ee] flex items-center justify-center shrink-0">
                  {loginState === 'loading' ? (
                    <Loader2 className="w-[15px] h-[15px] text-[#304c9d] animate-spin" />
                  ) : (
                    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#EA4335"
                        d="M12 10.2v3.9h5.5c-.24 1.25-.95 2.31-2.02 3.02l3.27 2.54c1.91-1.76 3.01-4.35 3.01-7.43 0-.71-.06-1.4-.18-2.03H12z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 22c2.7 0 4.96-.9 6.62-2.44l-3.27-2.54c-.9.61-2.06.98-3.35.98-2.58 0-4.76-1.74-5.54-4.08H3.08v2.62C4.73 19.82 8.1 22 12 22z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M6.46 13.92A5.95 5.95 0 0 1 6.14 12c0-.67.12-1.32.32-1.92V7.46H3.08A9.97 9.97 0 0 0 2 12c0 1.61.39 3.14 1.08 4.54l3.38-2.62z"
                      />
                      <path
                        fill="#4285F4"
                        d="M12 6.08c1.47 0 2.79.51 3.83 1.5l2.87-2.87C16.95 3.09 14.7 2 12 2 8.1 2 4.73 4.18 3.08 7.46l3.38 2.62C7.24 7.82 9.42 6.08 12 6.08z"
                      />
                    </svg>
                  )}
                </span>
                <span className="text-[15px] font-semibold tracking-[-0.08px] text-[#fbf7ee]">
                  {loginState === 'loading' ? 'Đang kết nối Google...' : 'Tiếp tục với Google'}
                </span>
              </motion.button>

              <div className="flex flex-col items-center gap-[14px]">
                <div className="h-px w-full bg-[#1d1813]/10" />
                <div className="flex items-center justify-center gap-[6px] text-[14px]">
                  <span className="text-[#48443b]">Chưa muốn đăng nhập?</span>
                  <button
                    type="button"
                    onClick={(event) => {
                      if (submitted.current || loginState === 'loading') return;
                      submitted.current = true;
                      onLoginSuccess({ instant: event.detail === 0 });
                    }}
                    className="inline-flex items-center gap-[4px] font-semibold text-[#304c9d] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                  >
                    <span>Mở thư viện đề để xem thử</span>
                    <ArrowRight className="w-[14px] h-[14px]" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
