import React, { useRef, useState, useCallback, useLayoutEffect } from 'react';
import { AnimatePresence, LayoutGroup, MotionConfig, motion, useIsPresent, useReducedMotion } from 'framer-motion';
import { StageTransitionContext, useStageTransition } from './StageTransitionContext.jsx';
import FlowPaperLayer from './FlowPaperLayer.jsx';
import SourcePaperLayer from './SourcePaperLayer.jsx';
import S04Background from './S04Background.jsx';
import ConfigMotionLayer from './ConfigMotionLayer.jsx';
import { shouldPlaySource } from './sourcePaperState.js';
import { ArrowLeft, Check } from 'lucide-react';
import logoImg from '../../assets/brand/logo-exam-mirror.png';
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
const sourceStage = { enter: { opacity: 1, x: 0 }, center: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: 0, transition: { duration: .12, ease: PAPER_EASE } } };
const s05StageScreen = {
  enter: { opacity: 0, y: 12 },
  center: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.36, ease: PAPER_EASE } },
  exit: { opacity: 0, y: -10, scale: 0.985, transition: { duration: 0.36, ease: PAPER_EASE } },
};
const s06ArrivalScreen = {
  enter: { opacity: 0, y: 16, scale: 0.992 },
  center: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.44, delay: 0.08, ease: PAPER_EASE } },
  exit: { opacity: 0, x: -20, transition: { duration: 0.24, ease: PAPER_EASE } },
};

function StageScreen({ children, screen, arrival, instant, ...props }) {
  const present = useIsPresent();
  const transitionState = useStageTransition();
  const screenVariants = instant || transitionState.instant
    ? instantScreen
    : transitionState.sourceArrival || transitionState.configArrival
      ? sourceStage
      : screen === 'S05'
        ? s05StageScreen
        : screen === 'S06' && transitionState.reviewArrival
          ? s06ArrivalScreen
          : screen === 'S01'
            ? loginScreen
            : arrival
              ? neutralScreen
              : stageScreenVariants;
  return <motion.div {...props}
    data-stage-view={screen} data-stage-present={present ? 'true' : 'false'}
    variants={screenVariants}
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
  const configMotionRef = useRef(null);
  const prepareConfigNavigation = useCallback(() => configMotionRef.current?.prepare(), []);
  const settleConfigMotion = useCallback(() => configMotionRef.current?.settle(), []);
  const reduced = useReducedMotion();
  const libraryArrival = screen === 'S02' && navigation.from === 'S01';
  const instant = Boolean(reduced || navigation.instant);
  const [libraryPhase, setLibraryPhase] = useState({ key: null, phase: 'still' });
  const [sourcePhase, setSourcePhase] = useState({ key: null, phase: 'still' });
  const [sourceStartKey, setSourceStartKey] = useState(null);
  const lastLibraryReady = useRef(false);
  const onLibraryState = useCallback((key, phase) => setLibraryPhase({ key, phase }), []);
  const onSourceState = useCallback((key, phase) => setSourcePhase({ key, phase }), []);
  const onSourceStartReady = useCallback(key => setSourceStartKey(key), []);
  const libraryReady = !libraryArrival || instant || libraryPhase.key === screenKey && ['ended', 'fallback'].includes(libraryPhase.phase);
  const sourceArrival = screen === 'S03' && navigation.from === 'S02';
  const playSource = shouldPlaySource({ screen, from: navigation.from, instant, libraryReady: lastLibraryReady.current });
  const sourceComplete = !playSource || sourcePhase.key === screenKey && ['ended', 'fallback'].includes(sourcePhase.phase);
  const configArrival = screen === 'S04' && navigation.from === 'S03' &&
    navigation.intent === 'confirm-source' && navigation.configReady && !instant;
  const reviewArrival = screen === 'S06' && navigation.from === 'S05' && !instant;
  useLayoutEffect(() => {
    if (screen === 'S02') lastLibraryReady.current = libraryReady;
    else if (screen !== 'S03') lastLibraryReady.current = false;
  }, [screen, screenKey, libraryReady]);
  const isWarmDesk = screen === 'S04' || screen === 'S06' || screen === 'SUMMARY';
  const showFlowHeader = screen === 'S04' || screen === 'S06' || screen === 'SUMMARY';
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

  const activeStep = screen === 'S06' || screen === 'SUMMARY' ? 3 : screen === 'S04' || screen === 'S05' ? 2 : 1;

  return (
    <StageTransitionContext.Provider value={{ libraryArrival, instant, arrivalComplete: true, sourceArrival, sourceComplete,
      configArrival, reviewArrival, prepareConfigNavigation, settleConfigMotion }}>
    <MotionConfig reducedMotion="user">
      <LayoutGroup>
        <div
          ref={rootRef}
          data-stage-screen={screen}
          className={`relative w-full h-dvh min-h-[620px] overflow-x-hidden overflow-y-auto ${
            screen === 'S04' ? 's04-desk' : isWarmDesk ? 'atelier-desk-bg' : 'atelier-desk-canvas'
          } transition-colors duration-500`}
        >
          <div className="relative w-full h-full overflow-hidden">
          {/* Ambient Background Layer (Studio Lighting, Hairlines & Shared Hero Spiral) */}
          {screen !== 'S04' && screen !== 'S05' && <div className="pointer-events-none absolute inset-0 overflow-hidden z-0">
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

            {/* The old hero box only anchors the shared alpha paper, never another image. */}
            <div data-hero-paper-anchor aria-hidden="true"
              className="absolute right-[-4%] bottom-[-6%] w-[min(82vw,1260px)] h-[min(92vh,860px)] invisible" />
          </div>

          }
          {screen === 'S04' && <S04Background />}
          <FlowPaperLayer stageRef={rootRef} screen={screen} screenKey={screenKey}
            from={navigation.from} instant={instant} onLibraryState={onLibraryState}
            landingReady={sourceStartKey === screenKey} />
          <SourcePaperLayer stageRef={rootRef} screen={screen} screenKey={screenKey}
            enabled={screen !== 'S02' || libraryReady} requested={playSource}
            instant={instant} onState={onSourceState} onStartReady={onSourceStartReady} />
          <ConfigMotionLayer ref={configMotionRef} stageRef={rootRef} screen={screen} screenKey={screenKey}
            sourceComplete={sourceComplete} requested={configArrival} instant={instant} navigation={navigation} />
          {/* Fluid Centered Desktop Stage (1:1 crisp native typography) */}
          <div className="relative mx-auto w-full max-w-[1440px] h-full">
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
                  className={`absolute left-0 top-[clamp(14px,2.2vh,24px)] w-full max-w-[1060px] px-[clamp(28px,5vw,72px)] h-[36px] z-30 flex items-center justify-between ${screen === 'S04' ? 's04-flow-header' : screen === 'S06' ? 's06-flow-header' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (screen === 'S04') onNavigate('S03');
                      else if (screen === 'S06') onNavigate('S02');
                      else onNavigate('S06');
                    }}
                    className={
                      screen === 'S06'
                        ? 's06-library-pill'
                        : 'flex items-center gap-[8px] text-[14px] font-medium text-[#48443b] hover:text-[#1d1813] transition-colors cursor-pointer bg-transparent border-0 p-0'
                    }
                  >
                    <ArrowLeft className={screen === 'S06' ? 'w-[14px] h-[14px]' : 'w-[15px] h-[15px]'} strokeWidth={1.8} />
                    <span>
                      {screen === 'S04'
                        ? 'Quay lại đề gốc'
                        : screen === 'S06'
                          ? 'Thư viện đề'
                          : 'Quay lại S06'}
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
