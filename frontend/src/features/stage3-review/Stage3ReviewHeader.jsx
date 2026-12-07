import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import ExamFlowStepper from '../../components/ExamFlowStepper.jsx';

export default function Stage3ReviewHeader({ title, badge, generatingInBackground = false }) {
  return (
    <header className="stage3-session-header" data-review-chrome="header">
      <Link to="/dashboard" className="stage3-library-pill">
        <ArrowLeft size={14} aria-hidden="true" />
        Tổng quan
      </Link>
      <ExamFlowStepper currentStep={3} generatingInBackground={generatingInBackground} />
      <h1 className="sr-only">{title || 'Đối chiếu và duyệt'}</h1>
      <span className="sr-only">{badge.label}</span>
    </header>
  );
}
