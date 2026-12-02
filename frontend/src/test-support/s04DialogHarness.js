import { DOMElement, DOMNode } from './domHarness.js';

// Structural portal/focus lifecycle coverage only; native inert is checked in a browser.
export function attachS04TestRoot(container) {
  const doc = container.ownerDocument;
  if (!Object.getOwnPropertyDescriptor(DOMNode.prototype, 'parentElement')) {
    Object.defineProperty(DOMNode.prototype, 'parentElement', {
      get() { return this.parentNode?.nodeType === 1 ? this.parentNode : null; },
    });
    Object.defineProperty(DOMElement.prototype, 'children', {
      get() { return this.childNodes.filter(node => node.nodeType === 1); },
    });
  }
  if (!doc.body) {
    doc.body = doc.createElement('body');
    doc.body.style.overflow = '';
  }
  container.inert = false;
  doc.body.appendChild(container);
  return () => container.parentNode?.removeChild(container);
}
