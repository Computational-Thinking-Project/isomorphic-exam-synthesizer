import { ChevronLeft, ChevronRight } from 'lucide-react';
import { buildPaginationTokens } from '../features/dashboard/dashboardPagination.js';
import '../styles/library.css';

/**
 * Shared pager for the Overview, Exam bank and Grading lists:
 * Trước · numbered round page buttons · Sau, then "Trang x / y · Tổng n <unit>".
 * Renders nothing when everything fits on one page.
 */
export default function ListPagination({ page, totalPages, total, unit, label, onPageChange }) {
  if (!(totalPages > 1)) return null;
  const tokens = buildPaginationTokens(page, totalPages);
  return (
    <nav aria-label={label} className="library-pagination">
      <button
        type="button"
        className="library-pagination-nav"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        <ChevronLeft size={16} aria-hidden="true" /><span>Trước</span>
      </button>
      <div className="library-pagination-pages" role="group" aria-label="Chọn trang">
        {tokens.map((token) => (
          token.type === 'ellipsis' ? (
            <span key={token.key} aria-hidden="true" className="library-pagination-ellipsis">…</span>
          ) : (
            <button
              key={token.page}
              type="button"
              aria-label={`Trang ${token.page}`}
              aria-current={token.page === page ? 'page' : undefined}
              className={`library-pagination-page${token.page === page ? ' is-active' : ''}`}
              onClick={() => {
                if (token.page !== page) onPageChange(token.page);
              }}
            >
              {token.page}
            </button>
          )
        ))}
      </div>
      <button
        type="button"
        className="library-pagination-nav"
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
      >
        <span>Sau</span><ChevronRight size={16} aria-hidden="true" />
      </button>
      <p role="status" className="library-pagination-status">
        {`Trang ${page} / ${totalPages}`}
        {unit && <span>{`Tổng ${total} ${unit}`}</span>}
      </p>
    </nav>
  );
}
