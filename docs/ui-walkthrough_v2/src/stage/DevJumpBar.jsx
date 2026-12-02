import React, { useEffect, useState } from 'react';
import { SlidersHorizontal, X, RotateCcw } from 'lucide-react';

const SCREEN_LIST = [
  { id: 'S00', label: 'S00 Hero' },
  { id: 'S01', label: 'S01 Login' },
  { id: 'S02', label: 'S02 Library' },
  { id: 'S03', label: 'S03 Source' },
  { id: 'S04', label: 'S04 Config' },
  { id: 'S05', label: 'S05 Mirroring' },
  { id: 'S06', label: 'S06 Review' },
  { id: 'SUMMARY', label: 'Đích S07' },
];

export default function DevJumpBar({
  screen,
  numVersions,
  s05Scenario,
  s06Scenario,
  onNavigate,
  onSelectVersions,
  onSelectScenario,
  onSelectS06Scenario,
  onTriggerS05Ready,
  onReplay,
}) {
  const [open, setOpen] = useState(false);

  const search = typeof window !== 'undefined' ? window.location.search : '';
  const isCleanView = new URLSearchParams(search).get('view') === 'clean';

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key.toLowerCase() === 'd' && !['INPUT', 'TEXTAREA'].includes(e.target?.tagName)) {
        setOpen((prev) => !prev);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (isCleanView) return null;

  return (
    <div className="fixed bottom-[16px] right-[16px] z-50 flex flex-col items-end gap-[8px]">
      {open && (
        <div
          className="rounded-[16px] border border-[#1d1813]/15 bg-[#fbf7ee]/95 backdrop-blur-md p-[14px] shadow-[0_14px_34px_rgba(29,24,19,0.16)] w-[356px]"
          role="region"
          aria-label="Công cụ chuyển màn và kịch bản"
        >
          <div className="flex items-center justify-between mb-[10px]">
            <span className="text-[12px] font-bold uppercase tracking-[0.8px] text-[#8c5828]">
              Kiểm nhanh luồng Figma
            </span>
            <div className="flex items-center gap-[6px]">
              <button
                type="button"
                onClick={onReplay}
                title="Chạy lại hiệu ứng chuyển cảnh"
                className="flex items-center gap-[4px] rounded-full bg-[#efe8d9] px-[9px] py-[4px] text-[12px] font-semibold text-[#1d1813] hover:bg-[#e5dccb] border-0 cursor-pointer"
              >
                <RotateCcw className="w-[12px] h-[12px]" />
                <span>Replay</span>
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Đóng thanh kiểm nhanh"
                className="rounded-full p-[4px] text-[#6f685b] hover:bg-[#efe8d9] border-0 bg-transparent cursor-pointer"
              >
                <X className="w-[14px] h-[14px]" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-[6px] mb-[12px]">
            {SCREEN_LIST.map((item) => {
              const active = screen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`rounded-full px-[10px] py-[5px] text-[12px] font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#221d18] text-[#fbf7ee] border-[#221d18]'
                      : 'bg-[#f7f3e8] text-[#48443b] border-[#1d1813]/10 hover:bg-[#efe8d9]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="border-t border-[#1d1813]/10 pt-[10px] flex flex-col gap-[8px]">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-[#5c5346]">Số mã đề (S04 / S05 / S06):</span>
              <div className="flex gap-[5px]">
                {[1, 2, 3, 4].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => onSelectVersions(n)}
                    className={`w-[28px] h-[26px] rounded-[8px] text-[12px] font-bold border cursor-pointer ${
                      numVersions === n
                        ? 'bg-[#304c9d] text-[#fbf7ee] border-[#304c9d]'
                        : 'bg-[#f7f3e8] text-[#1d1813] border-[#1d1813]/10 hover:bg-[#efe8d9]'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            {screen === 'S05' && (
              <>
                <div className="flex items-center justify-between gap-[6px]">
                  <span className="text-[12px] font-medium text-[#5c5346]">Kịch bản S05:</span>
                  <div className="flex flex-wrap gap-[4px] justify-end">
                    {[
                      { id: 'script', label: 'Kịch bản chạy' },
                      { id: 'running', label: 'Running' },
                      { id: 'step-complete', label: 'Hoàn tất bước' },
                      { id: 'waiting-long', label: 'Chờ lâu' },
                      { id: 'error', label: 'Mẫu lỗi' },
                    ].map((sc) => (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => onSelectScenario(sc.id)}
                        className={`rounded-[7px] px-[8px] py-[4px] text-[12px] font-semibold border cursor-pointer ${
                          s05Scenario === sc.id
                            ? 'bg-[#9a5b25] text-[#fbf7ee] border-[#9a5b25]'
                            : 'bg-[#f7f3e8] text-[#48443b] border-[#1d1813]/10 hover:bg-[#efe8d9]'
                        }`}
                      >
                        {sc.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-[6px] border-t border-[#1d1813]/10 pt-[8px]">
                  <span className="text-[12px] font-medium text-[#5c5346]">Dữ liệu S06 (tách riêng):</span>
                  <button
                    type="button"
                    disabled={s05Scenario === 'error'}
                    onClick={() => onTriggerS05Ready?.()}
                    className={`rounded-[7px] px-[9px] py-[5px] text-[12px] font-semibold border transition-colors ${
                      s05Scenario === 'error'
                        ? 'bg-[#efe8d9] text-[#6f685b] border-[#1d1813]/10 cursor-not-allowed opacity-70'
                        : 'bg-[#304c9d] text-[#fbf7ee] border-[#304c9d] hover:bg-[#263f86] cursor-pointer'
                    }`}
                  >
                    Giả lập đủ 2–3 câu đầu → S06
                  </button>
                </div>
              </>
            )}

            {screen === 'S06' && (
              <div className="flex items-center justify-between gap-[6px]">
                <span className="text-[12px] font-medium text-[#5c5346]">Kịch bản S06:</span>
                <div className="flex flex-wrap gap-[4px] justify-end">
                  {[
                    { id: 'default', label: 'Mặc định' },
                    { id: 'approved', label: 'Đã duyệt' },
                    { id: 'regenerating', label: 'Đang tạo lại' },
                    { id: 'error', label: 'Lỗi tạo lại' },
                    { id: 'long', label: 'Đề dài cuộn' },
                    { id: 'all-approved', label: 'Duyệt đủ (mở S07)' },
                  ].map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => onSelectS06Scenario?.(sc.id)}
                      className={`rounded-[7px] px-[8px] py-[4px] text-[12px] font-semibold border cursor-pointer ${
                        s06Scenario === sc.id
                          ? 'bg-[#8c5828] text-[#fbf7ee] border-[#8c5828]'
                          : 'bg-[#f7f3e8] text-[#48443b] border-[#1d1813]/10 hover:bg-[#efe8d9]'
                      }`}
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex items-center gap-[7px] rounded-full border border-[#1d1813]/15 bg-[#fbf7ee]/90 backdrop-blur px-[13px] py-[7px] text-[12px] font-semibold text-[#48443b] shadow-[0_6px_18px_rgba(29,24,19,0.12)] hover:text-[#1d1813] hover:bg-[#fbf7ee] cursor-pointer transition-all"
      >
        <SlidersHorizontal className="w-[14px] h-[14px] text-[#8c5828]" />
        <span>Công cụ test [D]</span>
      </button>
    </div>
  );
}
