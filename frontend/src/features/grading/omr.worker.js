import opencv from '@techstark/opencv-js';
import { recognizePage } from './recognizePage.js';

let cv;
self.onmessage = async ({ data: { init, page, pixels, template } }) => {
  if (init) {
    try {
      cv = await opencv;
      if (typeof cv?.Mat !== 'function') throw new Error('OMR_INIT_FAILED');
      self.postMessage({ ready: true });
    } catch {
      self.postMessage({ fatal: true, errorCode: 'OMR_INIT_FAILED' });
    }
    return;
  }
  try {
    let reason = null;
    const result = recognizePage(cv, pixels, template, page, (code) => { reason = code; });
    self.postMessage({ result, reason: result ? null : reason });
  } catch {
    self.postMessage({ failed: true, errorCode: 'OMR_RUNTIME_FAILED' });
  }
};
