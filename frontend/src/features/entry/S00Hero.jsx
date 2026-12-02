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
      <div>
        <Link to="/login" className="entry-cta" data-entry-cta="" onClick={(event) => entry?.prepareNavigation?.(event, '/login')}>
          <span>Bắt đầu ‘mirroring’ nào!</span>
          <ArrowRight size={20} strokeWidth={1.8} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
