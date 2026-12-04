import { Link } from 'react-router-dom';
import { ArrowLeft, Check } from 'lucide-react';
import BrandLogo from '../../components/BrandLogo.jsx';

export default function Stage3ReviewHeader({ title, badge }) {
  return <header className="stage3-session-header" data-review-chrome="header">
    <Link to="/dashboard" className="stage3-library-pill"><ArrowLeft size={14} aria-hidden="true" />Tổng quan</Link>
    <ol className="stage3-flow-stepper" aria-label="Tiến trình tạo đề">
      <li className="stage3-step-completed"><span className="stage3-step-check" aria-hidden="true"><Check size={12} strokeWidth={2.5} /></span><span>Nhập đề gốc</span></li>
      <li className="stage3-step-completed"><span className="stage3-step-check" aria-hidden="true"><Check size={12} strokeWidth={2.5} /></span><span>Cấu hình và sinh đề</span></li>
      <li aria-current="step"><span className="stage3-step-pill"><span className="stage3-step-pill-num">3/4</span><span>Kiểm duyệt</span></span></li>
      <li>Rà soát và phê duyệt</li>
    </ol>
    <BrandLogo size="sm" className="stage3-brand" />
    <h1 className="sr-only">{title || 'Đối chiếu và duyệt'}</h1>
    <span className="sr-only">{badge.label}</span>
  </header>;
}
