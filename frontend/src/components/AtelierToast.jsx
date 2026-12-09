import { Children, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  X,
} from 'lucide-react';
import '../styles/toast.css';

export const TOAST_DURATIONS_MS = {
  loading: null,
  success: 3500,
  info: 4500,
  warning: 6000,
  error: 7000,
  actionable: 10000,
};

export function resolveToastDuration({ tone = 'info', hasActions = false, duration } = {}) {
  if (duration !== undefined) return duration;
  if (tone === 'loading') return null;
  if (hasActions) return TOAST_DURATIONS_MS.actionable;
  return TOAST_DURATIONS_MS[tone] ?? TOAST_DURATIONS_MS.info;
}

function canScheduleToastTimer() {
  return (
    typeof window !== 'undefined' &&
    typeof window.HTMLElement === 'function' &&
    typeof window.getComputedStyle === 'function'
  );
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
}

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
  duration,
  resetKey,
  onDismiss,
  dismissible = true,
}) {
  const resolvedDuration = resolveToastDuration({
    tone,
    hasActions: Boolean(actions),
    duration,
  });
  const hasTimedDismiss = Number.isFinite(resolvedDuration) && resolvedDuration > 0;

  const [paused, setPaused] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const remainingRef = useRef(resolvedDuration);
  const startedAtRef = useRef(0);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    setDismissed(false);
    setExiting(false);
    setPaused(false);
    remainingRef.current = resolvedDuration;
  }, [tone, resolvedDuration, title, resetKey]);

  useEffect(() => {
    if (!canScheduleToastTimer() || !hasTimedDismiss || dismissed || exiting || paused) {
      return undefined;
    }
    const waitMs = Math.max(0, remainingRef.current ?? resolvedDuration);
    startedAtRef.current = performance.now();
    const timer = setTimeout(() => {
      remainingRef.current = 0;
      setExiting(true);
    }, waitMs);

    return () => {
      clearTimeout(timer);
      const elapsed = Math.max(0, performance.now() - startedAtRef.current);
      remainingRef.current = Math.max(0, waitMs - elapsed);
    };
  }, [hasTimedDismiss, resolvedDuration, dismissed, exiting, paused, resetKey]);

  useEffect(() => {
    if (!canScheduleToastTimer() || !exiting || dismissed) return undefined;
    const hideDelay = prefersReducedMotion() ? 0 : 180;
    const timer = setTimeout(() => {
      setDismissed(true);
      onDismissRef.current?.();
    }, hideDelay);
    return () => clearTimeout(timer);
  }, [exiting, dismissed]);

  if (dismissed) return null;

  const handleManualDismiss = () => {
    if (exiting || dismissed) return;
    remainingRef.current = 0;
    if (!canScheduleToastTimer() || prefersReducedMotion()) {
      setDismissed(true);
      onDismissRef.current?.();
      return;
    }
    setExiting(true);
  };

  const resolvedRole = role ?? (tone === 'error' ? 'alert' : 'status');
  const resolvedLive = ariaLive ?? (resolvedRole === 'alert' ? undefined : 'polite');
  const classes = [
    'atelier-toast',
    `atelier-toast--${tone}`,
    exiting ? 'is-exiting' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      id={id}
      role={resolvedRole}
      aria-live={resolvedLive}
      aria-hidden={ariaHidden}
      data-toast-duration={hasTimedDismiss ? resolvedDuration : undefined}
      className={classes}
      onMouseEnter={hasTimedDismiss ? () => setPaused(true) : undefined}
      onMouseLeave={hasTimedDismiss ? () => setPaused(false) : undefined}
      onFocus={hasTimedDismiss ? () => setPaused(true) : undefined}
      onBlur={
        hasTimedDismiss
          ? (event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) {
                setPaused(false);
              }
            }
          : undefined
      }
    >
      <span className="atelier-toast-icon" aria-hidden="true">
        {icon ?? <DefaultToastIcon tone={tone} />}
      </span>
      <div className="atelier-toast-body">
        {title && <p className="atelier-toast-title">{title}</p>}
        {children}
        {actions && <div className="atelier-toast-actions">{actions}</div>}
      </div>
      {dismissible && (
        <button
          type="button"
          className="atelier-toast-close"
          aria-label="Đóng thông báo"
          onClick={handleManualDismiss}
        >
          <X size={14} aria-hidden="true" />
        </button>
      )}
      {hasTimedDismiss && (
        <span
          key={`${tone}:${resolvedDuration}:${resetKey ?? ''}`}
          className={`atelier-toast-progress${paused ? ' is-paused' : ''}`}
          aria-hidden="true"
          style={{ '--toast-duration': `${resolvedDuration}ms` }}
        />
      )}
    </div>
  );
}
