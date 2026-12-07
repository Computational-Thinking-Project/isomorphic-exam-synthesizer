import { Children } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  X,
} from 'lucide-react';
import '../styles/toast.css';

function DefaultToastIcon({ tone }) {
  if (tone === 'loading') {
    return <Loader2 size={16} className="atelier-toast-spin" aria-hidden="true" />;
  }
  if (tone === 'error') {
    return <AlertCircle size={16} aria-hidden="true" />;
  }
  if (tone === 'warning') {
    return <AlertTriangle size={16} aria-hidden="true" />;
  }
  if (tone === 'success') {
    return <CheckCircle2 size={16} aria-hidden="true" />;
  }
  return <Info size={16} aria-hidden="true" />;
}

export function AtelierToastStack({ children, className = '' }) {
  const validChildren = Children.toArray(children).filter(Boolean);
  if (validChildren.length === 0) return null;

  return (
    <div
      className={className ? `atelier-toast-stack ${className}` : 'atelier-toast-stack'}
      data-atelier-toast-stack=""
    >
      {validChildren}
    </div>
  );
}

export function AtelierToast({
  tone = 'info',
  role,
  ariaLive,
  ariaHidden,
  id,
  title,
  icon,
  actions,
  children,
  className = '',
  onDismiss,
}) {
  const resolvedRole = role ?? (tone === 'error' ? 'alert' : 'status');
  const resolvedLive = ariaLive ?? (resolvedRole === 'alert' ? undefined : 'polite');
  const classes = ['atelier-toast', `atelier-toast--${tone}`, className].filter(Boolean).join(' ');

  return (
    <div
      id={id}
      role={resolvedRole}
      aria-live={resolvedLive}
      aria-hidden={ariaHidden}
      className={classes}
    >
      <span className="atelier-toast-icon" aria-hidden="true">
        {icon ?? <DefaultToastIcon tone={tone} />}
      </span>
      <div className="atelier-toast-body">
        {title && <p className="atelier-toast-title">{title}</p>}
        {children}
        {actions && <div className="atelier-toast-actions">{actions}</div>}
      </div>
      {onDismiss && (
        <button
          type="button"
          className="atelier-toast-dismiss"
          aria-label="Đóng thông báo"
          onClick={onDismiss}
        >
          <X size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
