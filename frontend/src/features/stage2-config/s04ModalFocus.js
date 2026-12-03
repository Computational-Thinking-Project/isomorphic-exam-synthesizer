function isControlFocusable(node) {
  if (!node || node.disabled) return false;
  if (typeof node.getAttribute === 'function') {
    const disabledAttr = node.getAttribute('disabled');
    if (disabledAttr !== null && disabledAttr !== false) return false;
    const ariaDisabled = node.getAttribute('aria-disabled');
    if (ariaDisabled === 'true') return false;
    const tabindex = node.getAttribute('tabindex');
    if (tabindex === '-1') return false;
  }
  return typeof node.focus === 'function';
}

function getFocusableControls(dialog) {
  if (!dialog || typeof dialog.querySelectorAll !== 'function') return [];
  const raw = Array.from(dialog.querySelectorAll('button, input, a[href], [tabindex]'));
  return raw.filter(isControlFocusable);
}

function isInsideInert(node) {
  return typeof node?.closest === 'function' ? Boolean(node.closest('[inert]')) : false;
}

export function containS04Dialog(dialog, initialFocus, restoreTarget, onCancel, doc = typeof document !== 'undefined' ? document : null) {
  if (!dialog || !doc) return () => {};

  const backdrop = dialog.parentElement || dialog;
  const bodyChildren = doc.body?.children ? Array.from(doc.body.children) : [];
  const siblings = bodyChildren.filter(
    (node) => node !== backdrop && (typeof node.contains !== 'function' || !node.contains(backdrop))
  );
  const saved = siblings.map((node) => [node, node.inert]);
  const prevOverflow = doc.body?.style ? doc.body.style.overflow : undefined;

  saved.forEach(([node]) => {
    node.inert = true;
  });
  if (doc.body?.style) {
    doc.body.style.overflow = 'hidden';
  }

  const focusFirst = () => {
    const controls = getFocusableControls(dialog);
    const target = initialFocus || controls[0] || dialog;
    target?.focus?.({ preventScroll: true });
  };

  const keydown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation?.();
      onCancel?.();
      return;
    }
    if (event.key !== 'Tab') return;

    const nodes = getFocusableControls(dialog);
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (!first) {
      event.preventDefault();
      dialog.focus?.();
      return;
    }

    const active = doc.activeElement;
    const containsActive = typeof dialog.contains === 'function' ? dialog.contains(active) : true;
    if (event.shiftKey && (active === first || !containsActive)) {
      event.preventDefault();
      last.focus?.();
    } else if (!event.shiftKey && (active === last || !containsActive)) {
      event.preventDefault();
      first.focus?.();
    }
  };

  const focusin = (event) => {
    if (typeof dialog.contains === 'function' && !dialog.contains(event.target)) {
      focusFirst();
    }
  };

  doc.addEventListener?.('keydown', keydown, true);
  doc.addEventListener?.('focusin', focusin);
  focusFirst();

  return () => {
    doc.removeEventListener?.('keydown', keydown, true);
    doc.removeEventListener?.('focusin', focusin);
    saved.forEach(([node, inert]) => {
      node.inert = inert;
    });
    if (doc.body?.style && prevOverflow !== undefined) {
      doc.body.style.overflow = prevOverflow;
    }
    const target = restoreTarget?.current || restoreTarget;
    if (target && target.isConnected !== false && !isInsideInert(target)) {
      target.focus?.({ preventScroll: true });
    }
  };
}
