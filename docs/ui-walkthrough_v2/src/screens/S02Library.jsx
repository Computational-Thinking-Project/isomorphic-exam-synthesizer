import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useIsPresent } from 'framer-motion';
import { useStageTransition } from '../stage/StageTransitionContext.jsx';
import {
  ArrowRight,
  Copy,
  FilePlus2,
  FolderOpen,
  LogOut,
  Menu,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { LIBRARY_EXAMS } from '../data/algebraFixtures.js';
import {
  CTA_LAYOUT_TRANSITION,
  LIBRARY_TIMING,
  PAPER_EASE,
  sheetLeftVariants,
  sheetRightVariants,
  libraryReveal,
} from '../styles/motionTokens.js';

const FILTER_TABS = [
  { id: 'all', label: 'Tất cả' },
  { id: 'draft', label: 'Đang chuẩn bị' },
  { id: 'approved', label: 'Đã chốt' },
  { id: 'exported', label: 'Đã xuất' },
];

const DOT_COLOR = {
  draft: '#aa6627',
  approved: '#2f5d46',
  exported: '#304c9d',
};

export default function S02Library({
  initialEmpty = false,
  arrival = false,
  onCreateNew,
  onOpenExam,
  onNavigate,
}) {
  const { instant, arrivalComplete, sourceArrival } = useStageTransition();
  const present = useIsPresent();
  const headingRef = useRef(null);
  const [entering, setEntering] = useState(arrival && !instant);
  useEffect(() => {
    if (!present || !arrivalComplete) return;
    setEntering(false);
    // Completion includes failure/skip. Do not steal focus from a user's control.
    const screen = headingRef.current?.closest('[data-library-screen]');
    if (!document.hidden && !screen?.contains(document.activeElement)) headingRef.current?.focus({ preventScroll: true });
  }, [arrivalComplete, present]);
  const steadyColumn = { enter: { opacity: 1, x: 0, scale: 1 },
    center: { opacity: 1, x: 0, scale: 1 } };
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('all');
  const [forceEmpty, setForceEmpty] = useState(initialEmpty);
  const [exams, setExams] = useState(LIBRARY_EXAMS);

  const visibleExams = useMemo(() => {
    if (forceEmpty) return [];
    const q = searchQuery.trim().toLowerCase();
    return exams.filter((item) => {
      const matchTab = activeTab === 'all' || item.status === activeTab;
      const matchSearch = !q || item.title.toLowerCase().includes(q);
      return matchTab && matchSearch;
    });
  }, [exams, forceEmpty, searchQuery, activeTab]);

  function handleDuplicate(exam) {
    const copy = {
      ...exam,
      id: `${exam.id}-${Date.now()}`,
      title: `${exam.title} (Bản sao)`,
      status: 'draft',
      statusLabel: 'Đang chuẩn bị',
      actionLabel: 'Tiếp tục',
    };
    setExams((prev) => [copy, ...prev]);
  }

  return (
    <div data-library-screen className="relative w-full h-full">
      <motion.button
        variants={arrival ? libraryReveal(LIBRARY_TIMING.toolbar, instant, 'y', -8) : undefined}
        type="button"
        onClick={() => setDrawerOpen(true)}
        aria-label="Mở menu điều hướng"
        className="absolute left-[clamp(28px,4vw,52px)] top-[30px] z-20 w-[36px] h-[36px] flex items-center justify-center rounded-[10px] text-[#1d1813] hover:bg-[#efe8d9] transition-colors bg-transparent border-0 cursor-pointer"
      >
        <Menu className="w-[20px] h-[20px]" strokeWidth={1.9} />
      </motion.button>

      <motion.div variants={arrival ? libraryReveal(LIBRARY_TIMING.toolbar, instant, 'y', -8) : undefined} className="absolute right-[clamp(28px,5vw,72px)] top-[28px] z-20 flex items-center gap-[12px]">
        <span className="text-[14px] font-medium text-[#48443b]">Minh Anh</span>
        <div className="w-[36px] h-[36px] rounded-full bg-[#efe8d9] border border-[#1d1813]/10 flex items-center justify-center text-[13px] font-bold text-[#1d1813]">
          MA
        </div>
      </motion.div>

      <div className="w-full h-full px-[clamp(28px,5vw,72px)] pt-[clamp(92px,13.5vh,128px)] pb-[clamp(18px,3vh,32px)] grid grid-cols-12 gap-[clamp(24px,3.5vw,48px)] min-h-0">
        {/* Five tracks give the low accordion fan enough visual height. */}
        <motion.div
          variants={arrival || instant ? steadyColumn : sheetLeftVariants}
          exit={sourceArrival ? { opacity: 1, x: 0, y: 0 } : undefined}
          data-library-column
          className="col-span-5 flex flex-col justify-between min-h-0 z-10"
        >
          <motion.div data-library-controls variants={arrival ? libraryReveal(LIBRARY_TIMING.heading, instant) : undefined} className="pt-[clamp(8px,2.5vh,28px)] flex flex-col items-start gap-[20px]">
            <h1 ref={headingRef} tabIndex={-1} className="m-0 text-[clamp(32px,2.8vw,42px)] leading-[1.12] font-bold tracking-[-0.025em] text-[#1d1813] focus:outline-none">
              Thư viện đề
            </h1>

            {visibleExams.length > 0 && (
              <motion.button
                layoutId={arrival || sourceArrival ? undefined : 'atelier-cobalt-cta'}
                transition={CTA_LAYOUT_TRANSITION}
                type="button"
                onClick={event => onCreateNew({ instant: event.detail === 0 })}
                className="atelier-btn-cobalt h-[48px] px-[24px] rounded-full inline-flex items-center justify-center gap-[10px] text-[15px] font-semibold border-0 cursor-pointer"
              >
                <Plus className="w-[18px] h-[18px]" strokeWidth={2.2} />
                <span>Tạo bộ đề</span>
              </motion.button>
            )}
          </motion.div>

          <div data-library-paper-anchor aria-hidden="true" className="pointer-events-none w-[clamp(240px,28vw,410px)] max-w-full max-h-[28vh] aspect-video shrink-0" />
        </motion.div>

        {/* Seven tracks retain the search, tabs and wide paper folios. */}
        <motion.div
          variants={arrival || instant ? steadyColumn : sheetRightVariants}
          exit={sourceArrival ? { opacity: 1, x: 0, y: 0, scale: 1 } : undefined}
          data-library-list
          className="col-span-7 min-h-0 h-full flex flex-col z-10"
        >
          <motion.div variants={arrival ? libraryReveal(LIBRARY_TIMING.toolbar, instant, 'y', 10) : undefined} className="flex items-center justify-between border-b border-[#1d1813]/10 shrink-0">
            <label className="flex items-center gap-[10px] pb-[12px] pt-[8px] flex-1 max-w-[320px]">
              <Search className="w-[17px] h-[17px] text-[#6f685b] shrink-0" strokeWidth={1.8} />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setForceEmpty(false);
                  setSearchQuery(e.target.value);
                }}
                placeholder="Tìm bộ đề..."
                className="w-full bg-transparent border-0 outline-none text-[15px] text-[#1d1813] placeholder:text-[#6f685b]"
              />
            </label>

            <div className="flex items-end gap-[24px]">
              {FILTER_TABS.map((tab) => {
                const active = activeTab === tab.id && !forceEmpty;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setForceEmpty(false);
                      setActiveTab(tab.id);
                    }}
                    className="relative flex flex-col items-center gap-[10px] pt-[8px] bg-transparent border-0 cursor-pointer p-0"
                  >
                    <span
                      className={`text-[14px] leading-[1.2] transition-colors ${
                        active ? 'font-semibold text-[#1d1813]' : 'font-medium text-[#6f685b] hover:text-[#1d1813]'
                      }`}
                    >
                      {tab.label}
                    </span>
                    {active ? (
                      <motion.span
                        layoutId="s02-tab-underline"
                        transition={{ duration: 0.25, ease: PAPER_EASE }}
                        className="h-[2px] w-[44px] rounded-[2px] bg-[#aa6627]"
                      />
                    ) : (
                      <span className="h-[2px] w-[20px] rounded-[2px] bg-transparent" />
                    )}
                  </button>
                );
              })}
            </div>
          </motion.div>

          <motion.div variants={arrival ? libraryReveal(LIBRARY_TIMING.toolbar, instant, 'y', 10) : undefined} className="mt-[18px] mb-[12px] flex items-center justify-between shrink-0">
            <span className="text-[13px] text-[#6f685b]">{visibleExams.length} bộ đề</span>
            {forceEmpty && (
              <button
                type="button"
                onClick={() => setForceEmpty(false)}
                className="text-[13px] font-semibold text-[#304c9d] bg-transparent border-0 cursor-pointer hover:underline"
              >
                Khôi phục danh sách mẫu
              </button>
            )}
          </motion.div>

          {visibleExams.length === 0 ? (
            <motion.div
              initial={{ opacity: instant ? 1 : 0, y: instant ? 0 : 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: instant ? 0 : 0.44, delay: entering && !instant ? LIBRARY_TIMING.rows : 0, ease: PAPER_EASE }}
              className="rounded-[18px] bg-[#fbf7ee] border border-[#1d1813]/[0.07] p-[40px] shadow-[0_2px_8px_rgba(29,24,19,0.04),0_12px_32px_-10px_rgba(175,142,104,0.15)] flex flex-col items-center text-center gap-[16px]"
            >
              <div className="w-[48px] h-[48px] rounded-full bg-[#efe8d9] flex items-center justify-center text-[#aa6627]">
                <FolderOpen className="w-[22px] h-[22px]" />
              </div>
              <div>
                <h2 className="m-0 text-[20px] font-bold text-[#1d1813]">
                  Chưa có bộ đề phù hợp
                </h2>
                <p className="mt-[6px] mb-0 text-[15px] text-[#5c5346] max-w-[380px]">
                  Bắt đầu bằng việc tải tệp đề Đại số gốc hoặc nhập trực tiếp câu hỏi mẫu để nhân bản mã đề.
                </p>
              </div>
              <motion.button
                layoutId={arrival || sourceArrival ? undefined : 'atelier-cobalt-cta'}
                transition={CTA_LAYOUT_TRANSITION}
                type="button"
                onClick={event => onCreateNew({ instant: event.detail === 0 })}
                className="atelier-btn-cobalt mt-[6px] h-[48px] rounded-full px-[24px] inline-flex items-center gap-[10px] text-[15px] font-semibold border-0 cursor-pointer"
              >
                <Plus className="w-[17px] h-[17px]" />
                <span>Tạo bộ đề mới</span>
              </motion.button>
            </motion.div>
          ) : (
            <div className="flex-1 min-h-0 overflow-y-auto atelier-scrollbar pr-[4px] flex flex-col gap-[12px]">
              {visibleExams.map((item, idx) => (
                <motion.div
                  layout
                  key={item.id}
                  initial={{ opacity: instant ? 1 : 0, x: instant ? 0 : entering ? 56 : 18 }}
                  animate={{ opacity: 1, x: 0 }}
                  whileHover={instant ? undefined : { y: -1 }}
                  transition={{ duration: instant ? 0 : entering ? LIBRARY_TIMING.reveal : 0.36,
                    delay: instant ? 0 : entering ? LIBRARY_TIMING.rows + Math.min(idx, 2) * LIBRARY_TIMING.stagger : 0, ease: PAPER_EASE }}
                  className="group rounded-[18px] bg-[#fbf7ee] px-[26px] py-[clamp(16px,2.3vh,22px)] shadow-[0_2px_8px_rgba(29,24,19,0.04),0_12px_32px_-10px_rgba(175,142,104,0.15),inset_0_1px_0_rgba(255,255,255,0.95)] flex items-center justify-between"
                >
                  <div className="flex flex-col gap-[8px] min-w-0 pr-[24px]">
                    <button
                      type="button"
                      onClick={event => onOpenExam(item, { instant: event.detail === 0 })}
                      className="text-left text-[18px] leading-[1.3] font-semibold tracking-[-0.108px] text-[#1d1813] hover:text-[#304c9d] transition-colors bg-transparent border-0 p-0 cursor-pointer truncate"
                    >
                      {item.title}
                    </button>
                    <div className="flex items-center gap-[18px] text-[14px]">
                      <span className="inline-flex items-center gap-[8px] font-medium text-[#48443b]">
                        <span
                          className="w-[7px] h-[7px] rounded-full shrink-0"
                          style={{ backgroundColor: DOT_COLOR[item.status] || '#aa6627' }}
                        />
                        <span>{item.statusLabel}</span>
                      </span>
                      <span className="text-[#6f685b]">{item.date}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-[16px] shrink-0">
                    <button
                      type="button"
                      onClick={event => onOpenExam(item, { instant: event.detail === 0 })}
                      className={`inline-flex items-center gap-[7px] px-[6px] py-[8px] text-[14px] bg-transparent border-0 cursor-pointer transition-transform group-hover:translate-x-[2px] ${
                        item.status === 'draft'
                          ? 'font-semibold text-[#1d1813]'
                          : 'font-medium text-[#48443b] hover:text-[#1d1813]'
                      }`}
                    >
                      <span>{item.actionLabel}</span>
                      <ArrowRight className="w-[15px] h-[15px]" strokeWidth={1.9} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicate(item)}
                      title="Nhân bản bộ đề"
                      className="w-[34px] h-[34px] rounded-[10px] flex items-center justify-center text-[#6f685b] hover:text-[#1d1813] hover:bg-[#efe8d9] transition-colors bg-transparent border-0 cursor-pointer"
                    >
                      <Copy className="w-[16px] h-[16px]" strokeWidth={1.8} />
                    </button>
                  </div>
                </motion.div>
              ))}
            </div>
          )}
        </motion.div>
      </div>

      {/* Menu Drawer Overlay */}
      <AnimatePresence>
        {drawerOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24 }}
            className="absolute inset-0 z-40 flex"
          >
            <div
              onClick={() => setDrawerOpen(false)}
              className="absolute inset-0 bg-[#1d1813]/25 backdrop-blur-[2px]"
            />
            <motion.aside
              initial={{ x: -300 }}
              animate={{ x: 0 }}
              exit={{ x: -300 }}
              transition={{ duration: 0.34, ease: PAPER_EASE }}
              className="relative z-10 w-[300px] h-full bg-[#fbf7ee] border-r border-[#1d1813]/10 p-[28px] shadow-[20px_0_48px_rgba(29,24,19,0.16)] flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between pb-[20px] border-b border-[#1d1813]/10">
                  <span className="text-[15px] font-bold text-[#1d1813]">Exam Mirror Menu</span>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    aria-label="Đóng menu"
                    className="p-[6px] rounded-full text-[#6f685b] hover:bg-[#efe8d9] bg-transparent border-0 cursor-pointer"
                  >
                    <X className="w-[16px] h-[16px]" />
                  </button>
                </div>

                <div className="mt-[20px] flex flex-col gap-[8px]">
                  <button
                    type="button"
                    onClick={() => {
                      setForceEmpty(false);
                      setDrawerOpen(false);
                    }}
                    className="flex items-center gap-[12px] rounded-[12px] bg-[#efe8d9] px-[14px] py-[12px] text-[14.5px] font-semibold text-[#1d1813] border-0 cursor-pointer text-left"
                  >
                    <FolderOpen className="w-[17px] h-[17px] text-[#aa6627]" />
                    <span>Thư viện đề</span>
                  </button>
                  <button
                    type="button"
                    onClick={(event) => {
                      setDrawerOpen(false);
                      onCreateNew({ instant: event.detail === 0 });
                    }}
                    className="flex items-center gap-[12px] rounded-[12px] px-[14px] py-[12px] text-[14.5px] font-medium text-[#48443b] hover:bg-[#f7f3e8] bg-transparent border-0 cursor-pointer text-left"
                  >
                    <FilePlus2 className="w-[17px] h-[17px]" />
                    <span>Tạo bộ đề mới</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      setForceEmpty((prev) => !prev);
                    }}
                    className="flex items-center gap-[12px] rounded-[12px] px-[14px] py-[12px] text-[14.5px] font-medium text-[#48443b] hover:bg-[#f7f3e8] bg-transparent border-0 cursor-pointer text-left"
                  >
                    <Sparkles className="w-[17px] h-[17px]" />
                    <span>{forceEmpty ? 'Hiện lại danh sách' : 'Xem trạng thái thư viện trống'}</span>
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onNavigate('S01');
                }}
                className="flex items-center gap-[12px] rounded-[12px] px-[14px] py-[12px] text-[14px] font-medium text-[#6f685b] hover:bg-[#f7f3e8] hover:text-[#1d1813] bg-transparent border-0 cursor-pointer text-left"
              >
                <LogOut className="w-[16px] h-[16px]" />
                <span>Đăng xuất</span>
              </button>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
