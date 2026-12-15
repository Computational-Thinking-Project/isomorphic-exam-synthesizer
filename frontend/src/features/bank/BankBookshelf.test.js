import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import React, { act, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { ensureDomEnvironment } from '../../test-support/domHarness.js';
import {
  BANK_BINDER_TONES,
  BANK_SHELF_PAGE_SIZE,
  clampFanSheetCount,
  resolveBinderAppearance,
  resolveInitialActiveIndex,
  summarizeActiveFilters,
} from './bankShelfModel.js';

ensureDomEnvironment();
register('../../test-loader.mjs', import.meta.url);

const {
  default: BankBookshelf,
  BankBookshelfSkeleton,
  BankBookshelfEmpty,
} = await import('./BankBookshelf.jsx');

function makeItems(count) {
  return Array.from({ length: count }, (_, index) => ({
    bank_item_id: `10000000-0000-4000-8000-0000000000${String(index + 1).padStart(2, '0')}`,
    display_name: `Bộ đề số ${index + 1}`,
    version_count: (index % 4) + 1,
    created_at: '2026-12-01T00:00:00Z',
    metadata: {
      grade: 10 + (index % 3),
      school: `THPT Số ${index + 1}`,
      exam_type: 'Giữa kỳ',
    },
    tags: index === 1 ? ['Ôn tập', 'Đại số'] : [],
  }));
}

async function renderNode(element) {
  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(
      React.createElement(
        StrictMode,
        null,
        React.createElement(MemoryRouter, null, element),
      ),
    );
  });
  return {
    container,
    close: () => act(async () => root.unmount()),
  };
}

test('BANK_SHELF_PAGE_SIZE is 9 and binder palette excludes Cobalt', () => {
  assert.equal(BANK_SHELF_PAGE_SIZE, 9);
  assert.equal(BANK_BINDER_TONES.includes('cobalt'), false);
  assert.equal(BANK_BINDER_TONES.length, 8);
});

test('resolveBinderAppearance is deterministic across indices and monotonic in width and flexGrow', () => {
  const item = {
    bank_item_id: '10000000-0000-4000-8000-000000000001',
    display_name: '  Đề   giữa kỳ Toán 12  ',
    version_count: 3,
    metadata: { grade: 12, exam_type: 'Giữa kỳ' },
  };

  const first = resolveBinderAppearance(item, 0);
  const shifted = resolveBinderAppearance(item, 5);
  assert.deepEqual(first, shifted);
  assert.ok(BANK_BINDER_TONES.includes(first.tone));
  assert.equal(first.spineBadge, 'K12');
  assert.equal(first.spineTitle, 'Đề giữa kỳ Toán 12');
  assert.ok(first.heightPct >= 82 && first.heightPct <= 93);

  const widths = [1, 2, 3, 4, 5, 8].map((count) => resolveBinderAppearance({ ...item, version_count: count }).widthPx);
  const grows = [1, 2, 3, 4, 5, 8].map((count) => resolveBinderAppearance({ ...item, version_count: count }).flexGrow);
  assert.deepEqual(widths, [38, 42, 46, 51, 56, 56]);
  assert.deepEqual(grows, [1.0, 1.08, 1.16, 1.24, 1.32, 1.32]);
});

test('resolveInitialActiveIndex picks optical center without fake books', () => {
  assert.equal(resolveInitialActiveIndex([]), 0);
  assert.equal(resolveInitialActiveIndex(makeItems(1)), 0);
  assert.equal(resolveInitialActiveIndex(makeItems(2)), 0);
  assert.equal(resolveInitialActiveIndex(makeItems(4)), 1);
  assert.equal(resolveInitialActiveIndex(makeItems(7)), 3);
  assert.equal(resolveInitialActiveIndex(makeItems(9)), 4);
});

test('resolveBinderAppearance falls back cleanly for exam_type and empty metadata', () => {
  const withExamType = resolveBinderAppearance({
    bank_item_id: '10000000-0000-4000-8000-000000000002',
    display_name: 'Kiểm tra 45 phút',
    version_count: 1,
    metadata: { exam_type: 'Kiểm tra 45 phút' },
  });
  assert.equal(withExamType.spineBadge, '45P');

  const noMeta = resolveBinderAppearance({
    bank_item_id: '10000000-0000-4000-8000-000000000003',
    display_name: 'Đề tổng hợp',
    version_count: 1,
    metadata: {},
  });
  assert.equal(noMeta.spineBadge, 'ĐỀ');
});

test('clampFanSheetCount clamps counts into 0..5', () => {
  assert.equal(clampFanSheetCount(-2), 0);
  assert.equal(clampFanSheetCount(0), 0);
  assert.equal(clampFanSheetCount(1), 1);
  assert.equal(clampFanSheetCount(4), 4);
  assert.equal(clampFanSheetCount(9), 5);
});

test('summarizeActiveFilters produces clean Vietnamese chips without middle dot', () => {
  const chips = summarizeActiveFilters({
    q: 'Hàm số',
    generation_mode: 'shuffle_only',
    grade: '12',
    duration_minutes: '45',
    tags: ['Đề, HSG', 'Ôn tập'],
  });
  assert.deepEqual(chips, [
    { key: 'q', label: 'Từ khóa: Hàm số' },
    { key: 'generation_mode', label: 'Chế độ: Chỉ xáo trộn' },
    { key: 'grade', label: 'Khối 12' },
    { key: 'duration_minutes', label: '45 phút' },
    { key: 'tags', label: 'Thẻ: Đề, HSG, Ôn tập' },
  ]);
  for (const chip of chips) {
    assert.equal(chip.label.includes('\u00B7'), false);
  }
});

test('BankBookshelf renders 1, 4, 7, and 9 real books on 3D studio stage with no cabinet dividers or bookends', async () => {
  for (const count of [1, 4, 7, 9]) {
    const items = makeItems(count);
    const view = await renderNode(
      React.createElement(BankBookshelf, { items, onOpenItem: () => {} }),
    );
    try {
      const stage = view.container.querySelector('[data-testid="bank-shelf-3d-stage"]');
      assert.ok(stage);
      assert.equal(stage.getAttribute('data-book-count'), String(count));
      const expectedId = items[resolveInitialActiveIndex(items)].bank_item_id;
      assert.equal(stage.getAttribute('data-active-bank-id'), expectedId);
      assert.equal(view.container.querySelectorAll('.bank-shelf-divider').length, 0);
      assert.equal(view.container.querySelectorAll('.bank-shelf-bookend').length, 0);

      const prevBtn = view.container.querySelector('[data-testid="bank-shelf-prev"]');
      const nextBtn = view.container.querySelector('[data-testid="bank-shelf-next"]');
      if (count > 1) {
        assert.ok(prevBtn);
        assert.ok(nextBtn);
      } else {
        assert.equal(prevBtn, null);
        assert.equal(nextBtn, null);
      }
    } finally {
      await view.close();
    }
  }
});

test('BankBookshelf syncs spotlight via step buttons and keyboard arrows without duplicate index strip', async () => {
  const items = makeItems(3);
  const opened = [];
  const view = await renderNode(
    React.createElement(BankBookshelf, { items, onOpenItem: (id) => opened.push(id) }),
  );
  try {
    const spotlight = () => view.container.querySelector('[data-testid="bank-dossier-spotlight"]');
    const stage = () => view.container.querySelector('[data-testid="bank-shelf-3d-stage"]');
    const band = view.container.querySelector('.bank-shelf-band');

    // Duplicate index strip and repeated approval seal are removed from shelf mode
    assert.equal(view.container.querySelector('[data-testid="bank-shelf-index"]'), null);
    assert.equal(view.container.querySelector('[data-testid="s07-approval-seal"]'), null);
    assert.match(spotlight().textContent, /Bộ đề đang chọn/);

    // Optical center for 3 items is index 1
    assert.equal(spotlight().getAttribute('data-spotlight-id'), items[1].bank_item_id);
    assert.equal(stage().getAttribute('data-active-bank-id'), items[1].bank_item_id);

    // Step next -> items[2], prev -> items[1]
    await act(async () => {
      view.container.querySelector('[data-testid="bank-shelf-next"]')
        .dispatchEvent({ type: 'click', bubbles: true, button: 0 });
    });
    assert.equal(spotlight().getAttribute('data-spotlight-id'), items[2].bank_item_id);

    await act(async () => {
      view.container.querySelector('[data-testid="bank-shelf-prev"]')
        .dispatchEvent({ type: 'click', bubbles: true, button: 0 });
    });
    assert.equal(spotlight().getAttribute('data-spotlight-id'), items[1].bank_item_id);

    // Keyboard navigation on .bank-shelf-band
    await act(async () => {
      band.dispatchEvent({ type: 'keydown', key: 'ArrowLeft', bubbles: true, preventDefault() {} });
    });
    assert.equal(spotlight().getAttribute('data-spotlight-id'), items[0].bank_item_id);

    await act(async () => {
      band.dispatchEvent({ type: 'keydown', key: 'End', bubbles: true, preventDefault() {} });
    });
    assert.equal(spotlight().getAttribute('data-spotlight-id'), items[2].bank_item_id);

    await act(async () => {
      band.dispatchEvent({ type: 'keydown', key: 'Home', bubbles: true, preventDefault() {} });
    });
    assert.equal(spotlight().getAttribute('data-spotlight-id'), items[0].bank_item_id);
    assert.equal(opened.length, 0);

    // Enter on band opens active item (items[0]), then step next to items[1] and click spotlight CTA
    await act(async () => {
      band.dispatchEvent({ type: 'keydown', key: 'Enter', bubbles: true, preventDefault() {} });
    });
    await act(async () => {
      band.dispatchEvent({ type: 'keydown', key: 'ArrowRight', bubbles: true, preventDefault() {} });
    });
    await act(async () => {
      view.container.querySelector('[data-testid="bank-spotlight-open-btn"]')
        .dispatchEvent({ type: 'click', bubbles: true, button: 0 });
    });

    assert.deepEqual(opened, [
      items[0].bank_item_id,
      items[1].bank_item_id,
    ]);
  } finally {
    await view.close();
  }
});

test('BankBookshelfSkeleton and BankBookshelfEmpty render cream studio placeholders cleanly', async () => {
  const skeleton = await renderNode(React.createElement(BankBookshelfSkeleton));
  try {
    assert.match(skeleton.container.querySelector('[role="status"]')?.textContent ?? '', /Đang tải Ngân hàng đề/);
    assert.ok(skeleton.container.querySelector('.bank-shelf-skeleton-studio'));
    assert.ok(skeleton.container.querySelector('.bank-shelf-skeleton-hero'));
    assert.equal(skeleton.container.querySelectorAll('.bank-binder-skeleton-slot').length, 0);
    assert.equal(skeleton.container.querySelectorAll('.bank-shelf-divider').length, 0);
  } finally {
    await skeleton.close();
  }

  const emptyUnfiltered = await renderNode(React.createElement(BankBookshelfEmpty, { hasFilters: false }));
  try {
    assert.ok(emptyUnfiltered.container.querySelector('.bank-shelf-empty-studio'));
    assert.match(emptyUnfiltered.container.querySelector('[role="status"]')?.textContent ?? '', /Chưa có bộ đề đã phê duyệt/);
    assert.ok(emptyUnfiltered.container.querySelector('a[href="/dashboard"]'));
  } finally {
    await emptyUnfiltered.close();
  }

  let cleared = false;
  const emptyFiltered = await renderNode(
    React.createElement(BankBookshelfEmpty, { hasFilters: true, onClearFilters: () => { cleared = true; } }),
  );
  try {
    assert.match(emptyFiltered.container.querySelector('[role="status"]')?.textContent ?? '', /Không có bộ đề phù hợp/);
    const clearBtn = emptyFiltered.container.querySelectorAll('button').find((node) => node.textContent === 'Xóa bộ lọc');
    assert.ok(clearBtn);
    await act(async () => clearBtn.dispatchEvent({ type: 'click', bubbles: true, button: 0 }));
    assert.equal(cleared, true);
  } finally {
    await emptyFiltered.close();
  }
});
