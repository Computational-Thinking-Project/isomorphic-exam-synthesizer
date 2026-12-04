import { Link, useOutletContext } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import EntryStory from './EntryStory.jsx';

export default function S00Hero({ restoring = false }) {
  const entry = useOutletContext();
  return restoring ? (
    <p role="status" className="entry-restoring">Đang khôi phục phiên đăng nhập…</p>
  ) : (
    <div className="entry-copy">
      <EntryStory />
      <p>Nhập đề gốc, cấu hình và sinh đề, kiểm duyệt, rồi rà soát và phê duyệt. Giáo viên kiểm tra nội dung và đáp án trước khi sử dụng.</p>
      <div>
        <Link to="/login" className="entry-cta" data-entry-cta="" onClick={(event) => entry?.prepareNavigation?.(event, '/login')}>
          <span>Đăng nhập</span>
          <ArrowRight size={20} strokeWidth={1.8} aria-hidden="true" />
        </Link>
        <Link to="/help" className="text-highlight underline">Trợ giúp</Link>
      </div>
    </div>
  );
}
