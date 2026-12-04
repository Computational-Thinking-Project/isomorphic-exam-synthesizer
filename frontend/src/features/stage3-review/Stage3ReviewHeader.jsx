import { Link } from 'react-router-dom';
import { ArrowLeft, Check } from 'lucide-react';
import BrandLogo from '../../components/BrandLogo.jsx';

export default function Stage3ReviewHeader({ title, badge }) {
  return <header className="stage3-session-header" data-review-chrome="header">
    <Link to="/dashboard" className="stage3-library-pill"><ArrowLeft size={14} aria-hidden="true" />Thư viện đề</Link>
    <ol className="stage3-flow-stepper" aria-label="Tiến trình tạo đề">
      <li className="stage3-step-completed"><span className="stage3-step-check" aria-hidden="true"><Check size={12} strokeWidth={2.5} /></span><span className="sr-only">01 </span><span>Chuẩn bị đề gốc</span></li>
      <li className="stage3-step-completed"><span className="stage3-step-check" aria-hidden="true"><Check size={12} strokeWidth={2.5} /></span><span className="sr-only">02 </span><span>Cấu hình và tạo mã</span></li>
      <li aria-current="step"><span className="stage3-step-pill"><span className="stage3-step-pill-num">03</span><span>Duyệt và sử dụng</span></span></li>
    </ol>
    <BrandLogo size="sm" className="stage3-brand" />
    <h1 className="sr-only">{title || 'Đối chiếu và duyệt'}</h1>
    <span className="sr-only">{badge.label}</span>
  </header>;
}
