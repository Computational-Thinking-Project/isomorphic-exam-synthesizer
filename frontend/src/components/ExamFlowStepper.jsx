import { Check } from 'lucide-react';
import './examFlowStepper.css';

export const EXAM_FLOW_STEPS = [
  { step: 1, number: '01', label: 'Nhập đề gốc' },
  { step: 2, number: '02', label: 'Cấu hình và sinh đề' },
  { step: 3, number: '03', label: 'Kiểm duyệt' },
  { step: 4, number: '04', label: 'Rà soát và phê duyệt' },
];

export default function ExamFlowStepper({
  currentStep,
  generatingInBackground = false,
  className = '',
  onStepSelect,
  selectableSteps = [],
}) {
  return (
    <ol
      className={className ? `exam-flow-stepper ${className}` : 'exam-flow-stepper'}
      aria-label="Tiến trình tạo đề"
    >
      {EXAM_FLOW_STEPS.map(({ step, number, label }) => {
        const isCurrent = step === currentStep;
        const isProcessing = step === 2 && currentStep === 3 && generatingInBackground;
        const isCompleted = step < currentStep && !isProcessing;

        if (isCurrent) {
          return (
            <li key={step} className="exam-flow-step is-current" aria-current="step">
              <span className="exam-flow-pill">
                <span className="exam-flow-pill-num">{number}</span>
                <span>{label}</span>
              </span>
            </li>
          );
        }

        if (isProcessing) {
          return (
            <li key={step} className="exam-flow-step is-processing">
              <span className="exam-flow-processing-num">{number}</span>
              <span>{label}</span>
              <span className="sr-only"> (đang sinh song song)</span>
            </li>
          );
        }

        if (isCompleted) {
          const content = (
            <>
              <span className="exam-flow-check" aria-hidden="true">
                <Check size={12} strokeWidth={2.5} />
              </span>
              <span className="sr-only">{number} </span>
              <span>{label}</span>
            </>
          );
          const selectable = typeof onStepSelect === 'function' && selectableSteps.includes(step);
          return (
            <li key={step} className="exam-flow-step is-completed">
              {selectable ? (
                <button
                  type="button"
                  className="exam-flow-step-button"
                  data-testid={`exam-flow-step-${step}`}
                  title={`Quay lại bước ${label}`}
                  onClick={() => onStepSelect(step)}
                >
                  {content}
                </button>
              ) : content}
            </li>
          );
        }

        return (
          <li key={step} className="exam-flow-step is-upcoming">
            <span className="exam-flow-upcoming-num">{number}</span>
            <span>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
