import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, RotateCw } from 'lucide-react';
import rollerLoupeImg from '../../assets/s05/s05-brass-roller-loupe.png';
import actionRibbonImg from '../../assets/s05/s05-bottom-action-ribbon.png';
import dialStarterImg from '../../assets/s05/dial-3d-starter.png';
import dialStreamingImg from '../../assets/s05/dial-3d-streaming.png';
import dialCompleteImg from '../../assets/s05/dial-3d-complete.png';
import dialPartialImg from '../../assets/s05/dial-3d-partial.png';
import { createInitialProgressVersions } from '../data/algebraFixtures.js';
import {
  CTA_LAYOUT_TRANSITION,
  dialStageVariants,
  PAPER_EASE,
  propBottomRibbonVariants,
  propTopRightVariants,
  sheetLeftVariants,
  sheetRightVariants,
} from '../styles/motionTokens.js';

const STRIP_SURFACE = {
  pending: 'bg-[#e5dccb]/[0.45]',
  active: 'bg-[#fbf7ee]/[0.68]',
  complete: 'bg-[#dfd5c3]/[0.58]',
  partial: 'bg-[#f8e5e0]/[0.76]',
};

function getStripContent(v) {
  if (v.state === 'complete') {
    return {
      codeColor: '#1d1813',
      detail: `${v.done}/${v.total} câu đã hoàn tất`,
      detailColor: '#3b332b',
      stateText: '✓ Hoàn tất',
      stateColor: '#2f5d46',
      pctColor: '#2f5d46',
      trackBg: '#d6c8b2',
      fillColor: '#241e18',
    };
  }
  if (v.state === 'partial') {
    return {
      codeColor: '#a13528',
      detail: `${v.done}/${v.total} câu hoàn tất`,
      detailColor: '#8f2e22',
      stateText: 'Cần sinh bù',
      stateColor: '#b43c2e',
      pctColor: '#b43c2e',
      trackBg: '#e79e93',
      fillColor: '#241e18',
    };
  }
  if (v.state === 'active') {
    return {
      codeColor: '#1d1813',
      detail: `${v.done}/${v.total} câu hoàn tất`,
      detailColor: '#3b332b',
      stateText: 'Đang xử lý',
      stateColor: '#9a6029',
      pctColor: '#8c5828',
      trackBg: '#d6c8b2',
      fillColor: '#b46924',
    };
  }
  return {
    codeColor: '#7a7265',
    detail: `${v.done}/${v.total} câu hoàn tất`,
    detailColor: '#6e6659',
    stateText: 'Chờ lượt',
    stateColor: '#7a7265',
    pctColor: '#5c5549',
    trackBg: '#d6c8b2',
    fillColor: '#b46924',
  };
}

function versionWord(n) {
  if (n === 1) return 'một';
  if (n === 2) return 'hai';
  if (n === 3) return 'ba';
  return 'bốn';
}

export default function S05Progress({
  numVersions = 2,
  scenario = 'streaming',
  onBackToLibrary,
  onStartReview,
}) {
  const [versions, setVersions] = useState(() =>
    createInitialProgressVersions(numVersions, scenario === 'auto' ? 'starter' : scenario),
  );
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    setRetrying(false);
    setVersions(
      createInitialProgressVersions(numVersions, scenario === 'auto' ? 'starter' : scenario),
    );
  }, [numVersions, scenario]);

  useEffect(() => {
    const shouldRunAuto = scenario === 'auto' || retrying;
    if (!shouldRunAuto) return;

    const timer = window.setInterval(() => {
      setVersions((prev) => {
        const next = prev.map((v) => ({ ...v }));
        const idx = next.findIndex((v) => v.done < v.total);
        if (idx === -1) {
          window.clearInterval(timer);
          return prev;
        }
        next[idx].done += 1;
        next[idx].missingQuestions = [];
        if (next[idx].done >= next[idx].total) {
          next[idx].state = 'complete';
          if (next[idx + 1] && next[idx + 1].state === 'pending') {
            next[idx + 1].state = 'active';
          }
        } else {
          next[idx].state = 'active';
        }
        return next;
      });
    }, 360);

    return () => window.clearInterval(timer);
  }, [scenario, retrying]);

  const totalCount = versions.reduce((acc, v) => acc + v.total, 0);
  const doneCount = versions.reduce((acc, v) => acc + v.done, 0);
  const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  const partialItem = versions.find((v) => v.state === 'partial');
  const isPartial = Boolean(partialItem) && !retrying;
  const isStarter = doneCount === 0;
  const isComplete = doneCount === totalCount && totalCount > 0;
  const canReview = doneCount >= 1;

  let dialImg = dialStreamingImg;
  let dialKey = 'streaming';
  let dialSubColor = '#8c5828';
  if (isPartial) {
    dialImg = dialPartialImg;
    dialKey = 'partial';
    dialSubColor = '#b43c2e';
  } else if (isStarter) {
    dialImg = dialStarterImg;
    dialKey = 'starter';
    dialSubColor = '#48443b';
  } else if (isComplete) {
    dialImg = dialCompleteImg;
    dialKey = 'complete';
    dialSubColor = '#2f5d46';
  }

  let headingTop = 'Đang tạo';
  let headingBottom = numVersions >= 3 ? `${versionWord(numVersions)} mã đề mới` : 'biến thể mã đề';
  let headingBottomColor = '#8c5828';
  if (isPartial) {
    headingTop = 'Hoàn thành';
    headingBottom = 'một phần bộ đề';
    headingBottomColor = '#b43c2e';
  } else if (isStarter) {
    headingTop = 'Đang khởi tạo';
    headingBottom = 'các mã đề mới';
  } else if (isComplete) {
    headingTop = 'Hoàn tất sinh đề';
    headingBottom = `${versionWord(numVersions)} mã đề Đại số`;
  }

  const isCompact = numVersions >= 3;

  let ribbonSummary = `Đã có ${doneCount}/${totalCount} biến thể sẵn sàng duyệt ngay`;
  if (isStarter) {
    ribbonSummary = 'Mở duyệt ngay khi có câu đầu tiên';
  } else if (isComplete) {
    ribbonSummary = `${doneCount}/${totalCount} biến thể sẵn sàng đối chiếu`;
  } else if (isPartial) {
    ribbonSummary = `Đã lưu ${doneCount}/${totalCount} biến thể sẵn sàng duyệt ngay`;
  }

  return (
    <div className="relative w-full h-full">
      {/* Top-Right Brass Printing Roller & Amber Glass Loupe */}
      <motion.img
        variants={propTopRightVariants}
        src={rollerLoupeImg}
        alt="Con lăn in đồng thau và kính lúp hổ phách 3D"
        className="pointer-events-none select-none absolute right-[clamp(12px,1.8vw,28px)] top-[clamp(8px,1.2vh,16px)] w-[clamp(176px,17.5vw,264px)] max-h-[24vh] object-contain z-0"
      />

      <div className="w-full h-full px-[clamp(36px,5.5vw,92px)] pt-[clamp(60px,9vh,104px)] pb-[clamp(128px,20vh,188px)] grid grid-cols-12 items-center gap-[clamp(24px,3.5vw,52px)]">
        {/* Left Monumental Column */}
        <motion.div
          variants={sheetLeftVariants}
          className="col-span-5 flex flex-col items-start gap-[clamp(14px,2.2vh,24px)] z-10"
        >
          <h1 className="m-0 flex flex-col gap-[2px] text-[clamp(26px,2.2vw,34px)] leading-[1.2] font-bold tracking-[-0.018em]">
            <span className="text-[#1d1813]">{headingTop}</span>
            <span style={{ color: headingBottomColor }}>{headingBottom}</span>
          </h1>

          <motion.div
            variants={dialStageVariants}
            className="relative w-[clamp(204px,28.5vh,272px)] h-[clamp(204px,28.5vh,272px)] shrink-0"
          >
            <AnimatePresence mode="sync" initial={false}>
              <motion.img
                key={dialKey}
                src={dialImg}
                alt={`Vòng tròn tiến độ 3D ${pct}%`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3, ease: PAPER_EASE }}
                className="absolute inset-0 w-full h-full object-contain pointer-events-none select-none"
              />
            </AnimatePresence>

            <div className="absolute inset-0 flex flex-col items-center justify-center pt-px pointer-events-none z-10">
              <div className="flex items-baseline justify-center gap-[3px]">
                <span className="text-[clamp(30px,2.3vw,36px)] leading-none font-bold tracking-[-0.025em] text-[#1d1813] tabular-nums">
                  {doneCount}
                </span>
                <span className="text-[15px] leading-none font-semibold text-[#8c5828] tabular-nums">
                  / {totalCount}
                </span>
              </div>
              <span
                className="mt-[4px] text-[13px] leading-[1.2] font-semibold text-center tabular-nums"
                style={{ color: dialSubColor }}
              >
                {pct}%
              </span>
            </div>
          </motion.div>
        </motion.div>

        {/* Right Staggered Folio Column (Adaptive Density with smooth layout morphing) */}
        <motion.div
          layout
          variants={sheetRightVariants}
          transition={{ duration: 0.36, ease: PAPER_EASE }}
          className={`col-span-7 w-full max-w-[684px] justify-self-end z-10 flex flex-col ${
            isCompact
              ? 'gap-[clamp(7px,1.1vh,10px)]'
              : isPartial
                ? 'gap-[clamp(10px,1.5vh,14px)]'
                : 'gap-[clamp(12px,2vh,18px)]'
          }`}
        >
          {versions.map((v) => {
            const vPct = Math.round((v.done / v.total) * 100);
            const meta = getStripContent(v);

            return (
              <motion.div
                layout
                key={v.code}
                transition={{ duration: 0.32, ease: PAPER_EASE }}
                className={`w-full flex items-center ${STRIP_SURFACE[v.state]} ${
                  isCompact
                    ? 'h-[clamp(50px,7.2vh,60px)] px-[20px] py-[10px] gap-[18px] rounded-[10px]'
                    : 'h-[clamp(92px,14vh,118px)] px-[26px] py-[18px] gap-[24px] rounded-[12px]'
                }`}
              >
                <div
                  className={`shrink-0 flex items-center ${isCompact ? 'w-[88px]' : 'w-[112px]'}`}
                >
                  <span
                    className={`font-bold tracking-[-0.02em] ${
                      isCompact
                        ? 'text-[16px] leading-[1.25]'
                        : 'text-[clamp(20px,1.6vw,24px)] leading-[1.25]'
                    }`}
                    style={{ color: meta.codeColor }}
                  >
                    {v.code}
                  </span>
                </div>

                <div className={`flex-1 min-w-0 flex flex-col ${isCompact ? 'gap-[7px]' : 'gap-[14px]'}`}>
                  <div className="flex items-center justify-between gap-[12px]">
                    <span
                      className={`font-medium ${
                        isCompact ? 'text-[14px] leading-[1.35]' : 'text-[15px] leading-[1.4]'
                      }`}
                      style={{ color: meta.detailColor }}
                    >
                      {meta.detail}
                    </span>

                    <div className={`flex items-center ${isCompact ? 'gap-[10px]' : 'gap-[12px]'}`}>
                      <span
                        className={`font-semibold leading-[1.3] ${
                          isCompact ? 'text-[13px]' : 'text-[14px]'
                        }`}
                        style={{ color: meta.stateColor }}
                      >
                        {meta.stateText}
                      </span>
                      <span
                        className={`font-bold leading-[1.3] tabular-nums ${
                          isCompact ? 'text-[14px]' : 'text-[16px]'
                        }`}
                        style={{ color: meta.pctColor }}
                      >
                        {vPct}%
                      </span>
                    </div>
                  </div>

                  <div
                    className={`w-full rounded-full overflow-hidden ${isCompact ? 'h-[5px]' : 'h-[8px]'}`}
                    style={{ backgroundColor: meta.trackBg }}
                  >
                    <motion.div
                      className="h-full rounded-full"
                      initial={false}
                      animate={{ width: `${vPct}%` }}
                      transition={{ duration: 0.34, ease: PAPER_EASE }}
                      style={{ backgroundColor: meta.fillColor }}
                    />
                  </div>
                </div>
              </motion.div>
            );
          })}

          <AnimatePresence>
            {isPartial && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.28, ease: PAPER_EASE }}
                className="w-full rounded-[10px] bg-[#f8e5e0]/[0.78] px-[20px] py-[10px] flex items-center justify-between gap-[12px]"
              >
                <span className="text-[14px] font-medium text-[#8f2e22]">
                  Câu 4, Câu 5 của {partialItem.code} chưa tạo được
                </span>
                <button
                  type="button"
                  onClick={() => setRetrying(true)}
                  className="rounded-full bg-[#fbf7ee] border border-[#b43c2e]/30 px-[14px] py-[6px] inline-flex items-center gap-[6px] text-[13px] font-semibold text-[#8f2e22] hover:bg-white transition-colors cursor-pointer shrink-0"
                >
                  <RotateCw className="w-[13px] h-[13px]" />
                  <span>Sinh bù 2 câu thiếu</span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>

      {/* Bottom Aspect-Locked Undulating 3D Paper Action Ribbon + Centered Controls */}
      <div className="pointer-events-none absolute inset-x-0 -bottom-[clamp(20px,3.2vh,32px)] flex justify-center z-20 overflow-visible">
        <motion.div
          variants={propBottomRibbonVariants}
          className="relative w-[max(103vw,1380px)] shrink-0 aspect-[1488/320]"
        >
          <img
            src={actionRibbonImg}
            alt="Dải giấy trắng 3D mang thanh hành động"
            className="w-full h-full object-contain select-none"
          />

          <div className="pointer-events-auto absolute left-1/2 top-[64.4%] -translate-x-1/2 -translate-y-1/2 w-[min(86vw,816px)] flex items-center justify-between">
            <button
              type="button"
              onClick={onBackToLibrary}
              className="inline-flex items-center gap-[8px] text-[14px] font-semibold text-[#48443b] hover:text-[#1d1813] bg-transparent border-0 p-0 cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-[16px] h-[16px]" strokeWidth={1.9} />
              <span>Quay về Thư viện đề</span>
            </button>

            <div className="flex items-center gap-[22px]">
              <span className="text-[14px] font-medium text-[#5c5346]">{ribbonSummary}</span>

              <motion.button
                layoutId="atelier-cobalt-cta"
                transition={CTA_LAYOUT_TRANSITION}
                type="button"
                disabled={!canReview}
                onClick={() => onStartReview({ versions, doneCount, totalCount })}
                className={`group h-[44px] rounded-full pl-[20px] pr-[7px] py-[6px] inline-flex items-center gap-[10px] text-[14px] font-bold border-0 transition-colors ${
                  canReview
                    ? 'atelier-btn-cobalt cursor-pointer'
                    : 'bg-[#dfd5c3] text-[#7a7265] cursor-not-allowed'
                }`}
              >
                <span>Bắt đầu duyệt</span>
                <span
                  className={`w-[30px] h-[30px] rounded-full flex items-center justify-center transition-transform ${
                    canReview
                      ? 'bg-[#fbf7ee]/[0.18] text-[#fbf7ee] group-hover:translate-x-[2px]'
                      : 'bg-[#1d1813]/[0.06] text-[#7a7265]'
                  }`}
                >
                  <ArrowRight className="w-[15px] h-[15px]" strokeWidth={2.2} />
                </span>
              </motion.button>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
