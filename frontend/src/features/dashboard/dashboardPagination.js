import { useEffect, useState } from 'react';
import { LIST_PAGE_SIZE } from '../../services/listPageSize.js';

export const DASHBOARD_PAGE_SIZE_DESKTOP = LIST_PAGE_SIZE;
export const DASHBOARD_PAGE_SIZE_TABLET = LIST_PAGE_SIZE;
export const DASHBOARD_PAGE_SIZE_MOBILE = LIST_PAGE_SIZE;

const TABLET_MEDIA_QUERY = '(min-width: 768px) and (max-width: 1023.98px)';

/**
 * Determine fixed S02 card count per page from viewport width:
 * every width shows LIST_PAGE_SIZE cards (3).
 */
export function resolveDashboardPageSize(width) {
  if (typeof width === 'number' && Number.isFinite(width) && width >= 768 && width < 1024) {
    return DASHBOARD_PAGE_SIZE_TABLET;
  }
  return DASHBOARD_PAGE_SIZE_DESKTOP;
}

function readCurrentPageSize() {
  if (typeof window === 'undefined') return DASHBOARD_PAGE_SIZE_DESKTOP;
  if (typeof window.matchMedia === 'function') {
    const query = window.matchMedia(TABLET_MEDIA_QUERY);
    if (query && typeof query.matches === 'boolean') {
      return query.matches ? DASHBOARD_PAGE_SIZE_TABLET : DASHBOARD_PAGE_SIZE_DESKTOP;
    }
  }
  if (typeof window.innerWidth === 'number' && window.innerWidth > 0) {
    return resolveDashboardPageSize(window.innerWidth);
  }
  return DASHBOARD_PAGE_SIZE_DESKTOP;
}

export function useDashboardPageSize() {
  const [pageSize, setPageSize] = useState(readCurrentPageSize);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const syncPageSize = () => {
      const next = readCurrentPageSize();
      setPageSize((prev) => (prev === next ? prev : next));
    };

    syncPageSize();

    const mediaQuery = typeof window.matchMedia === 'function'
      ? window.matchMedia(TABLET_MEDIA_QUERY)
      : null;

    if (mediaQuery?.addEventListener) {
      mediaQuery.addEventListener('change', syncPageSize);
    } else if (mediaQuery?.addListener) {
      mediaQuery.addListener(syncPageSize);
    }
    window.addEventListener?.('resize', syncPageSize);

    return () => {
      if (mediaQuery?.removeEventListener) {
        mediaQuery.removeEventListener('change', syncPageSize);
      } else if (mediaQuery?.removeListener) {
        mediaQuery.removeListener(syncPageSize);
      }
      window.removeEventListener?.('resize', syncPageSize);
    };
  }, []);

  return pageSize;
}

/**
 * Build compact page tokens (`{ type: 'page', page }` | `{ type: 'ellipsis', key }`).
 */
export function buildPaginationTokens(currentPage, totalPages) {
  const safeTotal = Math.max(1, Number.isFinite(totalPages) ? Math.floor(totalPages) : 1);
  const safeCurrent = Math.min(safeTotal, Math.max(1, Number.isFinite(currentPage) ? Math.floor(currentPage) : 1));

  if (safeTotal <= 7) {
    return Array.from({ length: safeTotal }, (_, index) => ({
      type: 'page',
      page: index + 1,
    }));
  }

  let left = Math.max(2, safeCurrent - 1);
  let right = Math.min(safeTotal - 1, safeCurrent + 1);

  if (left === 3) left = 2;
  if (right === safeTotal - 2) right = safeTotal - 1;

  const tokens = [{ type: 'page', page: 1 }];
  if (left > 2) {
    tokens.push({ type: 'ellipsis', key: 'ellipsis-start' });
  }
  for (let p = left; p <= right; p += 1) {
    tokens.push({ type: 'page', page: p });
  }
  if (right < safeTotal - 1) {
    tokens.push({ type: 'ellipsis', key: 'ellipsis-end' });
  }
  tokens.push({ type: 'page', page: safeTotal });
  return tokens;
}
