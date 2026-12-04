import { Link } from 'react-router-dom';
import { ArrowLeft, Check } from 'lucide-react';
import BrandLogo from '../../components/BrandLogo.jsx';

export default function Stage3ReviewHeader({ title, badge }) {
  return <header className="stage3-session-header" data-review-chrome="header">
    <Link to="/dashboard" className="stage3-library-pill"><ArrowLeft size={14} aria-hidden="true" />Thư viện đề</Link>
    <ol className="stage3-flow-stepper" aria-label="Các bước thực hiện">
      <li><Check size={13} aria-hidden="true" /><span>Nguồn đề</span></li>
      <li><Check size={13} aria-hidden="true" /><span>Tạo mã đề</span></li>
      <li aria-current="step"><span className="stage3-step-number">03</span><span>Duyệt và sử dụng</span></li>
    </ol>
    <BrandLogo size="sm" className="stage3-brand" />
    <h1 className="sr-only">{title || 'Đối chiếu và duyệt'}</h1>
    <span className="sr-only">{badge.label}</span>
  </header>;
}
