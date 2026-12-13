import { Link, useOutletContext } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { AtelierToast, AtelierToastStack } from '../../components/AtelierToast.jsx';
import { useAuthStore } from '../auth/authStore.js';
import EntryStory from './EntryStory.jsx';
import { ENTRY_CTA_COPY } from './entryCtaCopy.js';

const WORKFLOW_STEPS = [
  'Nhập đề gốc',
  'Tạo mã đề',
  'Kiểm duyệt',
  'Xuất bộ đề',
];

export default function S00Hero({ restoring = false }) {
  const entry = useOutletContext();
  const authenticated = useAuthStore((state) => state.status === 'authenticated' && Boolean(state.user));
  const target = authenticated ? '/dashboard' : '/login';
  const handleCtaClick = (event) => {
    if (authenticated) entry?.prepareHeroLibraryArrival?.(event);
    else entry?.prepareNavigation?.(event, '/login');
  };

  return restoring ? (
    <AtelierToastStack>
      <AtelierToast tone="loading" className="entry-restoring">
        <p>Đang khôi phục phiên đăng nhập…</p>
      </AtelierToast>
    </AtelierToastStack>
  ) : (
    <div className="entry-copy">
      <EntryStory />
      <div className="entry-bottom-group">
        <ol className="entry-workflow-steps" aria-label="Quy trình hoạt động">
          {WORKFLOW_STEPS.map((label, index) => (
            <li key={label} className="entry-workflow-item">
              <span className="entry-workflow-step">
                <span className="entry-workflow-index" aria-hidden="true">{index + 1}</span>
                <span>{label}</span>
              </span>
              {index < WORKFLOW_STEPS.length - 1 && (
                <ArrowRight className="entry-workflow-arrow" size={12} strokeWidth={2} aria-hidden="true" />
              )}
            </li>
          ))}
        </ol>
        <div className="entry-actions">
          <Link to={target} className="entry-cta" data-entry-cta="" onClick={handleCtaClick}>
            <span>{authenticated ? ENTRY_CTA_COPY.landingToLibrary : ENTRY_CTA_COPY.landingToLogin}</span>
            <ArrowRight size={20} strokeWidth={1.8} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );
}
