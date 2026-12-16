import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Calendar, ChevronLeft, ChevronRight, Tag } from 'lucide-react';
import { SkeletonBlock, SkeletonRegion, SkeletonText } from '../../components/AtelierSkeleton.jsx';
import BankMiniPaperFan from './BankMiniPaperFan.jsx';
import BankBookshelf3dCanvas from './BankBookshelf3dCanvas.jsx';
import { resolveBinderAppearance, resolveInitialActiveIndex } from './bankShelfModel.js';

const SKELETON_LEFT_WINGS = [
  { width: 38, height: 208 },
  { width: 42, height: 220 },
  { width: 46, height: 232 },
  { width: 48, height: 242 },
];

const SKELETON_RIGHT_WINGS = [
  { width: 48, height: 242 },
  { width: 46, height: 232 },
  { width: 42, height: 220 },
  { width: 38, height: 208 },
];

/**
 * Seamless cream studio loading placeholder matching the 1-point perspective 3D bookshelf stage.
 */
export function BankBookshelfSkeleton() {
  return (
    <SkeletonRegion label="Đang tải Ngân hàng đề…" className="bank-shelf-layout">
      <div className="bank-shelf-band">
        <div className="bank-shelf-skeleton-studio" aria-hidden="true">
          <div className="bank-shelf-skeleton-wings">
            {SKELETON_LEFT_WINGS.map((slot, index) => (
              <SkeletonBlock
                key={`left-${index}`}
                width={slot.width}
                height={slot.height}
                radius={12}
                className="opacity-75"
              />
            ))}
          </div>

          <SkeletonBlock
            width={168}
            height={244}
            radius={12}
            className="bank-shelf-skeleton-hero"
          />

          <div className="bank-shelf-skeleton-wings">
            {SKELETON_RIGHT_WINGS.map((slot, index) => (
              <SkeletonBlock
                key={`right-${index}`}
                width={slot.width}
                height={slot.height}
                radius={12}
                className="opacity-75"
              />
            ))}
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[1160px] px-5 sm:px-8">
        <div className="atelier-sheet atelier-sheet--raised bank-spotlight">
          <div className="bank-spotlight-lead">
            <div className="flex items-center gap-3">
              <SkeletonBlock width={118} height={32} radius={999} />
            </div>
          </div>
          <div className="bank-spotlight-body">
            <SkeletonText lines={['72%', '45%']} height={18} gap={8} radius={12} />
          </div>
          <div className="bank-spotlight-action">
            <SkeletonBlock width={172} height={44} radius={999} />
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

/**
 * Seamless cream studio empty state centered directly on the paper background.
 */
export function BankBookshelfEmpty({ hasFilters = false, onClearFilters }) {
  return (
    <div className="bank-shelf-band" data-testid="bank-bookshelf-empty">
      <div className="bank-shelf-empty-studio">
        <div className="atelier-sheet atelier-sheet--raised bank-shelf-empty-card">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full border border-[var(--atelier-seam-medium)] bg-[var(--atelier-canvas-band)]">
            <BookOpen className="h-5 w-5 text-[var(--atelier-selection-accent)]" aria-hidden="true" />
          </div>
          <p role="status" className="mt-3 text-base font-semibold text-[var(--atelier-ink-strong)]">
            {hasFilters ? 'Không có bộ đề phù hợp.' : 'Chưa có bộ đề đã phê duyệt.'}
            {!hasFilters && (
              <>
                {' '}
                <Link
                  to="/dashboard"
                  className="font-bold text-[var(--atelier-ink-emphasis)] underline underline-offset-4 hover:text-[var(--atelier-ink-emphasis-hover)]"
                >
                  Về Tổng quan
                </Link>
              </>
            )}
          </p>
          {hasFilters && onClearFilters && (
            <div className="mt-3">
              <button
                type="button"
                onClick={onClearFilters}
                className="atelier-btn atelier-btn--secondary !min-h-[38px] !px-4 text-xs"
              >
                Xóa bộ lọc
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function BankDossierSpotlight({
  item,
  appearance,
  activeIndex,
  totalCount,
  onPrev,
  onNext,
  onOpenItem,
}) {
  if (!item) return null;

  return (
    <aside
      aria-label="Thông tin hồ sơ đang chọn"
      data-testid="bank-dossier-spotlight"
      data-spotlight-id={item.bank_item_id}
      data-binder-tone={appearance.tone}
      className="atelier-sheet atelier-sheet--raised bank-spotlight"
    >
      <div className="bank-spotlight-lead">
        <div className="flex items-center gap-2.5">
          <BankMiniPaperFan count={item.version_count} tone={appearance.tone} compact />
          <div>
            <p className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--atelier-ink-emphasis)]">
              Bộ đề đang chọn
            </p>
            <p className="font-mono text-sm font-extrabold tabular-nums text-[var(--atelier-ink-strong)]">
              {item.version_count} mã đề
            </p>
          </div>
        </div>
      </div>

      <div className="bank-spotlight-body">
        <h2 className="break-words [overflow-wrap:anywhere] text-[18px] font-extrabold leading-snug text-[var(--atelier-ink-strong)] sm:text-[19px]">
          {item.display_name}
        </h2>

        <div className="flex flex-wrap items-center gap-1.5">
          <time className="inline-flex items-center gap-1.5 font-mono text-xs font-medium tabular-nums text-[var(--atelier-ink-muted)]">
            <Calendar className="h-3.5 w-3.5 text-[var(--atelier-selection-accent)]" aria-hidden="true" />
            {new Date(item.created_at).toLocaleDateString('vi-VN')}
          </time>
          {item.metadata?.grade && (
            <span className="atelier-chip atelier-chip--neutral">Khối {item.metadata.grade}</span>
          )}
          {item.metadata?.school && (
            <span className="atelier-chip atelier-chip--neutral">{item.metadata.school}</span>
          )}
          {item.metadata?.exam_type && (
            <span className="atelier-chip atelier-chip--neutral">{item.metadata.exam_type}</span>
          )}
          {Array.isArray(item.tags) && item.tags.map((tag) => (
            <span key={tag} className="atelier-chip atelier-chip--primary !py-0.5 !text-[11px]">
              <Tag className="h-2.5 w-2.5 text-[var(--atelier-selection-accent)]" aria-hidden="true" />
              {tag}
            </span>
          ))}
        </div>
      </div>

      <div className="bank-spotlight-action">
        {totalCount > 1 && (
          <div className="bank-shelf-nav-group" role="group" aria-label="Chuyển bộ đề trên kệ 3D">
            <button
              type="button"
              data-testid="bank-shelf-prev"
              aria-label="Bộ đề trước"
              title="Bộ đề trước"
              onClick={onPrev}
              className="bank-shelf-nav-btn"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="bank-shelf-nav-count">
              {activeIndex + 1}/{totalCount}
            </span>
            <button
              type="button"
              data-testid="bank-shelf-next"
              aria-label="Bộ đề tiếp theo"
              title="Bộ đề tiếp theo"
              onClick={onNext}
              className="bank-shelf-nav-btn"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        <button
          type="button"
          data-testid="bank-spotlight-open-btn"
          onClick={() => onOpenItem(item.bank_item_id)}
          className="atelier-btn atelier-btn--structural w-full sm:w-auto"
        >
          <span>Mở chi tiết bộ đề</span>
          <ArrowRight className="atelier-btn-arrow h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}

/**
 * Full-bleed eye-level 1-point perspective 3D Canvas Bookshelf paired with Dossier Spotlight & Index Strip.
 */
export default function BankBookshelf({
  items = [],
  onOpenItem,
  hasPrevPage = false,
  hasNextPage = false,
  onPrevPage,
  onNextPage,
}) {
  const heroRectRef = useRef(null);
  const [selectedId, setSelectedId] = useState(
    () => items[resolveInitialActiveIndex(items)]?.bank_item_id ?? null,
  );

  function openActiveItem(bankItemId, explicitRect = null) {
    if (!bankItemId) return;
    const originRect = explicitRect ?? heroRectRef.current?.() ?? null;
    onOpenItem?.(bankItemId, originRect);
  }

  const defaultIndex = resolveInitialActiveIndex(items);
  const foundIndex = items.findIndex((entry) => entry.bank_item_id === selectedId);
  const activeIndex = foundIndex >= 0 ? foundIndex : defaultIndex;
  const activeItem = items[activeIndex] ?? null;
  const activeId = activeItem?.bank_item_id ?? null;

  const appearances = items.map((item, index) => ({
    item,
    appearance: resolveBinderAppearance(item, index),
  }));
  const activeEntry = appearances[activeIndex] ?? null;

  function stepBy(delta) {
    if (items.length === 0) return;
    const nextIndex = (activeIndex + delta + items.length) % items.length;
    const targetItem = items[nextIndex];
    if (targetItem) setSelectedId(targetItem.bank_item_id);
  }

  function handleStageKeyDown(event) {
    if (items.length === 0) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      stepBy(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      stepBy(1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setSelectedId(items[0].bank_item_id);
    } else if (event.key === 'End') {
      event.preventDefault();
      setSelectedId(items[items.length - 1].bank_item_id);
    } else if (event.key === 'Enter' && event.target === event.currentTarget && activeId) {
      event.preventDefault();
      openActiveItem(activeId);
    }
  }

  return (
    <div className="bank-shelf-layout" data-testid="bank-bookshelf">
      <div
        className="bank-shelf-band"
        role="region"
        tabIndex={0}
        aria-label="Kệ hồ sơ 3D — dùng phím mũi tên trái phải để xoay, Enter để mở bộ đề"
        onKeyDown={handleStageKeyDown}
      >
        <BankBookshelf3dCanvas
          items={items}
          activeId={activeId}
          onSelectId={setSelectedId}
          onOpenItem={openActiveItem}
          heroRectRef={heroRectRef}
          hasPrevPage={hasPrevPage}
          hasNextPage={hasNextPage}
          onPrevPage={onPrevPage}
          onNextPage={onNextPage}
        />
      </div>

      <div className="mx-auto w-full max-w-[1160px] px-5 sm:px-8">
        {activeEntry && (
          <BankDossierSpotlight
            item={activeEntry.item}
            appearance={activeEntry.appearance}
            activeIndex={activeIndex}
            totalCount={items.length}
            onPrev={() => stepBy(-1)}
            onNext={() => stepBy(1)}
            onOpenItem={(id) => openActiveItem(id)}
          />
        )}
      </div>
    </div>
  );
}
