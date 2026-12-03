const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), a[href], [tabindex="0"]';

// The portal is a direct body child. Preserve every other owner's inert/scroll state.
export function containS04Dialog(dialog, initialFocus, restoreTarget, onCancel, doc = document) {
  const backdrop = dialog.parentElement;
  const siblings = Array.from(doc.body.children).filter(node => node !== backdrop && !node.contains(backdrop));
  const saved = siblings.map(node => [node, node.inert]);
  const overflow = doc.body.style.overflow;
  saved.forEach(([node]) => { node.inert = true; });
  doc.body.style.overflow = 'hidden';
  const controls = () => Array.from(dialog.querySelectorAll(FOCUSABLE));
  const focusFirst = () => (initialFocus || controls()[0] || dialog).focus({ preventScroll: true });
  const keydown = event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onCancel(); }
    if (event.key !== 'Tab') return;
    const nodes = controls(), first = nodes[0], last = nodes[nodes.length - 1];
    if (!first) { event.preventDefault(); dialog.focus(); return; }
    if (event.shiftKey && (doc.activeElement === first || !dialog.contains(doc.activeElement))) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && (doc.activeElement === last || !dialog.contains(doc.activeElement))) {
      event.preventDefault(); first.focus();
    }
  };
  const focusin = event => { if (!dialog.contains(event.target)) focusFirst(); };
  doc.addEventListener('keydown', keydown, true);
  doc.addEventListener('focusin', focusin);
  focusFirst();
  return () => {
    doc.removeEventListener('keydown', keydown, true);
    doc.removeEventListener('focusin', focusin);
    saved.forEach(([node, inert]) => { node.inert = inert; });
    doc.body.style.overflow = overflow;
    const target = restoreTarget?.current || restoreTarget;
    if (target?.isConnected && !target.closest('[inert]')) target.focus({ preventScroll: true });
  };
}
