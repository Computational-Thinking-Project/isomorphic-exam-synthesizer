import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, MotionConfig, motion, useIsPresent, useReducedMotion } from 'framer-motion';
import { StageTransitionContext, useStageTransition } from './StageTransitionContext.jsx';
import FlowPaperLayer from './FlowPaperLayer.jsx';
import { ArrowLeft, Check } from 'lucide-react';
import logoImg from '../../assets/brand/logo-exam-mirror.png';
import spiralImg from '../../assets/s00-s02/s00-paper-spiral.png';
import {
  CTA_LAYOUT_TRANSITION,
  PAPER_EASE,
  stageScreenVariants,
} from '../styles/motionTokens.js';

const neutralScreen = { enter: { opacity: 1, x: 0 }, center: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -20, transition: { duration: 0.24, ease: PAPER_EASE } } };
const loginScreen = { ...stageScreenVariants,
  exit: { opacity: 0, x: 0, transition: { duration: 0.22, ease: PAPER_EASE } } };
const instantScreen = { ...neutralScreen, exit: { opacity: 0, x: 0, transition: { duration: 0 } } };

function StageScreen({ children, screen, arrival, instant, ...props }) {
  const present = useIsPresent();
  const transitionState = useStageTransition();
  return <motion.div {...props}
    data-stage-view={screen} data-stage-present={present ? 'true' : 'false'}
    variants={instant || transitionState.instant ? instantScreen : screen === 'S01' ? loginScreen : arrival ? neutralScreen : stageScreenVariants}
    inert={present ? undefined : ''} aria-hidden={present ? undefined : true}
    style={{ pointerEvents: present ? undefined : 'none' }}
    className="absolute inset-0 w-full h-full">{children}</motion.div>;
}

export default function AtelierStage({
  screen,
  screenKey,
  direction = 1,
  navigation = { from: null, instant: false },
  navState,
  onNavigate,
  children,
}) {
  const rootRef = useRef(null);
  const contentRef = useRef(null);
  const spiralRef = useRef(null);
  const reduced = useReducedMotion();
  const [entrySettledKey, setEntrySettledKey] = useState(null);
  const [loginPaperPose, setLoginPaperPose] = useState(null);
  const libraryArrival = screen === 'S02' && navigation.from === 'S01';
  const instant = Boolean(reduced || navigation.instant);
  const loginEntryRunning = screen === 'S01' && navigation.from === 'S00' && !instant && entrySettledKey !== screenKey;
  useEffect(() => {
    if (!loginEntryRunning) return;
    const timer = window.setTimeout(() => setEntrySettledKey(screenKey), 620);
    return () => window.clearTimeout(timer);
  }, [loginEntryRunning, screenKey]);
  useLayoutEffect(() => {
    if (screen !== 'S01') return;
    const root = rootRef.current;
    const paper = spiralRef.current;
    const anchor = root?.querySelector('[data-login-paper-anchor]');
    if (!paper || !anchor) return;
    const layoutOffset = (element) => {
      let left = 0;
      let top = 0;
      for (let node = element; node && node !== root; node = node.offsetParent) {
        left += node.offsetLeft;
        top += node.offsetTop;
      }
      return { left, top };
    };
    const fitPaper = () => {
      const boxWidth = paper.offsetWidth;
      const boxHeight = paper.offsetHeight;
      if (!boxWidth || !boxHeight || !anchor.clientWidth || !anchor.clientHeight) return;
      const paperWidth = Math.min(boxWidth, boxHeight * 1573 / 1000);
      const paperHeight = paperWidth * 1000 / 1573;
      const scale = Math.min(anchor.clientWidth / paperWidth, anchor.clientHeight / paperHeight);
      const slot = layoutOffset(anchor);
      const box = layoutOffset(paper);
      const right = slot.left + (anchor.clientWidth + paperWidth * scale) / 2;
      const bottom = slot.top + anchor.clientHeight;
      // Keep the persistent image's existing center transform origin and contain alignment.
      const pose = { x: right - box.left - boxWidth * (1 + scale) / 2,
        y: bottom - box.top - boxHeight * (1 + scale) / 2, scale };
      setLoginPaperPose((previous) => previous && ['x', 'y', 'scale'].every((key) => Math.abs(previous[key] - pose[key]) < 0.001)
        ? previous : pose);
    };
    fitPaper();
    const observer = new ResizeObserver(fitPaper);
    observer.observe(root);
    observer.observe(anchor);
    return () => observer.disconnect();
  }, [screen, screenKey]);
  const isWarmDesk = screen === 'S04' || screen === 'S05' || screen === 'SUMMARY';
  const showFlowHeader = screen === 'S04' || screen === 'S05' || screen === 'SUMMARY';
  const showPersistentBrand = screen === 'S00' || screen === 'S01' || screen === 'S02';

  let logoAnimate = {
    left: 48,
    top: 8,
    width: 320,
    height: 132,
    opacity: 1,
  };
  if (screen === 'S01') {
    logoAnimate = {
      left: 56,
      top: 16,
      width: 196,
      height: 81,
      opacity: 1,
    };
  } else if (screen === 'S02') {
    logoAnimate = {
      left: 96,
      top: 16,
      width: 156,
      height: 64,
      opacity: 1,
    };
  }

  const spiralAnimate =
    screen === 'S00'
      ? {
          opacity: 1,
          x: 0,
          y: 0,
          scale: 1,
        }
      : {
          opacity: 0.78,
          ...(loginPaperPose || { x: '-44vw', y: '28vh', scale: 0.66 }),
        };

  const activeStep = screen === 'SUMMARY' ? 3 : screen === 'S04' || screen === 'S05' ? 2 : 1;

  return (
    <StageTransitionContext.Provider value={{ libraryArrival, instant, arrivalComplete: true }}>
    <MotionConfig reducedMotion="user">
      <LayoutGroup>
        <div
          ref={rootRef}
          data-stage-screen={screen}
          className={`relative w-full h-dvh min-h-[620px] overflow-x-hidden overflow-y-auto ${loginEntryRunning ? 'paper-login-entering' : ''} ${
            isWarmDesk ? 'atelier-desk-bg' : 'atelier-desk-canvas'
          } transition-colors duration-500`}
        >
          <div className="relative w-full h-full overflow-hidden">
            {/* Ambient Background Layer (Studio Lighting, Hairlines & Shared Hero Spiral) */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden z-0">
            <motion.div
              aria-hidden="true"
              className="pointer-events-none absolute rounded-full"
              animate={{
                left: isWarmDesk ? '-16%' : '-12%',
                top: isWarmDesk ? '32%' : '-24%',
              }}
              transition={{ duration: 0.7, ease: PAPER_EASE }}
              style={{
                width: '58vw',
                height: '82vh',
                background:
                  'radial-gradient(circle, rgba(219, 205, 182, 0.45) 0%, rgba(239, 232, 217, 0) 70%)',
              }}
            />
            <motion.div
              aria-hidden="true"
              className="pointer-events-none absolute rounded-full"
              animate={{
                left: '52%',
                top: screen === 'S05' ? '-16%' : '28%',
              }}
              transition={{ duration: 0.7, ease: PAPER_EASE }}
              style={{
                width: '58vw',
                height: '74vh',
                background:
                  'radial-gradient(circle, rgba(251, 247, 238, 0.72) 0%, rgba(247, 243, 232, 0) 72%)',
              }}
            />

            {/* Subtle Architectural Desk Contour Hairlines */}
            <AnimatePresence>
              {isWarmDesk && (
                <>
                  <motion.div
                    key="hairline-left"
                    aria-hidden="true"
                    className="pointer-events-none absolute rounded-full border border-[#af8e68]/20"
                    initial={{ opacity: 0 }}
                    animate={{
                      opacity: 1,
                      left: screen === 'S04' ? '-12%' : '-14%',
                      top: screen === 'S04' ? '-14%' : '32%',
                    }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.6, ease: PAPER_EASE }}
                    style={{ width: 620, height: 620 }}
                  />
                  <motion.div
                    key="hairline-right"
                    aria-hidden="true"
                    className="pointer-events-none absolute rounded-full border border-[#af8e68]/20"
                    initial={{ opacity: 0 }}
                    animate={{
                      opacity: 1,
                      left: '66%',
                      top: screen === 'S04' ? '48%' : '-18%',
                    }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.6, ease: PAPER_EASE }}
                    style={{ width: 640, height: 640 }}
                  />
                </>
              )}
            </AnimatePresence>

            {/* Persistent Shared Hero Paper Spiral (S00 -> S01, smoothly folds away on S02+) */}
            <AnimatePresence>
              {(screen === 'S00' || loginEntryRunning) && (
                <motion.img
                  ref={spiralRef}
                  key="shared-hero-spiral"
                  src={spiralImg}
                  alt=""
                  aria-hidden="true"
                  initial={false}
                  animate={spiralAnimate}
                  exit={{
                    opacity: 0,
                    x: '-52vw',
                    y: '34vh',
                    scale: 0.6,
                    transition: { duration: 0.44, ease: PAPER_EASE },
                  }}
                  transition={{ duration: 0.62, ease: PAPER_EASE }}
                  className="pointer-events-none select-none absolute right-[-4%] bottom-[-6%] w-[min(82vw,1260px)] h-[min(92vh,860px)] object-contain object-right-bottom"
                />
              )}
            </AnimatePresence>
          </div>

          {/* Fluid Centered Desktop Stage (1:1 crisp native typography) */}
          <div ref={contentRef} className="relative mx-auto w-full max-w-[1440px] h-full">
            <FlowPaperLayer stageRef={contentRef} screen={screen} screenKey={screenKey}
              from={navigation.from} instant={instant} />
            {/* Persistent Shared Brand Logo (S00 -> S01 -> S02) */}
            <AnimatePresence>
              {showPersistentBrand && (
                <motion.button
                  key="shared-brand-logo"
                  type="button"
                  onClick={() => onNavigate('S00')}
                  title="Trang giới thiệu Exam Mirror"
                  initial={false}
                  animate={{ x: logoAnimate.left, y: logoAnimate.top,
                    scale: logoAnimate.width / 320, opacity: 1 }}
                  exit={{ opacity: 0, y: logoAnimate.top - 14, scale: logoAnimate.width / 320 * 0.92 }}
                  transition={{ duration: instant ? 0 : 0.45, ease: PAPER_EASE }}
                  style={{ left: 0, top: 0, width: 320, height: 132, transformOrigin: 'top left' }}
                  className="absolute z-20 cursor-pointer border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-[#304c9d]"
                >
                  <img
                    src={logoImg}
                    alt="Exam Mirror"
                    className="h-full w-full object-contain pointer-events-none select-none"
                  />
                </motion.button>
              )}
            </AnimatePresence>

            {/* Persistent Editorial Flow Header (S04 -> S05 -> Summary) */}
            <AnimatePresence>
              {showFlowHeader && (
                <motion.header
                  key="persistent-flow-header"
                  initial={{ opacity: 0, y: -12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.36, ease: PAPER_EASE }}
                  className="absolute left-0 top-[clamp(14px,2.2vh,24px)] w-full max-w-[1060px] px-[clamp(28px,5vw,72px)] h-[36px] z-30 flex items-center justify-between"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (screen === 'S04') onNavigate('S03');
                      else if (screen === 'S05') onNavigate('S02');
                      else onNavigate('S05');
                    }}
                    className="flex items-center gap-[8px] text-[14px] font-medium text-[#48443b] hover:text-[#1d1813] transition-colors cursor-pointer bg-transparent border-0 p-0"
                  >
                    <ArrowLeft className="w-[15px] h-[15px]" strokeWidth={1.8} />
                    <span>
                      {screen === 'S04'
                        ? 'Quay lại đề gốc'
                        : screen === 'S05'
                          ? 'Thư viện đề'
                          : 'Quay lại tiến độ'}
                    </span>
                  </button>

                  <nav aria-label="Tiến trình thực hiện" className="flex items-center gap-[14px]">
                    <button
                      type="button"
                      onClick={() => onNavigate('S03')}
                      className="flex items-center gap-[8px] bg-transparent border-0 p-0 cursor-pointer group"
                    >
                      <span className="flex items-center justify-center w-[22px] h-[22px] rounded-full border border-[#aa6627]/50 bg-[#fbf7ee] text-[#aa6627]">
                        <Check className="w-[12px] h-[12px]" strokeWidth={2.5} />
                      </span>
                      <span className="text-[13.5px] font-medium text-[#48443b] group-hover:text-[#1d1813]">
                        01 Chuẩn bị đề gốc
                      </span>
                    </button>

                    <span className="h-[1.25px] w-[20px] bg-[#af8e68]/50" />

                    <button
                      type="button"
                      onClick={() => onNavigate(navState.screen === 'S04' ? 'S04' : 'S05')}
                      className="relative flex items-center gap-[8px] rounded-full px-[14px] py-[6px] border-0 cursor-pointer bg-transparent"
                    >
                      {activeStep === 2 && (
                        <motion.span
                          layoutId="stepper-active-pill"
                          transition={CTA_LAYOUT_TRANSITION}
                          className="absolute inset-0 rounded-full bg-[#221d18]"
                        />
                      )}
                      <span className="relative z-10 flex items-center gap-[8px]">
                        {activeStep === 2 ? (
                          <span className="w-[7px] h-[7px] rounded-full bg-[#e39b56]" />
                        ) : (
                          <span className="flex items-center justify-center w-[20px] h-[20px] rounded-full border border-[#2f5d46]/40 bg-[#ebf3ee] text-[#2f5d46]">
                            <Check className="w-[11px] h-[11px]" strokeWidth={2.5} />
                          </span>
                        )}
                        <span
                          className={`text-[13.5px] ${
                            activeStep === 2
                              ? 'text-[#fbf7ee] font-semibold'
                              : 'text-[#48443b] font-medium hover:text-[#1d1813]'
                          }`}
                        >
                          02 Cấu hình và tạo mã
                        </span>
                      </span>
                    </button>

                    <span className="h-[1.25px] w-[20px] bg-[#af8e68]/45" />

                    <div className="relative flex items-center gap-[8px] rounded-full px-[14px] py-[6px]">
                      {activeStep === 3 && (
                        <motion.span
                          layoutId="stepper-active-pill"
                          transition={CTA_LAYOUT_TRANSITION}
                          className="absolute inset-0 rounded-full bg-[#221d18]"
                        />
                      )}
                      <span className="relative z-10 flex items-center gap-[8px]">
                        {activeStep === 3 && (
                          <span className="w-[7px] h-[7px] rounded-full bg-[#64c291]" />
                        )}
                        <span
                          className={`text-[13.5px] ${
                            activeStep === 3
                              ? 'text-[#fbf7ee] font-semibold'
                              : 'text-[#6f685b] font-medium'
                          }`}
                        >
                          03 Duyệt và sử dụng
                        </span>
                      </span>
                    </div>
                  </nav>
                </motion.header>
              )}
            </AnimatePresence>

            {/* Active + Exiting Screens Overlap Cleanly on Persistent Desk */}
            <div className="relative z-10 w-full h-full">
              <AnimatePresence mode="sync" initial={false} custom={direction}>
                <StageScreen
                  key={screenKey || screen}
                  screen={screen}
                  arrival={libraryArrival}
                  instant={instant}
                  custom={direction}
                  initial="enter"
                  animate="center"
                  exit="exit"
                >
                  {children}
                </StageScreen>
              </AnimatePresence>
            </div>
          </div>
          </div>
        </div>
      </LayoutGroup>
    </MotionConfig>
    </StageTransitionContext.Provider>
  );
}
